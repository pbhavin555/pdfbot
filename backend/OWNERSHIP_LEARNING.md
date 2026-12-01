# PDFBot Phase 1 — Document authorization (learn + implement)

**Scope:** This branch is stacked on `feature/supabase-react-login-20261127` (PR #2). It is **not** ready to deploy: it requires a manual PostgreSQL migration and tests. It does not modify live databases or hosting.

## Why this was necessary

The earlier PDFBot application stored text chunks by **filename**. Everyone used the same collection of documents. Without owner checks, two people uploading `resume.pdf` could overwrite/conflict, and knowing a filename could allow searching or deleting other people's document data.

- **Authentication:** a verified Supabase JWT tells FastAPI who the caller is (`user.id`).
- **Authorization:** FastAPI only accesses rows owned by that verified ID.
- **UUID:** a randomly generated ID for each uploaded document. The file name is only its display name.
- **Foreign key:** links a chunk to its document. Deleting the document cascades to its chunks.
- **404 for other users' documents:** we deliberately don't reveal whether another person's document exists.

## Schema changes

Run `backend/migrations/001_document_ownership.sql` on a **backed-up**, configured PDFBot PostgreSQL database *before starting the new server*. It creates:

```text
documents
  id (UUID PK)
  owner_id (UUID from verified Supabase user)
  filename (display name)
  storage_key (server-generated unique filename)
  mime_type
  uploaded_at

document_chunks
  existing columns unchanged
  document_id (nullable UUID FK -> documents.id)
```

**Legacy rows:** Existing chunks have `document_id = NULL`, so these queries never show them to anyone. They are intentionally **not auto-assigned** to the first user who logs in. Review/back them up and re-upload them under the rightful account as appropriate.

The database remains your existing PostgreSQL instance with pgvector. You do **not** have to move it to Supabase.

## API changes

| Endpoint | Owner enforcement |
| --- | --- |
| `GET /documents` | Lists only the authenticated user's documents |
| `POST /documents/upload` | Requires JWT; stores owner ID from verified token |
| `DELETE /documents/{document_id}` | Requires JWT + owner; deletes only that document |
| `POST /search?query=...&document_id=<UUID>` | Requires JWT; checks ownership before embedding |
| `POST /chat` | Requires JWT; JSON body now includes `document_id` instead of filename |
| `GET /auth/me` | Unchanged; useful for validating the JWT |

Routes without JWT should fail with HTTP 401. For a valid user requesting someone else's ID, return HTTP 404 without content. The root and health endpoints remain public.

## React changes

- The login panel shares the Supabase session with `App.jsx`.
- Upload and chat send `Authorization: Bearer <access_token>`.
- Upload response provides `document_id`, saved in React state; chat sends that ID.
- On sign-out or account switch, React clears its selected document and conversation and aborts in-flight upload/chat requests.

Remember: React restrictions improve UX, but **FastAPI ownership checks provide the real security**.

## How to test safely

1. **Merge PR #2 first** after updating/committing `frontend/package-lock.json` and running `npm run lint && npm run build`. Don't deploy PR #2 alone as secure: old document endpoints are open.
2. Back up your PDFBot PostgreSQL database. Confirm it has the `vector` extension and the existing `document_chunks` table.
3. Apply the SQL manually, using your own PostgreSQL connection, for example from inside `backend/`: `psql -d pdfbot -f migrations/001_document_ownership.sql`. Use the correct database/user/host for your installation; don't paste passwords into the terminal command or this document.
4. Check the result with `psql -d pdfbot -c "SELECT id, owner_id, filename FROM documents LIMIT 5;"`.
5. Use **a separate disposable test database named with 'test'**, with the base `document_chunks` schema, pgvector and the same migration, to run integration tests. Set `PDFBOT_TEST_DATABASE_URL` to this test database only; never use production or real user data.
6. `cd backend && pip install -r requirements.txt && pip install pytest`; then `python -m pytest -q test_auth.py test_document_authorization.py`. The ownership test uses mock Gemini functions, but a real **test PostgreSQL** instance. If the test database variable is absent, it skips.
7. Start FastAPI and React locally with matching Supabase configuration and log in.
8. Upload a test PDF, ask a question, sign out and sign in with a *different account*. That account should not list, chat with, search, or delete the first account's document, even if the document ID is known.

## Vector adapter note

The backend now calls `register_vector(connection)` and wraps embedding lists as `Vector(embedding)`. This teaches Psycopg how to send Python embeddings as PostgreSQL `vector` types. The new pinned `pgvector` Python package is separate from the **database** pgvector extension; both are needed.

## Important remaining work

- **No migration or test has been executed on your machines by this PR.** Database URL details are not available to the coding assistant.
- The existing backend does `init_db()` at import; startup and migration lifecycle should be refactored later.
- Original files still use local disk under `uploads/`, which is unsuitable for multi-instance/ephemeral production hosts; move to private object storage later.
- Database and disk operations are not atomic together; a failed disk delete can leave an orphaned file that needs cleanup.
- Request rate limiting, upload processing size/time caps, malware scanning, backup/restore, logging and background work remain upcoming production tasks.
- Keep the previously exposed Gemini and Google OAuth secrets revoked/rotated.
- **Do not merge/deploy this change until database migration and end-to-end tests pass.**
