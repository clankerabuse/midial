import { useState, useEffect, useRef } from "react";
import { Send, X, MessageSquare } from "lucide-react";

import { promptFor } from "./chat";
import { useScore } from "./store";
import type { Project } from "./music";
type Request = {
  provider?: string;
  id: string;
  text: string;
  context: string;
  time: number;
};
export function Messages({
  original,
  audition,
  comparison,
  close,
  eventId,
  context,
  ready,
}: {
  original: Project;
  comparison: string;
  audition: (project: Project, mode: string, ids: string[]) => void;
  close: () => void;
  eventId: string;
  context: string;
  ready: boolean;
}) {
  const { revision } = useScore();
  const [useApi, setApi] = useState(false);
  const [prepared, prepare] = useState<{
    revision: string;
    eventId: string;
    context: string;
    text: string;
  }>();
  const [reply, setReply] = useState("");
  const [list, setList] = useState<Request[]>([]);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState(
    () => sessionStorage.getItem("midial-message") || "",
  );
  const [error, fail] = useState("");
  const [pending, setPending] = useState("");
  const [{ busy, offer, api }, state] = useState<{
    api?: boolean;
    busy: string;
    offer?: {
      id: string;
      data: { events?: Record<string, unknown> };
      score: Project;
    };
  }>({ busy: "" });
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const hot = import.meta.hot!;
    hot.on("messages:list", setList);
    hot.on("messages:state", state);
    hot.on("messages:replies", setReplies);
    hot.on("messages:error", fail);
    hot.send("messages:read", {});
    return () => {
      hot.off("messages:list", setList);
      hot.off("messages:state", state);
      hot.off("messages:replies", setReplies);
      hot.off("messages:error", fail);
    };
  }, []);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [list, replies, offer?.id]);
  useEffect(() => {
    if (!pending) return;
    if (list.some((m) => m.id === pending)) {
      setDraft("");
      prepare(undefined);
      setReply("");
      sessionStorage.removeItem("midial-message");
      setPending("");
      return;
    }
    if (error) {
      setPending("");
      return;
    }
    const timer = setTimeout(
      () => fail("Save unconfirmed. Reopen messages to check history."),
      5000,
    );
    return () => clearTimeout(timer);
  }, [list, pending, error]);
  return (
    <section
      id="chat"
      aria-label="Music chat"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") close();
      }}
    >
      <div className="heading">
        <h2>
          <MessageSquare />
          {useApi ? "GPT · API" : "ChatGPT"}
        </h2>
        <button aria-label="Close chat" onClick={close}>
          <X />
        </button>
      </div>
      <div className="conversation" role="log" ref={log}>
        {!list.length && (
          <p>
            Ask about a melody, explore harmony or request an edit. You can
            review changes before applying them.
          </p>
        )}
        {list.map((m) => (
          <div key={m.id}>
            <small>
              You · {new Date(m.time).toLocaleString()} · {m.context}
            </small>
            <p className="question">{m.text}</p>
            {replies[m.id] ? (
              <>
                <small>
                  {m.provider === "api"
                    ? "GPT"
                    : m.provider === "manual"
                      ? "ChatGPT"
                      : "Codex · previous session"}
                </small>
                <p>{replies[m.id]}</p>
                {offer?.id === m.id && (
                  <>
                    <details>
                      <summary>Review changes</summary>
                      <pre>{JSON.stringify(offer.data, null, 2)}</pre>
                    </details>
                    <div className="compare">
                      {["Original", "Preview"].map((mode) => (
                        <button
                          key={mode}
                          disabled={!ready || !!busy}
                          aria-pressed={mode === comparison}
                          className="raised"
                          onClick={() =>
                            audition(
                              mode === "Original" ? original : offer.score,
                              mode,
                              Object.keys(offer.data.events ?? {}),
                            )
                          }
                        >
                          {comparison === mode ? "Stop " + mode : mode}
                        </button>
                      ))}
                    </div>
                    <button
                      className="primary"
                      disabled={!ready || !!busy}
                      onClick={() => {
                        if (comparison) audition(original, "", []);
                        fail("");
                        import.meta.hot!.send("messages:apply", { id: m.id });
                      }}
                    >
                      Apply changes
                    </button>
                  </>
                )}
              </>
            ) : (
              <small>
                {busy === m.id
                  ? "GPT is thinking…"
                  : "No reply · Send again to retry"}
              </small>
            )}
          </div>
        ))}
      </div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready || pending || busy || !draft.trim()) return;
          if (comparison) audition(original, "", []);
          if (!useApi && !prepared) {
            try {
              const text = draft.trim();
              const prompt = promptFor(original, text, context);
              const base = { revision, eventId, context, text };
              navigator.clipboard
                .writeText(prompt)
                .then(() => {
                  prepare(base);
                  fail("");
                })
                .catch(() =>
                  fail(
                    "Clipboard unavailable. Allow clipboard access and retry.",
                  ),
                );
            } catch (e) {
              fail(String(e));
            }
            return;
          }
          if (!useApi && !reply.trim()) return;
          const id = crypto.randomUUID();
          fail("");
          setPending(id);
          import.meta.hot!.send("messages:add", {
            id,
            provider: useApi ? "api" : "manual",
            ...(useApi
              ? { eventId, context, revision, text: draft.trim() }
              : { ...prepared, reply }),
          });
        }}
      >
        {api && (
          <label>
            <input
              type="checkbox"
              checked={useApi}
              disabled={!!prepared || !!busy || !!pending}
              onChange={(e) => setApi(e.target.checked)}
            />
            Automatic replies · paid OpenAI API
          </label>
        )}
        <small>{prepared?.context ?? context}</small>
        {prepared ? (
          <>
            <a href="https://chatgpt.com/" target="_blank" rel="noreferrer">
              Open ChatGPT ↗
            </a>
            <small>
              Paste the copied prompt there, then paste its JSON response here.
            </small>
            <textarea
              aria-label="ChatGPT reply"
              rows={4}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
            />
            <button
              type="button"
              onClick={() => {
                prepare(undefined);
                setReply("");
                fail("");
              }}
            >
              Back to question
            </button>
          </>
        ) : (
          <>
            <textarea
              autoFocus
              aria-label="Message for GPT"
              placeholder="How could I make this chord sound more bittersweet?"
              rows={3}
              maxLength={2000}
              disabled={!!pending}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                sessionStorage.setItem("midial-message", e.target.value);
              }}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button
          className="raised"
          disabled={
            !ready ||
            !!pending ||
            !!busy ||
            (prepared ? !reply.trim() : !draft.trim())
          }
        >
          <Send />
          {!ready
            ? "Waiting for score sync"
            : pending
              ? "Saving…"
              : busy
                ? "Thinking…"
                : useApi
                  ? "Send"
                  : prepared
                    ? "Load reply"
                    : "Copy ChatGPT prompt"}
        </button>
        <small>
          {useApi
            ? "Send shares the score and recent API messages with OpenAI. API billing applies."
            : "The prompt includes your score and question. Nothing is sent automatically."}
        </small>
      </form>
    </section>
  );
}
