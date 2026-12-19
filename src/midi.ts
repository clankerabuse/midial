import { migrate, maxBars } from "./session.ts";
import { parseMidi, writeMidi, type MidiEvent } from "midi-file";
import {
  outputLanes,
  type Track,
  assign,
  bar,
  blank,
  check,
  seed,
  type Project,
  type Note,
} from "./music.ts";
export function midi(p: Project) {
  const tracks = outputLanes(p).map(({ track: part, index, notes }) => {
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
    for (const n of notes) {
      const props = {
        channel:
          part.sound === "Studio kit" ? 9 : index >= 9 ? index + 1 : index,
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
export const fromMidi = (bytes: Uint8Array, guitar = true) =>
  check(decode(bytes, guitar, false));
export const importSessionMidi = (bytes: Uint8Array, guitar = false) =>
  migrate(decode(bytes, guitar, true));
function decode(bytes: Uint8Array, guitar: boolean, splitChannels: boolean) {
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
  const streams: MidiEvent[][] = [];
  for (const track of tracks) {
    if (!splitChannels) {
      streams.push(track);
      continue;
    }
    const names = track.filter((e) => e.type === "trackName");
    const buckets = new Map<number, { events: MidiEvent[]; last: number }>();
    let time = 0;
    for (const e of track) {
      time += e.deltaTime;
      if (e.type !== "noteOff" && e.type !== "noteOn") continue;
      const channel = buckets.get(e.channel) ?? { events: [], last: 0 };
      channel.events.push({ ...e, deltaTime: time - channel.last });
      channel.last = time;
      buckets.set(e.channel, channel);
    }
    for (const [index, b] of buckets) {
      const title = names[0]?.text || "Channel " + (index + 1);
      streams.push([
        {
          type: "trackName",
          deltaTime: 0,
          text:
            title + (names.length && buckets.size > 1 ? " " + (index + 1) : ""),
        },
        ...b.events,
      ]);
    }
  }
  for (const track of streams) {
    const all: (Note & { start: number })[] = [];
    let name = "",
      drums = true;
    p.events = [];

    let t = 0;
    const held = new Map<number, typeof all>();
    for (const e of track) {
      if (e.type === "trackName") name = e.text.trim().slice(0, 80);
      t += e.deltaTime;

      if (e.type !== "noteOn" && e.type !== "noteOff") continue;
      if (e.channel !== 9) drums = false;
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
      if (i < 0 || i >= (splitChannels ? maxBars : 2048))
        throw Error("MIDI exceeds bar limit");
      if (splitChannels) {
        if (p.events.at(-1)?.start !== i * bar(p))
          p.events.push({
            ...blank("bar" + (i + 1), bar(p)),
            start: i * bar(p),
          });
      } else
        while (p.events.length <= i)
          p.events.push(blank("bar" + (p.events.length + 1), bar(p)));
      const c = splitChannels ? p.events.at(-1)! : p.events[i];
      n.offset = start % bar(p);
      if (!splitChannels && c.notes.length >= 256)
        throw Error("Too many notes in bar");
      if (guitar && !drums) assign(p, c, n, n.pitch, busy, start);
      if (n.string !== undefined) busy[n.string] = start + n.length!;
      c.notes.push(n);
    }
    parts.push({
      ...(drums ? { sound: "Studio kit" } : {}),
      name: name || "Track " + (parts.length + 1),
      events: p.events,
    });
  }
  if (!parts.length) throw Error("No notes in MIDI");
  p.events = parts[0].events!;
  if (splitChannels || parts.length > 1 || parts[0].sound) {
    delete parts[0].events;
    p.schemaVersion = 2;
    p.selectedTrack = 0;
    p.tracks = parts;
  }
  return p;
}
