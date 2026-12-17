import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Grid2X2,
  Lock,
  Unlock,
  Minus,
  Plus,
  Piano,
} from "lucide-react";
import {
  lanes,
  sounds,
  active,
  assign,
  bar,
  blank,
  duration,
  name,
  pc,
  type Chord,
  type Project,
} from "./music";
import { editTrack } from "./store";
import {
  previewPitch,
  chordPreview,
  previewNotes,
  setChordPreview,
} from "./audio";

const shifted = (pitch: number, dy: number) =>
  Math.max(0, Math.min(127, pitch - dy));
export function Roll({
  zoom,
  setZoom,
  extent,
  instrument,
  focusTrack,
  guide,
  seek,
  locate,
  closed,
  toggle,
  p,
  current,
  choose,
  tick,
  run,
}: {
  zoom: number;
  setZoom: (value: number) => void;
  extent: number;
  instrument: string;
  focusTrack: (i: number, roll: boolean, at?: number) => void;
  guide?: number[];
  seek: (at: number) => void;
  locate: (id: string, t: number) => void;
  closed: boolean;
  toggle: () => void;
  p: Project;
  current: Chord;
  choose: (id: string) => void;
  tick: number | null;
  run: (fn: () => void) => void;
}) {
  const edit = (fn: (q: Project) => void) =>
    editTrack(p.selectedTrack ?? 0, fn);
  const [snap, setSnap] = useState(4),
    [selected, setSelected] = useState<number[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(chordPreview);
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
  let color = -1;
  const colors = new Map(
    all.map((c) => [c, c.role === "main" ? ++color % 4 : color % 4]),
  );
  const [compact, compactRows] = useState<boolean | undefined>();
  const dense = compact ?? p.tracks.length > 1;
  const row = dense ? 10 : 14;
  const [overlay, setOverlay] = useState(false);
  const ghosts = !overlay
    ? []
    : lanes(p)
        .filter((l) => l.index !== (p.selectedTrack ?? 0) && l.audible)
        .flatMap(({ score, index, track }) =>
          active(score).flatMap((c) =>
            sounds(score, c).map((n) => ({ ...n, index, track: track.name })),
          ),
        );
  const total = Math.max(bar(p) * zoom, end, extent),
    step = Math.max(1, Math.round((p.ppq * 4) / snap));
  const ruler = useRef<HTMLDivElement>(null);
  const i = p.events.indexOf(current),
    d = duration(p, i);
  const group = selected.filter((j) => current.notes[j]);
  const first = current.notes[group[0]];
  const width = (100 * total) / (bar(p) * zoom);
  const percent = (t: number) => (100 * t) / total + "%";
  const delta = (dx: number) =>
    Math.round((dx * total) / ruler.current!.clientWidth / step) * step;
  const lastTrack = useRef(p.selectedTrack);
  const selectedId = useRef(current.id);
  useEffect(() => {
    if (
      selectedId.current !== current.id ||
      lastTrack.current !== p.selectedTrack
    ) {
      setSelected([]);
      setDrag(undefined);
      selectedId.current = current.id;
    }
  }, [current.id, p.selectedTrack]);
  useEffect(() => {
    const el = box.current!;
    if (lastTrack.current !== p.selectedTrack) {
      lastTrack.current = p.selectedTrack;
    }
    const hi = Math.max(...current.notes.map((n) => n.pitch), 0);
    el.scrollTop =
      (127 -
        (dense && hi
          ? Math.min(127, hi + 1)
          : hi > 65 || (hi < 37 && hi)
            ? Math.min(127, hi + 4)
            : 65)) *
      row;
    const x = (current.start / total) * ruler.current!.clientWidth;
    if (x < el.scrollLeft || x >= el.scrollLeft + el.clientWidth - 55)
      el.scrollLeft = x;
  }, [current.id, current.start, zoom, closed, row, p.selectedTrack]);
  function update(fn: (c: Chord, j: number) => void) {
    run(() => edit((q) => group.forEach((j) => fn(q.events[i], j))));
  }
  function move(c: Chord, j: number, dy: number, dx: number, resize: boolean) {
    const n = c.notes[j];
    if (n.locked) throw Error("Unlock the note first");
    const at = n.offset ?? 0;
    if (resize)
      n.length = Math.max(1, Math.min(d - at, (n.length ?? d - at) + dx));
    else {
      if (dx) {
        const length = n.length ?? d - at;
        n.offset = Math.max(0, Math.min(d - 1, at + dx));
        n.length = Math.min(d - n.offset, length);
      }
    }
    const start = n.offset ?? 0;
    const occupied =
      n.string !== undefined &&
      c.notes.some(
        (other) =>
          other !== n &&
          other.string === n.string &&
          (other.offset ?? 0) < start + (n.length ?? Infinity) &&
          start < (other.offset ?? 0) + (other.length ?? Infinity),
      );
    if (dy || occupied) assign(p, c, n, shifted(n.pitch, dy));
  }
  return (
    <section className={"roll panel" + (dense ? " compact-roll" : "")}>
      <div className="heading">
        <button
          aria-label={(closed ? "Expand" : "Collapse") + " piano roll"}
          aria-expanded={!closed}
          onClick={toggle}
        >
          {closed ? <ChevronDown /> : <ChevronUp />}
        </button>
        <h2>
          <Piano />
          {instrument}
        </h2>
        {p.tracks.length > 1 && (
          <button
            className="raised"
            aria-pressed={overlay}
            title="Show other audible tracks"
            onClick={() => setOverlay(!overlay)}
          >
            {overlay ? "Hide overlay" : "Overlay tracks"}
          </button>
        )}
        {first && (
          <>
            <span>
              {group.length > 1 ? group.length + " notes" : name(first.pitch)}
            </span>
            <label>
              Velocity{" "}
              <input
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
          title="Compact pitch rows"
          aria-pressed={dense}
          onClick={() => compactRows(!dense)}
        >
          Compact
        </button>
        <button
          aria-label="Add a bar"
          title="Extend the timeline by one bar"
          onClick={() =>
            run(() => {
              edit((q) => {
                if (q.events.length === 1) {
                  const clip = q.events[0];
                  for (const note of clip.notes)
                    note.length ??= clip.duration - (note.offset ?? 0);
                  clip.duration += bar(q);
                } else q.events.push(blank(undefined, bar(q)));
              });
              requestAnimationFrame(() => {
                if (box.current)
                  box.current.scrollLeft = box.current.scrollWidth;
              });
            })
          }
        >
          <Plus />
          Bar
        </button>
        <label
          className="preview-option"
          title="Play the entire chord when editing a note"
        >
          <input
            type="checkbox"
            checked={full}
            onChange={(e) => {
              setChordPreview(e.target.checked);
              setFull(e.target.checked);
            }}
          />
          Preview full chord
        </label>
        <b className="divider" />
        <Grid2X2 />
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
        <button
          title="Zoom out"
          disabled={zoom >= 16}
          onClick={() => setZoom(zoom * 2)}
        >
          <Minus />
        </button>
        <button
          title="Zoom in"
          disabled={zoom <= 1}
          onClick={() => setZoom(zoom / 2)}
        >
          <Plus />
        </button>
      </div>
      <div hidden={closed} className="scroll" ref={box}>
        <div
          className="canvas"
          style={{
            width: "calc(" + width + "% - " + (width / 100 - 1) * 54 + "px)",
          }}
        >
          <div className="corner">MIDI</div>
          <div className="ruler" ref={ruler}>
            {Array.from({ length: Math.ceil(total / bar(p)) }, (_, k) => (
              <button
                key={k}
                aria-label={"Seek bar " + (k + 1)}
                disabled={k * bar(p) >= end}
                style={{ width: percent(bar(p)) }}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const offset = e.detail
                    ? Math.floor(
                        (((e.clientX - rect.left) / rect.width) * bar(p)) /
                          step,
                      ) * step
                    : 0;
                  seek(Math.min(end - 1, k * bar(p) + Math.max(0, offset)));
                }}
              >
                {k + 1}
              </button>
            ))}
          </div>
          <div className="keys">
            {Array.from({ length: 128 }, (_, k) => (
              <button
                aria-label={"Preview " + name(127 - k)}
                onClick={() => previewPitch(127 - k)}
                key={k}
                className={pc(127 - k).includes("#") ? "black" : ""}
              >
                {name(127 - k)}
              </button>
            ))}
          </div>
          <div
            className="grid"
            style={{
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
            }}
          >
            {overlay &&
              ghosts.map((n, i) => (
                <button
                  key={i}
                  title={"Edit " + n.track + " · " + name(n.pitch)}
                  aria-label={"Switch to " + n.track + " · " + name(n.pitch)}
                  onClick={() => focusTrack(n.index, true, n.start)}
                  className={"ghost color" + (n.index % 4)}
                  style={{
                    left: percent(n.start),
                    width: percent(n.length),
                    top: (127 - n.pitch) * row,
                  }}
                />
              ))}
            {guide &&
              Array.from({ length: 128 }, (_, pitch) =>
                guide.includes(pitch % 12) ? (
                  <i
                    key={pitch}
                    className={
                      pitch % 12 === guide[0] ? "scale-row tonic" : "scale-row"
                    }
                    style={{ top: (127 - pitch) * row }}
                  />
                ) : null,
              )}
            {all.length > 1 && (
              <div
                className="region"
                style={{ left: percent(current.start), width: percent(d) }}
              />
            )}
            {all.map((c) =>
              c.notes.map((n, j) => {
                const len =
                  n.length ??
                  duration(p, p.events.indexOf(c)) - (n.offset ?? 0);
                const on = current === c && group.includes(j),
                  moving = drag && drag.id === c.id && (on || j === drag.i);
                const displayPitch =
                  moving && !drag.resize ? shifted(n.pitch, drag.dy) : n.pitch;
                return (
                  <button
                    key={c.id + "-" + j}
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
                      (p.tracks.length > 1
                        ? (p.selectedTrack ?? 0) % 4
                        : colors.get(c)) +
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
                        " - 3px))",
                    }}
                    onPointerDown={(e) => {
                      if (!e.isPrimary || e.button !== 0) return;
                      heard.current = 0;
                      locate(c.id, n.offset ?? 0);
                      previewNotes(c, j);
                      e.currentTarget.setPointerCapture(e.pointerId);
                      if (c !== current) {
                        selectedId.current = c.id;
                        choose(c.id);
                      }
                      setSelected(
                        e.shiftKey && c === current
                          ? [...new Set([...group, j])]
                          : on
                            ? group
                            : [j],
                      );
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
                        const dy =
                          drag.resize || group.some((k) => c.notes[k].locked)
                            ? 0
                            : Math.max(
                                n.pitch - 127,
                                Math.min(
                                  n.pitch,
                                  Math.round((e.clientY - drag.y) / row),
                                ),
                              );
                        if (dy !== heard.current) {
                          heard.current = dy;
                          previewNotes(
                            {
                              ...c,
                              notes: c.notes.map((note, k) =>
                                group.includes(k)
                                  ? { ...note, pitch: shifted(note.pitch, dy) }
                                  : note,
                              ),
                            },
                            j,
                          );
                        }
                        setDrag({
                          ...drag,
                          dx: delta(e.clientX - drag.x),
                          dy,
                        });
                      }
                    }}
                    onPointerUp={() => {
                      if (drag && (drag.dx || drag.dy))
                        update((c, k) =>
                          move(c, k, drag.dy, drag.dx, drag.resize),
                        );
                      setDrag(undefined);
                    }}
                    onPointerCancel={() => setDrag(undefined)}
                    onFocus={(e) => {
                      if (c !== current) {
                        selectedId.current = c.id;
                        choose(c.id);
                      }
                      if (
                        e.currentTarget.matches(":focus-visible") &&
                        !on &&
                        !drag
                      )
                        setSelected([j]);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") previewNotes(c, j);
                      if (e.key === "Delete" || e.key === "Backspace") {
                        e.preventDefault();
                        run(() =>
                          edit((q) => {
                            if (group.some((k) => current.notes[k].locked))
                              throw Error("Unlock the note first");
                            q.events[i].notes = current.notes
                              .filter((_, k) => !group.includes(k))
                              .map((n) => ({ ...n }));
                            setSelected([]);
                          }),
                        );
                      }
                      if (e.key.startsWith("Arrow")) {
                        e.preventDefault();
                        if (
                          !e.shiftKey &&
                          (e.key === "ArrowUp" || e.key === "ArrowDown")
                        ) {
                          const dy = e.key === "ArrowUp" ? -1 : 1;
                          run(() => {
                            const next = edit((q) =>
                              group.forEach((k) =>
                                move(q.events[i], k, dy, 0, false),
                              ),
                            ).events[i];
                            previewNotes(next, j);
                          });
                          return;
                        }
                        update((c, k) =>
                          move(
                            c,
                            k,
                            e.key === "ArrowUp"
                              ? -1
                              : e.key === "ArrowDown"
                                ? 1
                                : 0,
                            e.key === "ArrowRight"
                              ? step
                              : e.key === "ArrowLeft"
                                ? -step
                                : 0,
                            e.shiftKey,
                          ),
                        );
                      }
                    }}
                  >
                    {n.locked ? "• " : ""}
                    {name(displayPitch)}
                    <i />
                  </button>
                );
              }),
            )}
            {tick !== null && (
              <div className="cursor" style={{ left: percent(tick) }} />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
