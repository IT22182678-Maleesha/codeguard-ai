import OpenAI from "openai";
import { describe, expect, it, vi } from "vitest";
import { generateAIReview, redactSensitiveSource } from "./ai-review.js";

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

  it("sends redacted source with storage disabled and returns validated mocked output", async () => {
    const parse = vi.fn().mockResolvedValue({ output_parsed: {
      summary: "The example needs safer credential handling.",
      recommendations: ["Load credentials from a protected environment source."],
    } });
    const client = { responses: { parse } } as unknown as Pick<OpenAI, "responses">;
    const sourceCode = "const api_key = 'top-secret-provider-value-123';";

    await expect(generateAIReview({ language: "javascript", sourceCode, findings: [] }, client)).resolves.toEqual({
      summary: "The example needs safer credential handling.",
      recommendations: ["Load credentials from a protected environment source."],
    });
    expect(parse).toHaveBeenCalledOnce();
    const request = parse.mock.calls[0]![0];
    expect(request.store).toBe(false);
    expect(JSON.stringify(request.input)).not.toContain("top-secret-provider-value-123");
    expect(JSON.stringify(request.input)).toContain("[REDACTED]");
  });

  it("rejects malformed structured provider output", async () => {
    const client = { responses: { parse: vi.fn().mockResolvedValue({ output_parsed: { summary: "", recommendations: [] } }) } } as unknown as Pick<OpenAI, "responses">;
    await expect(generateAIReview({ language: "python", sourceCode: "pass", findings: [] }, client)).rejects.toThrow();
  });
});
