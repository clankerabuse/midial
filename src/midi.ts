import { parseMidi, writeMidi, type MidiEvent } from "midi-file";
import {
  active,
  lanes,
  type Track,
  assign,
  bar,
  blank,
  check,
  seed,
  sounds,
  type Project,
  type Note,
} from "./music.ts";
export function midi(p: Project) {
  const tracks = lanes(p).map(({ track: part, index, score: p }) => {
    const track: MidiEvent[] = index
      ? []
      : [
          {
            type: "setTempo",
            deltaTime: 0,
            microsecondsPerBeat: Math.round(60000000 / p.tempo),
          },
          {
            type: "timeSignature",
            deltaTime: 0,
            numerator: p.timeSignature[0],
            denominator: p.timeSignature[1],
            metronome: 24,
            thirtyseconds: 8,
          },
        ];
    if (p.schemaVersion === 2)
      track.push({
        type: "trackName",
        deltaTime: 0,
        text: part.name.replace(/[^ -~]/g, "?"),
      });
    for (const c of active(p))
      for (const n of sounds(p, c)) {
        const props = {
          channel: index >= 9 ? index + 1 : index,
          noteNumber: n.pitch,
          velocity: n.velocity,
        };
        track.push(
          { ...props, type: "noteOn", deltaTime: n.start },
          { ...props, type: "noteOff", deltaTime: n.start + n.length },
        );
      }
    track.sort((a, b) => a.deltaTime - b.deltaTime);
    let t = 0;
    for (const e of track) {
      const next = e.deltaTime;
      e.deltaTime -= t;
      t = next;
    }
    track.push({ type: "endOfTrack", deltaTime: 0 });
    return track;
  });
  return new Uint8Array(
    writeMidi({
      header: {
        format: tracks.length > 1 ? 1 : 0,
        numTracks: tracks.length,
        ticksPerBeat: p.ppq,
      },
      tracks,
    }),
  );
}
export function fromMidi(bytes: Uint8Array, guitar = true) {
  if (bytes.length > 2e6) throw Error("2 MB limit");
  const { header, tracks } = parseMidi(bytes);
  if (!header.ticksPerBeat || header.format === 2)
    throw Error("Requires metrical MIDI type 0 or 1");
  const p = seed();
  p.tempo = 120;
  p.ppq = header.ticksPerBeat;
  p.events = [];
  const parts: Track[] = [];
  for (const track of tracks)
    for (const e of track) {
      if (e.deltaTime) break;
      if (e.type === "setTempo")
        p.tempo = Math.round(60000000 / e.microsecondsPerBeat);
      if (e.type === "timeSignature")
        p.timeSignature = [e.numerator, e.denominator];
    }
  for (const track of tracks) {
    const all: (Note & { start: number })[] = [];
    let name = "";
    p.events = [];

    let t = 0;
    const held = new Map<number, typeof all>();
    for (const e of track) {
      if (e.type === "trackName") name = e.text.trim().slice(0, 80);
      t += e.deltaTime;

      if (e.type !== "noteOn" && e.type !== "noteOff") continue;
      const k = e.channel * 128 + e.noteNumber,
        q = held.get(k) ?? [];
      if (e.type === "noteOn" && e.velocity) {
        q.push({ pitch: e.noteNumber, start: t, velocity: e.velocity });
        held.set(k, q);
      } else {
        const n = q.shift();
        if (n) all.push({ ...n, length: Math.max(1, t - n.start) });
      }
    }
    if ([...held.values()].some((q) => q.length))
      throw Error("MIDI contains unterminated notes");
    if (!all.length) continue;
    if (bar(p) < 1 || !Number.isInteger(bar(p)))
      throw Error("No notes or invalid meter");
    const busy = Array(6).fill(0);
    for (const { start, ...n } of all.sort((a, b) => a.start - b.start)) {
      const i = Math.floor(start / bar(p));
      if (i < 0 || i >= 2048) throw Error("MIDI exceeds bar limit");
      while (p.events.length <= i)
        p.events.push(blank("bar" + (p.events.length + 1), bar(p)));
      const c = p.events[i];
      n.offset = start % bar(p);
      if (c.notes.length >= 256) throw Error("Too many notes in bar");
      if (guitar) assign(p, c, n, n.pitch, busy, start);
      if (n.string !== undefined) busy[n.string] = start + n.length!;
      c.notes.push(n);
    }
    parts.push({
      name: name || "Track " + (parts.length + 1),
      events: p.events,
    });
  }
  if (!parts.length) throw Error("No notes in MIDI");
  p.events = parts[0].events!;
  if (parts.length > 1) {
    delete parts[0].events;
    p.schemaVersion = 2;
    p.selectedTrack = 0;
    p.tracks = parts;
  }
  return check(p);
}
