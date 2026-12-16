import { bar, type Project, type Note } from "./music";
import type { notation } from "./notation";
import { staffPitch } from "./staff";

type Range = ReturnType<typeof notation>["ranges"][number];
const center = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

// Use the renderer's own barlines and onset positions. ABC spacing isn't linear.
export function staffLayout(root: HTMLElement, p: Project, ranges: Range[]) {
  const heads = new Map<Element, Note[]>();
  const groups = Array.from(root.querySelectorAll(".abcjs-note,.abcjs-rest"));
  if (groups.length !== ranges.length) throw Error("Unexpected staff layout");
  const anchors = groups.map((g, i) => {
    const range = ranges[i];
    const paths = Array.from(g.querySelectorAll(".abcjs-notehead"));
    if (paths.length !== range.heads.length)
      throw Error("Unexpected chord layout");
    paths.forEach((path, j) => heads.set(path, range.heads[j]));
    return { node: paths[0] ?? g, range };
  });
  const lines = Array.from(root.querySelectorAll(".abcjs-staff-wrapper")).map(
    (wrapper) => {
      const staff = wrapper.querySelector(".abcjs-staff")!;
      const bars = Array.from(wrapper.querySelectorAll(".abcjs-bar"));
      return {
        staff,
        bars,
        anchors: anchors.filter((a) => wrapper.contains(a.node)),
      };
    },
  );
  function point(x: number, y: number) {
    const row = lines.reduce((a, b) =>
      Math.abs(center(a.staff).y - y) <= Math.abs(center(b.staff).y - y)
        ? a
        : b,
    );
    const rect = row.staff.getBoundingClientRect();
    const step =
      (center(row.staff.lastElementChild!).y -
        center(row.staff.firstElementChild!).y) /
      8;
    const bottom = center(row.staff.lastElementChild!).y;
    const pitch = staffPitch(Math.round((bottom - y) / step));
    const measure = bar(p);
    const col = row.bars.findIndex((b) => center(b).x >= x);
    if (x < rect.left || col < 0 || !row.anchors.length) return;
    const start = row.anchors[0].range.tick + col * measure;
    const events = row.anchors.filter(
      (a) => a.range.tick >= start && a.range.tick < start + measure,
    );
    const positions = events.map((a) => ({
      x: center(a.node).x,
      tick: a.range.tick,
    }));
    if (!positions.length) return;
    // Whole rests are centered, but the entire measure is available for entry.
    if (events.length === 1 && !events[0].range.heads.length)
      positions[0].x = col
        ? center(row.bars[col - 1]).x
        : rect.left + step * 12;
    positions.push({ x: center(row.bars[col]).x, tick: start + measure });
    const left = Math.max(
      0,
      positions.findLastIndex((a) => a.x <= x),
    );
    if (left === positions.length - 1) return;
    const a = positions[left],
      b = positions[left + 1];
    const fraction = Math.max(0, (x - a.x) / Math.max(1, b.x - a.x));
    const unit = Math.min(p.ppq / 4, b.tick - a.tick);
    const tick = Math.round(
      Math.min(
        b.tick === start + measure ? b.tick - unit : b.tick,
        a.tick + Math.round(((b.tick - a.tick) * fraction) / unit) * unit,
      ),
    );
    return {
      pitch,
      tick: Math.round(Math.max(a.tick, tick)),
      step,
      height: (bottom - y) / step,
      row: row.staff,
    };
  }
  return { heads, point, groups };
}
