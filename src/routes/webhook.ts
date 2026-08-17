import { Router, Request, Response } from 'express';
import { verifyWebhookSignature } from '../security/webhookSignature';
import { db } from '../db/store';
import { WebhookDeliveryPayload } from '../types/models';

export function createWebhookRouter(): Router {
  const router = Router();

  /**
   * Signature-Verified Delivery Webhook Receiver
   * Rejects forged/modified signatures with HTTP 400.
   * Flips post status and stores delivery metrics only upon verified HMAC-SHA256 signature.
   */
  router.post('/social-delivery', (req: Request, res: Response) => {
    const signatureHeader = req.header('X-Hub-Signature-256') || req.header('X-Platform-Signature');
    
    // Express raw body or JSON stringified representation
    const rawBody = (req as any).rawBody || JSON.stringify(req.body);

    // 1. Verify cryptographic HMAC signature
    const isValid = verifyWebhookSignature(rawBody, signatureHeader);

    if (!isValid) {
      console.warn('[Webhook] Rejected forged/unverified delivery webhook signature:', signatureHeader);
      return res.status(400).json({
        error: 'invalid_signature',
        message: 'Signature verification failed. The delivery event is unverified or modified.',
      });
    }

    const payload: WebhookDeliveryPayload = req.body;

    if (!payload || !payload.idempotencyKey) {
      return res.status(400).json({
        error: 'invalid_payload',
        message: 'Webhook payload missing required fields',
      });
    }

    // 2. Record delivery event in durable log
    db.recordDeliveryEvent(payload);

    // 3. Find and update the target social post
    const post = db.getSocialPostByIdempotencyKey(payload.idempotencyKey) || 
                 db.getSocialPostByPlatformPostId(payload.platformPostId);

    if (post) {
      post.deliveredAt = payload.deliveredAt || new Date().toISOString();
      if (payload.status === 'delivered') {
        post.status = 'published';
      } else if (payload.status === 'failed') {
        post.status = 'failed';
        post.lastError = payload.error || 'Delivery rejected by platform';
      }

      if (payload.metrics) {
        post.deliveryMetrics = {
          impressions: payload.metrics.reach,
          likes: payload.metrics.engagement,
        };
      }

      db.saveSocialPost(post);
    }

    return res.status(200).json({
      status: 'success',
      message: 'Signature verified and post delivery status updated',
      eventId: payload.eventId,
      postFound: !!post,
    });
  });

  return router;
}
