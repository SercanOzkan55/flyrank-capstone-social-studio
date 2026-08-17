import { PlatformId, EncryptedToken } from '../types/models';
import { decryptToken } from '../security/encryption';

export interface PublishParams {
  postId: string;
  campaignId: string;
  platform: PlatformId;
  caption: string;
  mediaUrl?: string;
  encryptedToken: EncryptedToken;
  idempotencyKey: string;
  apiBaseUrl?: string;
}

export interface PublishResult {
  success: boolean;
  platformPostId?: string;
  status: 'published' | 'failed' | 'rate_limited';
  idempotencyKey: string;
  isDuplicate: boolean;
  attempts: number;
  error?: string;
  publishedAt?: string;
}

/**
 * Universal Interface for all Social Publishing Adapters
 * The core application depends strictly on this interface, never a vendor SDK.
 */
export interface SocialPublisher {
  readonly platform: PlatformId;
  publish(params: PublishParams): Promise<PublishResult>;
}

/**
 * Base Abstract Adapter handling Token Decryption, Idempotency, and 429 Retry-After Backoff.
 */
export abstract class BaseSocialPublisher implements SocialPublisher {
  abstract readonly platform: PlatformId;
  protected maxRetries = 3;

  async publish(params: PublishParams): Promise<PublishResult> {
    const baseUrl = params.apiBaseUrl || process.env.FAKE_PLATFORM_URL || 'http://localhost:3000/api/fake-platform';
    const targetEndpoint = `${baseUrl}/v1/posts`;

    // 1. Decrypt token at runtime (never logged or stored in plaintext)
    let token: string;
    try {
      token = decryptToken(params.encryptedToken);
    } catch (err: any) {
      return {
        success: false,
        status: 'failed',
        idempotencyKey: params.idempotencyKey,
        isDuplicate: false,
        attempts: 1,
        error: `Token decryption failed: ${err.message}`,
      };
    }

    let attempts = 0;
    let lastError = '';

    while (attempts < this.maxRetries) {
      attempts++;

      try {
        const response = await fetch(targetEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
            'Idempotency-Key': params.idempotencyKey,
            'X-Platform': this.platform,
          },
          body: JSON.stringify({
            postId: params.postId,
            platform: this.platform,
            caption: params.caption,
            mediaUrl: params.mediaUrl,
            idempotencyKey: params.idempotencyKey,
          }),
        });

        // 2. Handle Rate Limit (HTTP 429) & Honor Retry-After Header
        if (response.status === 429) {
          const retryAfterHeader = response.headers.get('Retry-After');
          let waitSeconds = 2; // default fallback

          if (retryAfterHeader) {
            const parsedSeconds = parseInt(retryAfterHeader, 10);
            if (!isNaN(parsedSeconds)) {
              waitSeconds = parsedSeconds;
            } else {
              // HTTP-date format fallback
              const retryDate = new Date(retryAfterHeader).getTime();
              const now = Date.now();
              if (!isNaN(retryDate) && retryDate > now) {
                waitSeconds = Math.ceil((retryDate - now) / 1000);
              }
            }
          }

          // Add jitter to avoid thundering herd (brief §14)
          const jitterMs = Math.floor(Math.random() * 200);
          const totalWaitMs = (waitSeconds * 1000) + jitterMs;

          console.warn(`[Adapter:${this.platform}] Rate limited (429). Retry-After=${waitSeconds}s. Waiting ${totalWaitMs}ms before attempt ${attempts + 1}...`);
          
          await new Promise((resolve) => setTimeout(resolve, totalWaitMs));
          continue; // Retry loop
        }

        const data: any = await response.json();

        if (response.ok) {
          return {
            success: true,
            platformPostId: data.id,
            status: 'published',
            idempotencyKey: params.idempotencyKey,
            isDuplicate: data.isDuplicate || false,
            attempts,
            publishedAt: data.publishedAt || new Date().toISOString(),
          };
        } else {
          lastError = data.message || `HTTP ${response.status}`;
        }
      } catch (err: any) {
        lastError = err.message || 'Network failure';
        await new Promise((resolve) => setTimeout(resolve, 500 * attempts));
      }
    }

    return {
      success: false,
      status: 'failed',
      idempotencyKey: params.idempotencyKey,
      isDuplicate: false,
      attempts,
      error: lastError || 'Max retries exhausted under rate limit',
    };
  }
}

/**
 * Platform Specific Concrete Adapters
 */
export class FakeInstagramPublisher extends BaseSocialPublisher {
  readonly platform: PlatformId = 'instagram';
}

export class FakeXPublisher extends BaseSocialPublisher {
  readonly platform: PlatformId = 'x';
}

export class FakeLinkedInPublisher extends BaseSocialPublisher {
  readonly platform: PlatformId = 'linkedin';
}

/**
 * Adapter Registry Factory
 */
export const ADAPTER_REGISTRY: Record<PlatformId, SocialPublisher> = {
  instagram: new FakeInstagramPublisher(),
  x: new FakeXPublisher(),
  linkedin: new FakeLinkedInPublisher(),
};

export function getPublisher(platform: PlatformId): SocialPublisher {
  const publisher = ADAPTER_REGISTRY[platform];
  if (!publisher) {
    throw new Error(`Unsupported publishing platform: ${platform}`);
  }
  return publisher;
}
