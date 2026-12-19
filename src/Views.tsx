import { Copy } from "lucide-react";
import { useRef } from "react";
import { createPortal } from "react-dom";
import type { Piano } from "./Roll";
import {
  name,
  attacks,
  onset,
  ringing,
  type Chord,
  type Project,
} from "./music";

export type ReaderProps = {
  selection: import("./selection").Selection;
  p: Project;
  current: Chord;
  choose: (id: string) => void;
  tick: number | null;
};
type Entry = (
  string: number,
  value: number | null,
  index: number,
  offset: number,
  step?: number,
) => void;
export function Tablature({
  selection,
  p,
  current: c,
  tick: at,
  fret,
  copy,
  locate,
  windowTicks,
  toolbar,
  axis,
}: ReaderProps & {
  fret: Entry;
  copy: () => void;
  locate: (id: string, t: number) => void;
  windowTicks?: [number, number];
  toolbar: HTMLDivElement | null;
  axis: Piano;
}) {
  const { tabGrid: grid, setTabGrid: setGrid, hold, setHold } = axis;
  const step = Math.max(1, Math.round((4 * p.ppq) / grid));
  const len = c.duration,
    index = p.events.indexOf(c),
    title = c.label || "MIDI clip";
  const [from, to] = windowTicks ?? [0, len];
  const start = Math.max(0, Math.floor(from / step - 2) * step),
    end = Math.min(len, Math.ceil(to / step + 2) * step);
  // Use the actual time of off-grid attacks. Extra attacks must not push later beats to the right.
  const times = [
    ...new Set([
      ...Array.from(
        { length: Math.max(0, Math.ceil((end - start) / step)) },
        (_, j) => start + j * step,
      ),
      ...attacks(c).filter((t) => t >= start && t < end),
    ]),
  ].sort((a, b) => a - b);
  const playing = at === null ? -1 : times.findLastIndex((t) => t <= at);
  const el = useRef<HTMLDivElement>(null);
  return (
    <>
      {toolbar &&
        createPortal(
          <>
            <label>
              Grid
              <select
                aria-label="Tab grid"
                value={grid}
                onChange={(e) => setGrid(+e.target.value)}
              >
                {[4, 8, 16, 32].map((n) => (
                  <option key={n} value={n}>
                    1/{n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={hold}
                onChange={(e) => setHold(e.target.checked)}
              />
              Let ring
            </label>
            <button aria-label="Copy tab" title="Copy tab" onClick={copy}>
              <Copy />
            </button>
          </>,
          toolbar,
        )}
      <div className="steps" ref={el} onPointerDown={selection.guitar}>
        {[5, 4, 3, 2, 1, 0].map((s) => {
          const line = c.notes.filter((n) => n.string === s);
          return (
            <div className="course" key={s}>
              {times.map((t, j) => {
                const n = line.find((n) => onset(n) === t),
                  value = String(n?.fret ?? "");
                const sustain = !n && line.some((n) => ringing(n, t));
                return (
                  <div
                    className={
                      "cell" +
                      (playing === j ? " now" : "") +
                      (t % p.ppq === 0 ? " beat" : "") +
                      (sustain ? " sustain" : "")
                    }
                    key={t}
                    style={{
                      left: (t / len) * 100 + "%",
                      width:
                        ((Math.min(times[j + 1] ?? t + step, len) - t) / len) *
                          100 +
                        "%",
                    }}
                  >
                    <input
                      key={value}
                      data-string={s}
                      data-time={c.start + t}
                      data-fret={0}
                      data-event={index}
                      data-note={n ? c.notes.indexOf(n) : undefined}
                      className={
                        n && selection.notes.includes(n) ? "picked" : ""
                      }
                      aria-label={
                        title +
                        (t ? " tick " + t : "") +
                        " " +
                        name(p.tuning[s]) +
                        " fret"
                      }
                      defaultValue={value}
                      inputMode="numeric"
                      title={
                        name(p.tuning[s]) +
                        " · " +
                        t +
                        " ticks" +
                        (n?.locked ? " · Locked" : sustain ? " · Ringing" : "")
                      }
                      onFocus={(e) => {
                        locate(c.id, t);
                        e.target.select();
                      }}
                      onKeyDown={(e) => {
                        const input = e.currentTarget;
                        if (e.key === "Escape") {
                          input.value = value;
                          input.blur();
                          return;
                        }
                        const delta: Record<string, number> = {
                          ArrowLeft: -1,
                          ArrowRight: 1,
                          Enter: 1,
                          ArrowUp: -times.length,
                          ArrowDown: times.length,
                        };
                        if (!Object.hasOwn(delta, e.key)) return;
                        e.preventDefault();
                        const cells = el.current!.querySelectorAll("input");
                        const next =
                          cells[(5 - s) * times.length + j + delta[e.key]];
                        if (next) next.focus();
                        else input.blur();
                      }}
                      onBlur={(e) => {
                        const raw = e.target.value.trim();
                        e.target.value = value;
                        if (raw !== value)
                          fret(
                            s,
                            /^(x|×|-|)$/i.test(raw) ? null : Number(raw),
                            index,
                            t,
                            hold ? undefined : step,
                          );
                      }}
                    />
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </>
  );
}
