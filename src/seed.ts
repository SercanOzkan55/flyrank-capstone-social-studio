import { db } from './db/store';
import { BlogPost } from './types/models';

export function seedDatabase(): void {
  console.log('=======================================================');
  console.log('🌱 SEEDING FLYRANK SOCIAL STUDIO BLOG POSTS & CAMPAIGNS');
  console.log('=======================================================');

  const samplePosts: BlogPost[] = [
    {
      id: 'post-dist-sys-01',
      slug: 'building-resilient-backend-services',
      title: 'Building Resilient Backend Services That Survive Production Chaos',
      excerpt:
        'A comprehensive guide to designing backend pipelines with idempotent retry mechanisms, rate-limit backoff, and durable state recovery.',
      body:
        'When building modern cloud backends, network partitions and downstream rate limits are not anomalies—they are everyday realities. In this engineering deep-dive, we explore how to construct adapter layers that cleanly separate platform quirks from core business logic. We investigate how deterministic idempotency keys prevent duplicate billing or social posting events, how exponential backoff with jitter prevents thundering herds, and how to verify third-party delivery webhooks with timing-safe HMAC SHA-256 signatures.',
      url: 'https://flyrank.ai/blog/building-resilient-backend-services',
      coverImage: 'resilient_backend_cover.png',
      tags: ['Backend', 'SystemDesign', 'DistributedSystems', 'Reliability'],
      publishedAt: '2026-08-15T09:00:00.000Z',
    },
    {
      id: 'post-idempotency-02',
      slug: 'idempotent-api-design-patterns',
      title: 'Idempotency Keys in Practice: Eliminating Duplicate Side Effects',
      excerpt:
        'Why duplicate requests happen during network timeouts and how to implement deterministic idempotency keys that guarantee exactly-once behavior.',
      body:
        'Every backend engineer encounters the retry timeout dilemma: did the downstream service receive my request before the network dropped? Without an idempotency key, retrying means double-posting or double-charging. We analyze Stripe and AWS idempotency models, SQLite state locks, and atomic transaction guards.',
      url: 'https://flyrank.ai/blog/idempotent-api-design-patterns',
      coverImage: 'idempotency_patterns_cover.png',
      tags: ['Idempotency', 'Architecture', 'API', 'Security'],
      publishedAt: '2026-08-16T11:30:00.000Z',
    },
    {
      id: 'post-webhooks-03',
      slug: 'cryptographic-webhook-verification',
      title: 'Zero-Trust Webhook Ingestion: HMAC-SHA256 & Timing-Safe Checks',
      excerpt:
        'How to verify inbound webhook signatures to reject forged payloads and safely update asynchronous job statuses in production.',
      body:
        'Asynchronous publishing systems rely on delivery callbacks to confirm that a post went live. However, exposing an open webhook receiver introduces severe forgery risks. In this article, we demonstrate how to compute HMAC signatures over raw request bodies and use crypto.timingSafeEqual to eliminate timing attack vectors.',
      url: 'https://flyrank.ai/blog/cryptographic-webhook-verification',
      coverImage: 'webhook_security_cover.png',
      tags: ['Security', 'Cryptography', 'Webhooks', 'TypeScript'],
      publishedAt: '2026-08-17T08:00:00.000Z',
    },
  ];

  for (const post of samplePosts) {
    db.saveBlogPost(post);
    console.log(`✅ Seeded blog post: "${post.title}" (${post.slug})`);
  }

  console.log('-------------------------------------------------------');
  console.log(`✨ Seeding completed: ${samplePosts.length} posts available in DB`);
}

// Allow direct CLI execution
if (require.main === module) {
  seedDatabase();
}
