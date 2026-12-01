"""Optional end-to-end ownership tests against an ISOLATED test Postgres DB.

Never point PDFBOT_TEST_DATABASE_URL at real user data. Create a separate
database whose NAME contains 'test', enable pgvector, then run the migration.
Gemini generation is stubbed; authentication identities are explicitly replaced
only inside this test process.
"""

import os
from uuid import uuid4

import psycopg
import pymupdf
import pytest
from fastapi.testclient import TestClient
from psycopg.conninfo import conninfo_to_dict

URL = os.getenv("PDFBOT_TEST_DATABASE_URL", "")
if not URL:
    pytest.skip("Set PDFBOT_TEST_DATABASE_URL to a separate test database", allow_module_level=True)

dbname = conninfo_to_dict(URL).get("dbname", "")
if "test" not in dbname.lower():
    pytest.fail("Refusing to test: database name must contain 'test'")

# Set these BEFORE importing the existing application (it initializes DB at import).
os.environ["DATABASE_URL"] = URL
os.environ.setdefault("GEMINI_API_KEY", "non-secret-test-placeholder")

from auth import AuthenticatedUser, get_current_user  # noqa: E402
import main  # noqa: E402


def make_text_pdf(text: str) -> bytes:
    document = pymupdf.open()
    page = document.new_page()
    page.insert_text((72, 72), text)
    data = document.tobytes()
    document.close()
    return data


def test_each_user_can_only_use_their_own_document(monkeypatch, tmp_path):
    a = uuid4()
    b = uuid4()
    user = {"id": a}
    monkeypatch.setattr(main, "UPLOAD_DIR", tmp_path)
    monkeypatch.setattr(main, "embed_texts", lambda texts: [[0.1] * 768 for _ in texts])
    monkeypatch.setattr(main, "generate_answer", lambda prompt: "Test answer")
    main.app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        id=user["id"]
    )

    try:
        with TestClient(main.app) as client:
            # Same filename is allowed for different owners without collisions.
            file_data = make_text_pdf("Private résumé content for isolation testing.")
            one = client.post("/documents/upload", files={
                "file": ("resume.pdf", file_data, "application/pdf")
            })
            assert one.status_code == 200, one.text
            doc_a = one.json()["document_id"]

            own_docs = client.get("/documents")
            assert own_docs.status_code == 200
            assert any(d["document_id"] == doc_a for d in own_docs.json()["documents"])

            user["id"] = b
            other_docs = client.get("/documents")
            assert other_docs.status_code == 200
            assert all(d["document_id"] != doc_a for d in other_docs.json()["documents"])

            # Knowing document_id must not grant access.
            no_chat = client.post("/chat", json={
                "document_id": doc_a, "question": "What is in this document?"
            })
            assert no_chat.status_code == 404
            no_search = client.post(
                "/search", params={"query": "résumé", "document_id": doc_a}
            )
            assert no_search.status_code == 404
            no_delete = client.delete(f"/documents/{doc_a}")
            assert no_delete.status_code == 404

            two = client.post("/documents/upload", files={
                "file": ("resume.pdf", file_data, "application/pdf")
            })
            assert two.status_code == 200, two.text
            doc_b = two.json()["document_id"]
            assert doc_b != doc_a

            own_chat = client.post("/chat", json={
                "document_id": doc_b, "question": "What is this about?"
            })
            assert own_chat.status_code == 200, own_chat.text
            assert own_chat.json()["answer"] == "Test answer"

            user["id"] = a
            assert client.post("/chat", json={
                "document_id": doc_b, "question": "What is this?"
            }).status_code == 404

            # Owners can delete their own document, not the other's.
            assert client.delete(f"/documents/{doc_a}").status_code == 200
            user["id"] = b
            assert client.delete(f"/documents/{doc_b}").status_code == 200
    finally:
        main.app.dependency_overrides.clear()
        with psycopg.connect(URL) as connection:
            with connection.cursor() as cursor:
                cursor.execute("DELETE FROM documents WHERE owner_id IN (%s, %s)", (a, b))
