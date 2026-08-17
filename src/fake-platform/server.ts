import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { signWebhookPayload } from '../security/webhookSignature';

export interface FakePlatformPostRecord {
  id: string;
  idempotencyKey: string;
  platform: string;
  caption: string;
  mediaUrl?: string;
  createdAt: string;
  status: 'delivered' | 'failed';
}

export interface FakePlatformState {
  posts: Map<string, FakePlatformPostRecord>; // key: idempotencyKey
  totalPostCount: number;
  duplicateRequestsTrapped: number;
  rateLimitHits: number;
  is429ModeEnabled: boolean;
  retryAfterSeconds: number;
  callbackWebhookUrl?: string;
}

export const fakePlatformState: FakePlatformState = {
  posts: new Map(),
  totalPostCount: 0,
  duplicateRequestsTrapped: 0,
  rateLimitHits: 0,
  is429ModeEnabled: false,
  retryAfterSeconds: 2,
  callbackWebhookUrl: 'http://localhost:3000/webhook/social-delivery',
};

export function resetFakePlatformState(): void {
  fakePlatformState.posts.clear();
  fakePlatformState.totalPostCount = 0;
  fakePlatformState.duplicateRequestsTrapped = 0;
  fakePlatformState.rateLimitHits = 0;
  fakePlatformState.is429ModeEnabled = false;
  fakePlatformState.retryAfterSeconds = 2;
}

/**
 * Creates Express Router for the Fake Social Platform API.
 */
export function createFakePlatformRouter(): Router {
  const router = Router();

  // 1. Mock OAuth Token Endpoint
  router.post('/oauth/token', (req: Request, res: Response) => {
    const { grant_type, client_id, client_secret } = req.body || {};
    
    // Generates a mock OAuth access token
    const accessToken = `oauth_${req.body?.platform || 'mock'}_${crypto.randomBytes(16).toString('hex')}`;
    
    res.json({
      token_type: 'Bearer',
      access_token: accessToken,
      expires_in: 3600,
      scope: 'publish_posts,read_analytics',
    });
  });

  // 2. Mock Multi-Platform Publish Endpoint with Idempotency Key & 429 Simulation
  router.post('/v1/posts', async (req: Request, res: Response) => {
    const idempotencyKey = req.header('Idempotency-Key') || req.header('idempotency-key') || req.body?.idempotencyKey;
    const platform = req.header('X-Platform') || req.body?.platform || 'generic';
    const authHeader = req.header('Authorization');

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: 'unauthorized',
        message: 'Missing or invalid Bearer access token',
      });
    }

    if (!idempotencyKey) {
      return res.status(400).json({
        error: 'missing_idempotency_key',
        message: 'Idempotency-Key header is required for publishing operations',
      });
    }

    // Rate limit simulation check (Probe 2)
    if (fakePlatformState.is429ModeEnabled) {
      fakePlatformState.rateLimitHits++;
      res.set('Retry-After', String(fakePlatformState.retryAfterSeconds));
      return res.status(429).json({
        error: 'rate_limit_exceeded',
        message: 'Too Many Requests: Rate limit reached. Back off and retry later.',
        retryAfter: fakePlatformState.retryAfterSeconds,
      });
    }

    // Idempotency key check (Probe 1)
    if (fakePlatformState.posts.has(idempotencyKey)) {
      fakePlatformState.duplicateRequestsTrapped++;
      const existing = fakePlatformState.posts.get(idempotencyKey)!;
      return res.status(200).json({
        id: existing.id,
        platform: existing.platform,
        status: existing.status,
        idempotencyKey,
        isDuplicate: true,
        message: 'Idempotent replay: original post returned with zero side effects',
      });
    }

    // Create fresh post
    const platformPostId = `${platform}_post_${crypto.randomBytes(6).toString('hex')}`;
    const newPost: FakePlatformPostRecord = {
      id: platformPostId,
      idempotencyKey,
      platform,
      caption: req.body?.caption || '',
      mediaUrl: req.body?.mediaUrl,
      createdAt: new Date().toISOString(),
      status: 'delivered',
    };

    fakePlatformState.posts.set(idempotencyKey, newPost);
    fakePlatformState.totalPostCount++;

    // Asynchronous Webhook Delivery Callback Simulation (Dispatches signed webhook)
    if (fakePlatformState.callbackWebhookUrl) {
      setTimeout(async () => {
        try {
          const payload = {
            eventId: `evt_${crypto.randomBytes(8).toString('hex')}`,
            platform,
            platformPostId,
            idempotencyKey,
            status: 'delivered',
            deliveredAt: new Date().toISOString(),
            metrics: {
              reach: Math.floor(Math.random() * 500) + 50,
              engagement: Math.floor(Math.random() * 40) + 5,
            },
          };

          const rawPayloadString = JSON.stringify(payload);
          const signature = signWebhookPayload(rawPayloadString);

          // Internal or loopback dispatch
          const targetUrl = fakePlatformState.callbackWebhookUrl!;
          await fetch(targetUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Hub-Signature-256': signature,
            },
            body: rawPayloadString,
          }).catch((err) => {
            // In unit tests or isolated mode, loopback fetch may be intercepted
          });
        } catch (err) {
          // Non-blocking webhook dispatch
        }
      }, 50);
    }

    return res.status(201).json({
      id: platformPostId,
      platform,
      status: 'published',
      idempotencyKey,
      isDuplicate: false,
      publishedAt: newPost.createdAt,
    });
  });

  // 3. Simulation Control Endpoints for Automated Testing & Live Demos
  router.post('/simulate/enable-429', (req: Request, res: Response) => {
    fakePlatformState.is429ModeEnabled = true;
    fakePlatformState.retryAfterSeconds = req.body?.retryAfterSeconds || 2;
    res.json({
      status: 'ok',
      mode: '429_SIMULATION_ENABLED',
      retryAfterSeconds: fakePlatformState.retryAfterSeconds,
    });
  });

  router.post('/simulate/disable-429', (req: Request, res: Response) => {
    fakePlatformState.is429ModeEnabled = false;
    res.json({
      status: 'ok',
      mode: '429_SIMULATION_DISABLED',
    });
  });

  router.get('/stats', (req: Request, res: Response) => {
    res.json({
      totalUniquePosts: fakePlatformState.totalPostCount,
      duplicateRequestsTrapped: fakePlatformState.duplicateRequestsTrapped,
      rateLimitHits: fakePlatformState.rateLimitHits,
      is429ModeEnabled: fakePlatformState.is429ModeEnabled,
      retryAfterSeconds: fakePlatformState.retryAfterSeconds,
    });
  });

  return router;
}
