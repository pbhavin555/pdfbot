# Lesson 3 — React + Supabase login preview

This is an incremental learning branch. **It does not secure PDFBot's document endpoints yet.** Do not enable public document uploads until FastAPI enforces authorization and per-user ownership.

## What changed and why

1. `src/lib/supabase.js`: initializes `@supabase/supabase-js` using two **public** Vite environment settings. Supabase manages session persistence and token refresh.
2. `src/AuthPanel.jsx`: adds Google sign in, sign out, listens to authentication state changes and calls FastAPI `GET /auth/me` with the user's access token.
3. `src/App.jsx`: displays a non-blocking login preview. Existing upload/chat implementation is unchanged.
4. `package.json`: declares `@supabase/supabase-js`.
5. `.env.example`: adds public Supabase URL and publishable key placeholders.

### Learn the terms

- **OAuth**: a login flow that redirects the browser to Google, then returns to your application.
- **Session**: Supabase's representation of the signed-in user, including an access token.
- **JWT**: an access token FastAPI verifies to identify the user.
- **onAuthStateChange**: event listener updating React when sign-in, sign-out or token refresh happens.
- **useEffect**: React hook that subscribes to events or runs fetch requests when state changes.
- **AbortController**: cancels an obsolete backend request when a token changes or the component unmounts.
- **VITE_ variables**: frontend settings included in the browser bundle. **Never store confidential keys there.**

## Manual setup required (no credentials are committed)

1. Create a Supabase project at https://supabase.com/dashboard (or use an existing project).
2. In Supabase, use **asymmetric JWT signing keys** (ES256 or RS256). The existing PDFBot `backend/auth.py` verifier does **not** support legacy HS256 tokens.
3. In the Supabase dashboard, enable the **Google** Auth provider. In Google Cloud OAuth configuration, register the Supabase callback URL shown in the provider settings, commonly `https://YOUR_PROJECT.supabase.co/auth/v1/callback`. Configure the correct Google OAuth client ID and secret **only in the Supabase/Google dashboards**.
4. In Supabase Auth URL Configuration, allow `http://localhost:5173` and, when ready, your exact Vercel site URL, `https://pdfbot-frontend-pearl.vercel.app/`.
5. Make local files (these must stay untracked):
   - `frontend/.env` with `VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co`, `VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLIC_KEY`, `VITE_API_URL=http://127.0.0.1:8000`.
   - `backend/.env` with **matching** `SUPABASE_URL=https://YOUR_PROJECT.supabase.co`, valid `GEMINI_API_KEY`, and `DATABASE_URL`.
6. In `frontend/` run:
   ```bash
   npm install
   npm run lint
   npm run build
   npm run dev
   ```
   **Important:** `frontend/package-lock.json` was NOT regenerated in this branch (the coding environment has no npm registry access). `npm install` must regenerate it. Commit both the updated `package-lock.json` and any `package.json` changes before merging. `npm ci` can fail with an out-of-sync lockfile until then.
7. Run the FastAPI backend with database and Gemini configuration available. The current backend runs `init_db()` at import time.
8. Open `http://localhost:5173`, click **Sign in with Google**, complete sign-in, and check whether the panel says `FastAPI verified user`. Check `Sign out` too.
9. Expected `/auth/me` behavior: no JWT = HTTP 401; valid Supabase user JWT = HTTP 200 with `user_id`. Missing backend `SUPABASE_URL` = HTTP 503. If CORS fails, check `FRONTEND_ORIGINS` in backend config.

## Stop before merging/deploying

- This is only a login **preview**. `GET /documents`, `DELETE /documents`, `POST /documents/upload`, `POST /search` and `POST /chat` remain publicly accessible if the backend is exposed.
- Authenticated users are NOT yet isolated. Filename-only lookup still risks cross-user data exposure.
- The previously exposed Gemini key must be revoked and replaced if you haven't done this already.
- End-to-end Google OAuth and JWT verification require a real Supabase project and have not been tested in this branch.
- Resolve the package-lock mismatch and run lint/build before merging.

## Next lesson

Protect each FastAPI document endpoint, migrate from filename-only identity to document UUID + owner UUID, and enforce user isolation in database queries.
