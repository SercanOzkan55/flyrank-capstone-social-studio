# BUILDLOG.md — Development Journey & AI Usage Log

**Project**: FlyRank Capstone — Multi-Platform Social Campaign Publisher  
**Author**: Sercan Özkan  

---

## 1. Project Inception & Problem Framing

- **Objective**: Transform a raw blog post into a resilient, multi-platform social media campaign with tailored visual variants and captions.
- **Core Challenge**: Not calling social APIs, but engineering the reliability mechanics—idempotency keys, rate limit backoff, encrypted tokens, crash-resilient scheduling, and signed webhook verification.
- **Decision on Fake Server**: Implemented a built-in Express mock platform server simulating OAuth tokens, 429 Retry-After responses, idempotency deduplication, and HMAC-SHA256 delivery callbacks.

---

## 2. Architecture & Design Tradeoffs

### A. Random IV vs Fixed IV in Token Encryption (AES-256-GCM)
- **Tradeoff**: A deterministic IV allows checking whether two tokens are equal without decrypting, but in AES-GCM, reusing an IV with the same key destroys confidentiality.
- **Decision**: Implemented `crypto.randomBytes(12)` on every single `encryptToken()` call. Stored as `{ iv, ciphertext, tag }`. Encrypting the same token twice produces completely different ciphertexts.

### B. In-Memory vs Disk-Backed Durable State
- **Tradeoff**: In-memory state is fast but loses pending scheduled posts if the Node process crashes mid-batch.
- **Decision**: Built a disk-backed JSON store (`src/db/store.ts`) that persists state changes synchronously before network calls. The worker locks jobs (`status: 'publishing'`), ensuring crash recovery without double-posting.

### C. Timing-Safe Webhook Verification
- **Tradeoff**: Simple string comparison (`header === computed`) is vulnerable to timing attacks (where attackers deduce characters byte-by-byte based on response latency).
- **Decision**: Implemented `crypto.timingSafeEqual` over fixed-length buffer slices in `src/security/webhookSignature.ts`.

---

## 3. AI Usage & Iteration Log

| Phase | What AI Generated | What I Reviewed & Adjusted |
|---|---|---|
| Phase 1: Models & Encryption | AES-256-GCM cipher boilerplate | Ensured random 12-byte IV generation, added auth tag extraction and verification |
| Phase 2: Media Variants | SVG template structures | Adjusted safe-zone ratios (80-85%) and fixed exact dimensions for Instagram (1080x1080) and X (1600x900) |
| Phase 3: Adapters & 429s | Fetch retry loop | Added jitter to backoff calculation and parsed both integer and HTTP-date Retry-After headers |
| Phase 4: Webhook Router | Express webhook endpoint | Enforced raw body capture in `app.ts` so HMAC signature matches exact inbound bytes |
