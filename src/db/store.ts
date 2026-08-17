import fs from 'fs';
import path from 'path';
import { BlogPost, Campaign, SocialPostEntry, WebhookDeliveryPayload } from '../types/models';

export interface DatabaseState {
  posts: BlogPost[];
  campaigns: Campaign[];
  socialPosts: SocialPostEntry[];
  deliveryEvents: WebhookDeliveryPayload[];
}

const DATA_DIR = path.resolve(__dirname, '../../data');
const DB_FILE = path.join(DATA_DIR, 'social_studio_db.json');

/**
 * File-backed Durable Database Store (Zero-config, crash-resilient)
 */
class DatabaseStore {
  private state: DatabaseState = {
    posts: [],
    campaigns: [],
    socialPosts: [],
    deliveryEvents: [],
  };

  constructor() {
    this.ensureInitialized();
  }

  private ensureInitialized(): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        this.state = JSON.parse(raw);
      } catch (err) {
        console.warn('[DatabaseStore] Could not read existing DB file. Resetting to initial state.');
        this.persist();
      }
    } else {
      this.persist();
    }
  }

  private persist(): void {
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(this.state, null, 2), 'utf8');
    } catch (err: any) {
      console.error('[DatabaseStore] Failed to persist state:', err.message);
    }
  }

  // Blog Posts
  getBlogPosts(): BlogPost[] {
    return this.state.posts;
  }

  getBlogPostById(id: string): BlogPost | undefined {
    return this.state.posts.find((p) => p.id === id || p.slug === id);
  }

  saveBlogPost(post: BlogPost): void {
    const idx = this.state.posts.findIndex((p) => p.id === post.id);
    if (idx >= 0) {
      this.state.posts[idx] = post;
    } else {
      this.state.posts.push(post);
    }
    this.persist();
  }

  // Campaigns
  getCampaigns(): Campaign[] {
    return this.state.campaigns;
  }

  getCampaignById(id: string): Campaign | undefined {
    return this.state.campaigns.find((c) => c.id === id);
  }

  saveCampaign(campaign: Campaign): void {
    const idx = this.state.campaigns.findIndex((c) => c.id === campaign.id);
    if (idx >= 0) {
      this.state.campaigns[idx] = campaign;
    } else {
      this.state.campaigns.push(campaign);
    }

    // Synchronize underlying social post entries
    for (const post of campaign.posts) {
      this.saveSocialPost(post);
    }

    this.persist();
  }

  // Social Post Entries
  getSocialPosts(): SocialPostEntry[] {
    return this.state.socialPosts;
  }

  getSocialPostById(id: string): SocialPostEntry | undefined {
    return this.state.socialPosts.find((p) => p.id === id);
  }

  getSocialPostByIdempotencyKey(key: string): SocialPostEntry | undefined {
    return this.state.socialPosts.find((p) => p.idempotencyKey === key);
  }

  getSocialPostByPlatformPostId(platformPostId: string): SocialPostEntry | undefined {
    return this.state.socialPosts.find((p) => p.platformPostId === platformPostId);
  }

  saveSocialPost(post: SocialPostEntry): void {
    const idx = this.state.socialPosts.findIndex((p) => p.id === post.id);
    if (idx >= 0) {
      this.state.socialPosts[idx] = post;
    } else {
      this.state.socialPosts.push(post);
    }

    // Update parent campaign in-memory object if present
    const campaign = this.state.campaigns.find((c) => c.id === post.campaignId);
    if (campaign) {
      const cPostIdx = campaign.posts.findIndex((p) => p.id === post.id);
      if (cPostIdx >= 0) {
        campaign.posts[cPostIdx] = post;
      } else {
        campaign.posts.push(post);
      }
    }

    this.persist();
  }

  // Delivery Webhook Events
  recordDeliveryEvent(event: WebhookDeliveryPayload): void {
    this.state.deliveryEvents.push(event);
    this.persist();
  }

  getDeliveryEvents(): WebhookDeliveryPayload[] {
    return this.state.deliveryEvents;
  }

  // Reset helper for tests
  reset(): void {
    this.state = {
      posts: [],
      campaigns: [],
      socialPosts: [],
      deliveryEvents: [],
    };
    this.persist();
  }
}

export const db = new DatabaseStore();
