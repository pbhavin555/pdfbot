
import { useCallback, useRef, useState } from "react";
import AuthPanel from "./AuthPanel";

const API_URL =
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const MAX_PDF_SIZE = 20 * 1024 * 1024;
const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp"];
const FILE_ACCEPT =
  ".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp";

function getFileKind(file) {
  const name = file.name.toLowerCase();

  if (file.type === "application/pdf" || name.endsWith(".pdf")) {
    return "pdf";
  }

  if (IMAGE_EXTENSIONS.some((extension) => name.endsWith(extension))) {
    return "image";
  }

  return null;
}

function formatAssistantText(text) {
  if (!text) return "";

  return text
    .split("\n")
    .map((line) => {
      let formatted = line.replace(/^#{1,6}\s+/, "");
      formatted = formatted.replace(/^\*\s+/, "• ");
      formatted = formatted.replace(/\*\*([^*]+)\*\*/g, "$1");
      formatted = formatted.replace(/__([^_]+)__/g, "$1");
      formatted = formatted.replace(/\*([^*\n]+)\*/g, "$1");
      return formatted;
    })
    .join("\n")
    .trim();
}

function App() {
  const [file, setFile] = useState(null);
  const [filename, setFilename] = useState("");
  const [documentId, setDocumentId] = useState(null);
  const [session, setSession] = useState(null);
  const activeUserId = useRef(null);
  const uploadRequest = useRef(null);
  const chatRequest = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Keep a user's selected document and chat separate from another account.
  // Cancel in-flight requests when signing out or switching accounts.
  const onSessionChange = useCallback((nextSession) => {
    const nextId = nextSession?.user?.id ?? null;
    if (activeUserId.current !== nextId) {
      uploadRequest.current?.abort();
      chatRequest.current?.abort();
      setDocumentId(null);
      setFilename("");
      setFile(null);
      setQuestion("");
      setMessages([]);
      setError("");
      setNotice("");
      setUploading(false);
      setSending(false);
    }
    activeUserId.current = nextId;
    setSession(nextSession);
  }, []);

  const handleFileChange = (event) => {
    const selected = event.target.files?.[0];

    setError("");
    setNotice("");

    if (!selected) return;

    if (!session?.access_token) {
      setFile(null);
      setError("Please sign in before uploading a document.");
      event.target.value = "";
      return;
    }

    const kind = getFileKind(selected);

    if (!kind) {
      setFile(null);
      setError("Please select a PDF or an image (PNG, JPG, or WEBP).");
      event.target.value = "";
      return;
    }

    if (kind === "pdf" && selected.size > MAX_PDF_SIZE) {
      setFile(null);
      setError("The PDF must be smaller than 20 MB.");
      event.target.value = "";
      return;
    }

    if (kind === "image" && selected.size > MAX_IMAGE_SIZE) {
      setFile(null);
      setError("The image must be smaller than 10 MB.");
      event.target.value = "";
      return;
    }

    setFile(selected);
  };

  const handleUpload = async () => {
    if (!file || uploading || !session?.access_token) return;

    const formData = new FormData();
    formData.append("file", file);

    const controller = new AbortController();
    uploadRequest.current = controller;
    setUploading(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `${API_URL}/documents/upload`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
          body: formData,
          signal: controller.signal,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "File upload failed."
        );
      }

      if (!data.document_id) {
        throw new Error("Server did not return a document ID.");
      }
      if (controller.signal.aborted) return;

      setDocumentId(data.document_id);
      setFilename(data.filename || file.name);
      setMessages([]);
      setQuestion("");
      setNotice(
        `File processed successfully. ${data.total_chunks ?? 0} chunks created.`
      );
      setFile(null);
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : "Could not upload the file.");
      }
    } finally {
      if (uploadRequest.current === controller) {
        uploadRequest.current = null;
        if (!controller.signal.aborted) setUploading(false);
      }
    }
  };

  const handleSend = async (event) => {
    event.preventDefault();

    const text = question.trim();

    if (!text || !documentId || !session?.access_token || sending) return;

    const previousMessages = messages;
    const userMessage = {
      role: "user",
      content: text,
    };

    setMessages((current) => [...current, userMessage]);
    setQuestion("");
    const controller = new AbortController();
    chatRequest.current = controller;
    setSending(true);
    setError("");
    setNotice("");

    try {
      const history = previousMessages
        .filter(
          (message) =>
            message.role === "user" ||
            message.role === "assistant"
        )
        .slice(-10)
        .map(({ role, content }) => ({ role, content }));

      const response = await fetch(`${API_URL}/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          question: text,
          document_id: documentId,
          top_k: 5,
          history,
        }),
        signal: controller.signal,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Could not get an answer."
        );
      }

      if (controller.signal.aborted) return;
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: data.answer || "No answer was returned.",
          sources: Array.isArray(data.sources)
            ? data.sources
            : [],
        },
      ]);
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : "Something went wrong.");
      }
    } finally {
      if (chatRequest.current === controller) {
        chatRequest.current = null;
        if (!controller.signal.aborted) setSending(false);
      }
    }
  };

  const startNewChat = () => {
    setMessages([]);
    setQuestion("");
    setError("");
    setNotice("");
  };

  return (
    <div className="flex min-h-screen bg-slate-950 text-slate-100">
      <aside className="hidden w-72 shrink-0 flex-col border-r border-white/10 bg-slate-900/60 p-5 md:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-lg font-bold">
            P
          </div>
          <div>
            <h1 className="text-lg font-semibold">PDFBot</h1>
            <p className="text-xs text-slate-400">
              AI document assistant
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={startNewChat}
          disabled={!documentId}
          className="mt-8 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm hover:bg-white/10 disabled:opacity-40"
        >
          + New conversation
        </button>

        <div className="mt-8">
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-slate-500">
            Selected document
          </p>

          {filename ? (
            <div className="break-words rounded-xl border border-blue-400/20 bg-blue-500/10 p-3 text-sm">
              <p className="font-medium">{filename}</p>
              <p className="mt-2 text-xs text-emerald-300">
                Ready for questions
              </p>
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-white/10 p-4 text-sm text-slate-400">
              Upload a PDF or image to begin.
            </p>
          )}
        </div>
      </aside>

      <main className="flex min-h-screen min-w-0 flex-1 flex-col">
        <div className="px-5 pt-4 sm:px-8">
          <AuthPanel onSessionChange={onSessionChange} />
        </div>
        <header className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-4 sm:px-8">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">
              Document workspace
            </h2>
            <p className="mt-1 truncate text-xs text-slate-400">
              {filename || "Upload a PDF or image to get started"}
            </p>
          </div>

          <label className="shrink-0 cursor-pointer rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm hover:bg-white/10">
            Choose file
            <input
              type="file"
              accept={FILE_ACCEPT}
              disabled={!session?.access_token}
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        </header>

        {!filename && (
          <section className="mx-auto w-full max-w-2xl px-5 py-12 sm:px-8">
            <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-6 sm:p-9">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-500/10 text-2xl text-blue-300">
                ↑
              </div>

              <h2 className="mt-5 text-center text-2xl font-semibold">
                Your documents. Your answers.
              </h2>
              <p className="mx-auto mt-3 max-w-md text-center text-sm leading-6 text-slate-400">
                Upload a PDF or an image, then ask questions about its
                contents. Scanned pages and text in images are read
                automatically.
              </p>

              <label className="mt-7 flex min-h-48 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-700 bg-slate-950/50 p-6 text-center transition hover:border-blue-500">
                <input
                  type="file"
                  accept={FILE_ACCEPT}
                  disabled={!session?.access_token}
                  onChange={handleFileChange}
                  className="sr-only"
                />
                <span className="break-all text-sm font-medium">
                  {file ? file.name : "Choose a PDF or image"}
                </span>
                <span className="mt-2 text-xs text-slate-500">
                  {file
                    ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
                    : "PDF (max 20 MB) · PNG, JPG, WEBP (max 10 MB)"}
                </span>
              </label>

              <button
                type="button"
                onClick={handleUpload}
                disabled={!file || uploading || !session?.access_token}
                className="mt-5 w-full rounded-xl bg-blue-600 px-5 py-3.5 text-sm font-semibold transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {uploading
                  ? "Processing document..."
                  : "Upload and process file →"}
              </button>
            </div>
          </section>
        )}

        {filename && (
          <div className="mx-auto w-full max-w-4xl px-5 pt-4 sm:px-8">
            {file && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900 p-3">
                <span className="break-all text-sm">{file.name}</span>
                <button
                  type="button"
                  onClick={handleUpload}
                  disabled={uploading || !session?.access_token}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium disabled:opacity-50"
                >
                  {uploading ? "Processing..." : "Upload"}
                </button>
              </div>
            )}
          </div>
        )}

        <section
          className="flex flex-1 flex-col"
          aria-label="Conversation"
        >
          {filename && messages.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center px-5 py-12 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-500/10 text-2xl text-blue-300">
                ✦
              </div>
              <h2 className="mt-5 text-2xl font-semibold">
                What would you like to know?
              </h2>
              <p className="mt-3 max-w-lg text-sm leading-6 text-slate-400">
                Ask a question about your uploaded document.
              </p>

              <div className="mt-7 grid w-full max-w-2xl gap-3 sm:grid-cols-2">
                {[
                  "Summarize this document",
                  "What are the key points?",
                  "What technical skills are mentioned?",
                  "What information can you find?",
                ].map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => setQuestion(suggestion)}
                    className="rounded-xl border border-white/10 bg-slate-900/70 p-4 text-left text-sm text-slate-300 transition hover:border-blue-400/40"
                  >
                    <span className="mr-2 text-blue-300">↗</span>
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-5 py-8 sm:px-8">
              {messages.map((message, index) => (
                <article
                  key={`${message.role}-${index}`}
                  className={`flex gap-3 ${
                    message.role === "user"
                      ? "flex-row-reverse"
                      : ""
                  }`}
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
                      message.role === "user"
                        ? "bg-slate-700"
                        : "bg-blue-600"
                    }`}
                  >
                    {message.role === "user" ? "You" : "AI"}
                  </div>

                  <div
                    className={`min-w-0 max-w-[85%] rounded-2xl px-4 py-3 ${
                      message.role === "user"
                        ? "bg-blue-600"
                        : "border border-white/10 bg-slate-900"
                    }`}
                  >
                    <p className="whitespace-pre-wrap break-words text-sm leading-7">
                      {message.role === "assistant"
                        ? formatAssistantText(message.content)
                        : message.content}
                    </p>

                    {message.role === "assistant" &&
                      message.sources?.length > 0 && (
                        <details className="mt-4 border-t border-white/10 pt-3">
                          <summary className="cursor-pointer text-xs font-medium text-slate-400 hover:text-slate-300">
                            Retrieved sources ({message.sources.length})
                          </summary>

                          <div className="mt-3 space-y-2">
                            {message.sources.map((source, sourceIndex) => {
                              const isObject =
                                typeof source === "object" &&
                                source !== null;

                              const sourceName = isObject
                                ? source.filename || "Document"
                                : source;

                              return (
                                <div
                                  key={
                                    isObject
                                      ? `${source.filename}-${source.chunk_id ?? sourceIndex}`
                                      : `${source}-${sourceIndex}`
                                  }
                                  className="rounded-lg border border-white/10 bg-slate-950/70 p-3"
                                >
                                  <p className="break-all text-xs font-medium text-blue-300">
                                    {sourceName}
                                    {isObject &&
                                      source.chunk_id != null &&
                                      ` · Chunk ${source.chunk_id}`}
                                  </p>

                                  {isObject && source.content && (
                                    <p className="mt-3 whitespace-pre-wrap break-words text-xs leading-6 text-slate-400">
                                      {formatAssistantText(source.content)}
                                    </p>
                                  )}

                                  {isObject &&
                                    typeof source.distance ===
                                      "number" && (
                                      <p className="mt-2 text-xs text-slate-500">
                                        Cosine distance:{" "}
                                        {source.distance.toFixed(4)}
                                      </p>
                                    )}
                                </div>
                              );
                            })}
                          </div>
                        </details>
                      )}
                  </div>
                </article>
              ))}

              {sending && (
                <p role="status" className="text-sm text-blue-300">
                  Searching your document and generating an answer...
                </p>
              )}
            </div>
          )}
        </section>

        <footer className="sticky bottom-0 border-t border-white/10 bg-slate-950/95 px-5 py-4 backdrop-blur sm:px-8">
          <div className="mx-auto max-w-4xl">
            {error && (
              <p
                role="alert"
                className="mb-3 rounded-lg border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300"
              >
                {error}
              </p>
            )}

            {notice && (
              <p
                role="status"
                className="mb-3 rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-300"
              >
                {notice}
              </p>
            )}

            <form
              onSubmit={handleSend}
              className="flex items-end gap-3 rounded-2xl border border-white/10 bg-slate-900 p-2 focus-within:border-blue-400/40"
            >
              <textarea
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder={
                  documentId
                    ? "Ask a question about your document..."
                    : "Upload a file to start asking questions..."
                }
                disabled={!documentId || !session?.access_token || sending}
                maxLength={2000}
                rows={1}
                className="max-h-36 min-h-11 flex-1 resize-y bg-transparent px-3 py-3 text-sm outline-none placeholder:text-slate-500 disabled:cursor-not-allowed"
              />

              <button
                type="submit"
                disabled={!documentId || !session?.access_token || !question.trim() || sending}
                className="rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {sending ? "..." : "Send ↑"}
              </button>
            </form>

            <p className="mt-3 text-center text-xs text-slate-500">
              Verify important answers against your original file.
            </p>
          </div>
        </footer>
      </main>
    </div>
  );
}

export default App;
