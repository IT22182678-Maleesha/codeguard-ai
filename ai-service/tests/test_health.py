from fastapi.testclient import TestClient
from app.analyzers.bandit import analyze_python

from app.main import app

client = TestClient(app)


def test_liveness() -> None:
    response = client.get("/health/live")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "codeguard-analysis"}


def test_readiness() -> None:
    response = client.get("/health/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ready", "mode": "static-analysis"}


def test_bandit_finding_preserves_line_number_and_rule() -> None:
    findings = analyze_python("sample.py", "import subprocess\nsubprocess.call('ls', shell=True)\n")
    finding = next(item for item in findings if item["ruleId"] == "B602")
    assert finding["startLine"] == 2
    assert finding["source"] == "bandit"
    assert finding["severity"] == "LOW"


def test_analysis_route_requires_internal_token_when_configured(monkeypatch) -> None:
    monkeypatch.setenv("INTERNAL_SERVICE_TOKEN", "a" * 32)
    response = client.post("/v1/analyze", json={"filePath": "sample.py", "language": "python", "sourceCode": "print(1)"})
    assert response.status_code == 401
    monkeypatch.delenv("INTERNAL_SERVICE_TOKEN")
