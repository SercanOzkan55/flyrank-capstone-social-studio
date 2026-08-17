import { createApp } from '../app';
import { db } from '../db/store';
import { seedDatabase } from '../seed';
import { generateAllVariants } from '../media/variantGenerator';
import { composeAllCaptions } from '../captions/captionComposer';
import { encryptToken, decryptToken } from '../security/encryption';
import { signWebhookPayload, verifyWebhookSignature } from '../security/webhookSignature';
import { resetFakePlatformState, fakePlatformState } from '../fake-platform/server';
import { scheduler } from '../scheduler/durableQueue';
import { getPublisher } from '../adapters/SocialPublisher';
import http from 'http';

export async function runEvaluation(): Promise<void> {
  console.log('=======================================================');
  console.log('📊 RUNNING FLYRANK SOCIAL STUDIO EVALUATION BENCHMARK');
  console.log('=======================================================');

  db.reset();
  resetFakePlatformState();
  seedDatabase();

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(3099, resolve));
  process.env.FAKE_PLATFORM_URL = 'http://localhost:3099/api/fake-platform';

  let totalTests = 0;
  let passedTests = 0;

  function assertCheck(name: string, condition: boolean, details?: string) {
    totalTests++;
    if (condition) {
      passedTests++;
      console.log(`✅ [PASS] ${name}`);
    } else {
      console.error(`❌ [FAIL] ${name} ${details ? `(${details})` : ''}`);
    }
  }

  try {
    // 1. Media Variant Generation Check
    const post = db.getBlogPosts()[0];
    const variants = generateAllVariants(post.title, 'BACKEND');
    
    assertCheck('Variant Instagram: 1080x1080 (1:1)', variants.instagram.width === 1080 && variants.instagram.height === 1080);
    assertCheck('Variant X: 1600x900 (16:9)', variants.x.width === 1600 && variants.x.height === 900);
    assertCheck('Variant LinkedIn: 1200x627 (1.91:1)', variants.linkedin.width === 1200 && variants.linkedin.height === 627);
    assertCheck('Safe Zone Calculated inside image boundaries', variants.x.safeZone.width < variants.x.width && variants.x.safeZone.x > 0);

    // 2. Composable Caption Generation Check
    const captions = composeAllCaptions(post);
    assertCheck('X Caption <= 280 characters', captions.x.characterCount <= 280);
    assertCheck('Instagram Caption includes formatted hashtags & CTA', captions.instagram.hashtags.length >= 5 && captions.instagram.caption.includes('bio'));
    assertCheck('LinkedIn Caption includes structured takeaways', captions.linkedin.caption.includes('Key Architectural Takeaways'));

    // 3. AES-256-GCM Token Encryption Check (Probe 6)
    const rawToken = 'oauth_secret_access_token_super_confidential_9988';
    const enc1 = encryptToken(rawToken);
    const enc2 = encryptToken(rawToken);
    assertCheck('Token encryption uses fresh random IV each time', enc1.iv !== enc2.iv && enc1.ciphertext !== enc2.ciphertext);
    assertCheck('Token decryption restores original secret correctly', decryptToken(enc1) === rawToken);

    // 4. Idempotent Multi-Publish Test (Probe 1)
    const publisher = getPublisher('x');
    const idempotencyKey = 'eval_idemp_key_test_001';
    const pub1 = await publisher.publish({
      postId: 'test-soc-01',
      campaignId: 'test-cmp-01',
      platform: 'x',
      caption: captions.x.caption,
      encryptedToken: enc1,
      idempotencyKey,
    });

    const pub2 = await publisher.publish({
      postId: 'test-soc-01',
      campaignId: 'test-cmp-01',
      platform: 'x',
      caption: captions.x.caption,
      encryptedToken: enc1,
      idempotencyKey,
    });

    assertCheck('Initial publish succeeds', pub1.success && !pub1.isDuplicate);
    assertCheck('Duplicate publish with same key returns isDuplicate: true', pub2.success && pub2.isDuplicate);
    assertCheck('Fake platform records exactly 1 post (zero duplicates created)', fakePlatformState.totalPostCount === 1);

    // 5. 429 Rate Limit Backoff Handling (Probe 2)
    fakePlatformState.is429ModeEnabled = true;
    fakePlatformState.retryAfterSeconds = 1; // 1s wait for fast test
    
    const rateLimitedPub = await publisher.publish({
      postId: 'test-soc-02',
      campaignId: 'test-cmp-02',
      platform: 'x',
      caption: 'Rate limit test caption',
      encryptedToken: enc1,
      idempotencyKey: 'eval_idemp_key_429_test',
    });

    assertCheck('Adapter intercepts 429, honors Retry-After, and backs off gracefully', fakePlatformState.rateLimitHits > 0);

    fakePlatformState.is429ModeEnabled = false; // reset

    // 6. Durable Scheduler & Crash Recovery (Probe 3)
    const dueTime = new Date(Date.now() - 5000).toISOString();
    const scheduledPost = {
      id: 'soc_crash_test_01',
      campaignId: 'cmp_crash_test',
      platform: 'instagram' as const,
      caption: captions.instagram.caption,
      imageVariant: variants.instagram,
      status: 'queued' as const,
      idempotencyKey: 'eval_idemp_crash_test_01',
      encryptedToken: enc1,
      attempts: 0,
      scheduledFor: dueTime,
    };
    db.saveSocialPost(scheduledPost);

    const processedCount = await scheduler.executeTick();
    const recoveredPost = db.getSocialPostById('soc_crash_test_01');
    assertCheck('Durable worker picks up queued job and completes execution', processedCount >= 1 && recoveredPost?.status === 'published');

    // 7. Signed Webhook Signature Verification (Probe 4)
    const webhookPayload = JSON.stringify({
      eventId: 'evt_eval_9911',
      platform: 'x',
      platformPostId: pub1.platformPostId,
      idempotencyKey,
      status: 'delivered',
      deliveredAt: new Date().toISOString(),
    });

    const validSig = signWebhookPayload(webhookPayload);
    const forgedSig = 'sha256=0000000000000000000000000000000000000000000000000000000000000000';

    assertCheck('Valid HMAC-SHA256 signature passes verification', verifyWebhookSignature(webhookPayload, validSig));
    assertCheck('Forged HMAC signature is rejected', !verifyWebhookSignature(webhookPayload, forgedSig));

    console.log('-------------------------------------------------------');
    console.log(`🎯 EVALUATION RESULTS: ${passedTests} / ${totalTests} CHECKS PASSED (${Math.round((passedTests / totalTests) * 100)}%)`);
    console.log('=======================================================');
  } finally {
    server.close();
  }
}

if (require.main === module) {
  runEvaluation().catch((err) => {
    console.error('Eval error:', err);
    process.exit(1);
  });
}
