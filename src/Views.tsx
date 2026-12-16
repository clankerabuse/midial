import {
  Copy,
  Guitar,
  ListMusic,
  Music,
  PanelsTopLeft,
  Piano,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  active,
  analyze,
  duration,
  name,
  attacks,
  onset,
  ringing,
  type Chord,
  type Project,
} from "./music";

const views = {
  Split: PanelsTopLeft,
  Fretboard: Guitar,
  "Piano roll": Piano,
  Tablature: ListMusic,
  "Sheet music": Music,
};
export type View = keyof typeof views;
export function Views({
  view,
  select,
}: {
  view: View;
  select: (v: View) => void;
}) {
  return (
    <div className="views" role="tablist" aria-label="Editor view">
      {(Object.keys(views) as View[]).map((key, index) => {
        const Icon = views[key];
        return (
          <button
            key={key}
            role="tab"
            aria-controls="workspace"
            aria-selected={key === view}
            tabIndex={key === view ? 0 : -1}
            onClick={() => select(key)}
            onKeyDown={(ev) => {
              const tabs = ev.currentTarget.parentElement!.children;
              const next =
                ev.key === "ArrowRight"
                  ? index + 1
                  : ev.key === "ArrowLeft"
                    ? index - 1
                    : ev.key === "Home"
                      ? 0
                      : ev.key === "End"
                        ? tabs.length - 1
                        : null;
              if (next === null) return;
              ev.preventDefault();
              const tab = tabs[
                (next + tabs.length) % tabs.length
              ] as HTMLButtonElement;
              tab.focus();
              tab.click();
            }}
          >
            <Icon />
            {key}
          </button>
        );
      })}
    </div>
  );
}
export type ReaderProps = {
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
  p,
  current,
  choose,
  tick,
  fret,
  copy,
  locate,
}: ReaderProps & {
  fret: Entry;
  copy: () => void;
  locate: (id: string, t: number) => void;
}) {
  const [grid, setGrid] = useState(8);
  const [hold, setHold] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const focus =
    tick === null
      ? current
      : (p.events.findLast((c) => c.mode !== "off" && c.start <= tick) ??
        current);
  const cards = active(p);
  const start = Math.floor(cards.indexOf(focus) / 8) * 8;
  let slot = cards.slice(0, start).filter((c) => c.role === "main").length;
  useEffect(() => {
    const el = box.current!,
      col = el.querySelector<HTMLElement>(".following");
    if (
      col &&
      (col.offsetTop < el.scrollTop ||
        col.offsetTop + col.offsetHeight > el.scrollTop + el.clientHeight)
    )
      el.scrollTop = col.offsetTop;
  }, [focus.id, focus.start]);
  return (
    <section className="panel tablature">
      <div className="heading">
        <h2>
          <ListMusic />
          Tablature
        </h2>
        <div className="spacer" />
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
            onChange={() => setHold(!hold)}
          />
          Let ring
        </label>
        <button aria-label="Copy tab" title="Copy tab" onClick={copy}>
          <Copy />
        </button>
      </div>
      <div className="systems" ref={box}>
        {cards.slice(start, start + 8).map((c) => {
          if (c.role === "main") slot++;
          const title = (c.role === "main" ? "Slot " : "Fill ") + slot;
          const index = p.events.indexOf(c),
            len = duration(p, index);
          const unmatched = c.notes.filter((n) => n.string === undefined);
          return (
            <div
              key={c.id}
              className={
                "column color" +
                ((slot - 1) % 4) +
                (c === current ? " selected" : "") +
                (c === focus ? " following" : "") +
                (c === focus && tick !== null ? " sounding" : "")
              }
            >
              <button className="tabname" onClick={() => choose(c.id)}>
                <small>{c.role === "main" ? slot : "Fill"}</small>
                <b>{c.label || analyze(c).label}</b>
                <div className="spacer" />
                <small>{+(len / p.ppq).toFixed(2)} ♩</small>
              </button>
              <Steps
                p={p}
                c={c}
                index={index}
                len={len}
                title={title}
                grid={grid}
                hold={hold}
                at={tick !== null && c === focus ? tick - c.start : null}
                fret={fret}
                locate={locate}
              />
              {unmatched.length > 0 && (
                <div className="tabtime">
                  <span className="error">
                    Unassigned {unmatched.map((n) => name(n.pitch)).join(", ")}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="caption">
        Enter or → advances · ↑ ↓ changes string · 0 open · x clears one note ·
        Let ring sustains new notes until the next attack or slot end
      </div>
    </section>
  );
}
function Steps({
  p,
  c,
  index,
  len,
  title,
  grid,
  hold,
  at,
  fret,
  locate,
}: {
  p: Project;
  c: Chord;
  index: number;
  len: number;
  title: string;
  grid: number;
  hold: boolean;
  at: number | null;
  fret: Entry;
  locate: (id: string, t: number) => void;
}) {
  const step = Math.max(1, Math.round((4 * p.ppq) / grid));
  const total = Math.ceil(len / step);
  const [page, setPage] = useState(0);
  const pages = Math.ceil(total / 32);
  const part =
    at !== null
      ? Math.min(pages - 1, Math.floor(at / (step * 32)))
      : Math.min(page, pages - 1);
  const start = part * step * 32,
    end = Math.min(len, start + step * 32);
  const times = [
    ...new Set([
      ...Array.from(
        { length: Math.ceil((end - start) / step) },
        (_, j) => start + j * step,
      ),
      ...attacks(c).filter((t) => t >= start && t < end),
    ]),
  ].sort((a, b) => a - b);
  const playing = at === null ? -1 : times.findLastIndex((t) => t <= at);
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = el.current!,
      cell = box.querySelector<HTMLElement>(".now");
    if (
      cell &&
      (cell.offsetLeft < box.scrollLeft + 38 ||
        cell.offsetLeft + cell.offsetWidth > box.scrollLeft + box.clientWidth)
    )
      box.scrollLeft = cell.offsetLeft - 38;
  }, [playing, part]);
  return (
    <>
      {pages > 1 && (
        <div className="heading">
          <button disabled={!part} onClick={() => setPage(part - 1)}>
            Previous
          </button>
          {part + 1} / {pages}
          <button
            disabled={part === pages - 1}
            onClick={() => setPage(part + 1)}
          >
            Next
          </button>
        </div>
      )}
      <div
        className="steps"
        ref={el}
        style={{
          gridTemplateColumns:
            "36px repeat(" + times.length + ",minmax(34px,1fr))",
        }}
      >
        <small>♩</small>
        {times.map((t, j) => (
          <small
            key={t}
            title={t + " ticks"}
            className={playing === j ? "now" : t % step ? "extra" : ""}
          >
            {+(1 + t / p.ppq).toFixed(2)}
          </small>
        ))}
        {[5, 4, 3, 2, 1, 0].map((s) => {
          const line = c.notes.filter((n) => n.string === s);
          return (
            <div className="course" key={s}>
              <span>{name(p.tuning[s])}</span>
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
                  >
                    <input
                      key={value}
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
