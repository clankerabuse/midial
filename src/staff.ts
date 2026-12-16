import { active, assign, duration, type Project, type Note } from "./music";

// Bottom line of guitar treble clef is sounding E3 (MIDI 52).
const scale = [0, 2, 4, 5, 7, 9, 11];
export function staffPitch(step: number) {
  const degree = step + 2;
  return Math.max(
    0,
    Math.min(
      127,
      48 + 12 * Math.floor(degree / 7) + scale[((degree % 7) + 7) % 7],
    ),
  );
}
export function transposeSteps(pitch: number, steps: number) {
  const degree = scale.findLastIndex((n) => n <= pitch % 12);
  return Math.min(
    127,
    staffPitch((Math.floor(pitch / 12) - 4) * 7 + degree - 2 + steps) +
      (pitch % 12) -
      scale[degree],
  );
}
export type Address = { id: string; index: number };
export type Target = { pitch: number; tick: number; length?: number };
export function staffEdit(
  p: Project,
  source: Address | undefined,
  target?: Target,
): Address | undefined {
  const from = source && p.events.find((c) => c.id === source.id);
  const old = from && source && from.notes[source.index];
  if (source && !old) throw Error("Select the note again");
  if (old?.locked) throw Error("Unlock the note in Piano roll first");
  if (!target) {
    if (from && source) from.notes.splice(source.index, 1);
    return;
  }
  const { pitch, tick } = target;
  const dest = active(p).findLast((c) => c.start <= tick);
  if (!dest || tick >= dest.start + duration(p, p.events.indexOf(dest)))
    throw Error("Add a slot to extend the score");
  const offset = tick - dest.start;
  const note: Note = old ?? { pitch, offset };
  const sameTime = from === dest && (note.offset ?? 0) === offset;
  if (!sameTime) note.offset = offset;
  if (!old && target.length)
    note.length = Math.min(
      target.length,
      duration(p, p.events.indexOf(dest)) - offset,
    );
  if (from && source) from.notes.splice(source.index, 1);
  // Avoid strings still ringing from other events or needed during this note's sustain.
  const end =
    tick + (note.length ?? duration(p, p.events.indexOf(dest)) - offset);
  const busy = Array(6).fill(0);
  p.events.forEach((c, i) => {
    if (c === dest || c.mode === "off") return;
    for (const n of c.notes) {
      const start = c.start + (n.offset ?? 0),
        stop = n.length ? start + n.length : c.start + duration(p, i);
      if (n.string !== undefined && start < end && stop > tick)
        busy[n.string] = stop;
    }
  });
  assign(p, dest, note, pitch, busy, tick);
  const index = from === dest && source ? source.index : dest.notes.length;
  dest.notes.splice(index, 0, note);
  return { id: dest.id, index };
}
