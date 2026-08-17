import { PlatformId, PlatformCaption, BlogPost } from '../types/models';

/**
 * Reusable Prompt & Style Fragments (mirrors FlyRank config/social-prompts.config.ts)
 */
export const PROMPT_FRAGMENTS = {
  brandVoice: {
    name: 'Engineering Authoritative',
    text: 'Authoritative, clear, pragmatic, metrics-driven software engineering tone. No marketing fluff; focus on resilience, latency, and correctness.',
  },
  platformRules: {
    x: {
      name: 'X (Twitter) Short-Form Rules',
      text: 'Must be <= 280 characters. High-impact opening hook, one core metric or insight, 2 relevant hashtags, and article link.',
    },
    instagram: {
      name: 'Instagram Visual Storytelling Rules',
      text: 'Engaging narrative style, visual formatting with clean line breaks, bullet points, 5-8 relevant hashtags, and a "Link in bio / swipe up" call to action.',
    },
    linkedin: {
      name: 'LinkedIn Executive Thought-Leadership Rules',
      text: 'Professional context, 3 clear takeaway bullets, architectural tradeoff highlight, and an open question to prompt senior engineer discussion.',
    },
  },
};

/**
 * Deterministic, composable caption composer for each social platform.
 */
export function composePlatformCaption(post: BlogPost, platform: PlatformId): PlatformCaption {
  const brandVoice = PROMPT_FRAGMENTS.brandVoice.text;
  const platformRules = PROMPT_FRAGMENTS.platformRules[platform].text;
  const contentSummary = post.excerpt || post.body.slice(0, 150);

  let caption = '';
  let hashtags: string[] = [];

  if (platform === 'x') {
    hashtags = ['#SoftwareEngineering', '#Backend', `#${post.tags[0] || 'Dev'}`];
    const hook = post.title.length > 70 ? `${post.title.slice(0, 67)}...` : post.title;
    const bodyPunch = `Reliability in practice: zero duplicate jobs & deterministic safety.`;
    const tagString = hashtags.slice(0, 2).join(' ');
    
    caption = `⚡ ${hook}\n\n${bodyPunch}\n\nRead more: ${post.url}\n${tagString}`;

    // Hard boundary enforcement: <= 280 chars
    if (caption.length > 280) {
      caption = `⚡ ${hook}\n\nRead more: ${post.url}\n${tagString}`;
    }
  } else if (platform === 'instagram') {
    hashtags = [
      '#softwareengineering',
      '#backenddeveloper',
      '#systemdesign',
      '#distributedsystems',
      '#codinglife',
      '#flyrank',
      `#${(post.tags[0] || 'tech').toLowerCase()}`,
    ];

    caption = [
      `🚀 ${post.title.toUpperCase()}`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `${contentSummary}`,
      ``,
      `💡 Key Engineering Principles:`,
      `• Idempotent execution (retry never creates duplicates)`,
      `• Durable state tracking across worker restarts`,
      `• Signature-verified delivery webhooks`,
      ``,
      `🔗 Full engineering deep-dive link in bio!`,
      ``,
      hashtags.join(' '),
    ].join('\n');
  } else if (platform === 'linkedin') {
    hashtags = ['#SoftwareEngineering', '#SystemDesign', '#BackendDevelopment', '#CloudArchitecture'];

    caption = [
      `How do you design a publishing pipeline that survives real-world failure modes?`,
      ``,
      `In our latest technical write-up, "${post.title}", we break down how to transition from fragile API wrappers to resilient distributed systems.`,
      ``,
      `📌 Key Architectural Takeaways:`,
      `1. Idempotency at the boundary: Ensuring duplicate incoming payloads resolve to a single idempotent operation.`,
      `2. Rate-limit backoff: Honoring 429 Retry-After headers with exponential jitter rather than aggressive retry hammering.`,
      `3. Cryptographic trust: Verifying HMAC-SHA256 signatures before transitioning post states to published.`,
      ``,
      `Read the full analysis here: ${post.url}`,
      ``,
      `What is your team's strategy for handling third-party webhook verification? Let's discuss in the comments below.`,
      ``,
      hashtags.join(' '),
    ].join('\n');
  }

  return {
    platform,
    caption,
    characterCount: caption.length,
    hashtags,
    promptFragmentsUsed: {
      brandVoice,
      platformRules,
      contentSummary,
    },
  };
}

/**
 * Composes captions for all 3 supported platforms for a given blog post.
 */
export function composeAllCaptions(post: BlogPost): Record<PlatformId, PlatformCaption> {
  return {
    instagram: composePlatformCaption(post, 'instagram'),
    x: composePlatformCaption(post, 'x'),
    linkedin: composePlatformCaption(post, 'linkedin'),
  };
}
