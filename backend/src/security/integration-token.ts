import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "../config/env.js";

function encryptionKey(encodedKey: string): Buffer {
  const key = Buffer.from(encodedKey, "base64");
  if (key.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes");
  return key;
}

export function hasValidIntegrationTokenKey(encodedKey = env.TOKEN_ENCRYPTION_KEY): boolean {
  try { encryptionKey(encodedKey); return true; } catch { return false; }
}

export function encryptIntegrationToken(token: string, encodedKey = env.TOKEN_ENCRYPTION_KEY): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(encodedKey), iv);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString("base64url")).join(".");
}

export function decryptIntegrationToken(value: string, encodedKey = env.TOKEN_ENCRYPTION_KEY): string {
  const [ivText, tagText, ciphertextText, extra] = value.split(".");
  if (!ivText || !tagText || !ciphertextText || extra) throw new Error("Invalid encrypted integration token");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(encodedKey), Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertextText, "base64url")), decipher.final()]).toString("utf8");
}
