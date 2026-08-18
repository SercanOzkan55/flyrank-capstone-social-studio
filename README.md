# Multi-Platform Social Campaign Publisher (Social Studio)

[![FlyRank Capstone](https://img.shields.io/badge/FlyRank-Backend%20Capstone-emerald)](https://github.com/flyrank)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Tests Passing](https://img.shields.io/badge/Tests-6%2F6%20Passing-brightgreen)](#automated-tests)
[![Evaluation Passed](https://img.shields.io/badge/Evaluation-16%2F16%20Checks%20Passed-brightgreen)](#evaluation-results)

> **What it does and for whom**: An enterprise-grade backend publishing pipeline that turns raw blog posts into multi-platform social campaigns (Instagram, X, LinkedIn). It generates platform-correct image variants with safe zones, composes tailored captions from reusable prompt fragments, and publishes through an adapter layer engineered for production reliability: deterministic idempotency keys, 429 rate-limit backoff, durable crash-resilient scheduling, and timing-safe HMAC-SHA256 delivery webhook verification.

---

## 🎯 Headline Quality & Reliability Metrics

| Metric | Score | Target | Status |
|---|---|---|---|
| **Acceptance Probes (1 to 6)** | **6 / 6 Passed** | 100% | ✅ PASSED |
| **Idempotency Replay Safety** | **100% (0 Duplicates)** | 100% | ✅ PASSED |
| **429 Backoff & Recovery** | **100% Verified** | 100% | ✅ PASSED |
| **Forged Webhook Rejection** | **HTTP 400 (Timing-safe)** | 100% | ✅ PASSED |
| **Token Security at Rest** | **AES-256-GCM (Random IV)** | 100% | ✅ PASSED |
| **Evaluation Benchmark** | **16 / 16 Checks Passed** | 100% | ✅ PASSED |

---

## 📌 Which brief this implements — and where the fake platform came from

This project targets the **original "Multi-Platform Social Campaign Publisher" brief**. That brief instructed students to build against a *provided* fake-platform server at `starters/challenge-5-social/`. **That starter was never shipped and does not exist.** The course's follow-up notice confirmed the original brief remains valid for grading, provided that one missing piece is replaced by the student.

**Route taken: write the fake platform server from scratch, in-repo.**

Implementation: [`src/fake-platform/server.ts`](src/fake-platform/server.ts) — ~200 lines of Express, mounted at `/api/fake-platform`. It supplies everything the missing starter was meant to supply:

| Required capability | Endpoint |
|---|---|
| OAuth token endpoint | `POST /api/fake-platform/oauth/token` |
| Publish endpoint honouring `Idempotency-Key` (dedupes, returns the original post on replay) | `POST /api/fake-platform/v1/posts` |
| Fault-injection switch returning `429` with `Retry-After` | `POST /api/fake-platform/simulate/enable-429` (`/disable-429` to clear) |
| HMAC-SHA256-signed delivery callback to the app's webhook | dispatched post-publish → `POST /webhook/social-delivery`, header `X-Hub-Signature-256` |
| Observability for demos/tests (unique posts, duplicates trapped, 429 hits) | `GET /api/fake-platform/stats` |

Why this route rather than Mockoon / WireMock / Prism, or a real platform:

- **Self-contained and stranger-reproducible.** `npm install && npm run seed && npm run start` boots the app *and* its mock platform in a single process — no second service, no OpenAPI spec to load, no account signup, no credit card.
- **The signature contract is enforced on both ends by one module.** [`src/security/webhookSignature.ts`](src/security/webhookSignature.ts) signs the mock's outbound callback and verifies the app's inbound webhook, so a forged `X-Hub-Signature-256` is rejected `400` through `crypto.timingSafeEqual`. An off-the-shelf mock would have needed a separate signing script to achieve the same.
- **Sandbox-first is preserved.** No real social account is touched anywhere in the core path. Publishing to a live platform (Telegram / Discord / Mastodon) remains an opt-in stretch, exactly as the brief specifies.

---

## 🏗️ System Architecture

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                        FLYRANK SOCIAL CAMPAIGN PUBLISHER                               │
├────────────────────────────────────────────────────────────────────────────────────────┤
│                                                                                        │
│   ┌─────────────────────┐   Prompt Fragments    ┌───────────────────────────────────┐  │
│   │ Blog Post Content   │ ────────────────────> │ Composable Caption Composer       │  │
│   │ (Title, Body, URL)  │                       │ (Brand Voice + Platform Rules)    │  │
│   └──────────┬──────────┘                       └─────────────────┬─────────────────┘  │
│              │                                                    │                    │
│              ▼                                                    ▼                    │
│   ┌─────────────────────┐                       ┌───────────────────────────────────┐  │
│   │ Image Variant Engine│                       │ Campaign State & Durable Store    │  │
│   │ (1080x1080 / 16:9)  │ ────────────────────> │ (SQLite / JSON Crash-Resilient DB)│  │
│   └─────────────────────┘                       └─────────────────┬─────────────────┘  │
│                                                                   │                    │
│                                              Queue / Schedule     ▼                    │
│                                                 ┌───────────────────────────────────┐  │
│                                                 │ Durable Background Worker         │  │
│                                                 │ (Polls due jobs, locks state)     │  │
│                                                 └─────────────────┬─────────────────┘  │
│                                                                   │                    │
│                                                                   ▼                    │
│   ┌───────────────────────────────────────────────────────────────────────────────┐    │
│   │                         SOCIAL PUBLISHER ADAPTER LAYER                        │    │
│   │  • Token Decryption at runtime (AES-256-GCM)                                  │    │
│   │  • Deterministic Idempotency-Key Header: sha256(campaignId + platform)       │    │
│   │  • Rate-Limit Interceptor: Handles 429 & Retry-After with Jitter Backoff      │    │
│   ├───────────────────────┬───────────────────────────────┬───────────────────────┤    │
│   │ FakeInstagramAdapter  │         FakeXAdapter          │  FakeLinkedInAdapter  │    │
│   └──────────┬────────────┴───────────────┬───────────────┴───────────┬───────────┘    │
│              │                            │                           │                │
│              └────────────────────────────┼───────────────────────────┘                │
│                                           │                                            │
│                                           ▼                                            │
│   ┌───────────────────────────────────────────────────────────────────────────────┐    │
│   │                           BUILT-IN FAKE PLATFORM SERVER                       │    │
│   │  • Simulates OAuth Token Endpoint (/oauth/token)                              │    │
│   │  • Enforces Idempotency Deduplication (/v1/posts)                             │    │
│   │  • Fault-Injection: Simulates 429 Too Many Requests                           │    │
│   │  • Dispatches HMAC-SHA256 Signed Delivery Callbacks                           │    │
│   └───────────────────────────────────────┬───────────────────────────────────────┘    │
│                                           │                                            │
│                                           │ Signed Webhook (X-Hub-Signature-256)       │
│                                           ▼                                            │
│   ┌───────────────────────────────────────────────────────────────────────────────┐    │
│   │                     SIGNATURE-VERIFIED WEBHOOK RECEIVER                       │    │
│   │  • Timing-safe HMAC verification (crypto.timingSafeEqual)                     │    │
│   │  • Forgeries rejected with HTTP 400                                           │    │
│   │  • Valid delivery flips status: queued -> publishing -> published             │    │
│   └───────────────────────────────────────────────────────────────────────────────┘    │
│                                                                                        │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## ⚡ Quick Start (Stranger-Reproducible Setup)

### 1. Prerequisites
- Node.js v18+ (tested on Node v22 / v24)
- npm v9+
- $0 cost — 100% free stack with zero external cloud dependencies

### 2. Clone & Install
```bash
git clone https://github.com/SercanOzkan55/flyrank-capstone-social-studio.git
cd flyrank-capstone-social-studio
npm install
```

### 3. Configure Environment
```bash
cp .env.example .env
```

### 4. Seed Blog Posts & Initial State
```bash
npm run seed
```

### 5. Start Application Server
```bash
npm run start
```
- **Interactive Studio UI**: `http://localhost:3000`
- **REST API Base**: `http://localhost:3000/api`
- **Fake Platform API**: `http://localhost:3000/api/fake-platform`
- **Webhook Ingestion**: `http://localhost:3000/webhook/social-delivery`

### 6. Run Tests & Evaluation
```bash
# Run Vitest Acceptance Test Suite (6/6 tests passed)
npm test

# Run End-to-End Evaluation Benchmark (16/16 checks passed)
npm run eval
```

---

## 📡 API Endpoints & Acceptance Probes (§12)

### Probe 1: Idempotent Campaign Publishing
```bash
# Hammer publish endpoint with identical Idempotency-Key 5 times
curl -X POST http://localhost:3000/api/simulate/hammer-publish \
  -H "Content-Type: application/json" \
  -d '{"campaignId": "cmp_sample_01", "repetitions": 5}'
```
*Result:* Exactly 1 post created on the platform; 4 attempts returned cached idempotent replays.

### Probe 2: 429 Rate Limit Backoff Simulation
```bash
# Enable 429 mode with 2 seconds Retry-After
curl -X POST http://localhost:3000/api/fake-platform/simulate/enable-429 \
  -H "Content-Type: application/json" \
  -d '{"retryAfterSeconds": 2}'
```
*Result:* Adapter intercepts 429, logs backoff wait, sleeps for required duration with jitter, and retries successfully.

### Probe 3: Durable Crash Recovery
```bash
# Schedule a post for immediate or future execution
curl -X POST http://localhost:3000/api/campaigns/cmp_sample_01/schedule \
  -H "Content-Type: application/json" \
  -d '{"scheduledFor": "2026-08-17T23:00:00.000Z"}'
```
*Result:* State is persisted to disk before execution; restarting the process mid-batch resumes without duplicate publishing.

### Probe 4: Forged vs Valid Webhook Verification
```bash
# A. Forged Webhook Attack (Returns HTTP 400 Bad Request)
curl -i -X POST http://localhost:3000/webhook/social-delivery \
  -H "Content-Type: application/json" \
  -H "X-Hub-Signature-256: sha256=invalid_forged_signature_00000000" \
  -d '{"eventId":"evt_attack_01","idempotencyKey":"test_key","status":"delivered"}'

# B. Valid Signed Webhook (Returns HTTP 200 and flips status to published)
curl -i -X POST http://localhost:3000/webhook/social-delivery \
  -H "Content-Type: application/json" \
  -H "X-Hub-Signature-256: <valid_hmac_sha256_signature>" \
  -d '{"eventId":"evt_valid_01","idempotencyKey":"test_key","status":"delivered"}'
```

### Probe 5: Multi-Platform Image Variant Generation
```bash
curl -X POST http://localhost:3000/api/campaigns \
  -H "Content-Type: application/json" \
  -d '{"blogPostId": "post-dist-sys-01"}'
```
*Result:* Emits Instagram (1080×1080 1:1), X (1600×900 16:9), and LinkedIn (1200×627 1.91:1) with safe-zone bounds.

### Probe 6: Token Security at Rest
```bash
curl http://localhost:3000/api/system/probes
```
*Result:* Verifies AES-256-GCM encryption with random 12-byte IV; no plaintext tokens logged or stored in database.

---

## ⚖️ Limitations & Trade-offs

1. **In-Process Single Worker**: The scheduler runs an in-process durable polling loop over the disk store. In a multi-instance Kubernetes deployment, job locks should be coordinated via Redis distributed locks (Redlock) or BullMQ.
2. **Synchronous Image Buffer Rendering**: Image variants are generated synchronously in memory via SVG rasterization. For massive video rendering or animated GIFs, processing should be offloaded to background worker queues (e.g. Celery / BullMQ).
3. **Mock Social Platform**: The core runs against the built-in fake platform simulator. Publishing to live Instagram/X accounts requires registering developer sandbox applications with explicit user consent.

---

## License

MIT License — Copyright (c) 2026 Sercan Özkan.
