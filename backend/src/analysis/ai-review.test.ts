import { describe, expect, it } from "vitest";
import { redactSensitiveSource } from "./ai-review.js";

describe("AI review secret redaction", () => {
  it("redacts common keys, credential assignments, URL passwords, and private key blocks", () => {
    const source = [
      "const github = 'ghp_abcdefghijklmnopqrstuvwxyz1234567890';",
      "const api_key = 'top-secret-provider-value-123';",
      "const db = 'postgres://codeguard:long-database-password@db.local/codeguard';",
      "-----BEGIN PRIVATE KEY-----\nfake-private-material\n-----END PRIVATE KEY-----",
      "const safe = 'no secret here';",
    ].join("\n");
    const redacted = redactSensitiveSource(source);
    expect(redacted).not.toContain("ghp_abcdefghijklmnopqrstuvwxyz1234567890");
    expect(redacted).not.toContain("top-secret-provider-value-123");
    expect(redacted).not.toContain("long-database-password");
    expect(redacted).not.toContain("fake-private-material");
    expect(redacted).toContain("const safe = 'no secret here';");
  });
});
