# PDFBot authentication: learning notes (Phase 1)

This branch adds a **small JWT verification foundation**, not complete user login.

## Why?

Before we can isolate documents by user, FastAPI must verify who sent a request. Supabase Auth can issue a JWT when someone signs in. FastAPI independently checks the signature and expected claims.

## New files

- `auth.py`: extracts a bearer token, downloads/caches the project's public signing keys (JWKS), validates the JWT, and returns a verified user ID.
- `test_auth.py`: tests valid tokens and rejection cases using a generated signing key. The tests need **no live Supabase account**.
- `main.py`: adds a protected **GET /auth/me** endpoint without changing existing PDFBot upload or chat routes.

## Terms

- **JWT**: a signed access token sent by the browser. Its payload is encoded, **not encrypted**.
- **Bearer token**: a credential in the `Authorization: Bearer <token>` HTTP header.
- **JWKS**: a published list of public verification keys. The private signing key stays with Supabase.
- **Issuer (`iss`)**: the trusted service that created the token. Expected: `<SUPABASE_URL>/auth/v1`.
- **Audience (`aud`)**: who the token is intended for. Expected: `authenticated`.
- **Subject (`sub`)**: the verified user ID, not an ID supplied by a browser form.
- **401**: no token / invalid or expired token.
- **503**: authentication configuration/provider unavailable.

## Run tests locally

```bash
cd backend
pip install -r requirements.txt
pip install pytest
python -m pytest -q test_auth.py
```

## Using /auth/me with Supabase (later)

1. Create/configure a Supabase project with **asymmetric JWT signing keys** (ES256 or RS256). Legacy HS256 projects are not supported by this verifier yet.
2. Set `SUPABASE_URL=https://YOUR-PROJECT.supabase.co` in the local, ignored `backend/.env` (and on your backend hosting platform when ready).
3. Log in with Supabase on the frontend (not implemented in this step), obtain the *user access token*, and call the backend with `Authorization: Bearer <access_token>`.
4. A valid user session returns `{ "user_id": "..." }`. Missing/invalid tokens return HTTP 401.

**Important:** Every existing `/documents`, `/documents/upload`, `/search`, and `/chat` endpoint remains unprotected. Do not make PDFBot public for untrusted users yet. Protecting those endpoints plus user-owned document IDs comes in the next implementation steps.

**Security blocker:** Revoke the previously committed Gemini API key; editing `.env.example` does not invalidate exposed credentials or remove Git history.
