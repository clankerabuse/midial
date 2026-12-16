import { expect, it } from "vitest";
import { check, seed } from "./music";
import { notation } from "./notation";

it("writes guitar octaves and split fills without changing the project", () => {
  const p = seed();
  expect(notation(p, 0, 8).abc).toContain("[G,D^C']16");
  p.events[2].mode = "split";
  check(p);
  const before = structuredClone(p);
  const { ranges, abc } = notation(p, 0, 8);
  expect(ranges.slice(0, 4).map((r) => r.tick)).toEqual([0, 1920, 3360, 3840]);
  expect(abc).toContain("[D,A,^F^C']12");
  expect(abc).toContain("[D,A,D^C'A']4");
  expect(p).toEqual(before);
});
it("renders rests, ties, and page boundaries from underlying note timing", () => {
  const p = seed();
  p.events[0].notes = [
    { pitch: 60, offset: 480, length: 1440 },
    { pitch: 64, offset: 960 },
  ];
  const { abc, pages } = notation(p, 0, 4);
  expect(abc).toContain("z4 C'4- [C'E']8");
  expect(pages).toBe(2);
  expect(notation(p, 1, 4).abc.match(/z16/g)).toHaveLength(4);
});
