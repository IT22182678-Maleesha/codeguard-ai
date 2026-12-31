import hmac
import os
from typing import Annotated, Literal

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.analyzers.bandit import analyze_python

app = FastAPI(title="CodeGuard AI Analysis Service", version="0.1.0")


class AnalysisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    filePath: str = Field(min_length=1, max_length=120, pattern=r"^[A-Za-z0-9_.-]+$")
    language: Literal["python"]
    sourceCode: str = Field(max_length=100_000)


class Finding(BaseModel):
    filePath: str
    language: Literal["python"]
    title: str
    category: Literal["security"]
    severity: Literal["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"]
    startLine: int
    endLine: int
    description: str
    explanation: str
    suggestedFix: str
    confidence: float
    source: Literal["bandit"]
    cwe: str | None
    ruleId: str


class AnalysisResponse(BaseModel):
    findings: list[Finding]


@app.get("/health/live", tags=["health"])
def live() -> dict[str, str]:
    return {"status": "ok", "service": "codeguard-analysis"}


@app.get("/health/ready", tags=["health"])
def ready() -> dict[str, str]:
    return {"status": "ready", "mode": "static-analysis"}


@app.post("/v1/analyze", response_model=AnalysisResponse, tags=["analysis"])
def analyze(
    payload: AnalysisRequest,
    internal_token: Annotated[str | None, Header(alias="x-internal-service-token")] = None,
) -> AnalysisResponse:
    expected = os.getenv("INTERNAL_SERVICE_TOKEN", "")
    if os.getenv("NODE_ENV") == "production" and not expected:
        raise HTTPException(status_code=503, detail="Internal analysis is not configured")
    if expected and (internal_token is None or not hmac.compare_digest(internal_token, expected)):
        raise HTTPException(status_code=401, detail="Unauthorized")
    try:
        return AnalysisResponse(findings=analyze_python(payload.filePath, payload.sourceCode))
    except TimeoutError:
        raise HTTPException(status_code=504, detail="Static analysis timed out") from None
    except ValueError:
        raise HTTPException(status_code=422, detail="Analyzer output could not be validated") from None
    except RuntimeError:
        raise HTTPException(status_code=503, detail="Static analyzer is unavailable") from None
