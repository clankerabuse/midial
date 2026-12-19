import { useState, useEffect, useRef } from "react";
import {
  Send,
  X,
  Sparkles,
  LogIn,
  ArrowUpRight,
  Copy,
  Square,
} from "lucide-react";

import { patch } from "./sessionPatch";
import { promptFor, parseReply } from "./chat";
import { useScore, edit } from "./store";
import { ModelPicker, useModelSettings } from "./ModelPicker";
import { levelName, type PlanSettings } from "./modelSettings";
import type { Session as Project } from "./session";
type Request = {
  settings?: PlanSettings;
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
  const { revision: version } = useScore();
  const live = !!import.meta.hot;
  const revision = live ? version : JSON.stringify(original);
  const [account, setAccount] = useState<{
    connected: boolean;
    waiting?: boolean;
    plan?: string;
    error?: string;
    url?: string;
  }>({ connected: false });
  const [connecting, setConnecting] = useState(false);
  const popup = useRef<Window | null>(null);
  function accountAction(action: string) {
    setConnecting(true);
    if (action === "login") {
      popup.current = window.open("about:blank", "_blank");
      if (popup.current) popup.current.opener = null;
    }
    import.meta.hot?.send("plan:account", { action });
  }

  const [useApi, setApi] = useState(false);
  const [manual, setManual] = useState(false);
  const [prepared, prepare] = useState<{
    revision: string;
    eventId: string;
    context: string;
    text: string;
  }>();
  const plan = account.connected && !manual && !useApi && !prepared;
  const picker = useModelSettings(plan);
  const loadingModels = plan && !picker.models;
  const direct = (useApi || plan) && !prepared;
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
      data: {
        clips?: Record<string, unknown>;
        channels?: unknown;
        addChannels?: unknown;
        changes?: Record<string, unknown>;
      };
      base: string;
      score: Project;
    };
  }>({ busy: "" });
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const hot = import.meta.hot;
    if (!hot) return;
    function accountState(v: typeof account) {
      setAccount(v);
      setConnecting(false);
      if (!v.waiting && popup.current?.location?.href === "about:blank")
        popup.current.close();
    }
    function login({ url }: { url: string }) {
      setAccount({ connected: false, url, waiting: true });
      setConnecting(false);
      if (popup.current && !popup.current.closed) {
        popup.current.location.replace(url);
        popup.current = null;
      }
    }
    hot.on("plan:state", accountState);
    hot.on("plan:login", login);
    hot.send("plan:account", { action: "status" });
    hot.on("messages:list", setList);
    hot.on("messages:state", state);
    hot.on("messages:replies", setReplies);
    hot.on("messages:error", fail);
    hot.send("messages:read", {});
    return () => {
      hot.off("plan:state", accountState);
      hot.off("plan:login", login);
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
        if (
          e.key === "Escape" &&
          !e.currentTarget.querySelector(":popover-open")
        )
          close();
      }}
    >
      <div className="heading">
        <h2>
          <Sparkles />
          {useApi ? "GPT · API" : "ChatGPT"}
        </h2>
        <button aria-label="Close chat" onClick={close}>
          <X />
        </button>
      </div>
      <div className="conversation" role="log" ref={log}>
        {!list.length && (
          <div className="starters">
            <Sparkles />
            <h3>Work on this arrangement</h3>
            <p>
              Ask about your music or try an edit. Listen to the result before
              applying it.
            </p>
            {[
              "Vary the rhythm in this clip",
              "Write a bass line on a new channel",
              "Explain the harmony here",
            ].map((text) => (
              <button
                key={text}
                onClick={() => {
                  setDraft(text);
                  document
                    .querySelector<HTMLTextAreaElement>("#chat textarea")
                    ?.focus();
                }}
              >
                {text}
                <ArrowUpRight />
              </button>
            ))}
          </div>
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
                  {m.provider === "plan" && m.settings
                    ? [
                        m.settings.model,
                        m.settings.effort && levelName(m.settings.effort),
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : m.provider === "api"
                      ? "GPT"
                      : m.provider === "manual" || m.provider === "plan"
                        ? "ChatGPT"
                        : "Codex · previous session"}
                </small>
                <p>{replies[m.id]}</p>
                {offer?.id === m.id && offer.base === revision && (
                  <>
                    <p className="proposal">
                      {[
                        ...Object.keys(offer.data.changes ?? {}).map(
                          (k) => k + " → " + offer.data.changes![k],
                        ),
                        ...Object.keys(offer.data.clips ?? {}).map(
                          (id) => "Clip " + id,
                        ),
                        ...Object.keys(offer.data.channels ?? {}).map(
                          (i) => "Channel " + i,
                        ),
                        ...(Array.isArray(offer.data.addChannels)
                          ? offer.data.addChannels.map(
                              (t) => "New channel · " + t.name,
                            )
                          : []),
                      ].join(" · ")}
                    </p>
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
                              offer.data.channels || offer.data.addChannels
                                ? []
                                : Object.keys(offer.data.clips ?? {}),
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
                        if (import.meta.hot)
                          import.meta.hot.send("messages:apply", { id: m.id });
                        else {
                          edit((q) => Object.assign(q, offer.score));
                          state({ busy: "" });
                        }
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
          if (!ready || pending || busy || loadingModels || !draft.trim())
            return;
          if (comparison) audition(original, "", []);
          if (!direct && !prepared) {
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
          if (!direct && !reply.trim()) return;
          const id = crypto.randomUUID();
          fail("");
          if (!import.meta.hot && prepared) {
            try {
              const result = parseReply(reply);
              const data = result.proposal
                ? JSON.parse(result.proposal)
                : undefined;
              const next = data
                ? patch(original, revision, {
                    ...data,
                    id,
                    base: prepared.revision,
                  })
                : undefined;
              setList([
                ...list,
                {
                  id,
                  provider: "manual",
                  time: Date.now(),
                  text: prepared.text,
                  context: prepared.context,
                },
              ]);
              setReplies({ ...replies, [id]: result.answer });
              state({
                busy: "",
                offer: next
                  ? { id, base: revision, score: next, data }
                  : undefined,
              });
              setPending(id);
            } catch (err) {
              fail(String(err));
            }
            return;
          }
          setPending(id);
          import.meta.hot!.send("messages:add", {
            id,
            provider: !direct ? "manual" : plan ? "plan" : "api",
            settings: plan ? picker.settings : undefined,
            ...(direct
              ? { eventId, context, revision, text: draft.trim() }
              : { ...prepared, reply }),
          });
        }}
      >
        {live &&
          !prepared &&
          !useApi &&
          (account.connected ? (
            <div className="account">
              <small>ChatGPT · {account.plan || "Connected"}</small>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => setManual(!manual)}
              >
                {manual ? "Use plan" : "Manual"}
              </button>
              <button
                type="button"
                disabled={connecting || !!busy}
                onClick={() => {
                  picker.choose({});
                  accountAction("logout");
                }}
              >
                Sign out
              </button>
            </div>
          ) : account.waiting ? (
            <div className="account">
              {account.url ? (
                <a href={account.url} target="_blank" rel="noreferrer">
                  Continue sign-in ↗
                </a>
              ) : (
                <small>Waiting for sign-in…</small>
              )}
              <button type="button" onClick={() => accountAction("cancel")}>
                Cancel
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                className="signin"
                disabled={connecting}
                onClick={() => {
                  setManual(false);
                  accountAction("login");
                }}
              >
                <LogIn />
                {connecting ? "Connecting…" : "Sign in with ChatGPT"}
              </button>
              <small>
                {account.error ||
                  "Use your ChatGPT plan through Codex. Plan limits apply. You can also copy a prompt below."}
              </small>
            </>
          ))}
        {!live && (
          <small>
            For ChatGPT sign-in, run Midial locally with npm start. Copy and
            paste also works here.
          </small>
        )}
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
              placeholder="Ask about this clip or describe an edit…"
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
        {plan && picker.stale && (
          <small role="status">
            Saved settings unavailable. Using the default model.
          </small>
        )}
        {plan && picker.models?.length === 0 && (
          <small role="status">
            Model list unavailable. Send with the default model or retry.
          </small>
        )}
        <div className="chat-send">
          {plan && (
            <ModelPicker picker={picker} disabled={!!pending || !!busy} />
          )}
          {busy && list.some((m) => m.id === busy && m.provider === "plan") ? (
            <button
              type="button"
              className="raised"
              aria-label="Stop reply"
              onClick={() => import.meta.hot?.send("plan:stop", { id: busy })}
            >
              <Square fill="currentColor" />
              Stop
            </button>
          ) : (
            <button
              className="raised"
              disabled={
                !ready ||
                loadingModels ||
                !!pending ||
                !!busy ||
                (prepared ? !reply.trim() : !draft.trim())
              }
            >
              {direct || prepared ? <Send /> : <Copy />}
              {!ready
                ? "Waiting for score sync"
                : pending
                  ? "Saving…"
                  : busy
                    ? "Thinking…"
                    : direct
                      ? "Send"
                      : prepared
                        ? "Load reply"
                        : "Copy ChatGPT prompt"}
            </button>
          )}
        </div>
        <small>
          {useApi
            ? "Send shares the score and recent API messages with OpenAI. API billing applies."
            : plan
              ? "Send shares this project and up to eight recent plan exchanges with OpenAI via Codex."
              : "The prompt includes your score and question. Nothing is sent automatically."}
        </small>
      </form>
    </section>
  );
}
