import { it, expect } from "vitest";
import {
  check,
  fretEdit,
  onset,
  read,
  seed,
  sounds,
  summary,
  tab,
} from "./music";
import { fromMidi, midi } from "./midi";
import { notation } from "./notation";

it("inserts attacks in any order, truncating only the same string", () => {
  const p = seed(),
    c = p.events[0];
  fretEdit(p, c, 0, 9, 720);
  fretEdit(p, c, 0, 7, 240);
  check(p);
  expect([0, 240, 719, 720].map((t) => tab(c, t)[0])).toEqual([5, 7, 7, 9]);
  expect(c.notes.find((n) => n.string === 1)?.length).toBeUndefined();
  expect(read(JSON.stringify(p))).toEqual(p);
  expect(summary(p).split("\n").at(-1)).toContain("--5---7---9-");
  fretEdit(p, c, 0, null, 240);
  expect(tab(c, 240)[0]).toBeNull();
  expect(tab(c, 720)[0]).toBe(9);
});
it("rejects collisions and protects locked sustains", () => {
  const p = seed(),
    c = p.events[0];
  c.notes[0].locked = true;
  expect(() => fretEdit(p, c, 0, 3, 240)).toThrow(/Unlock/);
  c.notes.push({ pitch: 41, string: 0, fret: 3, offset: 240 });
  expect(() => check(p)).toThrow(/overlapping/);
  c.notes[0].length = 240;
  expect(() => check(p)).not.toThrow();
});
it("preserves 32nd-note riffs through MIDI, playback, and staff notation", () => {
  const p = seed(),
    c = p.events[0];
  p.events = [c];
  c.strum = 20;
  c.notes = [];
  for (let j = 0; j < 12; j++) fretEdit(p, c, 0, j % 6, 60 * j, 60);
  const expected = sounds(check(p), c);
  expect(expected.map((n) => n.start)).toEqual(c.notes.map(onset));
  const result = fromMidi(midi(p));
  expect(result.events[0].notes.every((n) => n.string === 0)).toBe(true);
  expect(sounds(result, result.events[0])).toEqual(expected);
  expect(
    notation(p, 0, 8)
      .ranges.filter((r) => r.heads.length)
      .map((r) => r.tick),
  ).toEqual(c.notes.map(onset));
});
