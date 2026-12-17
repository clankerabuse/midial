import { it, expect } from "vitest";
import { check, seed } from "./music";
import { entries, translate } from "./movement";
it("shifts a group across slots preserving lengths, velocity and intervals", () => {
  const p = seed();
  const notes = [p.events[0].notes[0], p.events[1].notes[2]];
  notes[0].velocity = 72;
  const moved = translate(p, entries(p, notes), 1920, 2);
  check(p);
  expect(
    entries(p, moved).map(({ time, length, n }) => [
      time,
      length,
      n.pitch,
      n.velocity,
    ]),
  ).toEqual([
    [1920, 1920, 45, 72],
    [3840, 1920, 56, p.events[1].velocity],
  ]);
});
it("limits the entire group at the pitch and time boundaries", () => {
  const p = seed(),
    notes = p.events[0].notes;
  const moved = translate(p, entries(p, notes), -240, 100);
  check(p);
  expect(moved.map((n) => [n.pitch, n.offset ?? 0])).toEqual([
    [109, 0],
    [116, 0],
    [127, 0],
  ]);
});
it("rejects a locked group before moving anything", () => {
  const p = seed(),
    notes = p.events[0].notes;
  notes[1].locked = true;
  const old = structuredClone(p);
  expect(() => translate(p, entries(p, notes), 480, 3)).toThrow(/Unlock/);
  expect(p).toEqual(old);
});
