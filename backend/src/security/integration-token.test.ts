import { describe, expect, it } from "vitest";
import { decryptIntegrationToken, encryptIntegrationToken, hasValidIntegrationTokenKey } from "./integration-token.js";
import { verifyGitHubWebhookSignature } from "../routes/github.js";

const testKey = Buffer.from("test-only-token-encryption-key-3").toString("base64");

describe("GitHub token encryption", () => {
  it("uses an authenticated encrypted value that round trips", () => {
    const encrypted = encryptIntegrationToken("gho_test_token_value", testKey);
    expect(encrypted).not.toContain("gho_test_token_value");
    expect(decryptIntegrationToken(encrypted, testKey)).toBe("gho_test_token_value");
  });

  it("rejects tampering and invalid key lengths", () => {
    const encrypted = encryptIntegrationToken("test-token", testKey);
    const [iv, tag, ciphertext] = encrypted.split(".");
    const changedTag = `${tag!.startsWith("A") ? "B" : "A"}${tag!.slice(1)}`;
    expect(() => decryptIntegrationToken(`${iv}.${changedTag}.${ciphertext}`, testKey)).toThrow();
    expect(hasValidIntegrationTokenKey(testKey)).toBe(true);
    expect(hasValidIntegrationTokenKey("not-a-valid-key")).toBe(false);
  });

  it("validates GitHub's documented HMAC SHA-256 delivery format", () => {
    const payload = Buffer.from("Hello, World!");
    const signature = "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17";
    expect(verifyGitHubWebhookSignature(payload, "It's a Secret to Everybody", signature)).toBe(true);
    expect(verifyGitHubWebhookSignature(payload, "wrong secret", signature)).toBe(false);
  });
});
