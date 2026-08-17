# Demo Video Script — Multi-Platform Social Campaign Publisher
## Duration: 3–5 minutes | Tool: OBS Studio / Loom / Xbox Game Bar (Win + G)

---

### INTRO (0:00 – 0:30) — Show Dashboard at http://localhost:3000

**Say:**
"Hi. This is a live demonstration of my FlyRank Backend Capstone project: the Multi-Platform Social Campaign Publisher.
The system takes a single published blog post and turns it into a complete, resilient social campaign across Instagram, X, and LinkedIn.
More importantly, this project demonstrates real reliability engineering: deterministic idempotency keys, rate-limit backoff, durable crash-resilient scheduling, and timing-safe signed webhooks."

---

### PART 1 — Campaign Generation & Image Variants (0:30 – 1:15)

**Action:**
Select the first blog post ("Building Resilient Backend Services") and click **"✨ Generate Campaign Artifacts"**.

**Say:**
"First, I select a blog post and click Generate.
The system generates platform-correct image variants:
- Instagram: 1080 by 1080 square.
- X: 1600 by 900 landscape with safe-zone bounds.
- LinkedIn: 1200 by 627.

Notice the captions: they are not copy-pasted templates. They are composed dynamically from reusable prompt fragments — the X caption is under 280 characters, while the Instagram caption contains rich formatting, and LinkedIn contains structured engineering takeaways."

---

### PART 2 — Idempotency Hammer Demo (1:15 – 2:00)

**Action:**
Click the **"🔨 Hammer Idempotency (5x)"** button on the dashboard or run in terminal:
```bash
curl -X POST http://localhost:3000/api/simulate/hammer-publish \
  -H "Content-Type: application/json" \
  -d "{\"campaignId\": \"<current_campaign_id>\", \"repetitions\": 5}"
```

**Say:**
"Now let's test reliability under duplicate requests.
I hammer the publish endpoint 5 times in rapid succession with the same Idempotency-Key.
The result: exactly 1 post is created on the fake platform, and 4 requests return cached idempotent replays.
Zero duplicate posts, zero duplicate side-effects."

---

### PART 3 — Rate-Limit Backoff (429 & Retry-After) (2:00 – 2:45)

**Action:**
Click **"⏱️ Trigger 429 Rate Limit Test"** or run in terminal:
```bash
curl -X POST http://localhost:3000/api/fake-platform/simulate/enable-429 \
  -H "Content-Type: application/json" \
  -d "{\"retryAfterSeconds\": 2}"
```

**Say:**
"Here we inject a rate-limit fault. The fake platform responds with HTTP 429 and a Retry-After header.
Watch how the adapter layer behaves: rather than hammering the failing service, it calculates the wait duration, adds randomized jitter, sleeps gracefully, and retries once the window clears.
This is resilience by design."

---

### PART 4 — Webhook Cryptographic Verification (2:45 – 3:30)

**Action:**
Click **"🚫 Send Forged Webhook Attack"**, then click **"✅ Send Signed Delivery Webhook"**.

**Say:**
"Status is trust, and trust requires cryptographic verification.
When an attacker sends a forged webhook with a modified signature, the server rejects it with HTTP 400 Bad Request, and the post status remains untouched.
When a genuine delivery webhook arrives with a valid HMAC-SHA256 signature, the timing-safe validator confirms it, and the post status flips to published with delivery reach metrics."

---

### PART 5 — Eval Benchmark & Limitation Note (3:30 – 4:15)

**Action:**
In terminal, run:
```bash
npm run eval
```

**Say:**
"Running the automated evaluation benchmark: 16 out of 16 checks pass across all 6 acceptance probes.
To be honest about an architectural tradeoff:
Our current scheduler uses an in-process polling loop with disk persistence. In a multi-region cluster, we would coordinate job locks using a distributed Redis lock like Redlock.
The adapter interface and idempotency boundary remain identical."

---

### CLOSING (4:15 – 4:30)

**Say:**
"In summary: one post in, a multi-platform campaign out, built with zero external cost and production-grade reliability.
The README contains the architecture diagram, setup steps, and all probe proofs.
Thank you."
*(Show README on screen)*
