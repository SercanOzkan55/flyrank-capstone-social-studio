import { db } from '../db/store';
import { getPublisher } from '../adapters/SocialPublisher';
import { SocialPostEntry } from '../types/models';

export interface SchedulerStats {
  totalJobsProcessed: number;
  totalSuccesses: number;
  totalFailures: number;
  isRunning: boolean;
}

export class DurableScheduler {
  private timer: NodeJS.Timeout | null = null;
  private isProcessing = false;
  private stats: SchedulerStats = {
    totalJobsProcessed: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    isRunning: false,
  };

  /**
   * Starts the background scheduler poll loop (e.g. runs every 1000ms).
   */
  start(intervalMs = 1000): void {
    if (this.stats.isRunning) return;
    this.stats.isRunning = true;
    console.log(`[DurableScheduler] Started with poll interval ${intervalMs}ms`);

    this.timer = setInterval(() => {
      this.executeTick().catch((err) => {
        console.error('[DurableScheduler] Error during tick:', err.message);
      });
    }, intervalMs);
  }

  /**
   * Stops the background scheduler.
   */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.stats.isRunning = false;
    console.log('[DurableScheduler] Stopped');
  }

  /**
   * Executes a single processing tick.
   * Scans for due posts in 'queued' or crashed 'publishing' state.
   */
  async executeTick(): Promise<number> {
    if (this.isProcessing) return 0;
    this.isProcessing = true;

    try {
      const now = new Date();
      const allPosts = db.getSocialPosts();

      // Find due posts: either queued and ready, or recovering from a crash
      const duePosts = allPosts.filter((post) => {
        if (post.status !== 'queued' && post.status !== 'publishing') {
          return false;
        }

        if (!post.scheduledFor) {
          return true; // immediate job
        }

        const scheduledTime = new Date(post.scheduledFor);
        return scheduledTime <= now;
      });

      if (duePosts.length === 0) {
        return 0;
      }

      for (const post of duePosts) {
        await this.processSinglePost(post);
      }

      return duePosts.length;
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Processes a single post with state locking and adapter execution.
   */
  async processSinglePost(post: SocialPostEntry): Promise<boolean> {
    // 1. Lock state to 'publishing' & persist to disk before touching network
    post.status = 'publishing';
    post.attempts++;
    db.saveSocialPost(post);

    const publisher = getPublisher(post.platform);

    try {
      const result = await publisher.publish({
        postId: post.id,
        campaignId: post.campaignId,
        platform: post.platform,
        caption: post.caption,
        mediaUrl: post.imageVariant.dataUrl,
        encryptedToken: post.encryptedToken,
        idempotencyKey: post.idempotencyKey,
      });

      this.stats.totalJobsProcessed++;

      if (result.success) {
        post.status = 'published';
        post.platformPostId = result.platformPostId;
        post.publishedAt = result.publishedAt || new Date().toISOString();
        post.lastError = undefined;
        this.stats.totalSuccesses++;
      } else {
        post.status = 'failed';
        post.lastError = result.error || 'Publishing failed';
        this.stats.totalFailures++;
      }

      db.saveSocialPost(post);
      this.updateCampaignStatus(post.campaignId);

      return result.success;
    } catch (err: any) {
      this.stats.totalJobsProcessed++;
      this.stats.totalFailures++;

      post.status = 'failed';
      post.lastError = err.message || 'Unexpected crash during adapter dispatch';
      db.saveSocialPost(post);
      this.updateCampaignStatus(post.campaignId);

      return false;
    }
  }

  /**
   * Helper to synchronize campaign overall status with child post statuses.
   */
  private updateCampaignStatus(campaignId: string): void {
    const campaign = db.getCampaignById(campaignId);
    if (!campaign) return;

    const posts = campaign.posts;
    const allPublished = posts.every((p) => p.status === 'published');
    const allDone = posts.every((p) => p.status === 'published' || p.status === 'failed');
    const anyPublished = posts.some((p) => p.status === 'published');

    if (allPublished) {
      campaign.status = 'published';
    } else if (anyPublished && allDone) {
      campaign.status = 'partially_published';
    } else if (posts.every((p) => p.status === 'failed')) {
      campaign.status = 'failed';
    }

    db.saveCampaign(campaign);
  }

  getStats(): SchedulerStats {
    return { ...this.stats };
  }
}

export const scheduler = new DurableScheduler();
