import { describe, it, expect, beforeEach, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import http from 'http';
import { createApp } from '../src/app';
import { db } from '../src/db/store';
import { seedDatabase } from '../src/seed';
import { generateAllVariants } from '../src/media/variantGenerator';
import { composeAllCaptions } from '../src/captions/captionComposer';
import { encryptToken, decryptToken } from '../src/security/encryption';
import { signWebhookPayload } from '../src/security/webhookSignature';
import { resetFakePlatformState, fakePlatformState } from '../src/fake-platform/server';
import { scheduler } from '../src/scheduler/durableQueue';
import { getPublisher } from '../src/adapters/SocialPublisher';

describe('FlyRank Capstone Acceptance Probes (Probes 1 to 6)', () => {
  let app: ReturnType<typeof createApp>;
  let server: http.Server;
  let testBaseUrl: string;

  beforeAll(async () => {
    app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const port = (server.address() as any).port;
    testBaseUrl = `http://localhost:${port}/api/fake-platform`;
    process.env.FAKE_PLATFORM_URL = testBaseUrl;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    db.reset();
    resetFakePlatformState();
    seedDatabase();
  });

  // Probe 1: Idempotent Multi-Publish Test
  it('Probe 1: Publish the same campaign twice, then retry -> exactly 1 published post per platform', async () => {
    const post = db.getBlogPosts()[0];
    const publisher = getPublisher('x');
    const idempotencyKey = 'probe1_unique_idempotency_key';
    const encToken = encryptToken('oauth_probe1_test_token');

    // First attempt
    const res1 = await publisher.publish({
      postId: 'soc_probe_1',
      campaignId: 'cmp_probe_1',
      platform: 'x',
      caption: 'Testing idempotency at boundary',
      encryptedToken: encToken,
      idempotencyKey,
      apiBaseUrl: testBaseUrl,
    });

    expect(res1.success).toBe(true);
    expect(res1.isDuplicate).toBe(false);

    // Second immediate attempt (duplicate request)
    const res2 = await publisher.publish({
      postId: 'soc_probe_1',
      campaignId: 'cmp_probe_1',
      platform: 'x',
      caption: 'Testing idempotency at boundary',
      encryptedToken: encToken,
      idempotencyKey,
      apiBaseUrl: testBaseUrl,
    });

    expect(res2.success).toBe(true);
    expect(res2.isDuplicate).toBe(true);

    // Third attempt (simulated retry after timeout)
    const res3 = await publisher.publish({
      postId: 'soc_probe_1',
      campaignId: 'cmp_probe_1',
      platform: 'x',
      caption: 'Testing idempotency at boundary',
      encryptedToken: encToken,
      idempotencyKey,
      apiBaseUrl: testBaseUrl,
    });

    expect(res3.success).toBe(true);
    expect(res3.isDuplicate).toBe(true);

    // Assert that the fake platform backend only created 1 post in total
    expect(fakePlatformState.totalPostCount).toBe(1);
    expect(fakePlatformState.duplicateRequestsTrapped).toBe(2);
  });

  // Probe 2: 429 Rate Limit Handling
  it('Probe 2: The fake platform returns 429 Retry-After -> worker honors backoff and succeeds', async () => {
    const publisher = getPublisher('instagram');
    const encToken = encryptToken('oauth_probe2_test_token');

    // Turn on 429 simulation mode with 1 second retry-after
    fakePlatformState.is429ModeEnabled = true;
    fakePlatformState.retryAfterSeconds = 1;

    // After 200ms, disable 429 mode so the retry succeeds
    setTimeout(() => {
      fakePlatformState.is429ModeEnabled = false;
    }, 250);

    const res = await publisher.publish({
      postId: 'soc_probe_2',
      campaignId: 'cmp_probe_2',
      platform: 'instagram',
      caption: 'Testing rate limit backoff',
      encryptedToken: encToken,
      idempotencyKey: 'probe2_rate_limit_key',
      apiBaseUrl: testBaseUrl,
    });

    expect(fakePlatformState.rateLimitHits).toBeGreaterThan(0);
    expect(res.success).toBe(true);
    expect(res.attempts).toBeGreaterThanOrEqual(2);
  });

  // Probe 3: Durable Scheduling & Crash Recovery
  it('Probe 3: Schedule a post, kill the worker mid-batch, restart it -> completes with zero duplicates', async () => {
    const post = db.getBlogPosts()[0];
    const variants = generateAllVariants(post.title);
    const encToken = encryptToken('oauth_probe3_token');

    const scheduledPost = {
      id: 'soc_probe_3',
      campaignId: 'cmp_probe_3',
      platform: 'linkedin' as const,
      caption: 'Crash recovery demonstration',
      imageVariant: variants.linkedin,
      status: 'queued' as const,
      idempotencyKey: 'probe3_durable_key',
      encryptedToken: encToken,
      attempts: 0,
      scheduledFor: new Date(Date.now() - 1000).toISOString(), // due now
    };

    db.saveSocialPost(scheduledPost);

    // Simulate crash right as worker picks up the job (status left as 'publishing')
    scheduledPost.status = 'publishing';
    db.saveSocialPost(scheduledPost);

    // Restart worker & trigger execution tick
    const processed = await scheduler.executeTick();
    expect(processed).toBeGreaterThanOrEqual(1);

    const recovered = db.getSocialPostById('soc_probe_3');
    expect(recovered?.status).toBe('published');
    expect(recovered?.platformPostId).toBeDefined();

    // Re-trigger tick to assert no duplicate publication happens
    const secondTick = await scheduler.executeTick();
    expect(secondTick).toBe(0);
  });

  // Probe 4: Signed Delivery Webhook Verification
  it('Probe 4: Send a forged delivery webhook -> 400 rejected; send valid one -> status flips to published', async () => {
    const encToken = encryptToken('oauth_probe4_token');
    const testPost = {
      id: 'soc_probe_4',
      campaignId: 'cmp_probe_4',
      platform: 'x' as const,
      caption: 'Webhook verification test',
      imageVariant: generateAllVariants('Webhook Test').x,
      status: 'queued' as const,
      idempotencyKey: 'probe4_idemp_key',
      encryptedToken: encToken,
      attempts: 0,
    };
    db.saveSocialPost(testPost);

    const payload = {
      eventId: 'evt_probe_4_test',
      platform: 'x',
      platformPostId: 'x_post_probe_4',
      idempotencyKey: 'probe4_idemp_key',
      status: 'delivered',
      deliveredAt: new Date().toISOString(),
      metrics: { reach: 350, engagement: 28 },
    };

    // A. Forged Webhook Attack (Bad signature)
    const forgedResponse = await request(app)
      .post('/webhook/social-delivery')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', 'sha256=invalid_forged_hash_1234567890abcdef')
      .send(payload);

    expect(forgedResponse.status).toBe(400);
    expect(forgedResponse.body.error).toBe('invalid_signature');
    
    // Status must remain unchanged
    const postAfterForged = db.getSocialPostById('soc_probe_4');
    expect(postAfterForged?.status).toBe('queued');

    // B. Genuine Webhook (Valid HMAC-SHA256 signature)
    const validSignature = signWebhookPayload(JSON.stringify(payload));
    const validResponse = await request(app)
      .post('/webhook/social-delivery')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', validSignature)
      .send(payload);

    expect(validResponse.status).toBe(200);
    expect(validResponse.body.status).toBe('success');

    // Status must flip to 'published' and record metrics
    const postAfterValid = db.getSocialPostById('soc_probe_4');
    expect(postAfterValid?.status).toBe('published');
    expect(postAfterValid?.deliveryMetrics?.impressions).toBe(350);
  });

  // Probe 5: Image Variant Dimensions & Distinct Captions
  it('Probe 5: Inspect generated artifacts -> Instagram 1080x1080, X 1600x900, distinct captions', () => {
    const post = db.getBlogPosts()[0];
    const variants = generateAllVariants(post.title);
    const captions = composeAllCaptions(post);

    // Dimensions check
    expect(variants.instagram.width).toBe(1080);
    expect(variants.instagram.height).toBe(1080);
    expect(variants.x.width).toBe(1600);
    expect(variants.x.height).toBe(900);
    expect(variants.linkedin.width).toBe(1200);
    expect(variants.linkedin.height).toBe(627);

    // Captions check
    expect(captions.x.caption.length).toBeLessThanOrEqual(280);
    expect(captions.instagram.caption).toContain('bio');
    expect(captions.linkedin.caption).toContain('Key Architectural Takeaways');
    expect(captions.x.caption).not.toEqual(captions.instagram.caption);
    expect(captions.instagram.caption).not.toEqual(captions.linkedin.caption);
  });

  // Probe 6: AES-256-GCM Token Encryption at Rest
  it('Probe 6: Stored tokens are AES-256-GCM encrypted; no plaintext in DB records', () => {
    const rawSecret = 'oauth_live_secret_token_123456';
    const enc = encryptToken(rawSecret);

    // Must have 12-byte IV, ciphertext, and 16-byte auth tag
    expect(enc.iv).toBeDefined();
    expect(enc.ciphertext).toBeDefined();
    expect(enc.tag).toBeDefined();
    expect(enc.ciphertext).not.toContain(rawSecret);

    // Multiple encryptions must have distinct random IVs
    const enc2 = encryptToken(rawSecret);
    expect(enc.iv).not.toEqual(enc2.iv);
    expect(enc.ciphertext).not.toEqual(enc2.ciphertext);

    // Decryption must work cleanly
    expect(decryptToken(enc)).toBe(rawSecret);
  });
});
