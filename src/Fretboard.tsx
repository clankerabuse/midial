import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Settings2,
} from "lucide-react";
import { Field } from "./Shell";
import { name, pc, type Chord, type Note, type Project } from "./music";
import type { Selection } from "./selection";

type Props = {
  p: Project;
  c: Chord;
  notes: Note[];
  times: number[];
  position: number;
  live: boolean;
  following: boolean;
  monitor: boolean;
  selection: Selection;
  toolbar: HTMLDivElement | null;
  unassigned: number;
  tuning: string;
  show: (title: string) => void;
  assignStrings: () => void;
  copyTab: () => void;
  locate: (id: string, t: number) => void;
  fret: (string: number, fret: number | null) => void;
};

const strings = [5, 4, 3, 2, 1, 0];

export function Fretboard({
  p,
  c,
  notes,
  times,
  position,
  live,
  following,
  monitor,
  selection,
  toolbar,
  unassigned,
  tuning,
  show,
  assignStrings,
  copyTab,
  locate,
  fret,
}: Props) {
  const neck = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(12);
  useLayoutEffect(() => {
    const el = neck.current!;
    const update = () => {
      const w = el.clientWidth;
      setSize(w >= 255 ? 12 : w >= 95 ? 6 : 3);
    };
    const observer = new ResizeObserver(update);
    observer.observe(el);
    update();
    return () => observer.disconnect();
  }, []);
  const byString = p.tuning.map((_, s) => notes.find((n) => n.string === s));
  const pressed = byString.flatMap((n) => (n?.fret ? [n.fret] : []));
  const high = Math.max(0, ...pressed);
  const page = Math.max(0, Math.floor((high - 1) / size));
  const [manualPage, browse] = useState<number>();
  useLayoutEffect(
    () => browse(undefined),
    [position, high, size, following, p.frets],
  );
  // Include the complete shape when its frets straddle a page boundary.
  const automatic = manualPage === undefined || live;
  const start = automatic
    ? Math.min(page * size, Math.min(...pressed) - 1)
    : manualPage * size;
  const end = Math.min(p.frets, Math.max(start + size, automatic ? high : 0));
  const frets = Array.from(
    { length: Math.max(0, end - start) },
    (_, k) => start + k + 1,
  );
  // Each successive fret is a semitone closer to the bridge.
  const columns =
    "var(--nut-width) " +
    frets
      .map((_, k) => "minmax(0," + Math.pow(2, -k / 12).toFixed(4) + "fr)")
      .join(" ");
  const beats = useMemo(
    () =>
      Array.from(
        new Set([
          ...times,
          position,
          ...Array.from(
            { length: Math.min(256, Math.ceil(c.duration / p.ppq)) },
            (_, k) => k * p.ppq,
          ),
        ]),
      ).sort((a, b) => a - b),
    [c.duration, position, p.ppq, times],
  );

  return (
    <>
      {toolbar &&
        createPortal(
          <div className="fret-tools">
            <div className="neck-options">
              <button
                onClick={() => show("Guitar settings")}
                className="raised"
              >
                {tuning}
                <ChevronDown />
              </button>
              <button
                aria-label="Previous frets"
                disabled={live || start <= 0}
                onClick={() => browse(Math.max(0, Math.ceil(start / size) - 1))}
              >
                <ChevronLeft />
              </button>
              <span>
                Frets {start + 1}–{end}
              </span>
              <button
                aria-label="Next frets"
                disabled={live || end >= p.frets}
                onClick={() => browse(Math.floor(start / size) + 1)}
              >
                <ChevronRight />
              </button>
              <button title="Copy tab" aria-label="Copy tab" onClick={copyTab}>
                <Copy />
              </button>
              <button
                title="Guitar settings"
                aria-label="Guitar settings"
                onClick={() => show("Guitar settings")}
              >
                <Settings2 />
              </button>
            </div>
            <div className="board-position">
              {following ? (
                <span className="sounding-pitches">
                  {notes.length
                    ? notes.map((n) => name(n.pitch)).join(" · ")
                    : "Rest"}
                </span>
              ) : (
                <>
                  <select
                    aria-label="Fretboard attack"
                    value={position}
                    onChange={(e) => locate(c.id, +e.target.value)}
                  >
                    {beats.map((t) => (
                      <option key={t} value={t}>
                        Beat {+(1 + t / p.ppq).toFixed(3)}
                      </option>
                    ))}
                  </select>
                  <span>{notes.map((n) => name(n.pitch)).join(" · ")}</span>
                </>
              )}
            </div>
            {!monitor && (
              <div className="fret-entry">
                {p.tuning.map((pitch, s) => (
                  <label key={s}>
                    {name(pitch)}
                    <Field
                      type="text"
                      label={name(pitch) + " fret"}
                      value={byString[s]?.fret ?? "×"}
                      save={(v) =>
                        fret(s, /^(x|×|-|)$/i.test(v) ? null : Number(v))
                      }
                    />
                  </label>
                ))}
              </div>
            )}
            {!monitor && unassigned > 0 && (
              <div className="assign-strings">
                <span>
                  {following
                    ? "Suggested frets"
                    : unassigned + " without strings"}
                </span>
                <button onClick={assignStrings}>Assign strings</button>
              </div>
            )}
          </div>,
          toolbar,
        )}
      <section
        className={"guitar neck" + (live ? " live-neck" : "")}
        ref={neck}
        style={
          {
            "--fret-columns": columns,
            "--places": frets.length,
          } as CSSProperties
        }
        aria-label={c.label || "MIDI clip"}
      >
        <div className="fret-scale" title="Click to seek along the clip">
          <span>0</span>
          {frets.map((f) => (
            <span key={f}>{f}</span>
          ))}
        </div>
        <div
          className="fingerboard"
          onPointerDown={monitor ? undefined : selection.guitar}
        >
          <div className="fret-inlays" aria-hidden>
            <span />
            {frets.map((f) => (
              <span key={f}>
                {f % 12 === 0 ? (
                  <>
                    <i />
                    <i />
                  </>
                ) : [3, 5, 7, 9].includes(f % 12) ? (
                  <i />
                ) : null}
              </span>
            ))}
          </div>
          {strings.map((s) => {
            const note = byString[s];
            const source = note ? c.notes.indexOf(note) : -1;
            return (
              <div
                className="guitar-string"
                key={s}
                data-ringing={live && note ? true : undefined}
                style={
                  { "--gauge": 1 + (5 - s) * 0.38 + "px" } as CSSProperties
                }
              >
                {[0, ...frets].map((f) => {
                  const hit = note?.fret === f;
                  const label = name(p.tuning[s]) + " fret " + f;
                  return (
                    <button
                      key={f}
                      disabled={monitor}
                      className={
                        "fret-cell" +
                        (f === 0 ? " open-string" : "") +
                        (hit ? " hit" : "") +
                        (hit && selection.notes.includes(note) ? " picked" : "")
                      }
                      data-string={s}
                      data-fret={f}
                      data-time={position}
                      data-event={0}
                      data-note={hit && source >= 0 ? source : undefined}
                      data-sounding={(live && hit) || undefined}
                      title={label + " · " + name(p.tuning[s] + f)}
                      aria-label={label}
                      aria-pressed={hit}
                      onClick={(e) => {
                        if (!e.shiftKey && !(hit && selection.notes.length > 1))
                          fret(s, hit ? null : f);
                      }}
                    >
                      {hit ? (
                        <b key={note.offset ?? 0}>{pc(note.pitch)}</b>
                      ) : f === 0 ? (
                        <span>{pc(p.tuning[s])}</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
