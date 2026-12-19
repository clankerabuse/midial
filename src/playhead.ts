import { assign, outputLanes, timedNotes, type Note } from "./music.ts";
import {
  endOf,
  performanceProject,
  type Channel,
  type Session,
} from "./session.ts";

export function clipAt(ch: Channel, tick: number) {
  const clip = ch.clips.findLast((c) => c.start <= tick);
  return clip && tick < endOf(clip) ? clip : undefined;
}

// Use the same strummed onsets, releases and rendered MIDI routes as Web Audio.
// Fingering suggestions are ephemeral. Explicit string assignments always win.
export function fretTimeline(s: Session, index: number) {
  const p = performanceProject(s);
  const ch = s.channels[index];
  const events = p.tracks[index];
  const clips =
    typeof events === "string" ? p.events : (events.events ?? p.events);
  const notes: Note[] = clips.flatMap((c) =>
    timedNotes({ ...p, events: clips }, c).map(({ note, start, length }) => ({
      ...note,
      offset: start,
      length,
    })),
  );
  if (ch.input) {
    const routed = outputLanes(p)[index].notes.slice(notes.length);
    notes.push(
      ...routed.map((n) => ({
        pitch: n.pitch,
        offset: n.start,
        length: n.length,
      })),
    );
  }
  notes.sort(
    (a, b) =>
      a.offset! - b.offset! ||
      Number(a.string === undefined) - Number(b.string === undefined) ||
      a.pitch - b.pitch,
  );
  let held: Note[] = [];
  for (const n of notes) {
    held = held.filter((v) => v.offset! + v.length! > n.offset!);
    if (n.string === undefined) {
      const candidate = { ...n, locked: false };
      assign(
        p,
        {
          id: "preview",
          role: "main",
          start: 0,
          duration: n.length!,
          velocity: 94,
          notes: held,
        },
        candidate,
        n.pitch,
      );
      if (candidate.string !== undefined) {
        n.string = candidate.string;
        n.fret = candidate.fret;
      }
    } else {
      const collision = held.find((v) => v.string === n.string);
      if (collision) collision.length = n.offset! - collision.offset!;
    }
    if (n.string !== undefined) held.push(n);
  }
  return notes;
}

export function sounding(notes: Note[], tick: number) {
  return notes.filter((n) => n.offset! <= tick && tick < n.offset! + n.length!);
}
