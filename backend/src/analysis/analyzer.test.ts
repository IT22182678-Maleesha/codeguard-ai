import { describe, expect, it } from "vitest";
import { analyzeSource, calculateQualityScore } from "./analyzer.js";

describe("deterministic JavaScript and TypeScript analysis", () => {
  it("flags eval with a stable line number and provenance", async () => {
    const findings = await analyzeSource("unsafe.js", "javascript", "const value = 1;\neval('value');");
    const evalFinding = findings.find((finding) => finding.ruleId === "no-eval");
    expect(evalFinding).toMatchObject({ source: "eslint", severity: "HIGH", startLine: 2, cwe: "CWE-95" });
  });

  it("parses TypeScript without loading repository configuration", async () => {
    const findings = await analyzeSource("sample.ts", "typescript", "const value: number = 1;\nconsole.log(value);");
    expect(findings).toEqual([]);
  });

  it("calculates a transparent, bounded quality score", () => {
    const score = calculateQualityScore([], 10);
    expect(score).toEqual({ algorithmVersion: "severity-density-v1", security: 100, reliability: 100, maintainability: 100, performance: 100, overall: 100 });
  });
});
