import { useSelection } from "./selection";
import { Board } from "./Board";
import { Tracks } from "./Tracks";
import {
  Tablature,
  Widgets,
  Views,
  loadViews,
  loadLayout,
  type View,
} from "./Views";
import { Messages } from "./Messages";
import { MessageSquare } from "lucide-react";
import {
  lazy,
  Suspense,
  useMemo,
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
  parts,
  lanes,
  enableTracks,
  performance as mixNotes,
  active,
  attacks,
  onset,
  ringing,
  analyze,
  bar,
  blank,
  emptyProject,
  seed,
  sounds,
  check,
  drop,
  duration,
  ergo,
  fretEdit,
  names,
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
import {
  edit,
  editTrack,
  selectTrack,
  trackProject,
  historyStep,
  resolveConflict,
  retry,
  useScore,
} from "./store";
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
function Harmony({ p, at }: { p: Project; at: number }) {
  const all = useMemo(() => mixNotes(p), [p]);
  const notes = all.filter((n) => n.start <= at && at < n.start + n.length);
  const chord = { ...blank("live"), notes };
  const analysis = analyze(chord);
  const tones = pitches(chord);
  return (
    <section className="panel harmony">
      <Music2 />
      Harmony{" "}
      <strong>
        {analysis.candidates.map((v) => v.label).join(" / ") || analysis.label}
      </strong>
      <span>{tones.map(name).join(" · ")}</span>
      {tones.length > 1 && (
        <span>
          From bass ·{" "}
          {[
            ...new Set(
              tones.map(
                (t) =>
                  [
                    "1",
                    "♭2",
                    "2",
                    "♭3",
                    "3",
                    "4",
                    "♯4",
                    "5",
                    "♭6",
                    "6",
                    "♭7",
                    "7",
                  ][(t - tones[0]) % 12],
              ),
            ),
          ].join(" ")}
        </span>
      )}
    </section>
  );
}
const scales = {
  Major: [0, 2, 4, 5, 7, 9, 11],
  Minor: [0, 2, 3, 5, 7, 8, 10],
  Dorian: [0, 2, 3, 5, 7, 9, 10],
  Lydian: [0, 2, 4, 6, 7, 9, 11],
  Mixolydian: [0, 2, 4, 5, 7, 9, 10],
  "Minor pentatonic": [0, 3, 5, 7, 10],
  "Harmonic minor": [0, 2, 3, 5, 7, 8, 11],
};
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
const selectedTab = (p: Project) =>
  summary({
    ...p,
    schemaVersion: 1,
    selectedTrack: undefined,
    tracks: ["Guitar"],
  })
    .split("\n")
    .slice(-6)
    .join("\n");

function TrackEditor({
  p,
  index,
  view,
  cursor,
  locate,
  choose,
  guide,
  tick,
  run,
  focusTrack,
  instrument,
  tuning,
  show,
  message,
  seek,
  extent,
  zoom,
  setZoom,
}: {
  p: Project;
  index: number;
  view: View;
  cursor?: { id: string; t: number };
  locate: (id: string, t: number) => void;
  choose: (id: string) => void;
  guide?: number[];
  tick: number | null;
  run: (fn: () => void) => void;
  focusTrack: (i: number, roll?: boolean, t?: number) => void;
  instrument: string;
  tuning: string;
  show: (v: string) => void;
  message: (v: string) => void;
  seek: (t: number) => void;
  extent: number;
  zoom: number;
  setZoom: (z: number) => void;
}) {
  const [page, setPage] = useState(0),
    [neckClosed, foldNeck] = useState(false),
    [rollClosed, foldRoll] = useState(false);
  const selection = useSelection(p, run, locate);
  const showNeck = view === "Fretboard",
    cards = active(p),
    c = cards.find((v) => v.id === cursor?.id) ?? cards[0],
    i = p.events.indexOf(c),
    m = index;
  const times = attacks(c),
    position =
      cursor?.id === c.id && times.includes(cursor.t)
        ? cursor.t
        : (times[0] ?? 0),
    shape = tab(c, position),
    moment = { ...c, notes: c.notes.filter((n) => ringing(n, position)) };
  const edit = (fn: (q: Project) => void) => editTrack(index, fn);
  useEffect(() => {
    setPage(
      Math.max(0, Math.floor((Math.max(...shape.map((x) => x ?? 0)) - 1) / 12)),
    );
  }, [c.id, p.frets, position]);

  const startFret = page * 12,
    endFret = Math.min(startFret + 12, p.frets);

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

  const copyTab = () =>
    navigator.clipboard
      .writeText(selectedTab(p))
      .then(() => message("Tab copied"))
      .catch(() => show("Export"));

  return (
    <div
      id={"workspace-" + index}
      role="tabpanel"
      aria-label={view}
      className="single"
    >
      <div
        className={
          "middle color" + (m % 4) + (showNeck && neckClosed ? " folded" : "")
        }
      >
        {view === "Tablature" ? (
          <Tablature
            selection={selection}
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
              selection={selection}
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
                aria-label={(neckClosed ? "Expand" : "Collapse") + " fretboard"}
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
            <div
              className="neck"
              onPointerDown={selection.guitar}
              hidden={neckClosed}
            >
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
                  {Array.from({ length: endFret - startFret + 1 }, (_, k) => {
                    const f = k ? startFret + k : 0,
                      hit = f === shape[s],
                      note = hit
                        ? moment.notes.find((n) => n.string === s)
                        : undefined;
                    return (
                      <button
                        key={f}
                        data-string={s}
                        data-time={0}
                        data-fret={f}
                        data-event={i}
                        data-note={note ? c.notes.indexOf(note) : undefined}
                        className={
                          (k ? "wire" : "open") +
                          (hit ? " hit" : "") +
                          (note && selection.notes.includes(note)
                            ? " picked"
                            : "")
                        }
                        title={name(p.tuning[s]) + " fret " + f}
                        onClick={(e) => {
                          if (
                            !e.shiftKey &&
                            !(hit && selection.notes.length > 1)
                          )
                            fret(s, hit ? null : f);
                        }}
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
                          ([2, 4].includes(s) && k > 0 && f % 12 === 0)) && (
                          <i />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
      {view === "Piano roll" && (
        <>
          <Roll
            selection={selection}
            focusTrack={focusTrack}
            zoom={zoom}
            setZoom={setZoom}
            extent={extent}
            instrument={instrument}
            guide={guide}
            seek={(t) => {
              seek(t);
              const event = cards.findLast((v) => v.start <= t);
              if (event) locate(event.id, t - event.start);
            }}
            locate={locate}
            closed={rollClosed}
            toggle={() => foldRoll(!rollClosed)}
            p={p}
            current={c}
            choose={choose}
            tick={tick}
            run={run}
          />
        </>
      )}
    </div>
  );
}
function App() {
  const [root, setRoot] = useState(0),
    [scale, setScale] = useState<keyof typeof scales>("Major");
  const guide = scales[scale].map((n) => (n + root) % 12);
  const [audible, setAudible] = useState<Project>();
  const [layout, setLayout] = useState(loadLayout);
  const panel = (w: (typeof layout.panels)[number]) =>
    layout.panels.includes(w);
  const [comparison, compare] = useState("");

  const [chat, setChat] = useState(false);
  const [modes, setModes] = useState<View[]>(loadViews);
  useEffect(() => {
    localStorage.setItem("midial-views", JSON.stringify(modes));
  }, [modes]);

  const [dragging, drag] = useState(""),
    [over, hover] = useState("");
  const [sound, setSound] = useState(currentSound);
  const { p, status, issue, remote, ready, undo, redo } = useScore();
  const selected = p.selectedTrack ?? 0;
  const view = modes[selected] ?? "Piano roll";
  function setView(v: View, index = selected) {
    setModes((prev) =>
      Array.from({ length: parts(p).length }, (_, i) =>
        i === index ? v : (prev[i] ?? "Piano roll"),
      ),
    );
  }
  const focused = useRef<Project | undefined>(undefined);
  function focusTrack(index: number, roll = false, at?: number) {
    if (roll) setView("Piano roll", index);
    if (index !== selected)
      run(() => {
        const next = selectTrack(index);
        if (!comparison && !(loop && solo)) focused.current = next;
        if (at !== undefined) {
          const target =
            active(next).findLast((v) => v.start <= at) ?? next.events[0];
          locate(target.id, Math.max(0, at - target.start), index);
        }
      });
  }
  const trackSound = parts(p)[selected].sound;
  useEffect(() => {
    if (trackSound && instruments.includes(trackSound)) {
      selectSound(trackSound);
      setSound(trackSound);
    }
  }, [trackSound, selected]);
  const [modal, show] = useState(""),
    [notice, tell] = useState(""),
    [incoming, preview] = useState<Project>(),
    [guitar, setGuitar] = useState(true);
  const [volume, setVol] = useState(65),
    [loop, setLoop] = useState(false),
    [metro, setMetro] = useState(false),
    [playing, setPlaying] = useState(false),
    [tick, setTick] = useState<number | null>(null);
  const [solo, setSolo] = useState(false);
  const frame = useRef(0),
    pos = useRef(0),
    timer = useRef(0);
  const [positions, setPositions] = useState<
    Record<number, { id: string; t: number }>
  >({});
  const cursor = positions[selected] ?? { id: "", t: 0 },
    id = cursor.id;
  function locate(id: string, t: number, index = selected) {
    setPositions((prev) => ({ ...prev, [index]: { id, t } }));
  }
  function choose(id: string) {
    locate(id, 0);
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
    notes = pitches(c);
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
    compare("");
    setAudible(undefined);
    setPlaying(false);
    if (reset) {
      pos.current = 0;
      setTick(null);
    }
  }
  function audition(project: Project, mode: string, ids: string[]) {
    halt();
    if (!mode || comparison === mode) return;
    const events = active(project);
    const targets = events.filter((v) => ids.includes(v.id));
    const focus = targets.length ? targets : events;
    const first = focus[0],
      final = focus.at(-1)!;
    const begin = first.start;
    const end = Math.max(
      final.start + duration(project, project.events.indexOf(final)),
      ...focus.flatMap((v) =>
        sounds(project, v).map((n) => n.start + n.length),
      ),
    );
    const clock = start(project, events, begin, false, true);
    compare(mode);
    setAudible(project);
    setPlaying(true);
    const step = () => {
      const t = clock(end);
      if (t >= end) {
        halt();
        return;
      }
      setTick(Math.max(begin, t));
      frame.current = requestAnimationFrame(step);
    };
    step();
  }
  function play(one?: Chord) {
    if (playing && !one) {
      halt(!!comparison);
      return;
    }
    halt(!!one);
    const list = one ? [one] : loop && solo ? [c] : cards;
    const final = one ?? (loop && solo ? c : last);
    const end = Math.max(
      one || (loop && solo)
        ? 0
        : mixNotes(p).reduce((max, n) => Math.max(max, n.start + n.length), 0),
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
      const now = start(
        p,
        list,
        offset,
        metro && !one,
        !one && !(loop && solo),
      );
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
    if (focused.current !== p) halt();
    focused.current = undefined;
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
  }, [c.id, c.start, selected]);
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
        !(ev.target as HTMLElement).matches("button,summary")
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
  function retune(t: number[]) {
    change((q) => {
      if (
        lanes(q)
          .flatMap((l) => l.score.events)
          .some((v) =>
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
      for (const v of lanes(q).flatMap((l) => l.score.events))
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
  const [resetKey, reset] = useState(0),
    [zoom, setZoom] = useState(4);
  const projects = useMemo(
    () => parts(p).map((_, i) => trackProject(p, i)),
    [p],
  );
  const extent = useMemo(
    () =>
      Math.max(
        ...projects.map((project) => {
          const last = active(project).at(-1)!;
          return last.start + duration(project, project.events.indexOf(last));
        }),
      ),
    [projects],
  );
  function syncScroll(e: React.UIEvent<HTMLElement>) {
    const src = e.target as HTMLElement;
    if (!src.classList.contains("scroll")) return;
    const range = src.scrollWidth - src.clientWidth;
    if (!range) return;
    e.currentTarget.querySelectorAll<HTMLElement>(".scroll").forEach((el) => {
      const next = ((el.scrollWidth - el.clientWidth) * src.scrollLeft) / range;
      if (el !== src && Math.abs(el.scrollLeft - next) > 1)
        el.scrollLeft = next;
    });
  }
  return (
    <>
      <header>
        <div className="brand">
          <AudioLines />
          Midial
        </div>
        <b className="divider" />
        <div className="transport">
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
        <Widgets
          layout={layout}
          save={(next) => {
            setLayout(next);
            localStorage.setItem("midial-layout", JSON.stringify(next));
          }}
          reset={() => {
            for (const key of [
              "midial-layout",
              "midial-board-v1",
              "midial-tracks-v1",
            ])
              localStorage.removeItem(key);
            setLayout(loadLayout());
            setModes([]);
            setZoom(4);
            reset((n) => n + 1);
          }}
        />
        <div className="spacer" />
        <b className="divider" />
        {import.meta.hot && (
          <button
            aria-expanded={chat}
            aria-controls="chat"
            onClick={() => setChat(!chat)}
          >
            <MessageSquare />
            Chat
          </button>
        )}
        <button onClick={() => show("New project")}>New</button>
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
      <main className={chat ? "chat-open" : ""}>
        <div
          className={
            "studio" +
            (layout.columns ? " columns" : "") +
            (layout.hideRail ? " no-rail" : "")
          }
        >
          <div className="rail" hidden={layout.hideRail}>
            <div className="project-line">
              {" "}
              <Field
                className="title"
                label="Project title"
                type="text"
                value={p.title}
                save={(v) => change((q) => (q.title = v))}
              />
              <Pencil size={13} />
            </div>
            <Tracks
              p={p}
              run={run}
              focus={(i) => {
                focusTrack(i);
                document
                  .querySelector('[data-widget="Track ' + (i + 1) + '"]')
                  ?.scrollIntoView({ block: "nearest" });
              }}
              onDelete={(index) => {
                setModes((prev) => prev.filter((_, i) => i !== index));
                setPositions({});
              }}
              soundControl={
                <label className="sound">
                  Sound
                  <select
                    aria-label="Sound"
                    value={sound}
                    onChange={(e) => {
                      selectSound(e.target.value);
                      setSound(e.target.value);
                      if (p.schemaVersion === 2)
                        change((q) => {
                          enableTracks(q)[selected].sound = e.target.value;
                        });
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
              }
            />
            <button
              className={"sync " + (issue || remote ? "error" : "")}
              onClick={() => show("Live files")}
            >
              <i />
              {status}
            </button>
          </div>
          <section
            className="editor"
            aria-label="Instrument editor"
            onScrollCapture={syncScroll}
          >
            <Board
              key={resetKey}
              headers={Object.fromEntries(
                projects.map((project, index) => {
                  const label = "Track " + (index + 1),
                    track = parts(p)[index];
                  return [
                    label,
                    {
                      title: index + 1 + " · " + track.name,
                      index,
                      selected: index === selected,
                      focus: () => focusTrack(index),
                      controls: (
                        <Views
                          index={index}
                          view={modes[index] ?? "Piano roll"}
                          select={(v) => setView(v, index)}
                        />
                      ),
                    },
                  ];
                }),
              )}
              items={Object.fromEntries(
                projects.map((project, index) => [
                  "Track " + (index + 1),
                  <TrackEditor
                    p={project}
                    index={index}
                    view={modes[index] ?? "Piano roll"}
                    cursor={positions[index]}
                    locate={(id, t) => locate(id, t, index)}
                    choose={(id) => locate(id, 0, index)}
                    guide={panel("Scale guide") ? guide : undefined}
                    tick={tick}
                    run={run}
                    focusTrack={focusTrack}
                    instrument={parts(p)[index].sound ?? sound}
                    tuning={tuning}
                    show={show}
                    message={message}
                    seek={(t) => {
                      halt();
                      pos.current = t;
                      setTick(t);
                    }}
                    extent={extent}
                    zoom={zoom}
                    setZoom={setZoom}
                  />,
                ]),
              )}
            />
          </section>
        </div>
        <Board
          key={resetKey}
          items={{
            Progression: panel("Progression") && (
              <section className="progress">
                <div className="heading">
                  <h2>
                    <Layers />
                    Progression
                  </h2>
                  <span className="count">{mains.length} slots</span>
                  <div className="spacer" />
                  {button(
                    "Move left",
                    <ChevronLeft />,
                    () => moveSlot(m, m - 1),
                    !m,
                  )}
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
                          if (ev.clientX < rect.left + 40)
                            strip.scrollLeft -= 36;
                          if (ev.clientX > rect.right - 40)
                            strip.scrollLeft += 36;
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
                        {j >= 0 && (
                          <GripVertical className="grip" aria-hidden />
                        )}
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
            ),
            Harmony: panel("Harmony") && (
              <Harmony p={audible ?? p} at={tick ?? c.start + position} />
            ),
            "Scale guide": panel("Scale guide") && (
              <section className="panel harmony">
                Scale guide
                <select
                  aria-label="Scale root"
                  value={root}
                  onChange={(e) => setRoot(+e.target.value)}
                >
                  {names.map((n, j) => (
                    <option key={n} value={j}>
                      {n}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Scale mode"
                  value={scale}
                  onChange={(e) =>
                    setScale(e.target.value as keyof typeof scales)
                  }
                >
                  {Object.keys(scales).map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
                <strong>{guide.map(pc).join(" · ")}</strong>
              </section>
            ),
            Inspector: panel("Inspector") && (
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
                      : "Common tones · " +
                        (common.map(name).join(", ") || "—")}
                  </div>
                </div>
              </section>
            ),
            "Editing tips": panel("Editing tips") && (
              <footer>
                Double-click to add a note · Drag to move · Drag right edge to
                resize · Shift to select multiple · Delete to remove
              </footer>
            ),
          }}
        />
      </main>
      {chat && (
        <Messages
          original={p}
          audition={audition}
          comparison={comparison}
          close={() => {
            if (comparison) halt();
            setChat(false);
          }}
          eventId={c.id}
          context={[
            p.title,
            parts(p)[selected].name,
            view,
            "Bar " +
              (1 +
                Math.floor(
                  (c.start + (cursor.id === c.id ? cursor.t : position)) /
                    bar(p),
                )),
            c.id + " +" + (cursor.id === c.id ? cursor.t : position) + " ticks",
            panel("Scale guide") ? pc(root) + " " + scale : "",
          ]
            .filter(Boolean)
            .join(" · ")}
          ready={ready && !issue && !remote && status === "Live files"}
        />
      )}
      {modal && (
        <Modal title={modal} close={() => show("")}>
          {modal === "New project" && (
            <>
              <p>
                This replaces the live score. Download a copy of {p.title} to
                keep it. You can also undo this change.
              </p>
              <button
                className="raised"
                onClick={() =>
                  download(p.title + ".json", JSON.stringify(p, null, 2))
                }
              >
                <Download />
                Save current JSON
              </button>
              {[emptyProject, seed].map((make, j) => (
                <button
                  key={j}
                  className={j ? "" : "primary"}
                  onClick={() => {
                    const next = make();
                    edit((q) => {
                      for (const key of Object.keys(q))
                        Reflect.deleteProperty(q, key);
                      Object.assign(q, next);
                    });
                    locate(next.events[0].id, 0);
                    setModes([]);
                    setPositions({});
                    show("");
                  }}
                >
                  {j ? "Afterglow demo" : "Blank piano roll"}
                </button>
              ))}
            </>
          )}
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
                            ? selectedTab(p)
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
                Choose JSON or MIDI up to 2 MB. MIDI preserves up to 15 note
                tracks by bar and uses the initial tempo and meter. Controllers,
                instrument data and later tempo changes are ignored.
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
                      setModes([]);
                      setPositions({});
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
