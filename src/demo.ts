import { blank, check, emptyProject, type Note, type Track } from "./music.ts";

// Four four-bar phrases in D. All miniatures, meters and velocities are
// derived from this score, just like imported projects.
export function demo() {
  const p = emptyProject();
  p.title = "Night Drive";
  p.tempo = 108;
  p.schemaVersion = 2;
  p.selectedTrack = 0;
  const chords = [
    [62, 66, 69, 73],
    [61, 64, 69, 71],
    [59, 62, 66, 69],
    [59, 62, 66, 67],
  ];
  const bass = [38, 33, 35, 31];
  function lane(
    name: string,
    sound: string,
    volume: number,
    pan: number,
    phrases: [string, number][],
    play: (
      i: number,
      n: (
        step: number,
        pitch: number,
        length: number,
        velocity: number,
      ) => void,
    ) => void,
  ): Track {
    let at = 0;
    return {
      name,
      sound,
      volume,
      pan,
      events: phrases.map(([label, bars], j) => {
        const c = blank(
          name.split(" ")[0].toLowerCase() + (j + 1),
          1920 * bars,
        );
        if (label) c.label = label;
        for (let b = 0; b < bars; b++, at++) {
          if (!label) continue;
          play(at, (step, pitch, length, velocity) => {
            const note: Note = {
              pitch,
              offset: b * 1920 + step * 120,
              length: Math.round(length * 120),
              velocity,
            };
            c.notes.push(note);
          });
        }
        return c;
      }),
    };
  }
  const tracks = [
    lane(
      "Electric Keys",
      "Electric piano",
      84,
      -12,
      [
        ["Midnight keys", 4],
        ["Keys B", 4],
        ["Midnight keys", 4],
        ["Keys outro", 4],
      ],
      (i, n) => {
        const ch = chords[i % 4];
        const pattern = i % 2 ? [0, 2, 1, 3, 2, 1, 0] : [0, 1, 2, 3, 1, 2, 1];
        const times = [0, 2, 4, 6, 9, 12, 14];
        pattern.forEach((x, k) =>
          n(
            times[k],
            ch[i >= 12 && k === 4 ? 3 : x],
            k === 3 ? 2.65 : k === 4 ? 2.45 : 1.8,
            [96, 72, 84, 101, 63, 86, 69][k] + (i % 4) * 3,
          ),
        );
        if (i % 4 === 3) n(15, 61, 0.9, 59);
      },
    ),
    lane(
      "Analog Bass",
      "Round bass",
      82,
      0,
      [
        ["", 2],
        ["Bass pulse", 6],
        ["Bass variation", 4],
        ["Bass pulse", 4],
      ],
      (i, n) => {
        [0, 3, 6, 8, 12, 14].forEach((s, j) =>
          n(
            s,
            bass[i % 4] + [0, 0, 12, 0, 7, i % 2 ? 10 : 12][j],
            j === 3 ? 3.6 : 1.6,
            j === 0 ? 109 : 84,
          ),
        );
      },
    ),
    lane(
      "Soft Pad",
      "Warm pad",
      54,
      18,
      [
        ["Atmosphere", 8],
        ["", 2],
        ["Wide chords", 6],
      ],
      (i, n) => {
        for (const x of chords[i % 4]) n(0, x - 12, 15.6, 72);
      },
    ),
    lane(
      "Glass Lead",
      "Glass bells",
      67,
      12,
      [
        ["", 4],
        ["Glass melody", 4],
        ["Answer", 4],
        ["", 2],
        ["Echo", 2],
      ],
      (i, n) => {
        const pitches = [
          [78, 76, 73, 74, 69],
          [73, 71, 69, 76, 73],
          [74, 73, 71, 69, 66],
          [71, 74, 78, 76, 73],
        ][i % 4];
        [0, 4, 6, 9, 13].forEach((s, j) =>
          n(
            s,
            pitches[j] + (i === 10 ? 12 : 0),
            j === 0 ? 3.5 : 1.9,
            82 - j * 5,
          ),
        );
      },
    ),
    lane(
      "Drum Kit",
      "Studio kit",
      76,
      0,
      [
        ["Half time", 2],
        ["Main groove", 4],
        ["Turnaround", 2],
        ["Main groove", 4],
        ["Break", 2],
        ["Groove", 2],
      ],
      (i, n) => {
        for (let t = 0; t < 16; t += 2) n(t, 42, 0.6, t % 4 ? 48 : 82);
        for (const t of i < 2 ? [0, 10] : [0, 3, 8, 10]) n(t, 36, 1, 109);
        for (const t of [4, 12]) n(t, 38, 1, 96);
        if (i % 4 === 3) {
          n(14, 38, 1, 68);
          n(15, 38, 1, 83);
        }
      },
    ),
  ];
  p.events = tracks[0].events!;
  delete tracks[0].events;
  p.tracks = tracks;
  return check(p);
}
