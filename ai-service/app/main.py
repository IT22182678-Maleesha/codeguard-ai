from fastapi import FastAPI

app = FastAPI(title="CodeGuard AI Analysis Service", version="0.1.0")


@app.get("/health/live", tags=["health"])
def live() -> dict[str, str]:
    return {"status": "ok", "service": "codeguard-analysis"}


@app.get("/health/ready", tags=["health"])
def ready() -> dict[str, str]:
    return {"status": "ready", "mode": "static-analysis"}
