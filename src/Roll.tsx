import { createPortal } from "react-dom";
import { Velocity } from "./Velocity";
import {
  MousePointer2,
  Pencil,
  Eraser,
  Headphones,
  ChartNoAxesColumn,
} from "lucide-react";
import { bounds } from "./movement";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Channel, Clip } from "./session";
import { Grid2X2, Lock, Unlock, Plus } from "lucide-react";
import {
  active,
  assign,
  bar,
  duration,
  name,
  pc,
  type Note,
  type Chord,
  type Project,
} from "./music";
import { editClip } from "./store";
import {
  previewPitch,
  chordPreview,
  previewNotes,
  setChordPreview,
} from "./audio";

const shifted = (pitch: number, dy: number) =>
  Math.max(0, Math.min(127, pitch - dy));
// A row owns the pitch axis and editing tools. All its clips inherit the same
// vertical offset and the arrangement supplies their exact horizontal bounds.
export function usePiano(
  channel: Channel,
  height: number,
  live: Clip | undefined,
  tick: number,
) {
  const [tabGrid, setTabGrid] = useState(8);
  const [hold, setHold] = useState(false);
  const [snap, setSnap] = useState(16);
  const [tool, setTool] = useState("Select");
  const [velocity, setVelocity] = useState(true);
  const [dense, compactRows] = useState(false);
  const [full, setFull] = useState(chordPreview);
  const keys = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const velocityHeight = velocity ? Math.min(52, Math.round(height * 0.16)) : 0;
  const room = height - velocityHeight - 23;
  const [range] = useState(() => {
    const pitches = channel.clips.flatMap((c) => c.notes.map((n) => n.pitch));
    return pitches.length
      ? { high: Math.max(...pitches), low: Math.min(...pitches) }
      : { high: 65, low: 55 };
  });
  const row = dense
    ? 9
    : Math.min(
        20,
        Math.max(9, Math.floor(room / (range.high - range.low + 3))),
      );
  const piano = channel.view === "Piano roll";
  useLayoutEffect(() => {
    const el = keys.current;
    if (!el) return;
    el.scrollTop = Math.max(
      0,
      (127.5 - (range.high + range.low) / 2) * row - room / 2,
    );
    setTop(el.scrollTop);
  }, [room, row, piano, range.high, range.low]);
  useLayoutEffect(() => {
    const el = keys.current;
    if (!el || !live) return;
    const pitches = live.notes
      .filter(
        (n) =>
          tick >= live.start + (n.offset ?? 0) &&
          tick <
            live.start +
              (n.offset ?? 0) +
              (n.length ?? live.duration - (n.offset ?? 0)),
      )
      .map((n) => n.pitch);
    if (!pitches.length) return;
    const first = (127 - Math.max(...pitches)) * row;
    const last = (128 - Math.min(...pitches)) * row;
    if (first < el.scrollTop || last > el.scrollTop + room) {
      el.scrollTop = Math.max(0, (first + last - room) / 2);
      setTop(el.scrollTop);
    }
  }, [live, tick, room, row]);
  return {
    tabGrid,
    setTabGrid,
    hold,
    setHold,
    snap,
    setSnap,
    tool,
    setTool,
    velocity,
    setVelocity,
    dense,
    compactRows,
    full,
    setFull,
    keys,
    row,
    top,
    setTop,
    velocityHeight,
  };
}
export type Piano = ReturnType<typeof usePiano>;
export function PianoKeys({ axis }: { axis: Piano }) {
  const buttons = useMemo(
    () =>
      Array.from({ length: 128 }, (_, k) => (
        <button
          aria-label={"Preview " + name(127 - k)}
          onClick={() => previewPitch(127 - k)}
          key={k}
          className={pc(127 - k).includes("#") ? "black" : ""}
        >
          {name(127 - k)}
        </button>
      )),
    [],
  );
  return (
    <div className="key-column">
      <div
        className="keys"
        title="Scroll to change pitch range"
        ref={axis.keys}
        onScroll={(e) => axis.setTop(e.currentTarget.scrollTop)}
      >
        {buttons}
      </div>
      {axis.velocity && <span>Vel.</span>}
    </div>
  );
}
export function Roll({
  color,
  selection,
  axis,
  locate,
  toolbar,
  p,
  current,
  choose,
  playingNotes,
  run,
}: {
  color: number;
  selection: import("./selection").Selection;
  axis: Piano;
  locate: (id: string, t: number) => void;
  toolbar: HTMLDivElement | null;
  p: Project;
  current: Chord;
  choose: (id: string) => void;
  playingNotes: Set<Note>;
  run: (fn: () => void) => void;
}) {
  const edit = (fn: (q: Project) => void) => editClip(p, fn);
  const {
    snap,
    setSnap,
    tool,
    setTool,
    velocity,
    setVelocity,
    dense,
    compactRows,
    full,
    setFull,
    row,
  } = axis;
  const heard = useRef(0);
  const [drag, setDrag] = useState<{
    i: number;
    x: number;
    y: number;
    dx: number;
    dy: number;
    resize: boolean;
    id: string;
  }>();
  const all = active(p),
    last = all.at(-1)!,
    end = last.start + duration(p, p.events.indexOf(last));
  const total = end,
    step = Math.max(1, Math.round((p.ppq * 4) / snap));
  const grid = useRef<HTMLDivElement>(null);

  const { group, notes } = selection,
    first = notes[0];

  const percent = (t: number) => (100 * t) / total + "%";
  const delta = (dx: number) =>
    Math.round(
      (dx * total) / grid.current!.getBoundingClientRect().width / step,
    ) * step;
  function draw(e: React.MouseEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return;
    const r = e.currentTarget.getBoundingClientRect(),
      pitch = 127 - Math.floor((e.clientY - r.top) / row),
      pos = Math.floor(((e.clientX - r.left) / r.width) * total);
    const ch = all.findLast((c) => c.start <= pos);
    if (!ch || pos >= end) return;
    locate(ch.id, Math.floor((pos - ch.start) / step) * step);
    run(() => {
      const index = p.events.indexOf(ch);
      const next = edit((q) => {
        const c = q.events[p.events.indexOf(ch)],
          n = {
            pitch,
            offset: Math.floor((pos - c.start) / step) * step,
            length: Math.min(
              step,
              duration(p, p.events.indexOf(ch)) -
                Math.floor((pos - c.start) / step) * step,
            ),
          };
        assign(q, c, n, pitch);
        c.notes.push(n);
      }).events[index];
      previewNotes(next, next.notes.length - 1);
    });
  }
  function update(fn: (c: Chord, j: number) => void) {
    selection.change((q, g) =>
      g.map(({ i, j }) => {
        fn(q.events[i], j);
        return q.events[i].notes[j];
      }),
    );
  }
  function resize(dx: number) {
    update((c, j) => {
      const n = c.notes[j];
      if (n.locked) throw Error("Unlock the note first");
      const max =
        duration(
          p,
          p.events.findIndex((v) => v.id === c.id),
        ) - (n.offset ?? 0);
      n.length = Math.max(1, Math.min(max, (n.length ?? max) + dx));
    });
  }
  return (
    <section className={"roll panel" + (dense ? " compact-roll" : "")}>
      {toolbar &&
        createPortal(
          <>
            <div className="toolset">
              {[MousePointer2, Pencil, Eraser].map((Icon, i) => {
                const key = ["Select", "Draw", "Erase"][i];
                return (
                  <button
                    key={key}
                    title={key + " notes"}
                    aria-pressed={tool === key}
                    onClick={() => setTool(key)}
                  >
                    <Icon />
                  </button>
                );
              })}
            </div>
            {first && (
              <>
                <label className="note-prop" title="Selected velocity">
                  {group.length > 1
                    ? group.length + " notes"
                    : name(first.pitch)}
                  <input
                    aria-label="Selected velocity"
                    key={first.velocity ?? current.velocity}
                    type="number"
                    min="1"
                    max="127"
                    defaultValue={first.velocity ?? current.velocity}
                    onBlur={(e) =>
                      update((c, j) => {
                        c.notes[j].velocity = +e.target.value;
                      })
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                  />
                </label>
                <button
                  title="Lock or unlock notes"
                  onClick={() =>
                    update((c, j) => {
                      c.notes[j].locked = !first.locked;
                    })
                  }
                >
                  {first.locked ? <Lock /> : <Unlock />}
                </button>
              </>
            )}
            <div className="spacer" />
            <button
              title="Velocity lane"
              aria-pressed={velocity}
              onClick={() => setVelocity(!velocity)}
            >
              <ChartNoAxesColumn />
            </button>
            <label className="preview-option" title="Preview full chord">
              <input
                type="checkbox"
                aria-label="Preview full chord"
                checked={full}
                onChange={(e) => {
                  setChordPreview(e.target.checked);
                  setFull(e.target.checked);
                }}
              />
              <Headphones />
            </label>
            <button
              title="Compact pitch rows"
              aria-pressed={dense}
              onClick={() => compactRows(!dense)}
            >
              <Grid2X2 />
            </button>
            <button
              aria-label="Add a bar"
              title="Extend this clip by one bar"
              onClick={() =>
                run(() => {
                  edit((q) => {
                    const clip = q.events[0];
                    for (const n of clip.notes)
                      n.length ??= clip.duration - (n.offset ?? 0);
                    clip.duration += bar(q);
                  });
                })
              }
            >
              <Plus />
              Bar
            </button>
            <b className="divider" />
            <select
              aria-label="Snap"
              value={snap}
              onChange={(e) => setSnap(+e.target.value)}
            >
              {[4, 8, 16, 32].map((n) => (
                <option key={n} value={n}>
                  1/{n}
                </option>
              ))}
            </select>
            <b className="divider" />
          </>,
          toolbar,
        )}
      <div className="scroll">
        <div
          ref={grid}
          className={"grid " + tool}
          onClick={(e) => {
            if (tool === "Draw") draw(e);
          }}
          onPointerDown={(e) => {
            if (tool === "Select" && e.target === e.currentTarget) {
              const ns = all.flatMap((c) => c.notes);
              selection.marquee(
                e,
                Array.from(
                  e.currentTarget.querySelectorAll(".note"),
                  (el, i) => [el, [ns[i]]],
                ),
              );
            }
          }}
          style={{
            height: 128 * row,
            top: -axis.top,
            backgroundSize:
              percent(bar(p)) +
              " 100%, " +
              percent(p.ppq) +
              " 100%, " +
              percent(step) +
              " 100%,100% " +
              row +
              "px",
          }}
          onDoubleClick={(e) => {
            if (tool === "Select") draw(e);
          }}
        >
          {all.map((c) =>
            c.notes.map((n, j) => {
              const len =
                n.length ?? duration(p, p.events.indexOf(c)) - (n.offset ?? 0);
              const on = notes.includes(n),
                moving = drag && on;
              const displayPitch =
                moving && !drag.resize ? n.pitch + drag.dy : n.pitch;
              return (
                <button
                  key={c.id + "-" + j}
                  data-sounding={playingNotes.has(n) || undefined}
                  title={
                    name(n.pitch) +
                    (n.string === undefined ? " · Unassigned" : "") +
                    " · " +
                    len +
                    " ticks"
                  }
                  aria-label={c.id + " " + name(n.pitch)}
                  className={
                    "note color" +
                    color +
                    (on ? " chosen" : "") +
                    (n.string === undefined ? " unmatched" : "")
                  }
                  style={{
                    top: (127 - displayPitch) * row,
                    left: percent(
                      c.start +
                        (n.offset ?? 0) +
                        (moving && !drag.resize ? drag.dx : 0),
                    ),
                    width:
                      "max(5px, calc(" +
                      percent(len + (moving && drag.resize ? drag.dx : 0)) +
                      " - 1px))",
                  }}
                  onPointerDown={(e) => {
                    if (!e.isPrimary || e.button !== 0) return;
                    if (tool === "Erase") {
                      selection.change(
                        (q) => {
                          if (n.locked) throw Error("Unlock this note first");
                          q.events[p.events.indexOf(c)].notes.splice(j, 1);
                          return [];
                        },
                        [n],
                      );
                      return;
                    }
                    heard.current = 0;
                    locate(c.id, n.offset ?? 0);
                    previewNotes(c, j);
                    e.currentTarget.setPointerCapture(e.pointerId);
                    selection.pick(n, e.shiftKey);
                    const bounds = e.currentTarget.getBoundingClientRect();
                    setDrag({
                      id: c.id,
                      i: j,
                      x: e.clientX,
                      y: e.clientY,
                      dx: 0,
                      dy: 0,
                      resize:
                        bounds.right - e.clientX <
                        Math.min(8, bounds.width / 3),
                    });
                  }}
                  onPointerMove={(e) => {
                    if (
                      drag &&
                      drag.id === c.id &&
                      drag.i === j &&
                      e.currentTarget.hasPointerCapture(e.pointerId)
                    ) {
                      const { dx, dy } = drag.resize
                        ? { dx: delta(e.clientX - drag.x), dy: 0 }
                        : bounds(
                            p,
                            group,
                            delta(e.clientX - drag.x),
                            Math.round((drag.y - e.clientY) / row),
                          );
                      if (dy !== heard.current) {
                        heard.current = dy;
                        previewNotes(
                          {
                            ...c,
                            notes: c.notes.map((note) =>
                              notes.includes(note)
                                ? { ...note, pitch: note.pitch + dy }
                                : note,
                            ),
                          },
                          j,
                        );
                      }
                      setDrag({
                        ...drag,
                        dx,
                        dy,
                      });
                    }
                  }}
                  onPointerUp={() => {
                    if (drag && (drag.dx || drag.dy))
                      drag.resize
                        ? resize(drag.dx)
                        : selection.move(drag.dx, drag.dy);
                    setDrag(undefined);
                  }}
                  onPointerCancel={() => setDrag(undefined)}
                  onFocus={() => {
                    if (!on && !drag) {
                      choose(c.id);
                      selection.set([n]);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") previewNotes(c, j);
                    if (e.key === "Delete" || e.key === "Backspace") {
                      e.preventDefault();
                      selection.remove();
                    }
                    if (e.key.startsWith("Arrow")) {
                      e.preventDefault();
                      const dx =
                          e.key === "ArrowRight"
                            ? step
                            : e.key === "ArrowLeft"
                              ? -step
                              : 0,
                        dy =
                          e.key === "ArrowUp"
                            ? 1
                            : e.key === "ArrowDown"
                              ? -1
                              : 0;
                      if (e.shiftKey && dx) resize(dx);
                      else {
                        selection.move(dx, dy);
                        if (dy) previewPitch(shifted(n.pitch, -dy));
                      }
                    }
                  }}
                >
                  <span>
                    {n.locked ? "• " : ""}
                    {name(displayPitch)}
                  </span>
                  <i />
                </button>
              );
            }),
          )}
        </div>
      </div>
      {velocity && <Velocity p={p} total={total} run={run} choose={locate} />}
    </section>
  );
}
