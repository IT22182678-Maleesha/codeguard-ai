import { describe, expect, it } from "vitest";
import { decryptIntegrationToken, encryptIntegrationToken, hasValidIntegrationTokenKey } from "./integration-token.js";

const testKey = Buffer.from("test-only-token-encryption-key-3").toString("base64");

describe("GitHub token encryption", () => {
  it("uses an authenticated encrypted value that round trips", () => {
    const encrypted = encryptIntegrationToken("gho_test_token_value", testKey);
    expect(encrypted).not.toContain("gho_test_token_value");
    expect(decryptIntegrationToken(encrypted, testKey)).toBe("gho_test_token_value");
  });

  it("rejects tampering and invalid key lengths", () => {
    const encrypted = encryptIntegrationToken("test-token", testKey);
    expect(() => decryptIntegrationToken(`${encrypted.slice(0, -1)}x`, testKey)).toThrow();
    expect(hasValidIntegrationTokenKey(testKey)).toBe(true);
    expect(hasValidIntegrationTokenKey("not-a-valid-key")).toBe(false);
  });
});
