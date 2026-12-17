import { Plus, Copy, Guitar, ListMusic, Music, Piano } from "lucide-react";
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
  "Piano roll": Piano,

  Fretboard: Guitar,
  Tablature: ListMusic,
  "Sheet music": Music,
};
export type View = keyof typeof views;
const widgets = [
  "Progression",
  "Inspector",
  "Harmony",
  "Scale guide",
  "Editing tips",
] as const;
export type Widget = (typeof widgets)[number];
export function loadViews(): View[] {
  try {
    const stored = JSON.parse(localStorage.getItem("midial-views") ?? "[]");
    if (Array.isArray(stored))
      return stored
        .slice(0, 15)
        .map((v) => (Object.hasOwn(views, v) ? v : "Piano roll"));
  } catch {}
  return [];
}
type Layout = { panels: Widget[]; columns?: boolean; hideRail?: boolean };
export function loadLayout(): Layout {
  try {
    const saved = JSON.parse(localStorage.getItem("midial-layout") || "null");
    if (saved)
      return {
        columns: saved.columns === true,
        hideRail: saved.hideRail === true,
        panels: widgets.filter((w) => saved.panels.includes(w)),
      };
  } catch {}
  return { panels: [] };
}
export function Views({
  view,
  select,
  index,
}: {
  view: View;
  select: (v: View) => void;
  index: number;
}) {
  return (
    <div className="workspace-bar">
      <div className="views" role="tablist" aria-label="Editor view">
        {(Object.keys(views) as View[]).map((key, i) => {
          const chosen = key === view,
            Icon = views[key];
          return (
            <button
              key={key}
              title={key}
              aria-label={key}
              role="tab"
              aria-controls={"workspace-" + index}
              aria-selected={chosen}
              tabIndex={chosen ? 0 : -1}
              onClick={() => select(key)}
              onKeyDown={(ev) => {
                const tabs = ev.currentTarget.parentElement!.children;
                const next =
                  ev.key === "ArrowRight"
                    ? i + 1
                    : ev.key === "ArrowLeft"
                      ? i - 1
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
              <span>{key}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
export function Widgets({
  layout,
  save,
  reset,
}: {
  layout: Layout;
  save: (value: Layout) => void;
  reset: () => void;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function dismiss(e: Event) {
      if (menu.current && !menu.current.contains(e.target as Node))
        menu.current.open = false;
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, []);

  return (
    <details
      ref={menu}
      onToggle={(e) => {
        const node = e.currentTarget;
        if (node.open) {
          const popup = node.querySelector<HTMLElement>(".layout-menu")!;
          popup.style.left =
            Math.max(
              0,
              Math.min(
                node.offsetLeft - 10,
                node.parentElement!.clientWidth - popup.offsetWidth,
              ),
            ) + "px";
        }
      }}
      className="add-view"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          menu.current!.open = false;
          menu.current!.querySelector("summary")?.focus();
        }
      }}
    >
      <summary aria-label="Widgets" title="Customize workspace">
        <Plus /> Widgets
      </summary>
      <div className="layout-menu panel">
        <small>Workspace</small>
        <label>
          <input
            type="checkbox"
            checked={!layout.hideRail}
            onChange={() => save({ ...layout, hideRail: !layout.hideRail })}
          />
          Track sidebar
        </label>
        <label>
          <input
            type="checkbox"
            checked={!!layout.columns}
            onChange={() => save({ ...layout, columns: !layout.columns })}
          />
          Two columns
        </label>
        <small>Widgets</small>
        {widgets.map((w) => (
          <label key={w}>
            <input
              type="checkbox"
              checked={layout.panels.includes(w)}
              onChange={() =>
                save({
                  ...layout,
                  panels: layout.panels.includes(w)
                    ? layout.panels.filter((x) => x !== w)
                    : [...layout.panels, w],
                })
              }
            />
            {w}
          </label>
        ))}
        <button
          onClick={() => {
            reset();
            menu.current!.open = false;
          }}
        >
          Reset layout
        </button>
      </div>
    </details>
  );
}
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
      <div className="systems" onPointerDown={selection.guitar} ref={box}>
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
                selection={selection}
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
  selection,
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
  selection: ReaderProps["selection"];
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
