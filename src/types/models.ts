export type PlatformId = 'instagram' | 'x' | 'linkedin';

export type PostStatus = 'draft' | 'queued' | 'publishing' | 'published' | 'failed';

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  url: string;
  coverImage: string;
  tags: string[];
  publishedAt: string;
}

export interface ImageVariantSpec {
  platform: PlatformId;
  width: number;
  height: number;
  aspectRatio: string;
  safeZoneRatio: number; // e.g. 0.8 means 80% central area
  format: 'png' | 'jpeg' | 'webp';
}

export interface ImageVariantResult {
  platform: PlatformId;
  width: number;
  height: number;
  aspectRatio: string;
  filename: string;
  dataUrl: string;
  bufferSizeBytes: number;
  safeZone: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export interface PlatformCaption {
  platform: PlatformId;
  caption: string;
  characterCount: number;
  hashtags: string[];
  promptFragmentsUsed: {
    brandVoice: string;
    platformRules: string;
    contentSummary: string;
  };
}

export interface EncryptedToken {
  iv: string; // 12-byte hex (random IV)
  ciphertext: string; // hex
  tag: string; // 16-byte hex auth tag
}

export interface SocialPostEntry {
  id: string;
  campaignId: string;
  platform: PlatformId;
  caption: string;
  imageVariant: ImageVariantResult;
  status: PostStatus;
  idempotencyKey: string;
  platformPostId?: string;
  encryptedToken: EncryptedToken;
  attempts: number;
  scheduledFor?: string;
  publishedAt?: string;
  deliveredAt?: string;
  lastError?: string;
  deliveryMetrics?: {
    impressions?: number;
    likes?: number;
    retweets?: number;
  };
}

export interface Campaign {
  id: string;
  blogPostId: string;
  title: string;
  blogPostUrl: string;
  createdAt: string;
  scheduledFor?: string;
  status: 'draft' | 'scheduled' | 'partially_published' | 'published' | 'failed';
  posts: SocialPostEntry[];
}

export interface WebhookDeliveryPayload {
  eventId: string;
  platform: PlatformId;
  platformPostId: string;
  idempotencyKey: string;
  status: 'delivered' | 'failed';
  deliveredAt: string;
  error?: string;
  metrics?: {
    reach: number;
    engagement: number;
  };
}
