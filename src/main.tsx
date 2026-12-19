import { useEffect, useState, useRef, useMemo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Download, X } from "lucide-react";
import { Shell, Status, Field } from "./Shell";
import { selectedTab } from "./ClipEditor";
import { Timeline } from "./Timeline";
import { Messages } from "./Messages";
import { midi } from "./midi";
import { bar, drop, performance as mixNotes } from "./music";
import {
  newSession,
  editorSession,
  starter,
  duet,
  read,
  validate,
  summary,
  endOf,
  resize,
  requireClip,
  songEnd,
  clipProject,
  performanceProject,
  type Clip,
  type Session,
} from "./session";
import { edit, historyStep, useScore, resolveConflict, retry } from "./store";
import { start, stop, stopPreview, selectSound, mixLevels } from "./audio";
import "./style.css";
import "./studio.css";
import "./channels.css";

function importMidi(bytes: Uint8Array, guitar: boolean): Promise<Session> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./import.worker.ts", import.meta.url), {
      type: "module",
    });
    const finish = () => {
      worker.terminate();
      clearTimeout(timeout);
    };
    const timeout = setTimeout(() => {
      finish();
      reject(Error("MIDI import timed out"));
    }, 5000);
    worker.onmessage = ({ data }) => {
      finish();
      if (data.error) reject(Error(data.error));
      else resolve(data.project);
    };
    worker.onerror = () => {
      finish();
      reject(Error("Could not read MIDI"));
    };
    worker.postMessage({ bytes, guitar });
  });
}
function download(file: string, data: string | Uint8Array<ArrayBuffer>) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data]));
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} onCancel={close}>
      <div className="heading">
        <h2>{title}</h2>
        <button title="Close" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      <div className="body">{children}</div>
    </dialog>
  );
}
function App() {
  const { p, status, ready, issue, remote } = useScore();
  const editor = useMemo(() => editorSession(p), [p]);
  const [selection, select] = useState<{ channel: string; id?: string }>();
  const selected = Math.max(
    0,
    p.channels.findIndex((c) => c.id === selection?.channel),
  );
  const ch = p.channels[selected],
    clip =
      selection?.channel === ch.id
        ? ch.clips.find((c) => c.id === selection.id)
        : (ch.clips.find((c) => c.notes.length) ?? ch.clips[0]);
  const local = useMemo(
    () => (clip ? clipProject(p, clip) : undefined),
    [p, clip],
  );
  const [choices, remember] = useState<Record<string, string>>({});
  const [following, follow] = useState(false);
  const [modal, show] = useState(""),
    [notice, tell] = useState(""),
    [incoming, preview] = useState<Session>(),
    [guitar, setGuitar] = useState(false);
  const [chat, setChat] = useState(false),
    [comparison, compare] = useState("");
  const [playing, setPlaying] = useState(false),
    [loop, setLoop] = useState(false),
    [solo, setSolo] = useState(false),
    [metro, setMetro] = useState(false);
  const [tick, setTick] = useState(0);
  const frame = useRef(0),
    position = useRef(0),
    playbackRange = useRef<{ begin: number; end: number; audition?: Clip }>({
      begin: 0,
      end: 0,
    }),
    timer = useRef(0),
    mixing = useRef<Session>(undefined);
  const unit = bar(p);
  const tuning =
    p.tuning.join() === drop.join()
      ? "Drop D"
      : p.tuning.join() === [40, ...drop.slice(1)].join()
        ? "Standard"
        : "Custom";
  function choose(channel: string, id?: string, browse = true) {
    if (channel !== selection?.channel || id !== selection?.id)
      select({ channel, id });
    if (id)
      remember((prev) =>
        prev[channel] === id ? prev : { ...prev, [channel]: id },
      );
    if (browse && !playing && id) follow(false);
  }
  function message(text: string) {
    tell(text);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => tell(""), 5000);
  }
  function run(fn: () => void) {
    try {
      fn();
    } catch (err) {
      message(err instanceof Error ? err.message : String(err));
    }
  }
  function change(fn: (q: Session) => void) {
    run(() => edit(fn));
  }
  function mix(fn: (s: Session) => void) {
    run(() => {
      mixing.current = edit(fn);
    });
  }
  function halt(reset = true) {
    cancelAnimationFrame(frame.current);
    stop();
    stopPreview();
    compare("");
    setPlaying(false);
    if (reset) {
      follow(false);
      position.current = 0;
      setTick(0);
    }
  }
  function seek(t: number) {
    const { begin, end, audition } = playbackRange.current;
    if (playing && !comparison && t >= begin && t < end) {
      transport(p, "", audition, t);
      return;
    }
    halt(false);
    follow(true);
    position.current = t;
    setTick(t);
  }
  function transport(s: Session, mode = "", audition?: Clip, seekTo?: number) {
    const score = performanceProject(s);
    const focused = audition ?? (!mode && loop && solo ? clip : undefined);
    const begin = focused?.start ?? 0;
    const end = focused
      ? endOf(focused)
      : Math.max(
          songEnd(s),
          mixNotes(score).reduce((m, n) => Math.max(m, n.start + n.length), 0),
        );
    if (!end) {
      message("Create a MIDI clip first.");
      return;
    }
    halt(false);
    follow(true);
    setPlaying(true);
    playbackRange.current = { begin, end, audition };
    compare(mode);
    function launch(at: number) {
      const clock = start(score, [], at, metro && !mode, true);
      function render() {
        const now = Math.max(at, clock(end));
        if (now >= end) {
          if (loop && !mode && !audition) launch(begin);
          else halt();
          return;
        }
        position.current = now;
        setTick(now);
        frame.current = requestAnimationFrame(render);
      }
      render();
    }
    launch(
      seekTo ??
        (mode || audition || position.current >= end
          ? begin
          : Math.max(begin, position.current)),
    );
  }
  const play = () => (playing ? halt(false) : transport(p));
  function audition(s: Session, mode: string) {
    if (!mode || mode === comparison) halt();
    else transport(s, mode);
  }
  function toggleChat() {
    if (comparison) halt();
    setChat(!chat);
  }
  useEffect(() => {
    if (p === mixing.current) mixLevels(performanceProject(p));
    else if (playing) {
      if (comparison || !songEnd(p)) halt(false);
      else transport(p);
    }
    mixing.current = undefined;
  }, [p]);
  useEffect(() => {
    if (ready) selectSound(ch.sound);
  }, [ready, ch.sound]);
  useEffect(() => {
    if (ready) import.meta.hot?.send("score:select", { id: clip?.id ?? "" });
  }, [clip?.id, ready]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        modal ||
        e.defaultPrevented ||
        (e.target as HTMLElement).closest("input,textarea,select,#chat")
      )
        return;
      if (
        e.code === "Space" &&
        !(e.target as HTMLElement).matches("button,summary")
      ) {
        e.preventDefault();
        play();
      }
      if (e.key === "Escape") halt();
      if (
        (e.ctrlKey || e.metaKey) &&
        ["z", "y"].includes(e.key.toLowerCase())
      ) {
        e.preventDefault();
        historyStep(e.shiftKey || e.key.toLowerCase() === "y");
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function replace(s: Session) {
    run(() => {
      edit((q) => Object.assign(q, validate(s)));
      select(undefined);
      remember({});
      preview(undefined);
      show("");
      halt();
    });
  }
  function retune(t: number[]) {
    change((q) => {
      for (const lane of q.channels)
        for (const c of lane.clips)
          for (const n of c.notes)
            if (n.string !== undefined) {
              const next = t[n.string] + n.fret!;
              if (n.locked && next !== n.pitch)
                throw Error("Unlock notes before changing their pitches.");
              n.pitch = next;
            }
      q.tuning = t;
    });
  }
  const json = () => download(p.title + ".json", JSON.stringify(p, null, 2));
  const channelChange = (fn: (c: typeof ch) => void) =>
    change((s) => fn(s.channels[selected]));
  const clipChange = (fn: (c: NonNullable<typeof clip>) => void) =>
    change((s) => fn(requireClip(s, clip!.id).clip));
  return (
    <>
      <Shell
        {...{
          show,
          change,
          playing,
          play,
          tick,
          loop,
          solo,
          metro,
          chat,
          toggleChat,
        }}
        stop={() => halt()}
        toggle={() => {
          halt();
          setLoop(!loop);
        }}
        range={(v) => {
          halt();
          setSolo(v);
        }}
        click={() => setMetro(!metro)}
      />
      {(issue || remote) && (
        <aside>
          {issue || "The file changed while you were editing."}
          {issue ? (
            <button onClick={retry}>Retry</button>
          ) : (
            <>
              <button onClick={() => resolveConflict(true)}>Use file</button>
              <button onClick={() => resolveConflict(false)}>
                Keep browser
              </button>
            </>
          )}
          <button onClick={json}>Save draft</button>
        </aside>
      )}
      <main className={chat ? "chat-open" : ""}>
        <div className="session">
          <Timeline
            {...{
              p: editor,
              selected,
              clip,
              tick,
              playing,
              choose,
              seek,
              run,
              show,
              choices,
              following,
              tuning,
              message,
            }}
            mix={mix}
            playClip={(c) => (playing ? halt() : transport(p, "", c))}
          />
        </div>
        {chat && (
          <Messages
            original={p}
            audition={audition}
            comparison={comparison}
            close={toggleChat}
            eventId={clip?.id ?? ""}
            context={[
              p.title,
              "Channel " + ch.id + " · " + ch.name,
              editor.channels[selected].view,
              clip ? "Clip " + clip.id + " · " + clip.name : "No clip selected",
              "Tick " + Math.floor(tick),
            ].join(" · ")}
            ready={
              ready &&
              !issue &&
              !remote &&
              (!import.meta.hot || status === "Live files")
            }
          />
        )}
      </main>
      <Status show={show} />
      {notice && !modal && (
        <button className="toast" role="alert" onClick={() => tell("")}>
          {notice}
        </button>
      )}
      {modal && (
        <Modal
          title={modal}
          close={() => {
            show("");
            preview(undefined);
          }}
        >
          {notice && <p role="alert">{notice}</p>}
          {modal === "Keyboard shortcuts" && (
            <>
              <p>
                Space plays and pauses. Escape stops playback. Ctrl or Cmd + Z
                undoes an edit. Add Shift to redo.
              </p>
              <p>
                Drag empty time to draw a clip. Double-click for a one-bar clip.
                Drag the edges to resize. Hold Alt while dragging to copy.
              </p>
              <p>
                Focus a clip and press Ctrl or Cmd + D to duplicate it, Ctrl or
                Cmd + E to split, or Delete to remove it. Left and right arrows
                move by the snap interval. Add Shift to resize.
              </p>
              <p>
                Double-click the piano roll for a new note. Shift-click to
                multiselect. Arrows move notes. Shift with left or right
                resizes.
              </p>
            </>
          )}
          {modal === "New project" && (
            <>
              <p>Replace the current song. You can undo this change.</p>
              <button onClick={json}>
                <Download />
                Save current JSON
              </button>
              <button className="primary" onClick={() => replace(newSession())}>
                Blank project
              </button>
              <button onClick={() => replace(duet())}>
                Keys &amp; Guitar · piano roll and tablature
              </button>
              <button onClick={() => replace(starter())}>
                Night Drive · five channels
              </button>
            </>
          )}
          {modal === "Live files" && (
            <>
              <p>{status}</p>
              <p>
                Local sessions save to live/project.json. The MIDI file and text
                summary update after each save. The static version uses this
                browser’s storage.
              </p>
              <button onClick={json}>
                <Download />
                Save JSON copy
              </button>
            </>
          )}
          {modal === "Export" && (
            <>
              <button
                className="primary"
                onClick={() => {
                  download(p.title + ".mid", midi(performanceProject(p)));
                  show("");
                }}
              >
                <Download />
                MIDI
              </button>
              <button
                onClick={() => {
                  json();
                  show("");
                }}
              >
                <Download />
                JSON
              </button>
              <button
                disabled={!local}
                onClick={() => {
                  download(ch.name + ".tab.txt", selectedTab(local!));
                  show("");
                }}
              >
                <Download />
                Clip tab
              </button>
              <button
                onClick={() => {
                  download(p.title + ".txt", summary(p));
                  show("");
                }}
              >
                <Download />
                Summary
              </button>
            </>
          )}
          {modal === "Import" && (
            <>
              <p>
                Open a JSON project or MIDI file up to 2 MB. MIDI imports the
                initial tempo, meter and up to 15 instrument channels.
                Controllers, programs and later tempo changes are ignored.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={guitar}
                  onChange={() => {
                    setGuitar(!guitar);
                    preview(undefined);
                  }}
                />
                Assign guitar strings on MIDI import
              </label>
              <input
                aria-label="Import file"
                type="file"
                accept=".json,.mid,.midi"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  preview(undefined);
                  if (!file) return;
                  try {
                    if (file.size > 2e6) throw Error("2 MB limit");
                    if (/\.json$/i.test(file.name))
                      preview(read(await file.text()));
                    else {
                      const s = await importMidi(
                        new Uint8Array(await file.arrayBuffer()),
                        guitar,
                      );
                      s.title = file.name.slice(0, 120);
                      preview(s);
                    }
                  } catch (error) {
                    message(String(error));
                  }
                }}
              />
              {incoming && (
                <>
                  <pre>{summary(incoming).slice(0, 1200)}</pre>
                  <button className="primary" onClick={() => replace(incoming)}>
                    Replace current project
                  </button>
                </>
              )}
            </>
          )}
          {modal === "Clip settings" && clip && (
            <>
              <label>
                Start bar
                <Field
                  label="Clip start"
                  value={1 + clip.start / unit}
                  save={(v) =>
                    clipChange((c) => (c.start = Math.round((+v - 1) * unit)))
                  }
                />
              </label>
              <label>
                Length in bars
                <Field
                  label="Clip length"
                  value={clip.duration / unit}
                  save={(v) =>
                    clipChange((c) =>
                      resize(c, c.start, c.start + Math.round(+v * unit)),
                    )
                  }
                />
              </label>
              <label>
                Default velocity
                <Field
                  label="Default velocity"
                  value={clip.velocity}
                  save={(v) => clipChange((c) => (c.velocity = +v))}
                />
              </label>
              <p>
                {clip.notes.length} notes · {clip.duration} ticks
              </p>
              <button onClick={() => show("Guitar settings")}>
                Guitar settings
              </button>
            </>
          )}
          {modal === "Channel settings" && (
            <>
              <strong>{ch.name}</strong>
              <label>
                Pan
                <Field
                  label="Channel pan"
                  value={ch.pan ?? 0}
                  save={(v) => channelChange((c) => (c.pan = +v))}
                />
              </label>
              <label>
                MIDI input
                <select
                  aria-label="MIDI input"
                  value={ch.input?.from ?? -1}
                  onChange={(e) =>
                    channelChange((c) => {
                      if (+e.target.value === -1) delete c.input;
                      else
                        c.input = {
                          from: +e.target.value,
                          transpose: 0,
                          delay: 0,
                          velocity: 100,
                        };
                    })
                  }
                >
                  <option value={-1}>None</option>
                  {p.channels.map(
                    (c, i) =>
                      i !== selected && (
                        <option key={c.id} value={i}>
                          {c.name}
                        </option>
                      ),
                  )}
                </select>
              </label>
              {ch.input &&
                (["transpose", "delay", "velocity"] as const).map((key, i) => (
                  <label key={key}>
                    {
                      [
                        "Transpose (semitones)",
                        "Delay (ticks)",
                        "Velocity (%)",
                      ][i]
                    }
                    <Field
                      label={"Input " + key}
                      value={ch.input![key]}
                      save={(v) => channelChange((c) => (c.input![key] = +v))}
                    />
                  </label>
                ))}
              <button onClick={() => show("Guitar settings")}>
                Guitar settings
              </button>
            </>
          )}
          {modal === "Guitar settings" && (
            <>
              <p>
                Retuning keeps frets and changes sounding pitches. Enter six
                MIDI pitches from low to high.
              </p>
              <label>
                Tuning
                <select
                  value={tuning}
                  onChange={(e) =>
                    retune(
                      e.target.value === "Standard"
                        ? [40, ...drop.slice(1)]
                        : drop,
                    )
                  }
                >
                  <option>Drop D</option>
                  <option>Standard</option>
                  <option disabled>Custom</option>
                </select>
              </label>
              <Field
                label="Custom tuning"
                type="text"
                value={p.tuning.join(" ")}
                save={(v) => retune(v.trim().split(/[ ,]+/).map(Number))}
              />
              <label>
                Frets
                <Field
                  label="Frets"
                  value={p.frets}
                  save={(v) => change((q) => (q.frets = +v))}
                />
              </label>
              <label>
                Max span
                <Field
                  label="Max span"
                  value={p.maxSpan}
                  save={(v) => change((q) => (q.maxSpan = +v))}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={p.stretch}
                  onChange={() => change((q) => (q.stretch = !q.stretch))}
                />
                Allow four-fret stretch for two fretted strings
              </label>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
