import { newSession } from "./session";
import { it, expect } from "vitest";
import {
  emptyProject,
  enableTracks,
  switchTrack,
  parts,
  performance,
  blank,
  check,
  read,
  lanes,
} from "./music";
import { midi, fromMidi } from "./midi";
import { parseReply, promptFor } from "./chat";
it("keeps tracks independent across selection, mute, solo, JSON and MIDI", () => {
  const p = emptyProject();
  p.events[0].notes.push({ pitch: 38, string: 0, fret: 0, length: 480 });
  const tracks = enableTracks(p, "Warm pad");
  tracks.push({ name: "Bass", events: [blank("c1")] });
  switchTrack(p, 1);
  p.events[0].notes.push({
    pitch: 40,
    string: 0,
    fret: 2,
    offset: 120,
    length: 240,
    velocity: 76,
  });
  check(p);
  expect(read(JSON.stringify(p))).toEqual(p);
  expect(performance(p).map((n) => n.pitch)).toEqual([38, 40]);
  tracks[1].solo = true;
  expect(performance(p).map((n) => n.pitch)).toEqual([40]);
  tracks[1].muted = true;
  expect(performance(p)).toEqual([]);
  const round = fromMidi(midi(p));
  expect(parts(round).map((t) => t.name)).toEqual(["Guitar", "Bass"]);
  expect(performance(round)[1]).toMatchObject({
    pitch: 40,
    start: 120,
    length: 240,
    velocity: 76,
  });
  switchTrack(p, 0);
  expect(p.events[0].notes[0].pitch).toBe(38);
  lanes(p)[1].score.events[0].notes[0].pitch = 150;
  expect(() => check(p)).toThrow();
});
it("parses the example used for ChatGPT handoffs", () => {
  const prompt = promptFor(newSession(), "change tempo", "bar 1");
  const reply = parseReply(
    prompt.split("Example ")[1].split("\n")[0].slice(0, -1),
  );
  expect(JSON.parse(reply.proposal)).toEqual({ changes: { tempo: 95 } });
});
