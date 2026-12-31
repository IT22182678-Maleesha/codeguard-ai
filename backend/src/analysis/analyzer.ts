import { ESLint, type Linter } from "eslint";
import tsParser from "@typescript-eslint/parser";
import { z } from "zod";
import { env } from "../config/env.js";

export const findingSchema = z.object({
  filePath: z.string().min(1).max(120),
  language: z.enum(["javascript", "typescript", "python"]),
  title: z.string().min(1).max(200),
  category: z.enum(["security", "reliability", "maintainability", "performance", "code_quality"]),
  severity: z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"]),
  startLine: z.number().int().positive(),
  endLine: z.number().int().positive(),
  description: z.string().min(1).max(2000),
  explanation: z.string().max(4000),
  suggestedFix: z.string().max(4000),
  confidence: z.number().min(0).max(1),
  source: z.string().min(1).max(40),
  cwe: z.string().max(20).nullable(),
  ruleId: z.string().min(1).max(100),
});
export type Finding = z.infer<typeof findingSchema>;

const remoteResponseSchema = z.object({ findings: z.array(findingSchema) });

function fromEslint(filePath: string, language: "javascript" | "typescript", message: Linter.LintMessage): Finding {
  const ruleId = message.ruleId ?? "parse-error";
  const security = ["no-eval", "no-implied-eval", "no-new-func"].includes(ruleId);
  const reliability = ruleId === "no-unreachable";
  const severity: Finding["severity"] = message.severity === 2 ? (security || reliability ? "HIGH" : "MEDIUM") : "LOW";
  const cwe = security ? "CWE-95" : null;
  return {
    filePath,
    language,
    title: ruleId === "parse-error" ? "Source syntax could not be parsed" : ruleId,
    category: security ? "security" : reliability ? "reliability" : "code_quality",
    severity,
    startLine: message.line ?? 1,
    endLine: message.endLine ?? message.line ?? 1,
    description: message.message,
    explanation: "This deterministic ESLint finding is based on a platform-controlled rule and should be reviewed in context.",
    suggestedFix: "Review the indicated line and replace the flagged pattern with a safer or clearer alternative.",
    confidence: message.ruleId ? 0.96 : 0.8,
    source: "eslint",
    cwe,
    ruleId,
  };
}

async function analyzeJavaScript(filePath: string, sourceCode: string, language: "javascript" | "typescript"): Promise<Finding[]> {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ["**/*"],
        languageOptions: { ecmaVersion: "latest", sourceType: "module", parserOptions: { ecmaFeatures: { jsx: true } } },
        rules: {
          "no-eval": "error",
          "no-implied-eval": "error",
          "no-new-func": "error",
          "no-unreachable": "error",
          "no-constant-condition": "warn",
          "no-unused-vars": "warn",
        },
      },
      { files: ["**/*.{ts,tsx}"], languageOptions: { parser: tsParser } },
    ],
  });
  const results = await eslint.lintText(sourceCode, { filePath });
  return results.flatMap((result) => result.messages.map((message) => fromEslint(filePath, language, message)));
}

async function analyzePython(filePath: string, sourceCode: string): Promise<Finding[]> {
  const response = await fetch(`${env.AI_SERVICE_URL}/v1/analyze`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-service-token": env.INTERNAL_SERVICE_TOKEN },
    body: JSON.stringify({ filePath, language: "python", sourceCode }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Analyzer service returned ${response.status}`);
  return remoteResponseSchema.parse(await response.json()).findings;
}

export async function analyzeSource(filePath: string, language: "javascript" | "typescript" | "python", sourceCode: string): Promise<Finding[]> {
  if (language === "python") return analyzePython(filePath, sourceCode);
  return analyzeJavaScript(filePath, sourceCode, language);
}

const weights: Record<Finding["severity"], number> = { CRITICAL: 12, HIGH: 8, MEDIUM: 4, LOW: 1, INFO: 0 };

function categoryScore(findings: Finding[], lines: number, category: Finding["category"]): number {
  const penalty = findings.filter((finding) => finding.category === category).reduce((sum, finding) => sum + weights[finding.severity], 0);
  return Math.max(0, Math.round(100 - (penalty * 100) / Math.max(lines, 1)));
}

export function calculateQualityScore(findings: Finding[], lines: number) {
  const security = categoryScore(findings, lines, "security");
  const reliability = categoryScore(findings, lines, "reliability");
  const maintainability = categoryScore(findings, lines, "maintainability") + categoryScore(findings, lines, "code_quality");
  const performance = categoryScore(findings, lines, "performance");
  const maintainabilityScore = Math.round(maintainability / 2);
  return {
    algorithmVersion: "severity-density-v1",
    security,
    reliability,
    maintainability: maintainabilityScore,
    performance,
    overall: Math.round(security * 0.35 + reliability * 0.3 + maintainabilityScore * 0.25 + performance * 0.1),
  };
}
