"""Offline authentication tests: no live Supabase, database, or Gemini needed."""

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

import auth

ISSUER = "https://demo-project.supabase.co/auth/v1"
USER_ID = "7ad4ff74-8da6-44b5-9971-51e7c2b87651"
PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())

app = FastAPI()


@app.get("/auth/me")
def me(user: auth.AuthenticatedUser = Depends(auth.get_current_user)):
    return {"user_id": str(user.id)}


client = TestClient(app)


@pytest.fixture(autouse=True)
def configure(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://demo-project.supabase.co")
    monkeypatch.setattr(
        auth,
        "_jwks_client",
        lambda issuer: SimpleNamespace(
            get_signing_key_from_jwt=lambda _: SimpleNamespace(
                key=PRIVATE_KEY.public_key()
            )
        ),
    )


def token(**changes):
    now = datetime.now(timezone.utc)
    claims = {
        "sub": USER_ID,
        "aud": "authenticated",
        "iss": ISSUER,
        "role": "authenticated",
        "iat": now,
        "exp": now + timedelta(minutes=10),
    }
    claims.update(changes)
    return jwt.encode(claims, PRIVATE_KEY, algorithm="ES256", headers={"kid": "test"})


def get(token_value):
    return client.get(
        "/auth/me", headers={"Authorization": f"Bearer {token_value}"}
    )


def test_missing_token_is_401():
    assert client.get("/auth/me").status_code == 401


def test_valid_token_returns_verified_user_id():
    response = get(token())
    assert response.status_code == 200
    assert response.json() == {"user_id": USER_ID}


def test_expired_token_rejected():
    expired = datetime.now(timezone.utc) - timedelta(seconds=20)
    assert get(token(exp=expired)).status_code == 401


def test_wrong_audience_rejected():
    assert get(token(aud="other")).status_code == 401


def test_wrong_issuer_rejected():
    assert get(token(iss="https://other.supabase.co/auth/v1")).status_code == 401


def test_service_role_rejected():
    assert get(token(role="service_role")).status_code == 401


def test_tampered_signature_rejected():
    other_key = ec.generate_private_key(ec.SECP256R1())
    now = datetime.now(timezone.utc)
    bad = jwt.encode(
        {
            "sub": USER_ID,
            "aud": "authenticated",
            "iss": ISSUER,
            "role": "authenticated",
            "iat": now,
            "exp": now + timedelta(minutes=10),
        },
        other_key,
        algorithm="ES256",
        headers={"kid": "test"},
    )
    assert get(bad).status_code == 401


def test_unconfigured_backend_is_503(monkeypatch):
    monkeypatch.delenv("SUPABASE_URL")
    assert get(token()).status_code == 503
