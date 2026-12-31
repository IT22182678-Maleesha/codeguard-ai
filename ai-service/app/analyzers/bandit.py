import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any


def _finding(file_path: str, item: dict[str, Any]) -> dict[str, Any]:
    severity = str(item.get("issue_severity", "LOW")).upper()
    if severity not in {"CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"}:
        severity = "LOW"
    start = max(1, int(item.get("line_number") or 1))
    line_range = item.get("line_range") or [start]
    end = max(start, int(line_range[-1]))
    cwe_id = (item.get("issue_cwe") or {}).get("id")
    rule_id = str(item.get("test_id") or "bandit")
    text = str(item.get("issue_text") or "Potential Python security issue detected.")
    return {
        "filePath": file_path,
        "language": "python",
        "title": f"{rule_id}: {text.splitlines()[0][:160]}",
        "category": "security",
        "severity": severity,
        "startLine": start,
        "endLine": end,
        "description": text[:2000],
        "explanation": "Bandit flagged this Python pattern using its platform-installed rules. Verify the finding against the surrounding code.",
        "suggestedFix": "Review the cited Bandit rule and replace the flagged pattern with a safer alternative.",
        "confidence": 0.9 if str(item.get("issue_confidence", "MEDIUM")).upper() == "HIGH" else 0.75,
        "source": "bandit",
        "cwe": f"CWE-{cwe_id}" if cwe_id else None,
        "ruleId": rule_id,
    }


def analyze_python(file_path: str, source_code: str) -> list[dict[str, Any]]:
    if len(source_code) > 100_000:
        raise ValueError("source is too large")
    with tempfile.TemporaryDirectory(prefix="codeguard-analysis-") as directory:
        source_path = Path(directory) / "submitted.py"
        source_path.write_text(source_code, encoding="utf-8")
        try:
            result = subprocess.run(
                [sys.executable, "-m", "bandit", "-q", "-f", "json", str(source_path)],
                capture_output=True,
                text=True,
                timeout=8,
                check=False,
                env={"PATH": "/usr/local/bin:/usr/bin:/bin", "PYTHONPATH": os.environ.get("PYTHONPATH", "")},
            )
        except subprocess.TimeoutExpired as exc:
            raise TimeoutError("Bandit exceeded the analysis time limit") from exc
        if result.returncode not in (0, 1):
            raise RuntimeError("Bandit failed to analyze source")
        try:
            output = json.loads(result.stdout)
        except json.JSONDecodeError as exc:
            raise RuntimeError("Bandit did not return valid JSON") from exc
    findings = [_finding(file_path, item) for item in output.get("results", [])[:1000]]
    return findings
