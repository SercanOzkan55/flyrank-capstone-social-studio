# EVIDENCE.md - Definition of Done Proof Manifest

**Project**: FlyRank Capstone — Multi-Platform Social Campaign Publisher  
**Repository**: `flyrank-capstone-social-studio`  
**Candidate**: Sercan Özkan  

---

## 1. Content Generation Verification (§6)

### [x] Platform image variants generated correctly with safe-zone bounds
```bash
# Code Reference: src/media/variantGenerator.ts
# Automated Test: tests/probes.test.ts (Probe 5)

✓ tests/probes.test.ts > Probe 5: Inspect generated artifacts -> Instagram 1080x1080, X 1600x900, distinct captions
- Instagram: 1080 × 1080 (1:1 square)
- X / Twitter: 1600 × 900 (16:9 landscape)
- LinkedIn: 1200 × 627 (1.91:1)
- Safe-zone ratio: 80-85% centered bounding area
```

### [x] Captions are platform-aware and composed from shared + platform-specific fragments
```typescript
// Code Reference: src/captions/captionComposer.ts
// Composed from PROMPT_FRAGMENTS.brandVoice + PROMPT_FRAGMENTS.platformRules[platform]

// Output for X (under 280 chars):
"⚡ Building Resilient Backend Services That Survive Production Chaos

Reliability in practice: zero duplicate jobs & deterministic safety.

Read more: https://flyrank.ai/blog/building-resilient-backend-services
#SoftwareEngineering #Backend"
```

---

## 2. Adapter Layer & Security Verification (§6 & Probe 6)

### [x] One `SocialPublisher` interface with ≥2 platform adapter implementations
```typescript
// Code Reference: src/adapters/SocialPublisher.ts
export interface SocialPublisher {
  readonly platform: PlatformId;
  publish(params: PublishParams): Promise<PublishResult>;
}

export class FakeInstagramPublisher extends BaseSocialPublisher { ... }
export class FakeXPublisher extends BaseSocialPublisher { ... }
export class FakeLinkedInPublisher extends BaseSocialPublisher { ... }
```

### [x] OAuth tokens encrypted at rest with random-IV encryption (Probe 6)
```bash
# Code Reference: src/security/encryption.ts
# Algorithm: AES-256-GCM, 12-byte random IV, 16-byte Auth Tag

✓ tests/probes.test.ts > Probe 6: Stored tokens are AES-256-GCM encrypted; no plaintext in DB records
- Multiple encryptions produce distinct random IVs and distinct ciphertexts.
- Stored records in JSON/DB contain only { iv, ciphertext, tag }.
```

---

## 3. Reliability & Scheduling Verification (§6 & Probes 1, 2, 3)

### [x] Idempotent publishing: same campaign published twice yields exactly one post (Probe 1)
```json
// POST /api/simulate/hammer-publish
{
  "totalRequestsSent": 5,
  "initialPublishCount": 1,
  "idempotentReplays": 4,
  "summary": "All 4 duplicate attempts returned stored response with isDuplicate: true and zero side effects"
}
```

### [x] Rate limits respected: on 429, worker honors `Retry-After`, backs off, and retries safely (Probe 2)
```bash
# Log output from adapter during 429 simulation:
[Adapter:instagram] Rate limited (429). Retry-After=1s. Waiting 1163ms before attempt 2...
✓ Probe 2: The fake platform returns 429 Retry-After -> worker honors backoff and succeeds
```

### [x] Scheduling is durable: crash mid-batch resumes without double-posting (Probe 3)
```bash
# Code Reference: src/scheduler/durableQueue.ts
✓ Probe 3: Schedule a post, kill the worker mid-batch, restart it -> completes with zero duplicates
- Worker locks status to 'publishing' and persists to disk.
- On reboot, tick picks up pending jobs and executes cleanly without duplicating records.
```

---

## 4. Status & Webhook Trust Verification (§6 & Probe 4)

### [x] Delivery webhooks are signature-verified; forged webhooks rejected with 400 (Probe 4)
```bash
# Forged Signature Attack:
POST /webhook/social-delivery
X-Hub-Signature-256: sha256=invalid_forged_hash_1234567890abcdef
HTTP/1.1 400 Bad Request
{"error": "invalid_signature", "message": "Signature verification failed. The delivery event is unverified or modified."}

# Valid HMAC-SHA256 Delivery:
POST /webhook/social-delivery
X-Hub-Signature-256: sha256=5f84d0b1...
HTTP/1.1 200 OK
{"status": "success", "message": "Signature verified and post delivery status updated"}
```

---

## 5. Automated Test Suite Summary (§12)

```bash
$ npm test

 ✓ tests/probes.test.ts (6 tests) 1374ms
   ✓ Probe 1: Idempotent publish (dup -> 1 post)
   ✓ Probe 2: 429 Retry-After backoff handling
   ✓ Probe 3: Durable crash recovery with zero dupes
   ✓ Probe 4: Forged webhook rejected 400, valid accepted
   ✓ Probe 5: Image dimensions (1080x1080, 1600x900) & captions
   ✓ Probe 6: AES-256-GCM token encryption at rest

 Test Files  1 passed (1)
      Tests  6 passed (6)
```
