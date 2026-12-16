import { Tablature, Views, type View } from "./Views";
import {
  lazy,
  Suspense,
  useState,
  useRef,
  useEffect,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  GripVertical,
  ChevronUp,
  AudioLines,
  ChevronDown,
  Download,
  Upload,
  Play,
  Pause,
  Square,
  Repeat2,
  Volume2,
  Undo2,
  Redo2,
  Plus,
  SlidersHorizontal,
  Copy,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Settings2,
  Music2,
  Pencil,
  FolderSync,
  X,
  Metronome,
  Layers,
  Headphones,
} from "lucide-react";
import {
  active,
  attacks,
  onset,
  ringing,
  analyze,
  bar,
  blank,
  check,
  drop,
  duration,
  ergo,
  fretEdit,
  name,
  pc,
  pitches,
  read,
  summary,
  tab,
  type Chord,
  type Project,
} from "./music";
import { midi } from "./midi";
import { edit, historyStep, resolveConflict, retry, useScore } from "./store";
import { alternatives } from "./voicings";
import {
  level,
  start,
  stop,
  currentSound,
  instruments,
  selectSound,
  previewNotes,
  stopPreview,
} from "./audio";
import { Roll } from "./Roll";
import "./style.css";

const Sheet = lazy(() => import("./Sheet"));
const num = (n: number) => String(n).padStart(2, "0");
function importMidi(bytes: Uint8Array, guitar: boolean): Promise<Project> {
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
function Field({
  value,
  save,
  label,
  type = "number",
  ...rest
}: {
  value: string | number;
  save: (v: string) => void;
  label: string;
  type?: string;
  placeholder?: string;
  className?: string;
}) {
  return (
    <input
      {...rest}
      key={value}
      type={type}
      aria-label={label}
      defaultValue={value}
      onFocus={(e) => e.target.select()}
      onBlur={(e) => {
        if (e.target.value !== String(value)) save(e.target.value);
        e.target.value = String(value);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.currentTarget.value = String(value);
          e.currentTarget.blur();
        }
      }}
    />
  );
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
  const [view, setView] = useState<View>("Split");
  const [neckClosed, foldNeck] = useState(false),
    [rollClosed, foldRoll] = useState(false);
  const [dragging, drag] = useState(""),
    [over, hover] = useState("");
  const [sound, setSound] = useState(currentSound);
  const { p, status, issue, remote, ready, undo, redo } = useScore();
  const [id, choose] = useState("c1"),
    [modal, show] = useState(""),
    [notice, tell] = useState(""),
    [incoming, preview] = useState<Project>(),
    [guitar, setGuitar] = useState(true);
  const [volume, setVol] = useState(65),
    [loop, setLoop] = useState(false),
    [metro, setMetro] = useState(false),
    [playing, setPlaying] = useState(false),
    [tick, setTick] = useState<number | null>(null);
  const [page, setPage] = useState(0),
    [solo, setSolo] = useState(false);
  const frame = useRef(0),
    pos = useRef(0),
    timer = useRef(0);
  const [cursor, setCursor] = useState({ id: "", t: 0 });
  function locate(id: string, t: number) {
    choose(id);
    setCursor({ id, t });
  }
  const cards = active(p),
    c = cards.find((v) => v.id === id) ?? cards[0],
    i = p.events.indexOf(c),
    a = analyze(c),
    times = attacks(c),
    position =
      cursor.id === c.id && times.includes(cursor.t)
        ? cursor.t
        : (times[0] ?? 0),
    moment = { ...c, notes: c.notes.filter((n) => ringing(n, position)) },
    e = ergo(moment, p),
    notes = pitches(c),
    shape = tab(c, position);
  const mains = p.events.filter((x) => x.role === "main"),
    parent = c.role === "main" ? c : p.events[i - 1],
    m = mains.indexOf(parent),
    ix = p.events.indexOf(parent),
    fill = p.events[ix + 1]?.role === "fill" ? p.events[ix + 1] : undefined;
  const source = mains.findIndex((v) => v.id === dragging),
    target = mains.findIndex((v) => v.id === over);
  const prev = cards[cards.indexOf(c) - 1],
    common = prev
      ? [...new Set(notes.filter((n) => pitches(prev).includes(n)))]
      : [];
  const last = cards.findLast((x) => x.notes.length) ?? cards[0];
  function message(s: string) {
    tell(s);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => tell(""), 5000);
  }
  function run(fn: () => void) {
    try {
      fn();
    } catch (err) {
      message(String(err));
    }
  }
  function change(fn: (q: Project, v: Chord) => void) {
    run(() => edit((q) => fn(q, q.events[i])));
  }
  function halt(reset = true) {
    cancelAnimationFrame(frame.current);
    stop();
    setPlaying(false);
    if (reset) {
      pos.current = 0;
      setTick(null);
    }
  }
  function play(one?: Chord) {
    if (playing && !one) {
      halt(false);
      return;
    }
    halt(!!one);
    const list = one ? [one] : loop && solo ? [c] : cards;
    const final = one ?? (loop && solo ? c : last);
    const end = Math.max(
      final.start + duration(p, p.events.indexOf(final)),
      ...list.map((v) =>
        v.notes.reduce(
          (max, n) =>
            Math.max(max, v.start + (n.offset ?? 0) + (n.length ?? 0)),
          0,
        ),
      ),
    );
    const begin = list[0].start;
    function launch(offset: number) {
      const now = start(p, list, offset, metro && !one);
      setPlaying(true);
      function render() {
        const at = Math.max(begin, now(end));
        if (at >= end) {
          if (loop && !one) launch(begin);
          else halt();
          return;
        }
        pos.current = at;
        setTick(at);
        frame.current = requestAnimationFrame(render);
      }
      render();
    }
    launch(one || pos.current >= end ? begin : Math.max(begin, pos.current));
  }
  useEffect(() => {
    halt();
  }, [p]);
  useEffect(() => {
    const card = document.querySelector<HTMLElement>(".card.selected");
    if (card) {
      const rect = card.getBoundingClientRect(),
        strip = card.parentElement!,
        r = strip.getBoundingClientRect();
      if (rect.left < r.left || rect.right > r.right)
        strip.scrollLeft += rect.left - r.left;
    }
    import.meta.hot?.send("score:select", { id: c.id });
  }, [c.id, c.start]);
  useEffect(() => {
    setPage(
      Math.max(0, Math.floor((Math.max(...shape.map((x) => x ?? 0)) - 1) / 12)),
    );
  }, [c.id, p.frets, position]);
  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLInputElement;
      if (modal) return;
      if (target.matches("input,select,textarea")) {
        if (
          !target.matches(".cell input") ||
          target.value !== target.defaultValue
        )
          return;
        if (ev.code === "Space") target.blur();
      }
      if (
        ev.code === "Space" &&
        !(ev.target as HTMLElement).matches(
          "[role=tab],.keys button,.sheet button",
        )
      ) {
        ev.preventDefault();
        play();
      }
      if (ev.key === "Escape") {
        stopPreview();
        halt();
      }
      if (
        (ev.metaKey || ev.ctrlKey) &&
        ["z", "y"].includes(ev.key.toLowerCase())
      ) {
        ev.preventDefault();
        historyStep(ev.shiftKey || ev.key.toLowerCase() === "y");
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function moveSlot(from: number, to: number) {
    if (from < 0 || to < 0 || from === to || !mains[to]) return;
    run(() => {
      edit((q) => {
        const index = q.events.findIndex((v) => v.id === mains[from].id);
        const group = q.events.splice(
          index,
          q.events[index + 1]?.role === "fill" ? 2 : 1,
        );
        const dest = q.events.findIndex((v) => v.id === mains[to].id);
        q.events.splice(
          from > to
            ? dest
            : dest + (q.events[dest + 1]?.role === "fill" ? 2 : 1),
          0,
          ...group,
        );
      });
      if (from !== m) choose(mains[from].id);
    });
  }
  function arrange(op: "delete" | "duplicate") {
    change((q) => {
      const size = fill ? 2 : 1;
      const items = q.events.splice(ix, size);
      if (op === "delete") {
        choose((q.events[ix] ?? q.events[0]).id);
        return;
      }
      if (op === "duplicate") {
        const copies = structuredClone(items);
        copies.forEach((x) => (x.id = crypto.randomUUID()));
        q.events.splice(ix, 0, ...items, ...copies);
        choose(copies[0].id);
        return;
      }
    });
  }
  function insert(after = ix + (fill ? 2 : 1)) {
    const v = blank(undefined, bar(p));
    change((q) => {
      q.events.splice(after, 0, v);
    });
    choose(v.id);
  }
  function fret(
    s: number,
    f: number | null,
    index = i,
    offset?: number,
    step?: number,
  ) {
    const t =
      offset ??
      moment.notes.find((n) => n.string === s)?.offset ??
      (shape[s] === null ? position : 0);
    run(() => {
      const next = edit((q) => fretEdit(q, q.events[index], s, f, t, step))
        .events[index];
      if (f !== null)
        previewNotes(
          next,
          next.notes.findIndex((n) => n.string === s && onset(n) === t),
        );
    });
  }
  function retune(t: number[]) {
    change((q) => {
      if (
        q.events.some((v) =>
          v.notes.some(
            (n) =>
              n.locked &&
              n.string !== undefined &&
              t[n.string] !== p.tuning[n.string],
          ),
        )
      )
        throw Error("Locked notes prevent retuning");
      q.tuning = t;
      for (const v of q.events)
        for (const n of v.notes)
          if (n.string !== undefined) n.pitch = t[n.string] + n.fret!;
    });
  }
  const tuning =
    p.tuning.join() === drop.join()
      ? "Drop D"
      : p.tuning.join() === [40, ...drop.slice(1)].join()
        ? "Standard"
        : "Custom";
  const startFret = page * 12,
    endFret = Math.min(startFret + 12, p.frets);
  const button = (
    title: string,
    icon: ReactNode,
    click: () => void,
    disabled = false,
    cls = "",
  ) => (
    <button
      className={cls}
      title={title}
      aria-label={title}
      onClick={click}
      disabled={disabled}
    >
      {icon}
    </button>
  );
  const copyTab = () =>
    navigator.clipboard
      .writeText(summary(p).split("\n").slice(-6).join("\n"))
      .then(() => message("Tab copied"))
      .catch(() => show("Export"));
  const showNeck = view === "Split" || view === "Fretboard";
  return (
    <>
      <header>
        <div className="brand">
          <AudioLines />
          Midial
        </div>
        <b className="divider" />
        <Field
          className="title"
          label="Project title"
          type="text"
          value={p.title}
          save={(v) => change((q) => (q.title = v))}
        />
        <Pencil size={13} />
        <div className="spacer" />
        <button
          className={"sync " + (issue || remote ? "error" : "")}
          onClick={() => show("Live files")}
        >
          <i />
          {status}
        </button>
        <b className="divider" />
        <button onClick={() => show("Import")}>
          <Upload />
          Import
        </button>
        <button className="raised" onClick={() => show("Export")}>
          <Download />
          Export
          <ChevronDown />
        </button>
      </header>
      {(issue || remote) && (
        <aside>
          {issue ||
            "The file changed while you were editing. Choose which version to keep."}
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
          <button
            onClick={() => download("draft.json", JSON.stringify(p, null, 2))}
          >
            Save draft
          </button>
        </aside>
      )}
      <main>
        <div className="transport panel">
          {button(
            playing ? "Pause" : "Play",
            playing ? (
              <Pause fill="currentColor" />
            ) : (
              <Play fill="currentColor" />
            ),
            () => play(),
            false,
            "primary",
          )}
          {button("Stop", <Square fill="currentColor" />, () => {
            stopPreview();
            halt();
          })}
          {button(
            "Loop",
            <Repeat2 />,
            () => {
              halt();
              setLoop(!loop);
            },
            false,
            loop ? "on" : "",
          )}
          {loop && (
            <select
              aria-label="Loop range"
              value={solo ? "one" : "all"}
              onChange={(e) => {
                halt();
                setSolo(e.target.value === "one");
              }}
            >
              <option value="all">All</option>
              <option value="one">Chord</option>
            </select>
          )}
          <b className="divider" />
          <strong className="counter">
            {num(1 + Math.floor((tick ?? 0) / bar(p)))}
            <em>.</em>
            {num(1 + Math.floor(((tick ?? 0) % bar(p)) / p.ppq))}
            <em>.</em>
            {String(Math.max(0, Math.floor((tick ?? 0) % p.ppq))).padStart(
              3,
              "0",
            )}
          </strong>
          <b className="divider" />
          <label>
            <Field
              label="Tempo"
              value={p.tempo}
              save={(v) => change((q) => (q.tempo = +v))}
            />{" "}
            BPM
          </label>
          <strong>{p.timeSignature.join(" / ")}</strong>
          {button(
            "Metronome",
            <Metronome />,
            () => setMetro(!metro),
            false,
            metro ? "on" : "",
          )}
          <div className="spacer" />
          <label className="sound">
            Sound
            <select
              aria-label="Sound"
              value={sound}
              onChange={(e) => {
                selectSound(e.target.value);
                setSound(e.target.value);
                if (!playing)
                  previewNotes(
                    c.notes.length ? c : { ...c, notes: [{ pitch: 60 }] },
                    0,
                  );
              }}
            >
              {instruments.map((key) => (
                <option key={key}>{key}</option>
              ))}
            </select>
          </label>
          <Volume2 />
          <input
            aria-label="Volume"
            type="range"
            value={volume}
            onChange={(e) => {
              setVol(+e.target.value);
              level(+e.target.value / 100);
            }}
          />
          <b className="divider" />
          {button("Undo", <Undo2 />, () => historyStep(), !undo)}
          {button("Redo", <Redo2 />, () => historyStep(true), !redo)}
        </div>
        <section className="progress">
          <div className="heading">
            <h2>
              <Layers />
              Progression
            </h2>
            <span className="count">{mains.length} slots</span>
            <div className="spacer" />
            {button("Move left", <ChevronLeft />, () => moveSlot(m, m - 1), !m)}
            {button(
              "Move right",
              <ChevronRight />,
              () => moveSlot(m, m + 1),
              m === mains.length - 1,
            )}
            {button("Duplicate", <Copy />, () => arrange("duplicate"))}
            {button(
              "Delete chord",
              <Trash2 />,
              () => arrange("delete"),
              mains.length === 1,
            )}
            <b className="divider" />
            <button onClick={() => insert()}>
              <Plus />
              Add chord
            </button>
          </div>
          <div className="cards">
            {cards.map((v, k) => {
              const j = mains.indexOf(v),
                owner = j < 0 ? cards[k - 1] : v,
                b = pitches(v)[0],
                selected = c === v;
              return (
                <div
                  key={v.id}
                  draggable={j >= 0}
                  onDragStart={(ev) => {
                    if (j < 0) return;
                    ev.dataTransfer.effectAllowed = "move";
                    ev.dataTransfer.setData("text/plain", v.id);
                    drag(v.id);
                  }}
                  onDragEnd={() => {
                    drag("");
                    hover("");
                  }}
                  onDragOver={(ev) => {
                    if (source < 0) return;
                    ev.preventDefault();
                    ev.dataTransfer.dropEffect = "move";
                    hover(owner.id);
                    const strip = ev.currentTarget.parentElement!,
                      rect = strip.getBoundingClientRect();
                    if (ev.clientX < rect.left + 40) strip.scrollLeft -= 36;
                    if (ev.clientX > rect.right - 40) strip.scrollLeft += 36;
                  }}
                  onDrop={(ev) => {
                    if (source < 0) return;
                    ev.preventDefault();
                    moveSlot(source, mains.indexOf(owner));
                    drag("");
                    hover("");
                  }}
                  className={
                    "card color" +
                    (mains.indexOf(owner) % 4) +
                    (owner.id === dragging
                      ? " moving"
                      : owner.id === over
                        ? source < target
                          ? " after"
                          : " before"
                        : "") +
                    (selected ? " selected" : "") +
                    (b === undefined ? " empty" : "") +
                    (tick !== null &&
                    tick >= v.start &&
                    tick < v.start + duration(p, p.events.indexOf(v))
                      ? " sounding"
                      : "")
                  }
                >
                  {j >= 0 && <GripVertical className="grip" aria-hidden />}
                  <button
                    title={
                      j >= 0
                        ? "Drag to reorder · Double-click for settings"
                        : "Moves with the preceding slot"
                    }
                    className="pick"
                    onClick={() => choose(v.id)}
                    onDoubleClick={() => show("Chord settings")}
                  >
                    <small>{j < 0 ? "FILL" : num(j + 1)}</small>
                    {b === undefined && !v.label ? (
                      <Plus />
                    ) : (
                      <>
                        <strong>{v.label || analyze(v).label}</strong>
                        <span>
                          {b === undefined ? "—" : name(b)} ·{" "}
                          {
                            +(
                              duration(p, p.events.indexOf(v)) / bar(p)
                            ).toFixed(2)
                          }{" "}
                          bar
                          {duration(p, p.events.indexOf(v)) === bar(p)
                            ? ""
                            : "s"}
                        </span>
                      </>
                    )}
                  </button>
                  {b !== undefined &&
                    button(
                      "Audition " + (k + 1),
                      <Play fill="currentColor" />,
                      () => {
                        choose(v.id);
                        play(v);
                      },
                      false,
                      "mini",
                    )}
                </div>
              );
            })}
          </div>
        </section>
        <Views
          view={view}
          select={(v) => {
            setView(v);
            if (v === "Fretboard" || v === "Split") foldNeck(false);
            if (v === "Piano roll" || v === "Split") foldRoll(false);
          }}
        />
        <div
          id="workspace"
          role="tabpanel"
          aria-label={view}
          className={view === "Split" ? "split" : "single"}
        >
          <div
            className={
              "middle color" +
              (m % 4) +
              (showNeck && neckClosed ? " folded" : "")
            }
          >
            {view === "Tablature" ? (
              <Tablature
                p={p}
                current={c}
                choose={choose}
                locate={locate}
                fret={fret}
                copy={copyTab}
                tick={tick}
              />
            ) : view === "Sheet music" ? (
              <Suspense fallback={<p>Loading sheet music…</p>}>
                <Sheet
                  run={run}
                  p={p}
                  current={c}
                  choose={choose}
                  tick={tick}
                />
              </Suspense>
            ) : !showNeck ? null : (
              <section className="panel guitar">
                <div className="heading">
                  <button
                    aria-label={
                      (neckClosed ? "Expand" : "Collapse") + " fretboard"
                    }
                    aria-expanded={!neckClosed}
                    onClick={() => foldNeck(!neckClosed)}
                  >
                    {neckClosed ? <ChevronDown /> : <ChevronUp />}
                  </button>
                  <h2>
                    <Music2 />
                    Fretboard
                  </h2>
                  {times.length > 1 && (
                    <select
                      aria-label="Fretboard attack"
                      value={position}
                      onChange={(e) => locate(c.id, +e.target.value)}
                    >
                      {times.map((t) => (
                        <option key={t} value={t}>
                          Beat {+(1 + t / p.ppq).toFixed(3)}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    onClick={() => show("Guitar settings")}
                    className="raised"
                  >
                    {tuning}
                    <ChevronDown />
                  </button>
                  <div className="spacer" />
                  {button(
                    "Previous frets",
                    <ChevronLeft />,
                    () => setPage(page - 1),
                    !page,
                  )}
                  <span>
                    Frets {startFret + 1}–{endFret}
                  </span>
                  {button(
                    "Next frets",
                    <ChevronRight />,
                    () => setPage(page + 1),
                    endFret >= p.frets,
                  )}
                  <b className="divider" />
                  {button("Copy tab", <Copy />, copyTab)}
                  {button("Guitar settings", <Settings2 />, () =>
                    show("Guitar settings"),
                  )}
                </div>
                <div className="neck" hidden={neckClosed}>
                  <div className="string numbers">
                    <span>Tab</span>
                    <span /> <span>0</span>
                    {Array.from({ length: endFret - startFret }, (_, k) => (
                      <span key={k}>{k + startFret + 1}</span>
                    ))}
                  </div>
                  {[5, 4, 3, 2, 1, 0].map((s) => (
                    <div
                      key={s}
                      className="string"
                      style={
                        {
                          "--gauge": 1 + (5 - s) * 0.32 + "px",
                        } as React.CSSProperties
                      }
                    >
                      <Field
                        className={shape[s] === null ? "muted" : ""}
                        label={name(p.tuning[s]) + " fret"}
                        type="text"
                        value={shape[s] ?? "×"}
                        save={(v) =>
                          fret(s, /^(x|×|-|)$/i.test(v) ? null : Number(v))
                        }
                      />
                      <span>{pc(p.tuning[s])}</span>
                      {Array.from(
                        { length: endFret - startFret + 1 },
                        (_, k) => {
                          const f = k ? startFret + k : 0,
                            hit = f === shape[s];
                          return (
                            <button
                              key={f}
                              className={
                                (k ? "wire" : "open") + (hit ? " hit" : "")
                              }
                              title={name(p.tuning[s]) + " fret " + f}
                              onClick={() => fret(s, hit ? null : f)}
                            >
                              {hit ? (
                                <b>{pc(p.tuning[s] + f)}</b>
                              ) : !k ? (
                                shape[s] === null ? (
                                  "×"
                                ) : (
                                  "○"
                                )
                              ) : null}
                              {((s === 3 && [3, 5, 7, 9].includes(f % 12)) ||
                                ([2, 4].includes(s) &&
                                  k > 0 &&
                                  f % 12 === 0)) && <i />}
                            </button>
                          );
                        },
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
            <section className="panel inspector">
              <div className="heading">
                <h2>
                  <SlidersHorizontal />
                  Inspector
                </h2>
                <div className="spacer" />
                <button
                  disabled={times.length > 1}
                  title={
                    times.length > 1
                      ? "Shapes require a single attack"
                      : undefined
                  }
                  className="raised"
                  onClick={() => show("Fingerings")}
                >
                  Shapes
                </button>
                {button("Chord settings", <Settings2 />, () =>
                  show("Chord settings"),
                )}
              </div>
              <div className="info">
                <div className="chord">
                  <strong>{c.label || a.label}</strong>
                  <small>{c.label ? "Custom" : "Inferred"}</small>
                  <div className="spacer" />
                  {button(
                    "Audition chord",
                    <Headphones />,
                    () => play(c),
                    !notes.length,
                    "listen",
                  )}
                </div>
                <div className="pills">
                  {notes.map((n, j) => (
                    <span
                      key={j}
                      title={
                        [
                          "1",
                          "♭2",
                          "2",
                          "♭3",
                          "3",
                          "4",
                          "#4",
                          "5",
                          "♭6",
                          "6",
                          "♭7",
                          "7",
                        ][(n - a.root + 12) % 12]
                      }
                    >
                      {name(n)}
                    </span>
                  ))}
                </div>
                <div className="metrics">
                  <div>
                    Bass<b>{notes.length ? name(notes[0]) : "—"}</b>
                  </div>
                  <div>
                    Span
                    <b>
                      {e.span} fret{e.span === 1 ? "" : "s"}
                    </b>
                  </div>
                  <div>
                    Fingers<b>~{e.fingers}</b>
                  </div>
                </div>
                <div className="hint">
                  {e.warnings.length
                    ? "⚠ " + e.warnings.join(" · ")
                    : "Common tones · " + (common.map(name).join(", ") || "—")}
                </div>
              </div>
            </section>
          </div>
          {(view === "Split" || view === "Piano roll") && (
            <>
              <Roll
                closed={rollClosed}
                toggle={() => foldRoll(!rollClosed)}
                p={p}
                current={c}
                choose={choose}
                tick={tick}
                run={run}
              />
              <footer hidden={rollClosed}>
                Double-click to add a note · Drag to move · Drag right edge to
                resize · Shift to select multiple · Delete to remove
              </footer>
            </>
          )}
        </div>
      </main>
      {modal && (
        <Modal title={modal} close={() => show("")}>
          {modal === "Fingerings" && (
            <>
              <p>
                Same pitches · {notes.map(name).join(" ")}
                <br />
                Frets run low to high. Locked notes stay in place. Playability
                is estimated.
              </p>
              {alternatives(p, c, prev).length === 0 && (
                <p>No other shape fits these pitches and constraints.</p>
              )}
              {alternatives(p, c, prev).map((v) => (
                <label key={v.tab}>
                  {v.tab}
                  <button
                    onClick={() => {
                      change((_, x) => (x.notes = v.notes));
                      show("");
                    }}
                  >
                    Apply
                  </button>
                </label>
              ))}
            </>
          )}
          {modal === "Live files" && (
            <>
              <p>
                {import.meta.hot
                  ? "Browser edits save to live/project.json. Edit that same file from your harness. Valid changes appear automatically and can be undone."
                  : "Static mode saves in this browser. Run npm start locally for live files."}
              </p>
              <p>
                Read live/session.json for the selected chord and revision. Send
                a revision-checked change through live/edit.json. See
                live/README.md for examples.
              </p>
              <p>
                Read live/summary.txt for pitches and tab. Use live/project.mid
                for playback. Both are generated and replaced on save.
              </p>
              <code>live/project.json</code>
            </>
          )}
          {modal === "Export" && (
            <>
              {["MIDI", "JSON", "Tab", "Summary"].map((v, j) => (
                <button
                  key={v}
                  onClick={() => {
                    download(
                      p.title + [".mid", ".json", ".tab.txt", ".txt"][j],
                      j === 0
                        ? midi(p)
                        : j === 1
                          ? JSON.stringify(p, null, 2)
                          : j === 2
                            ? summary(p).split("\n").slice(-6).join("\n")
                            : summary(p),
                    );
                    show("");
                  }}
                >
                  <Download />
                  {v}
                </button>
              ))}
            </>
          )}
          {modal === "Import" && (
            <>
              <p>
                Choose JSON or MIDI up to 2 MB. MIDI merges tracks by bar and
                uses the initial tempo and meter. Controllers, instrument data
                and later tempo changes are ignored.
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
                  const f = e.target.files?.[0];
                  preview(undefined);
                  if (!f) return;
                  try {
                    if (f.size > 2e6) throw Error("2 MB limit");
                    if (/\.json$/i.test(f.name)) preview(read(await f.text()));
                    else {
                      const q = await importMidi(
                        new Uint8Array(await f.arrayBuffer()),
                        guitar,
                      );
                      q.title = f.name.slice(0, 120);
                      preview(q);
                    }
                  } catch (e) {
                    message(String(e));
                  }
                }}
              />
              {incoming && (
                <>
                  <pre>{summary(incoming).slice(0, 1200)}</pre>
                  <button
                    className="primary"
                    onClick={() => {
                      edit((q) => {
                        for (const key of Object.keys(q))
                          Reflect.deleteProperty(q, key);
                        Object.assign(q, check(structuredClone(incoming)));
                      });
                      choose(incoming.events[0].id);
                      preview(undefined);
                      show("");
                    }}
                  >
                    Replace current project
                  </button>
                </>
              )}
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
          {modal === "Chord settings" && (
            <>
              <p>
                Inferred ·{" "}
                {a.candidates.map((x) => x.label).join(" / ") || a.label} ·
                Common tones {common.map(name).join(" ") || "—"}
              </p>
              <label>
                Custom label
                <Field
                  label="Custom label"
                  type="text"
                  value={c.label ?? ""}
                  placeholder={a.label}
                  save={(v) => change((_, x) => (x.label = v))}
                />
              </label>
              <label>
                Duration in ticks
                <Field
                  label="Duration"
                  value={c.duration}
                  save={(v) => change((_, x) => (x.duration = +v))}
                />
              </label>
              <label>
                Velocity
                <Field
                  label="Chord velocity"
                  value={c.velocity}
                  save={(v) => change((_, x) => (x.velocity = +v))}
                />
              </label>
              <label>
                Strum ticks (negative for up)
                <Field
                  label="Strum"
                  value={c.strum ?? 0}
                  save={(v) => change((_, x) => (x.strum = +v))}
                />
              </label>
              <label>
                Fill after slot {m + 1}
                <select
                  value={fill?.mode ?? "off"}
                  onChange={(ev) => {
                    const mode = ev.target.value as Chord["mode"];
                    change((q) => {
                      if (!fill)
                        q.events.splice(ix + 1, 0, {
                          ...blank(
                            undefined,
                            Math.max(1, Math.min(p.ppq, parent.duration - 1)),
                          ),
                          role: "fill",
                        });
                      q.events[ix + 1].mode = mode;
                    });
                    if (mode === "off") choose(parent.id);
                  }}
                >
                  <option value="off">Disabled</option>
                  <option value="split">Subdivide</option>
                  <option value="add">Add time</option>
                </select>
              </label>
              <button onClick={() => play(c)}>
                <Play />
                Audition
              </button>
            </>
          )}
          {notice && <div role="alert">{notice}</div>}
        </Modal>
      )}
      {notice && !modal && <output>{notice}</output>}
      {!ready && !issue && <output>Opening score…</output>}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
