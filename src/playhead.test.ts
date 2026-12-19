import { it, expect } from "vitest";
import { channel, createClip, newSession, validate, split } from "./session";
import { clipAt, fretTimeline, sounding } from "./playhead";

it("tracks strummed attacks and exact releases across a split and a silent gap", () => {
  const s = newSession(),
    g = s.channels[0];
  const c = createClip(g, 960, 1920);
  c.strum = 60;
  c.notes = [
    { pitch: 38, string: 0, fret: 0, length: 480 },
    { pitch: 47, string: 1, fret: 2, length: 900 },
  ];
  const right = split(s, c.id, 1550);
  const later = createClip(g, 3840, 960);
  later.notes = [{ pitch: 64, string: 5, fret: 0 }];
  const notes = fretTimeline(validate(s), 0);
  const at = (t: number) => sounding(notes, t).map((n) => n.pitch);
  expect(at(959)).toEqual([]);
  expect(at(960)).toEqual([38]);
  expect(at(1019)).toEqual([38]);
  expect(at(1020)).toEqual([38, 47]);
  expect(at(1440)).toEqual([47]);
  expect(clipAt(g, 1550)).toBe(right);
  expect(at(1550)).toEqual([47]);
  expect(at(1860)).toEqual([]);
  expect(clipAt(g, 3200)).toBeUndefined();
  expect(at(3840)).toEqual([64]);
});
it("previews playable strings and a transposed input without editing the song", () => {
  const s = newSession();
  s.channels.push(channel(1));
  s.channels[1].input = { from: 0, delay: 120, transpose: 12, velocity: 95 };
  const c = createClip(s.channels[0], 480, 1920);
  c.notes = [
    { pitch: 40, length: 600 },
    { pitch: 20, length: 120 },
  ];
  const original = structuredClone(s);
  const played = fretTimeline(s, 0);
  expect(played.find((n) => n.pitch === 40)?.fret).toBe(2);
  expect(played.find((n) => n.pitch === 20)?.string).toBeUndefined();
  const incoming = fretTimeline(s, 1);
  expect(sounding(incoming, 599)).toHaveLength(0);
  expect(sounding(incoming, 720).map((n) => n.pitch)).toEqual([52]);
  expect(s).toEqual(original);
});
