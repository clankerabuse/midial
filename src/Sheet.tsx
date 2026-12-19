import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { renderAbc, type TuneObject } from "abcjs";
import { createPortal } from "react-dom";
import { Trash2 } from "lucide-react";
import { bar, name, type Note } from "./music";
import { notation } from "./notation";
import { staffEdit, transposeSteps, type Target } from "./staff";
import { staffLayout } from "./staffLayout";
import { editClip } from "./store";
import { previewPitch } from "./audio";
import type { ReaderProps } from "./Views";

// Mount only the systems that intersect the common song viewport.
const size = 4;
export default function Sheet(
  props: ReaderProps & {
    run: (fn: () => void) => void;
    windowTicks?: [number, number];
    toolbar: HTMLDivElement | null;
  },
) {
  const { current, windowTicks, p } = props;
  const width = size * bar(p);
  const [length, setLength] = useState(0);
  const [start, end] = windowTicks ?? [0, current.duration];
  const first = Math.max(0, Math.floor(start / width)),
    last = Math.min(
      Math.ceil(current.duration / width),
      Math.ceil(end / width),
    );
  return (
    <div className="sheet-systems">
      {Array.from({ length: Math.max(0, last - first) }, (_, i) => {
        const page = first + i;
        return (
          <System
            key={page}
            {...props}
            page={page}
            length={length}
            setLength={setLength}
            toolbar={i === 0 ? props.toolbar : null}
            tick={
              props.tick !== null && Math.floor(props.tick / width) === page
                ? props.tick
                : null
            }
          />
        );
      })}
    </div>
  );
}
function System({
  selection,
  p,
  current,
  choose,
  tick,
  run,
  page,
  length,
  setLength,
  toolbar,
}: ReaderProps & {
  run: (fn: () => void) => void;
  page: number;
  length: number;
  setLength: (n: number) => void;
  toolbar: HTMLDivElement | null;
}) {
  const system = size * bar(p);
  const { abc, ranges, count } = useMemo(
    () => notation(p, page, size),
    [p, page],
  );
  const ref = useRef<HTMLDivElement>(null),
    score = useRef<TuneObject>(undefined);
  const layout = useRef<ReturnType<typeof staffLayout>>(undefined);
  const [failed, fail] = useState(false);
  const note = selection.notes[0];
  const select = (n?: Note) => selection.set(n ? [n] : []);

  const [hint, setHint] = useState<{ x: number; y: number; target: Target }>();
  const drag = useRef<{
    note: Note;
    x: number;
    y: number;
    height: number;
    row: Element;
    last: number;
  }>(undefined);
  useLayoutEffect(() => {
    drag.current = undefined;
    setHint(undefined);
    try {
      score.current = renderAbc(ref.current!, abc, {
        responsive: "resize",
        staffwidth: 215 * count,
        foregroundColor: "#d5d9e3",
        selectionColor: "#6bf8bc",
        add_classes: true,
        format: { stretchlast: 1 },
      })[0];
      layout.current = staffLayout(ref.current!, p, ranges);
      fail(false);
    } catch {
      layout.current = undefined;
      score.current = undefined;
      fail(true);
    }
  }, [abc, ranges]);
  const at = tick === null ? null : ranges.findLast((r) => r.tick <= tick);
  useEffect(() => {
    const hits = at ? [at] : [];
    score.current?.engraver?.rangeHighlight(
      hits[0]?.start ?? -1,
      hits.at(-1)?.end ?? -1,
    );
    for (const [el, notes] of layout.current?.heads ?? []) {
      el.classList.toggle(
        "picked",
        notes.some((n) => selection.notes.includes(n)),
      );
      el.classList.toggle(
        "unassigned",
        notes.some((n) => n.string === undefined),
      );
    }
  }, [at, ranges, current.id, selection.notes]);
  function commit(old?: Note, target?: Target) {
    run(() => {
      const owner = old && p.events.find((c) => c.notes.includes(old));
      if (old && !owner) throw Error("Select the note again");
      const source =
        owner && old
          ? { id: owner.id, index: owner.notes.indexOf(old) }
          : undefined;
      let result!: ReturnType<typeof staffEdit>;
      const next = editClip(p, (q) => {
        result = staffEdit(q, source, target);
      });
      const address = result;
      const updated =
        address &&
        next.events.find((c) => c.id === address.id)?.notes[address.index];
      select(updated);
      if (address) choose(address.id);
      if (updated) previewPitch(updated.pitch);
    });
  }
  function remove() {
    if (note) selection.remove();
  }
  function shift(delta: number) {
    selection.move(0, delta);
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (!layout.current || e.button !== 0) return;
    const { heads, point, groups } = layout.current;
    const pos = point(e.clientX, e.clientY);
    ref.current?.focus({ preventScroll: true });
    const el = e.target as Element;
    const group = el.closest(".abcjs-note,.abcjs-rest");
    const candidates = heads.get(el);
    if (!candidates) {
      selection.marquee(e, heads);
      const id = group && ranges[groups.indexOf(group)]?.id;
      if (id) choose(id);
      return;
    }
    if (!pos) return;
    const n = candidates[(candidates.indexOf(note!) + 1) % candidates.length];
    const owner = p.events.find((c) => c.notes.includes(n))!;
    choose(owner.id);
    selection.pick(n, e.shiftKey);
    previewPitch(n.pitch);
    drag.current = {
      note: n,
      x: e.clientX,
      y: e.clientY,
      height: pos.height,
      row: pos.row,
      last: n.pitch,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    setHint(undefined);
  }
  function targetAt(x: number, y: number) {
    const pos = layout.current?.point(x, y);
    if (!pos) return;
    const d = drag.current;
    if (!d)
      return {
        pitch: pos.pitch,
        tick: pos.tick,
        length: length
          ? Math.max(1, Math.round((4 * p.ppq) / length))
          : undefined,
      };
    const horizontal = Math.abs(x - d.x) > 7 || pos.row !== d.row;
    const owner = p.events.find((c) => c.notes.includes(d.note));
    if (!owner) return;
    return {
      pitch: transposeSteps(
        d.note.pitch,
        Math.round(
          pos.row === d.row ? (d.y - y) / pos.step : pos.height - d.height,
        ),
      ),
      tick: horizontal ? pos.tick : owner.start + (d.note.offset ?? 0),
    };
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const target = targetAt(e.clientX, e.clientY);
    const d = drag.current;
    if (!d && layout.current?.heads.has(e.target as Element)) {
      setHint(undefined);
      return;
    }
    if (d && target && d.last !== target.pitch) {
      previewPitch(target.pitch);
      d.last = target.pitch;
    }
    setHint(target ? { x: e.clientX, y: e.clientY, target } : undefined);
  }
  function cancel() {
    drag.current = undefined;
    setHint(undefined);
  }
  function up(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 2) {
      cancel();
      return;
    }
    const target = targetAt(e.clientX, e.clientY);
    const owner = p.events.find((c) => c.notes.includes(d.note));
    cancel();
    if (
      target &&
      (target.pitch !== d.note.pitch ||
        target.tick !== (owner?.start ?? 0) + (d.note.offset ?? 0))
    ) {
      if (selection.notes.length > 1)
        selection.move(
          target.tick - owner!.start - (d.note.offset ?? 0),
          target.pitch - d.note.pitch,
        );
      else commit(d.note, target);
    }
  }
  return (
    <section
      className="panel sheet"
      style={{
        left: ((page * system) / current.duration) * 100 + "%",
        width:
          (Math.min(system, current.duration - page * system) /
            current.duration) *
            100 +
          "%",
      }}
    >
      {toolbar &&
        createPortal(
          <>
            <select
              aria-label="New note duration"
              value={length}
              onChange={(e) => setLength(+e.target.value)}
            >
              <option value={0}>To clip end</option>
              {[1, 2, 4, 8, 16].map((n) => (
                <option key={n} value={n}>
                  1/{n}
                </option>
              ))}
            </select>
            {note && (
              <>
                <strong>
                  {name(note.pitch)}
                  {note.locked
                    ? " · Locked"
                    : note.string === undefined
                      ? " · Unassigned"
                      : ""}
                </strong>
                <button
                  aria-label="Lower semitone"
                  disabled={note.locked}
                  onClick={() => shift(-1)}
                >
                  ♭
                </button>
                <button
                  aria-label="Raise semitone"
                  disabled={note.locked}
                  onClick={() => shift(1)}
                >
                  ♯
                </button>
                <button
                  aria-label="Delete note"
                  disabled={note.locked}
                  onClick={remove}
                >
                  <Trash2 />
                </button>
              </>
            )}
          </>,
          toolbar,
        )}
      <div className="paper">
        <div
          ref={ref}
          tabIndex={0}
          role="group"
          aria-label="Editable staff"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={cancel}
          onPointerLeave={() => setHint(undefined)}
          onDoubleClick={(e) => {
            if (layout.current?.heads.has(e.target as Element)) return;
            const target = targetAt(e.clientX, e.clientY);
            if (target) commit(undefined, target);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              cancel();
              select(undefined);
              return;
            }
            if (!note) return;
            if (["Delete", "Backspace"].includes(e.key)) remove();
            else if (e.key === "ArrowUp" || e.key === "ArrowDown")
              shift(e.key === "ArrowUp" ? 1 : -1);
            else return;
            e.preventDefault();
          }}
        />
        {failed && (
          <p>Could not map this score. Use Piano roll for exact notes.</p>
        )}
      </div>
      {hint && (
        <span
          className={"staff-hint" + (drag.current ? " dragging" : "")}
          style={{ left: hint.x, top: hint.y }}
        >
          {name(hint.target.pitch)} · Bar{" "}
          {1 + Math.floor(hint.target.tick / bar(p))} · Beat{" "}
          {1 + +((hint.target.tick % bar(p)) / p.ppq).toFixed(2)}
        </span>
      )}
    </section>
  );
}
