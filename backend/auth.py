"""Verify Supabase access tokens for protected PDFBot endpoints.

Supports Supabase projects using asymmetric JWT signing keys (ES256/RS256).
Legacy HS256 signing requires a different integration.
"""

import os
from dataclasses import dataclass
from functools import lru_cache
from urllib.parse import urlsplit
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import InvalidTokenError, PyJWKClient, PyJWKClientConnectionError

bearer_scheme = HTTPBearer(auto_error=False)
ALLOWED_ALGORITHMS = ["ES256", "RS256"]


@dataclass(frozen=True)
class AuthenticatedUser:
    id: UUID


def _supabase_issuer() -> str:
    """Read the project URL from server config, never from a request."""
    url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    parsed = urlsplit(url)
    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or parsed.username is not None
        or parsed.password is not None
        or parsed.path
        or parsed.query
        or parsed.fragment
    ):
        raise RuntimeError("SUPABASE_URL must be an HTTPS project base URL.")
    return f"{url}/auth/v1"


@lru_cache(maxsize=4)
def _jwks_client(issuer: str) -> PyJWKClient:
    """Reuse cached public keys rather than fetching them on every request."""
    return PyJWKClient(
        f"{issuer}/.well-known/jwks.json",
        cache_jwk_set=True,
        lifespan=300,
        timeout=5,
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> AuthenticatedUser:
    """Reject invalid tokens; return the authenticated user identity."""
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        issuer = _supabase_issuer()
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication is not configured.",
        ) from exc

    try:
        signing_key = _jwks_client(issuer).get_signing_key_from_jwt(
            credentials.credentials
        )
        claims = jwt.decode(
            credentials.credentials,
            key=signing_key.key,
            algorithms=ALLOWED_ALGORITHMS,
            audience="authenticated",
            issuer=issuer,
            options={"require": ["sub", "exp", "iat", "aud", "iss"]},
        )
        # A valid service/anonymous JWT does not represent a signed-in user.
        if claims.get("role") != "authenticated":
            raise InvalidTokenError("Not a signed-in user token.")
        user_id = UUID(claims["sub"])
    except PyJWKClientConnectionError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication provider temporarily unavailable.",
        ) from exc
    except (jwt.PyJWTError, ValueError, TypeError, KeyError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    return AuthenticatedUser(id=user_id)
