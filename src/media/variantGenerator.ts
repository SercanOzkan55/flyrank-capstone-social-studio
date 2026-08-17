import { PlatformId, ImageVariantSpec, ImageVariantResult } from '../types/models';

export const PLATFORM_SPECS: Record<PlatformId, ImageVariantSpec> = {
  instagram: {
    platform: 'instagram',
    width: 1080,
    height: 1080,
    aspectRatio: '1:1',
    safeZoneRatio: 0.85,
    format: 'png',
  },
  x: {
    platform: 'x',
    width: 1600,
    height: 900,
    aspectRatio: '16:9',
    safeZoneRatio: 0.80,
    format: 'png',
  },
  linkedin: {
    platform: 'linkedin',
    width: 1200,
    height: 627,
    aspectRatio: '1.91:1',
    safeZoneRatio: 0.85,
    format: 'png',
  },
};

/**
 * Generates an SVG/PNG data representation for a social media variant.
 * Keeps text and critical elements strictly within the platform's calculated safe-zone.
 */
export function generatePlatformVariant(
  title: string,
  platform: PlatformId,
  category = 'ENGINEERING',
  author = 'FlyRank Social Studio'
): ImageVariantResult {
  const spec = PLATFORM_SPECS[platform] || PLATFORM_SPECS.x;
  const { width, height, aspectRatio, safeZoneRatio } = spec;

  // Compute safe-zone bounding box (centered)
  const safeWidth = Math.round(width * safeZoneRatio);
  const safeHeight = Math.round(height * safeZoneRatio);
  const safeX = Math.round((width - safeWidth) / 2);
  const safeY = Math.round((height - safeHeight) / 2);

  // Platform themed accents
  const theme = {
    instagram: { bg1: '#833ab4', bg2: '#fd1d1d', bg3: '#fcb045', badge: 'INSTAGRAM · 1:1 SQUARE' },
    x: { bg1: '#000000', bg2: '#1DA1F2', bg3: '#14171A', badge: 'X · 16:9 LANDSCAPE' },
    linkedin: { bg1: '#004182', bg2: '#0077B5', bg3: '#0A66C2', badge: 'LINKEDIN · 1.91:1 FEED' },
  }[platform];

  // Clean, escaped title text
  const cleanTitle = title.replace(/[<>&"']/g, '');
  const titleFontSize = platform === 'x' ? 48 : platform === 'instagram' ? 56 : 44;

  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${theme.bg1}"/>
      <stop offset="50%" stop-color="${theme.bg2}"/>
      <stop offset="100%" stop-color="${theme.bg3}"/>
    </linearGradient>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
    </pattern>
  </defs>

  <!-- Base Gradient & Grid -->
  <rect width="${width}" height="${height}" fill="url(#bg)" />
  <rect width="${width}" height="${height}" fill="url(#grid)" />

  <!-- Subtle overlay vignette -->
  <rect width="${width}" height="${height}" fill="black" opacity="0.35" />

  <!-- Safe Zone Visual Guide (border) -->
  <rect x="${safeX}" y="${safeY}" width="${safeWidth}" height="${safeHeight}" 
        fill="rgba(10, 15, 25, 0.65)" rx="24" stroke="rgba(255, 255, 255, 0.2)" stroke-width="2" />

  <!-- Safe-zone Content Container -->
  <g transform="translate(${safeX + 50}, ${safeY + 60})">
    <!-- Category Pill -->
    <rect x="0" y="0" width="160" height="34" rx="17" fill="rgba(255,255,255,0.2)" />
    <text x="80" y="22" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" 
          font-size="14" font-weight="700" fill="#ffffff" text-anchor="middle" letter-spacing="1.5">
      ${category.toUpperCase()}
    </text>

    <!-- Platform Spec Badge -->
    <text x="${safeWidth - 100}" y="22" font-family="monospace" 
          font-size="13" font-weight="600" fill="#a0aec0" text-anchor="end">
      ${theme.badge}
    </text>

    <!-- Title inside Safe Zone -->
    <foreignObject x="0" y="70" width="${safeWidth - 100}" height="${safeHeight - 160}">
      <div xmlns="http://www.w3.org/1999/xhtml" style="color: white; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: ${titleFontSize}px; font-weight: 800; line-height: 1.25; text-shadow: 0 4px 12px rgba(0,0,0,0.5);">
        ${cleanTitle}
      </div>
    </foreignObject>

    <!-- Brand / Author Footer within safe zone -->
    <text x="0" y="${safeHeight - 90}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" 
          font-size="18" font-weight="600" fill="#e2e8f0">
      ⚡ ${author} · ${width}×${height} (${aspectRatio})
    </text>
  </g>
</svg>`.trim();

  const svgBuffer = Buffer.from(svg, 'utf8');
  const base64Data = `data:image/svg+xml;base64,${svgBuffer.toString('base64')}`;

  return {
    platform,
    width,
    height,
    aspectRatio,
    filename: `variant_${platform}_${width}x${height}.svg`,
    dataUrl: base64Data,
    bufferSizeBytes: svgBuffer.length,
    safeZone: {
      x: safeX,
      y: safeY,
      width: safeWidth,
      height: safeHeight,
    },
  };
}

/**
 * Generates all platform variants for a given post title.
 */
export function generateAllVariants(title: string, category = 'BACKEND'): Record<PlatformId, ImageVariantResult> {
  return {
    instagram: generatePlatformVariant(title, 'instagram', category),
    x: generatePlatformVariant(title, 'x', category),
    linkedin: generatePlatformVariant(title, 'linkedin', category),
  };
}
