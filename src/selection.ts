import { useState, type PointerEvent as ReactPointer } from "react";
import { type Note, type Project } from "./music";
import { entries, translate } from "./movement";
import { editTrack } from "./store";

function gesture(
  e: ReactPointer,
  move: (ev: PointerEvent) => void,
  end: (ev: PointerEvent, dragged: boolean, cancel: boolean) => void,
) {
  const root = e.currentTarget;
  let dragged = false;
  function motion(ev: PointerEvent) {
    if (ev.pointerId !== e.pointerId) return;
    if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 4)
      dragged = true;
    if (dragged) move(ev);
  }
  function finish(ev: PointerEvent) {
    if (ev.pointerId !== e.pointerId) return;
    window.removeEventListener("pointermove", motion);
    window.removeEventListener("pointerup", finish);
    window.removeEventListener("pointercancel", finish);
    if (dragged) {
      const stop = (click: Event) => {
        click.preventDefault();
        click.stopPropagation();
      };
      root.addEventListener("click", stop, true);
      setTimeout(() => root.removeEventListener("click", stop, true), 0);
    }
    end(ev, dragged, ev.type === "pointercancel");
  }
  window.addEventListener("pointermove", motion);
  window.addEventListener("pointerup", finish);
  window.addEventListener("pointercancel", finish);
}
export type Selection = ReturnType<typeof useSelection>;
export function useSelection(
  p: Project,
  run: (fn: () => void) => void,
  locate: (id: string, t: number) => void,
) {
  const [saved, set] = useState<Note[]>([]);
  const group = entries(p, saved),
    notes = group.map((v) => v.n);
  function pick(n: Note, add: boolean) {
    const next = notes.includes(n) ? notes : add ? [...notes, n] : [n];
    set(next);
    return next;
  }
  function change(
    fn: (q: Project, g: typeof group) => Note[],
    selected = notes,
  ) {
    run(() => {
      let result: Note[] = [];
      const next = editTrack(p.selectedTrack ?? 0, (q) => {
        result = fn(q, entries(p, selected));
      });
      if (next.events !== p.events) {
        set(result);
        const first = result[0],
          owner = first && next.events.find((c) => c.notes.includes(first));
        if (owner) locate(owner.id, first.offset ?? 0);
      }
    });
  }
  function move(dx: number, dy: number, strings?: number, selected = notes) {
    if (!dx && !dy && !strings) return;
    change((q, g) => translate(q, g, dx, dy, strings), selected);
  }
  function remove() {
    change((q, g) => {
      for (const { i, j, n } of g.reverse()) {
        if (n.locked) throw Error("Unlock selected notes first");
        q.events[i].notes.splice(j, 1);
      }
      return [];
    });
  }
  function marquee(e: ReactPointer, items: Iterable<[Element, Note[]]>) {
    if (e.button !== 0) return;
    const hits = Array.from(items, ([el, ns]) => ({
      box: el.getBoundingClientRect(),
      ns,
    }));
    const rect = document.createElement("div");
    rect.className = "marquee";
    let picked: Note[] = [];
    const base = e.shiftKey ? notes : [];
    gesture(
      e,
      (ev) => {
        const left = Math.min(e.clientX, ev.clientX),
          top = Math.min(e.clientY, ev.clientY),
          right = Math.max(e.clientX, ev.clientX),
          bottom = Math.max(e.clientY, ev.clientY);
        if (!rect.isConnected) document.body.append(rect);
        Object.assign(rect.style, {
          left: left + "px",
          top: top + "px",
          width: right - left + "px",
          height: bottom - top + "px",
        });
        picked = [
          ...new Set([
            ...base,
            ...hits.flatMap(({ box, ns }) =>
              box.width &&
              box.left <= right &&
              box.right >= left &&
              box.top <= bottom &&
              box.bottom >= top
                ? ns
                : [],
            ),
          ]),
        ];
        set(picked);
      },
      (_, dragged, cancel) => {
        rect.remove();
        if (cancel) set(notes);
        else if (!dragged) set(base);
        else if (picked.length) {
          const n = picked[0],
            c = p.events.find((v) => v.notes.includes(n));
          if (c) locate(c.id, n.offset ?? 0);
        }
      },
    );
  }
  function guitar(e: ReactPointer<HTMLElement>) {
    if (e.button !== 0) return;
    const root = e.currentTarget;
    const cell = (e.target as Element).closest<HTMLElement>("[data-string]");
    const cells = Array.from(
      root.querySelectorAll<HTMLElement>("[data-string]"),
    );
    const read = (el: HTMLElement) =>
      p.events[Number(el.dataset.event)]?.notes[Number(el.dataset.note)];
    if (cell instanceof HTMLInputElement) {
      e.preventDefault();
      cell.focus({ preventScroll: true });
      cell.select();
    }
    const n = cell && read(cell);
    if (!cell || !n) {
      if (cell || !(e.target as Element).closest("input,button"))
        marquee(
          e,
          cells.flatMap((el) =>
            read(el) ? [[el, [read(el)]] as [Element, Note[]]] : [],
          ),
        );
      return;
    }
    const selected = pick(n, e.shiftKey);
    const target = (ev: PointerEvent) =>
      document
        .elementFromPoint(ev.clientX, ev.clientY)
        ?.closest<HTMLElement>("[data-string]");
    let hover: HTMLElement | undefined;
    gesture(
      e,
      (ev) => {
        hover?.classList.remove("drop-note");
        hover = target(ev) ?? undefined;
        if (hover && root.contains(hover)) hover.classList.add("drop-note");
      },
      (ev, dragged, cancel) => {
        hover?.classList.remove("drop-note");
        const dest = target(ev);
        if (!dragged || cancel || !dest || !root.contains(dest)) return;
        const to = dest.dataset,
          from = cell.dataset;
        move(
          Number(to.time) - Number(from.time),
          Number(to.fret) - Number(from.fret),
          Number(to.string) - Number(from.string),
          selected,
        );
      },
    );
  }
  return { group, notes, set, pick, change, move, remove, marquee, guitar };
}
