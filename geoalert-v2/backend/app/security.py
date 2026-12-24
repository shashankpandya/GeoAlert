"""API key check for routes that change data or expose internal state."""
import secrets

from fastapi import Header, HTTPException

from app.config import settings

DEFAULT_KEY = "changeme-in-production"


def require_api_key(x_api_key: str = Header(default="", alias="X-API-Key")) -> None:
    # A production server still using the published default key accepts no key at all.
    if settings.ENVIRONMENT == "production" and settings.API_KEY == DEFAULT_KEY:
        raise HTTPException(status_code=503, detail="API_KEY is not configured")
    if not secrets.compare_digest(x_api_key.encode(), settings.API_KEY.encode()):
        raise HTTPException(status_code=401, detail="Invalid API key")
