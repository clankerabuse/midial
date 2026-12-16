import { it, expect } from "vitest";
import {
  seed,
  tab,
  pitches,
  analyze,
  ergo,
  check,
  read,
  fretEdit,
  assign,
  sounds,
  active,
} from "./music.ts";
import { midi, fromMidi } from "./midi.ts";
it("keeps the fixture and inferred harmony", () => {
  const p = seed(),
    a = p.events.slice(0, 5);
  expect(a.map(pitches)).toEqual([
    [43, 50, 61],
    [38, 45, 54, 61],
    [38, 45, 50, 61, 69],
    [42, 50, 61],
    [40, 47, 55, 62],
  ]);
  expect(a.map((c) => analyze(c).label)).toEqual([
    "G5(add#11)",
    "Dmaj7",
    "Dmaj7(no3)",
    "Dmaj7/F#(no5)",
    "Em7",
  ]);
  expect(a.every((c) => !ergo(c, p).warnings.includes("Wide stretch"))).toBe(
    true,
  );
  p.stretch = false;
  expect(ergo(a[2], p).warnings).toContain("Wide stretch");
  p.stretch = true;
  fretEdit(p, a[2], 1, 7);
  expect(ergo(a[2], p).warnings).toContain("Wide stretch");
});
it("derives playback and tab, protects locked and unmatched pitches", () => {
  const p = seed(),
    c = p.events[0];
  fretEdit(p, c, 0, 6);
  expect(sounds(p, c)[0].pitch).toBe(44);
  const n = c.notes.at(-1)!;
  assign(p, c, n, 45);
  expect(tab(c)[0]).toBe(7);
  assign(p, c, n, 1);
  expect(n.string).toBeUndefined();
  expect(pitches(c)).toContain(1);
  n.locked = true;
  expect(() => assign(p, c, n, 40)).toThrow();
});
it("preserves fill and locks across JSON and validates", () => {
  const p = seed();
  p.events[0].notes[0].locked = true;
  for (const mode of ["add", "split", "off"] as const) {
    p.events[2].mode = mode;
    check(p);
    expect(p.events[3].start).toBe(mode === "add" ? 4320 : 3840);
    expect(read(JSON.stringify(p))).toEqual(p);
  }
  p.events[0].notes[0].pitch++;
  expect(() => check(p)).toThrow();
});
it("round trips sounding notes", () => {
  const p = seed();
  p.events[0].strum = 10;
  p.events[1].velocity = 40;
  const out = fromMidi(midi(p));
  expect(out.tempo).toBe(90);
  const notes = (v: typeof p) =>
    active(v)
      .flatMap((c) => sounds(v, c))
      .sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  expect(notes(out)).toEqual(notes(p));
});
import { alternatives } from "./voicings";
it("offers exact re-fingering without moving locks or dropping impossible notes", () => {
  const p = seed(),
    c = p.events[1];
  c.notes[0].locked = true;
  const options = alternatives(p, c);
  expect(options.length).toBeGreaterThan(0);
  for (const v of options) {
    expect(pitches({ ...c, notes: v.notes })).toEqual(pitches(c));
    expect(v.notes[0]).toEqual(c.notes[0]);
  }
  c.notes.push({ pitch: 1 });
  expect(alternatives(p, c)).toEqual([]);
  expect(c.notes.at(-1)?.pitch).toBe(1);
});
