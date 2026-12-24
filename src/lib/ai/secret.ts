import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

// Keys of the users are stored encrypted (AES-256-GCM). The encryption key exists only on the server:
// it is derived from AI_KEYS_SECRET or, to have one variable less, from the Cloudflare token.
// When that variable changes, the users connect their AI again.

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;

function encryptionKey(): Buffer | null {
  const secret = process.env.AI_KEYS_SECRET || process.env.CLOUDFLARE_AI_TOKEN;
  return secret ? Buffer.from(hkdfSync("sha256", secret, "", "pomona user ai keys v1", 32)) : null;
}

export const canKeepKeys = () => encryptionKey() !== null;

/** The user's id is sealed in, so a row copied to another user cannot be opened. */
export function encryptKey(plain: string, userId: string): string {
  const key = encryptionKey();
  if (!key) throw new Error("No secret to encrypt with");
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv).setAAD(Buffer.from(userId));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

/** null = encrypted with another secret, or damaged. */
export function decryptKey(encrypted: string, userId: string): string | null {
  const key = encryptionKey();
  if (!key) return null;
  try {
    const raw = Buffer.from(encrypted, "base64");
    const decipher = createDecipheriv(ALGORITHM, key, raw.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES })
      .setAAD(Buffer.from(userId))
      .setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    return Buffer.concat([decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
