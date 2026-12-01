import { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";

const API_URL =
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

// Learning step only: this verifies identity, but does not protect documents yet.
export default function AuthPanel({ onSessionChange }) {
  const [session, setSession] = useState(null);
  const [verification, setVerification] = useState({
    status: "signed_out",
    userId: null,
    message: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!supabase) return undefined;

    // Supabase emits INITIAL_SESSION and later login/logout/token refresh events.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession);
        onSessionChange(nextSession);
        setVerification({
          status: nextSession ? "checking" : "signed_out",
          userId: null,
          message: "",
        });
      }
    );

    return () => subscription.unsubscribe();
  }, [onSessionChange]);

  useEffect(() => {
    if (!session?.access_token) return undefined;

    const controller = new AbortController();

    async function verifyWithBackend() {
      try {
        const response = await fetch(`${API_URL}/auth/me`, {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
          signal: controller.signal,
        });
        const body = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(body.detail || `HTTP ${response.status}`);
        }
        if (!controller.signal.aborted) {
          setVerification({
            status: "verified",
            userId: body.user_id,
            message: "",
          });
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setVerification({
            status: "failed",
            userId: null,
            message: err instanceof Error ? err.message : "Verification failed.",
          });
        }
      }
    }

    void verifyWithBackend();
    return () => controller.abort();
  }, [session?.access_token]);

  async function handleSignIn() {
    if (!supabase || busy) return;
    setBusy(true);
    setError("");

    try {
      const { error: signInError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin },
      });
      if (signInError) throw signInError;
      // A successful OAuth call redirects the browser to Google.
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start sign-in.");
      setBusy(false);
    }
  }

  async function handleSignOut() {
    if (!supabase || busy) return;
    setBusy(true);
    setError("");

    try {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) throw signOutError;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign out.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-white/10 bg-slate-900/70 p-3 text-sm" aria-label="Authentication preview">
      {!supabase ? (
        <p className="text-amber-300">
          Login preview: set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to enable Google sign-in.
        </p>
      ) : session ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="min-w-0 break-all text-slate-300">
            Signed in as {session.user?.email || "user"}
          </span>
          <button type="button" onClick={handleSignOut} disabled={busy}
            className="rounded-lg border border-white/20 px-3 py-2 hover:bg-white/10 disabled:opacity-50">
            {busy ? "Signing out..." : "Sign out"}
          </button>
          {verification.status === "checking" && (
            <span role="status" className="text-slate-400">Verifying with FastAPI...</span>
          )}
          {verification.status === "verified" && (
            <span role="status" className="text-emerald-300">
              FastAPI verified user: {verification.userId}
            </span>
          )}
          {verification.status === "failed" && (
            <span role="alert" className="text-red-300">
              FastAPI verification failed: {verification.message}
            </span>
          )}
        </div>
      ) : (
        <button type="button" onClick={handleSignIn} disabled={busy}
          className="rounded-lg bg-blue-600 px-4 py-2 font-medium hover:bg-blue-500 disabled:opacity-50">
          {busy ? "Opening Google..." : "Sign in with Google"}
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-red-300">{error}</p>}
      <p className="mt-2 text-xs text-amber-200">
        Document security is under development. Test ownership and run the database migration before deploying this branch.
      </p>
    </section>
  );
}
