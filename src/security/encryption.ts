import crypto from 'crypto';
import { EncryptedToken } from '../types/models';

/**
 * AES-256-GCM Token Encryption Module
 * - Uses a 256-bit key from environment or deterministic master key.
 * - Always generates a fresh 12-byte random IV for every encryption call.
 * - Authenticates ciphertext with a 16-byte GCM auth tag.
 * - Meets FlyRank security requirement: Random IV, no plaintext in logs or DB.
 */

const DEFAULT_SECRET = 'flyrank_capstone_social_studio_master_key_32_bytes_safe!!';

function getMasterKey(): Buffer {
  const secret = process.env.ENCRYPTION_MASTER_KEY || DEFAULT_SECRET;
  return crypto.createHash('sha256').update(secret).digest();
}

/**
 * Encrypts an OAuth token or sensitive credential using AES-256-GCM with a random IV.
 */
export function encryptToken(plainTextToken: string): EncryptedToken {
  if (!plainTextToken) {
    throw new Error('Cannot encrypt empty token');
  }

  const key = getMasterKey();
  // 12 bytes IV is standard and optimal for AES-GCM
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  let ciphertext = cipher.update(plainTextToken, 'utf8', 'hex');
  ciphertext += cipher.final('hex');

  const tag = cipher.getAuthTag();

  return {
    iv: iv.toString('hex'),
    ciphertext,
    tag: tag.toString('hex'),
  };
}

/**
 * Decrypts an EncryptedToken and verifies the GCM authentication tag.
 */
export function decryptToken(encrypted: EncryptedToken): string {
  if (!encrypted || !encrypted.iv || !encrypted.ciphertext || !encrypted.tag) {
    throw new Error('Invalid encrypted token payload');
  }

  const key = getMasterKey();
  const iv = Buffer.from(encrypted.iv, 'hex');
  const tag = Buffer.from(encrypted.tag, 'hex');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);

  let decrypted = decipher.update(encrypted.ciphertext, 'hex', 'utf8');
  decrypted += decipher.final('utf8');

  return decrypted;
}

/**
 * Masks a token for safe display in UI/logs (e.g. "tok_••••••1234")
 */
export function maskToken(token: string): string {
  if (!token || token.length < 8) return '••••';
  return `${token.slice(0, 4)}••••${token.slice(-4)}`;
}
