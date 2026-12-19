import { expect, it } from "vitest";
import { writeMidi } from "midi-file";
import { bar, check, performance, seed, type Project } from "./music";
import { demo } from "./demo";
import { midi, importSessionMidi } from "./midi";
import {
  channel,
  createClip,
  duplicate,
  endOf,
  migrate,
  newSession,
  performanceProject,
  place,
  read,
  removeChannel,
  resize,
  songEnd,
  split,
  starter,
  validate,
} from "./session";
import { patch } from "./sessionPatch";
const render = (p: Project) =>
  performance(p)
    .map(({ pitch, start, length, velocity }) => [
      start,
      pitch,
      length,
      velocity,
    ])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
it("migrates the regression fixture, with both enabled fill timings, without changing sound", () => {
  for (const mode of ["off", "split", "add"] as const) {
    const p = seed();
    p.events[2].mode = mode;
    p.events[3].strum = -20;
    check(p);
    const original = structuredClone(p);
    const s = migrate(p);
    expect(render(performanceProject(s))).toEqual(render(p));
    expect(p).toEqual(original);
    expect(read(JSON.stringify(s))).toEqual(s);
    expect(JSON.stringify(s)).not.toContain('"role"');
  }
});
it("keeps MIDI timing, velocity, tempo and kit across session export and import", () => {
  const s = starter(),
    score = performanceProject(s);
  expect(songEnd(s)).toBe(16 * bar(s));
  expect(render(score)).toEqual(render(demo()));
  const result = importSessionMidi(midi(score));
  expect(result.tempo).toBe(s.tempo);
  expect(result.channels[4].sound).toBe("Studio kit");
  expect(render(performanceProject(result))).toEqual(render(score));
});
it("separates MIDI channels sharing a type 0 track, preserving absolute time", () => {
  const bytes = writeMidi({
    header: { format: 0, numTracks: 1, ticksPerBeat: 480 },
    tracks: [
      [
        {
          type: "noteOn",
          channel: 0,
          noteNumber: 65,
          velocity: 80,
          deltaTime: 480,
        },
        {
          type: "noteOn",
          channel: 9,
          noteNumber: 38,
          velocity: 90,
          deltaTime: 0,
        },
        {
          type: "noteOff",
          channel: 9,
          noteNumber: 38,
          velocity: 0,
          deltaTime: 128,
        },
        {
          type: "noteOff",
          channel: 0,
          noteNumber: 65,
          velocity: 0,
          deltaTime: 352,
        },
        { type: "endOfTrack", deltaTime: 0 },
      ],
    ],
  });
  const s = importSessionMidi(new Uint8Array(bytes));
  expect(s.channels).toHaveLength(2);
  expect(s.channels[1].sound).toBe("Studio kit");
  expect(render(performanceProject(s))).toEqual([
    [480, 38, 128, 90],
    [480, 65, 480, 80],
  ]);
});
it("represents a distant clip without allocating intervening bars", () => {
  const s = newSession(),
    c = createClip(s.channels[0], 6000 * bar(s), bar(s));
  c.notes.push({ pitch: 62, offset: 37, length: 240 });
  const round = importSessionMidi(midi(performanceProject(validate(s))));
  expect(round.channels[0].clips).toHaveLength(1);
  expect(render(performanceProject(round))).toEqual([
    [6000 * bar(s) + 37, 62, 240, 94],
  ]);
});
it("places clips in gaps and copies between channels without ripple", () => {
  const s = newSession(),
    a = s.channels[0],
    b = channel(1);
  s.channels.push(b);
  const c = createClip(a, 0, 960);
  c.notes.push({ pitch: 57 });
  const later = createClip(a, 4000, 480);
  const copy = place(s, c.id, 1, 150, true);
  copy.notes[0].pitch++;
  place(s, c.id, 0, 2800);
  const next = duplicate(s, c.id);
  validate(s);
  expect(later.start).toBe(4000);
  expect(c.start).toBe(2800);
  expect(next.start).toBe(endOf(later));
  expect(next.notes[0].pitch).toBe(57);
  expect(copy.notes[0].pitch).toBe(58);
  expect(copy.id).not.toBe(c.id);
});
it("protects timing across edge drags, splits, and rejects an overlap", () => {
  const s = newSession(),
    c = createClip(s.channels[0], 960, 3840);
  c.notes.push(
    { pitch: 58, offset: 120 },
    { pitch: 67, offset: 2440, length: 99 },
  );
  const before = render(performanceProject(s));
  resize(c, 480, 5500);
  const right = split(s, c.id, 2800);
  expect(render(performanceProject(validate(s)))).toEqual(before);
  expect(right.notes[0].offset).toBe(600);
  expect(() => resize(c, 1500, 2500)).toThrow("starts");
  right.start = 0;
  expect(() => validate(s)).toThrow("overlap");
});
it("preserves lock and string data and routes MIDI before mute", () => {
  const s = newSession();
  s.channels.push(channel(1), channel(2));
  const a = createClip(s.channels[0], 240, 1920);
  a.notes.push({
    pitch: 38,
    string: 0,
    fret: 0,
    locked: true,
    length: 240,
    velocity: 80,
  });
  s.channels[0].muted = true;
  s.channels[1].input = { from: 0, delay: 120, transpose: 12, velocity: 50 };
  s.channels[2].input = { from: 1, delay: 60, transpose: -5, velocity: 200 };
  expect(read(JSON.stringify(s))).toEqual(s);
  expect(render(performanceProject(s))).toEqual([
    [360, 50, 240, 40],
    [420, 45, 240, 80],
  ]);
  s.channels[0].input = { from: 1, delay: 0, transpose: 0, velocity: 100 };
  expect(() => validate(s)).toThrow("loop");
  removeChannel(s, 0);
  validate(s);
  expect(s.channels[0].input).toBeUndefined();
  expect(s.channels[1].input?.from).toBe(0);
});
it("previews and validates a multichannel response, enforcing locks and revision", () => {
  const s = starter(),
    c = s.channels[0].clips[0];
  const req = {
    base: "r",
    id: "request",
    channels: { ch2: { pan: 12 } },
    clips: { [c.id]: { notes: [{ pitch: 55, length: 12 }] } },
    addChannels: [
      {
        name: "Bell",
        sound: "Glass bells",
        addClips: [{ start: 320, duration: 960, notes: [{ pitch: 81 }] }],
      },
    ],
  };
  const result = patch(s, "r", req);
  expect(result.channels[1].pan).toBe(12);
  expect(result.channels[5].clips[0].start).toBe(320);
  expect(s.channels).toHaveLength(5);
  expect(() => patch(s, "x", req)).toThrow("Stale");
  c.notes[0].locked = true;
  expect(() => patch(s, "r", req)).toThrow("Unlock");
});
