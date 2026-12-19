import {
  active,
  assign,
  duration,
  onset,
  type Project,
  type Note,
} from "./music.ts";

export function entries(p: Project, notes: Note[]) {
  if (!notes.length) return [];
  const set = new Set(notes);
  return p.events.flatMap((c, i) =>
    c.notes.flatMap((n, j) =>
      set.has(n)
        ? [
            {
              i,
              j,
              n,
              time: c.start + onset(n),
              length: n.length ?? duration(p, i) - onset(n),
            },
          ]
        : [],
    ),
  );
}
export function bounds(
  p: Project,
  group: ReturnType<typeof entries>,
  dx: number,
  dy: number,
) {
  const last = active(p).at(-1)!;
  const end = last.start + duration(p, p.events.indexOf(last));
  let left = -Infinity,
    right = Infinity,
    low = -127,
    high = 127;
  for (const { time, length, n } of group) {
    left = Math.max(left, -time);
    right = Math.min(right, Math.max(0, end - time - length));
    low = Math.max(low, -n.pitch);
    high = Math.min(high, 127 - n.pitch);
  }
  return {
    dx: Math.max(left, Math.min(right, dx)),
    dy: Math.max(low, Math.min(high, dy)),
  };
}
// Operates on the transaction's private draft. Resolve every source before removing any notes.
export function translate(
  q: Project,
  group: ReturnType<typeof entries>,
  ticks: number,
  pitch: number,
  strings?: number,
) {
  const { dx, dy } = bounds(q, group, ticks, pitch);
  const cards = active(q);
  const lengths = new Map(q.events.map((c, i) => [c, duration(q, i)]));
  const plans = group.map(({ i, j, time, length }) => {
    const source = q.events[i],
      n = source.notes[j];
    if (n.locked) throw Error("Unlock selected notes before moving them");
    const target = cards.findLast((c) => c.start <= time + dx)!;
    return { n, j, source, target, time: time + dx, length };
  });
  const moving = new Set(plans.map((v) => v.n));
  for (const c of cards) c.notes = c.notes.filter((n) => !moving.has(n));
  for (const { n, j, target, source, time, length } of plans) {
    if (dx) {
      n.offset = time - target.start;
      n.length = length;
      if (target !== source) n.velocity ??= source.velocity;
    }
    if (strings !== undefined) {
      if (n.string === undefined)
        throw Error("Assign all selected notes to strings first");
      const s = n.string + strings,
        f = n.fret! + pitch;
      if (s < 0 || s > 5 || f < 0 || f > q.frets)
        throw Error("Shape exceeds the available strings or frets");
      n.string = s;
      n.fret = f;
      n.pitch = q.tuning[s] + f;
    } else {
      const overlaps = cards.flatMap((c) =>
        c.notes.filter(
          (v) =>
            c.start + onset(v) < time + length &&
            time <
              c.start + onset(v) + (v.length ?? lengths.get(c)! - onset(v)),
        ),
      );
      const next = n.pitch + dy;
      if (
        n.string !== undefined &&
        n.fret! + dy >= 0 &&
        n.fret! + dy <= q.frets &&
        !overlaps.some((v) => v.string === n.string)
      ) {
        n.pitch = next;
        n.fret = n.fret! + dy;
      } else if (dy || n.string !== undefined)
        assign(
          q,
          {
            ...target,
            notes: overlaps.map((v) => ({
              ...v,
              offset: 0,
              length: undefined,
            })),
          },
          n,
          next,
        );
    }

    // Keep strum order when notes stay within the same chord.
    if (source === target) target.notes.splice(j, 0, n);
    else target.notes.push(n);
  }
  return plans.map((v) => v.n);
}
