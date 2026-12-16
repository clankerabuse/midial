import { it, expect } from "vitest";
import { check, seed } from "./music";
import { notation } from "./notation";
import { staffEdit, staffPitch, transposeSteps } from "./staff";

it("maps guitar staff lines and ledger lines to sounding MIDI pitches", () => {
  expect([-8, 0, 2, 4, 6, 8].map(staffPitch)).toEqual([38, 52, 55, 59, 62, 65]);
  expect(transposeSteps(61, -7)).toBe(49);
});
it("edits the original tied note without quantizing its attributes", () => {
  const p = seed();
  p.events[0].notes = [{ pitch: 55, offset: 121, length: 1510, velocity: 43 }];
  const n = p.events[0].notes[0];
  const tied = notation(p, 0, 8).ranges.filter(
    (r) => r.heads.length && r.id === "c1",
  );
  expect(tied.length).toBeGreaterThan(1);
  expect(tied.every((r) => r.heads[0][0] === n)).toBe(true);
  staffEdit(p, { id: "c1", index: 0 }, { pitch: 57, tick: 121 });
  expect(check(p).events[0].notes[0]).toMatchObject({
    pitch: 57,
    offset: 121,
    length: 1510,
    velocity: 43,
  });
});
it("retains both sources of a unison and edits only the requested note", () => {
  const p = seed();
  const added = staffEdit(p, undefined, { pitch: 50, tick: 0 });
  const heads = notation(p, 0, 8).ranges[0].heads;
  expect(heads[1]).toHaveLength(2);
  staffEdit(p, added);
  expect(p).toEqual(seed());
});
it("protects locked notes and keeps out-of-range pitches unassigned", () => {
  const p = seed();
  const source = { id: "c1", index: 0 };
  p.events[0].notes[0].locked = true;
  expect(() => staffEdit(p, source)).toThrow(/Unlock/);
  expect(() => staffEdit(p, source, { pitch: 51, tick: 0 })).toThrow(/Unlock/);
  staffEdit(p, undefined, { pitch: 30, tick: 0, length: 480 });
  expect(check(p).events[0].notes.at(-1)).toEqual({
    pitch: 30,
    offset: 0,
    length: 480,
  });
});
it("avoids assigning a string that would collide with a later slot", () => {
  const p = seed();
  staffEdit(p, undefined, { pitch: 38, tick: 800, length: 2000 });
  expect(check(p).events[0].notes.at(-1)?.string).toBeUndefined();
});
