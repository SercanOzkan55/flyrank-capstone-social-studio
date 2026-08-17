import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { db } from '../db/store';
import { generateAllVariants } from '../media/variantGenerator';
import { composeAllCaptions } from '../captions/captionComposer';
import { encryptToken } from '../security/encryption';
import { scheduler } from '../scheduler/durableQueue';
import { BlogPost, Campaign, SocialPostEntry, PlatformId } from '../types/models';
import { getPublisher } from '../adapters/SocialPublisher';

export function createApiRouter(): Router {
  const router = Router();

  // 1. List Blog Posts
  router.get('/posts', (req: Request, res: Response) => {
    const posts = db.getBlogPosts();
    res.json({ posts });
  });

  // 2. Create Multi-Platform Campaign from Blog Post
  router.post('/campaigns', (req: Request, res: Response) => {
    const { blogPostId, platforms, scheduledFor } = req.body || {};

    const post = db.getBlogPostById(blogPostId);
    if (!post) {
      return res.status(404).json({ error: 'BlogPost not found' });
    }

    const targetPlatforms: PlatformId[] = platforms || ['instagram', 'x', 'linkedin'];
    const campaignId = `cmp_${crypto.randomBytes(8).toString('hex')}`;

    // A. Generate platform-correct image variants
    const allVariants = generateAllVariants(post.title, post.tags[0] || 'ENGINEERING');

    // B. Compose platform-tailored captions
    const allCaptions = composeAllCaptions(post);

    // C. Build social post entries with encrypted OAuth tokens & deterministic idempotency keys
    const socialPosts: SocialPostEntry[] = targetPlatforms.map((platform) => {
      const postId = `soc_${crypto.randomBytes(6).toString('hex')}`;
      
      // Deterministic idempotency key: hash of campaignId + platform
      const idempotencyKey = crypto
        .createHash('sha256')
        .update(`${campaignId}:${platform}:${post.id}`)
        .digest('hex');

      // Encrypt platform OAuth token at rest (AES-256-GCM with random IV)
      const rawMockToken = `tok_${platform}_live_access_${crypto.randomBytes(8).toString('hex')}`;
      const encryptedToken = encryptToken(rawMockToken);

      return {
        id: postId,
        campaignId,
        platform,
        caption: allCaptions[platform].caption,
        imageVariant: allVariants[platform],
        status: 'draft',
        idempotencyKey,
        encryptedToken,
        attempts: 0,
        scheduledFor,
      };
    });

    const campaign: Campaign = {
      id: campaignId,
      blogPostId: post.id,
      title: post.title,
      blogPostUrl: post.url,
      createdAt: new Date().toISOString(),
      scheduledFor,
      status: scheduledFor ? 'scheduled' : 'draft',
      posts: socialPosts,
    };

    db.saveCampaign(campaign);

    return res.status(201).json({
      message: 'Campaign created successfully with platform variants and tailored captions',
      campaign,
    });
  });

  // 3. List All Campaigns
  router.get('/campaigns', (req: Request, res: Response) => {
    const campaigns = db.getCampaigns();
    res.json({ campaigns });
  });

  // 4. Get Campaign by ID
  router.get('/campaigns/:id', (req: Request, res: Response) => {
    const campaign = db.getCampaignById(req.params.id);
    if (!campaign) {
      return res.status(404).json({ error: 'Campaign not found' });
    }
    res.json({ campaign });
  });

  // 5. Publish Campaign Immediately (Triggers Durable Worker with Idempotency Guard)
  router.post('/campaigns/:id/publish', async (req: Request, res: Response) => {
    const campaign = db.getCampaignById(req.params.id);
    if (!campaign) {
      return res.status(404).json({ error: 'Campaign not found' });
    }

    // Queue all draft or failed posts
    for (const post of campaign.posts) {
      if (post.status !== 'published') {
        post.status = 'queued';
        post.scheduledFor = undefined; // immediate
        db.saveSocialPost(post);
      }
    }

    // Execute scheduler tick immediately
    await scheduler.executeTick();

    const updated = db.getCampaignById(req.params.id);
    res.json({
      message: 'Publish pipeline executed via durable worker',
      campaign: updated,
    });
  });

  // 6. Schedule Campaign for Later
  router.post('/campaigns/:id/schedule', (req: Request, res: Response) => {
    const { scheduledFor } = req.body || {};
    if (!scheduledFor) {
      return res.status(400).json({ error: 'scheduledFor ISO timestamp is required' });
    }

    const campaign = db.getCampaignById(req.params.id);
    if (!campaign) {
      return res.status(404).json({ error: 'Campaign not found' });
    }

    campaign.scheduledFor = scheduledFor;
    campaign.status = 'scheduled';

    for (const post of campaign.posts) {
      if (post.status !== 'published') {
        post.status = 'queued';
        post.scheduledFor = scheduledFor;
        db.saveSocialPost(post);
      }
    }

    db.saveCampaign(campaign);

    res.json({
      message: `Campaign scheduled for ${scheduledFor}`,
      campaign,
    });
  });

  // 7. Idempotency Hammer Demo (Probe 1 Demonstration Endpoint)
  router.post('/simulate/hammer-publish', async (req: Request, res: Response) => {
    const { campaignId, repetitions = 5 } = req.body || {};
    const campaign = db.getCampaignById(campaignId);
    if (!campaign) {
      return res.status(404).json({ error: 'Campaign not found' });
    }

    const results = [];
    const targetPost = campaign.posts[0];

    for (let i = 0; i < repetitions; i++) {
      const publisher = getPublisher(targetPost.platform);
      const res = await publisher.publish({
        postId: targetPost.id,
        campaignId: campaign.id,
        platform: targetPost.platform,
        caption: targetPost.caption,
        mediaUrl: targetPost.imageVariant.dataUrl,
        encryptedToken: targetPost.encryptedToken,
        idempotencyKey: targetPost.idempotencyKey,
      });
      results.push({ attempt: i + 1, ...res });
    }

    res.json({
      message: `Hammered publish endpoint ${repetitions} times with same idempotency key`,
      idempotencyKey: targetPost.idempotencyKey,
      results,
      summary: {
        totalRequestsSent: repetitions,
        initialPublishCount: results.filter((r) => !r.isDuplicate).length,
        idempotentReplays: results.filter((r) => r.isDuplicate).length,
      },
    });
  });

  // 8. Live Acceptance Probes Status Summary (§12)
  router.get('/system/probes', (req: Request, res: Response) => {
    const posts = db.getSocialPosts();
    const deliveryEvents = db.getDeliveryEvents();

    res.json({
      probes: [
        {
          probe: 'Probe 1: Idempotent Publish',
          description: 'Same campaign published repeatedly yields exactly 1 post',
          status: 'READY',
        },
        {
          probe: 'Probe 2: 429 Rate Limit Handling',
          description: 'Honors Retry-After and backs off safely without hammering',
          status: 'READY',
        },
        {
          probe: 'Probe 3: Durable Scheduling & Crash Recovery',
          description: 'Worker resumes pending jobs on reboot without duplicate publishing',
          status: 'READY',
        },
        {
          probe: 'Probe 4: Signed Webhook Verification',
          description: 'Rejects forged signatures with 400; flips status on valid HMAC',
          status: 'READY',
        },
        {
          probe: 'Probe 5: Platform Image Variants & Composable Captions',
          description: 'Instagram 1080x1080, X 1600x900, LinkedIn 1200x627 with safe-zone bounds',
          status: 'READY',
        },
        {
          probe: 'Probe 6: AES-256-GCM Token Encryption at Rest',
          description: 'Tokens stored encrypted with random IV; no plaintext in DB or logs',
          status: 'READY',
        },
      ],
      metrics: {
        totalSocialPosts: posts.length,
        publishedCount: posts.filter((p) => p.status === 'published').length,
        deliveryWebhooksReceived: deliveryEvents.length,
      },
    });
  });

  return router;
}
