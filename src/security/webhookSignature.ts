import crypto from 'crypto';

const DEFAULT_WEBHOOK_SECRET = 'flyrank_capstone_webhook_secret_99887766';

export function getWebhookSecret(): string {
  return process.env.WEBHOOK_SECRET || DEFAULT_WEBHOOK_SECRET;
}

/**
 * Computes HMAC-SHA256 signature for a raw payload string.
 * Output format: "sha256=<hex_digest>"
 */
export function signWebhookPayload(payload: string | object, secret?: string): string {
  const sec = secret || getWebhookSecret();
  const rawString = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const hmac = crypto.createHmac('sha256', sec);
  hmac.update(rawString);
  const digest = hmac.digest('hex');
  return `sha256=${digest}`;
}

/**
 * Timing-safe signature verification for inbound delivery webhooks.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined | null,
  secret?: string
): boolean {
  if (!signatureHeader || !rawBody) {
    return false;
  }

  const expectedSignature = signWebhookPayload(rawBody, secret);

  const cleanHeader = signatureHeader.trim();
  const cleanExpected = expectedSignature.trim();

  if (cleanHeader.length !== cleanExpected.length) {
    return false;
  }

  try {
    const headerBuffer = Buffer.from(cleanHeader, 'utf8');
    const expectedBuffer = Buffer.from(cleanExpected, 'utf8');
    return crypto.timingSafeEqual(headerBuffer, expectedBuffer);
  } catch {
    return false;
  }
}
