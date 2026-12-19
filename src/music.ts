export type Note = {
  pitch: number;
  string?: number;
  fret?: number;
  offset?: number;
  length?: number;
  velocity?: number;
  locked?: boolean;
};
export type Chord = {
  id: string;
  role: "main" | "fill";
  mode?: "off" | "split" | "add";
  start: number;
  duration: number;
  velocity: number;
  notes: Note[];
  label?: string;
  strum?: number;
};
export type Project = {
  schemaVersion: 1 | 2;
  selectedTrack?: number;
  title: string;
  tempo: number;
  tuning: number[];
  ppq: number;
  timeSignature: number[];
  frets: number;
  maxSpan: number;
  stretch: boolean;
  tracks: ["Guitar"] | Track[];
  events: Chord[];
};
export type MidiInput = {
  from: number;
  transpose: number;
  delay: number;
  velocity: number;
};
export type Track = {
  input?: MidiInput;
  name: string;
  sound?: string;
  volume?: number;
  pan?: number;
  muted?: boolean;
  solo?: boolean;
  events?: Chord[];
};
export function parts(p: Project): Track[] {
  return p.schemaVersion === 1 ? [{ name: "Guitar" }] : (p.tracks as Track[]);
}
export function enableTracks(p: Project, sound?: string) {
  if (p.schemaVersion === 1) {
    p.tracks = [{ name: "Guitar", sound }];
    p.schemaVersion = 2;
    p.selectedTrack = 0;
  }
  return parts(p);
}
export function switchTrack(p: Project, index: number) {
  const tracks = parts(p),
    old = p.selectedTrack ?? 0;
  if (old === index) return;
  const next = tracks[index];
  if (!next?.events) throw Error("Missing track");
  tracks[old].events = p.events;
  p.events = next.events;
  delete next.events;
  p.selectedTrack = index;
}
export function lanes(p: Project) {
  const tracks = parts(p),
    solo = tracks.some((t) => t.solo);
  return tracks.map((track, index) => ({
    track,
    index,
    audible: !track.muted && (!solo || !!track.solo),
    score: track.events ? { ...p, events: track.events } : p,
  }));
}
// MIDI is tapped before the monitor controls. An instrument may receive from
// one other track. A source can drive many destinations or a chain.
export function outputLanes(p: Project) {
  const channels = lanes(p);
  type Sound = ReturnType<typeof sounds>[number];
  const cache = new Map<number, Sound[]>();
  function render(index: number): Sound[] {
    const saved = cache.get(index);
    if (saved) return saved;
    const { score, track } = channels[index];
    const input = track.input;
    const result = active(score).flatMap((c) => sounds(score, c));
    if (input)
      for (const n of render(input.from)) {
        result.push({
          ...n,
          start: n.start + input.delay,
          pitch: n.pitch + input.transpose,
          velocity: Math.max(
            1,
            Math.min(127, Math.round((n.velocity * input.velocity) / 100)),
          ),
        });
      }
    cache.set(index, result);
    return result;
  }
  return channels.map((channel) => ({
    ...channel,
    notes: render(channel.index),
  }));
}
export function performance(p: Project) {
  return outputLanes(p).flatMap(({ track, audible, notes }) =>
    audible
      ? notes.map((n) => ({
          ...n,
          sound: track.sound,
          volume: track.volume,
          pan: track.pan,
        }))
      : [],
  );
}
export const drop = [38, 45, 50, 55, 59, 64];
export const names = "C C# D D# E F F# G G# A A# B".split(" ");
export const pc = (p: number) => names[p % 12];
export const name = (p: number) => pc(p) + (Math.floor(p / 12) - 1);
export const pitches = (c: Chord) =>
  c.notes.map((n) => n.pitch).sort((a, b) => a - b);
export const onset = (n: Note) => n.offset ?? 0;
export const attacks = (c: Chord) =>
  [...new Set(c.notes.map(onset))].sort((a, b) => a - b);
export const ringing = (n: Note, t: number) =>
  onset(n) <= t && t < onset(n) + (n.length ?? Infinity);
export const tab = (c: Chord, t = attacks(c)[0] ?? 0) =>
  drop.map(
    (_, s) =>
      c.notes.find((n) => n.string === s && ringing(n, t))?.fret ?? null,
  );
export const bar = (p: Pick<Project, "ppq" | "timeSignature">) =>
  (p.ppq * p.timeSignature[0] * 4) / p.timeSignature[1];
export function blank(
  id = crypto.randomUUID() as string,
  duration = 1920,
): Chord {
  return { id, role: "main", start: 0, duration, velocity: 94, notes: [] };
}
export function seed(): Project {
  const events = (
    [
      [5, 5, null, 6],
      [0, 0, 4, 6],
      [0, 0, 0, 6, 10],
      [4, 5, null, 6],
      [2, 2, null, 0, 3],
      [],
      [],
      [],
      [],
    ] as (number | null)[][]
  ).map((a, i) => ({
    ...blank("c" + (i + 1)),
    notes: a.flatMap((fret, string) =>
      fret === null ? [] : [{ pitch: drop[string] + fret, string, fret }],
    ),
  }));
  Object.assign(events[2], { role: "fill", mode: "off", duration: 480 });
  return layout({
    schemaVersion: 1,
    title: "Afterglow",
    tempo: 90,
    tuning: [...drop],
    ppq: 480,
    timeSignature: [4, 4],
    frets: 24,
    maxSpan: 3,
    stretch: true,
    tracks: ["Guitar"],
    events,
  });
}
export function emptyProject(): Project {
  const project = seed();
  return {
    ...project,
    title: "Untitled",
    events: [blank("c1", bar(project) * 4)],
  };
}
export function duration(p: Project, i: number) {
  const next = p.events[i + 1];
  return (
    p.events[i].duration -
    (next?.role === "fill" && next.mode === "split" ? next.duration : 0)
  );
}
export function layout(p: Project) {
  let t = 0;
  p.events.forEach((c, i) => {
    c.start = t;
    if (c.mode !== "off") t += duration(p, i);
  });
  return p;
}
export function active(p: Project) {
  return p.events.filter((c) => c.mode !== "off");
}
export function check(p: Project) {
  const int = (v: unknown, min: number, max: number) =>
    Number.isInteger(v) && Number(v) >= min && Number(v) <= max;
  if (
    ![1, 2].includes(p.schemaVersion) ||
    typeof p.title !== "string" ||
    p.title.length > 120 ||
    !int(p.tempo, 20, 400) ||
    !int(p.ppq, 1, 32767) ||
    (p.schemaVersion === 1
      ? JSON.stringify(p.tracks) !== '["Guitar"]' ||
        p.selectedTrack !== undefined
      : !Array.isArray(p.tracks) ||
        !int(p.tracks.length, 1, 15) ||
        !int(p.selectedTrack, 0, p.tracks.length - 1)) ||
    !Array.isArray(p.timeSignature) ||
    p.timeSignature.length !== 2 ||
    !int(p.timeSignature[0], 1, 32) ||
    ![1, 2, 4, 8, 16].includes(p.timeSignature[1]) ||
    !Number.isInteger(bar(p)) ||
    !int(p.frets, 1, 36) ||
    !int(p.maxSpan, 1, 12) ||
    typeof p.stretch !== "boolean" ||
    !Array.isArray(p.tuning) ||
    p.tuning.length !== 6 ||
    !p.tuning.every((t) => int(t, 0, 127)) ||
    !Array.isArray(p.events) ||
    !int(p.events.length, 1, 2048)
  )
    throw Error(
      "Invalid project header, tuning or event count (schemaVersion 1 or 2 required)",
    );
  if (p.schemaVersion === 2)
    parts(p).forEach((track, i) => {
      if (
        !track ||
        typeof track.name !== "string" ||
        !track.name.trim() ||
        track.name.length > 80 ||
        (track.sound !== undefined &&
          (typeof track.sound !== "string" || track.sound.length > 80)) ||
        (track.input !== undefined &&
          (!track.input ||
            !int(track.input.from, 0, p.tracks.length - 1) ||
            !int(track.input.delay, 0, 1000000) ||
            !int(track.input.transpose, -48, 48) ||
            !int(track.input.velocity, 1, 200))) ||
        (track.volume !== undefined && !int(track.volume, 0, 100)) ||
        (track.pan !== undefined && !int(track.pan, -100, 100)) ||
        [track.solo, track.muted].some(
          (x) => x !== undefined && typeof x !== "boolean",
        ) ||
        (i === p.selectedTrack
          ? track.events !== undefined
          : !Array.isArray(track.events))
      )
        throw Error("Invalid track " + (i + 1));
      if (track.events)
        check({
          ...p,
          schemaVersion: 1,
          tracks: ["Guitar"],
          selectedTrack: undefined,
          events: track.events,
        });
    });
  const ids = new Set();
  p.events.forEach((c, i) => {
    if (
      typeof c.id !== "string" ||
      !c.id ||
      c.id.length > 256 ||
      ids.has(c.id) ||
      !int(c.duration, 1, 1e7) ||
      !int(c.velocity, 1, 127) ||
      (c.strum !== undefined && !int(c.strum, -240, 240)) ||
      !Array.isArray(c.notes) ||
      c.notes.length > 256 ||
      (c.label !== undefined && typeof c.label !== "string") ||
      (c.role === "fill"
        ? p.events[i - 1]?.role !== "main" ||
          !["off", "split", "add"].includes(c.mode!)
        : c.role !== "main" || c.mode !== undefined) ||
      duration(p, i) <= 0
    )
      throw Error("Invalid event, fill duration or duplicate ID at " + (i + 1));
    ids.add(c.id);

    for (const n of c.notes) {
      if (
        !int(n.pitch, 0, 127) ||
        (n.velocity !== undefined && !int(n.velocity, 1, 127)) ||
        (n.offset !== undefined && !int(n.offset, 0, duration(p, i) - 1)) ||
        (n.length !== undefined && !int(n.length, 1, 1e7)) ||
        (n.locked !== undefined && typeof n.locked !== "boolean")
      )
        throw Error(c.id + ": invalid pitch, timing or velocity");
      if (n.string === undefined && n.fret === undefined) continue;
      if (
        !int(n.string, 0, 5) ||
        !int(n.fret, 0, p.frets) ||
        n.pitch !== p.tuning[n.string!] + n.fret!
      )
        throw Error(
          c.id +
            ": use a free string and pitch = tuning[string] + fret, or omit both string and fret",
        );
    }
  });
  layout(p);
  const busy = Array(6).fill(0);
  for (const c of p.events) {
    const occupied = c.mode === "off" ? Array(6).fill(0) : busy;
    for (const n of [...c.notes].sort((a, b) => onset(a) - onset(b)))
      if (n.string !== undefined) {
        const at = c.start + (n.offset ?? 0);
        if (at < occupied[n.string])
          throw Error(
            c.id +
              ": overlapping notes on the same string. Shorten the earlier note or remove the string and fret.",
          );
        occupied[n.string] = n.length
          ? at + n.length
          : c.start + duration(p, p.events.indexOf(c));
      }
  }
  if (p.schemaVersion === 2 && parts(p).some((t) => t.input)) {
    for (const track of parts(p)) {
      const seen = new Set<Track>();
      let current = track;
      while (current.input) {
        if (seen.has(current))
          throw Error(
            "This MIDI route would form a loop. Choose another source.",
          );
        seen.add(current);
        current = parts(p)[current.input.from];
      }
    }
    for (const lane of outputLanes(p)) {
      if (lane.notes.some((n) => n.pitch < 0 || n.pitch > 127))
        throw Error(
          "Route to " +
            lane.track.name +
            " would exceed the MIDI pitch range. Reduce transpose.",
        );
    }
  }
  const last = p.events.at(-1)!;
  if (
    (last.start + last.duration) / bar(p) > 8192 ||
    last.start > 1e8 ||
    new TextEncoder().encode(JSON.stringify(p, null, 2)).length >= 2_000_000
  )
    throw Error("Project exceeds size or time limit");
  return p;
}
export const read = (s: string) => check(JSON.parse(s.replace(/^\uFEFF/, "")));
export function ergo(c: Chord, p: Project) {
  const a = tab(c),
    f = a.filter((x): x is number => !!x),
    span = f.length ? Math.max(...f) - Math.min(...f) : 0;
  const fingers = f.length - a.filter((x, i) => !!x && a[i - 1] === x).length;
  const warnings: string[] = [];
  if (span > p.maxSpan && !(p.stretch && span === 4 && f.length === 2))
    warnings.push("Wide stretch");
  if (fingers > 4) warnings.push("May need a barre");
  if (fingers < f.length) warnings.push("Possible barre");
  if (
    a.some(
      (x, i) =>
        x === null &&
        a.slice(0, i).some((v) => v !== null) &&
        a.slice(i + 1).some((v) => v !== null),
    )
  )
    warnings.push("Mute inner strings");
  if (a.some((x, i) => x && a[i + 1] && x - a[i + 1]! >= 3))
    warnings.push("Awkward reach");
  if (c.notes.some((n) => n.string === undefined))
    warnings.unshift("Unassigned notes");
  return { span, fingers, warnings };
}
// A tab cell addresses an attack, never every note on that string.
export function fretEdit(
  p: Project,
  c: Chord,
  s: number,
  f: number | null,
  t = 0,
  step?: number,
) {
  const line = c.notes.filter((n) => n.string === s);
  const old = line.find((n) => onset(n) === t);
  if (old?.locked) throw Error("Unlock the note first");
  if (f !== null && (!Number.isInteger(f) || f < 0 || f > p.frets))
    throw Error("Enter a fret from 0 to " + p.frets + " or x to mute");
  if (old) c.notes.splice(c.notes.indexOf(old), 1);
  if (f === null) return;
  const note: Note = { ...old, string: s, fret: f, pitch: p.tuning[s] + f };
  if (!old) {
    const previous = line.find((n) => ringing(n, t));
    if (previous) {
      if (previous.locked) throw Error("Unlock the sustained note first");
      previous.length = t - onset(previous);
    }
    const next = Math.min(...line.map(onset).filter((at) => at > t));
    if (t) note.offset = t;
    if (step || Number.isFinite(next))
      note.length = Math.min(
        step ?? Infinity,
        next - t,
        duration(p, p.events.indexOf(c)) - t,
      );
  }
  c.notes.push(note);
}
export function assign(
  p: Project,
  c: Chord,
  n: Note,
  pitch: number,
  busy: number[] = [],
  at = 0,
) {
  if (n.locked) throw Error("Unlock the note first");
  const old = n.string;
  n.pitch = pitch;
  delete n.string;
  delete n.fret;
  const simultaneous = c.notes.filter(
    (v) =>
      v !== n &&
      onset(v) < onset(n) + (n.length ?? Infinity) &&
      onset(n) < onset(v) + (v.length ?? Infinity),
  );
  const options = p.tuning
    .flatMap((t, string) => {
      const fret = pitch - t;
      if (
        busy[string] > at ||
        fret < 0 ||
        fret > p.frets ||
        simultaneous.some((v) => v.string === string)
      )
        return [];
      const e = ergo(
        {
          ...c,
          notes: [
            ...simultaneous.map((v) => ({ ...v, offset: 0 })),
            { pitch, string, fret },
          ],
        },
        p,
      );
      return [
        {
          string,
          fret,
          score:
            (e.warnings.includes("Wide stretch") ? 1000 : 0) +
            (old === string ? -100 : 0) +
            e.span * 3 +
            fret,
        },
      ];
    })
    .sort((a, b) => a.score - b.score);
  if (options.length) {
    n.string = options[0].string;
    n.fret = options[0].fret;
  }
}
const patterns: Record<string, string> = {
  "0,6,7": "5(add#11)",
  "0,4,7,11": "maj7",
  "0,7,11": "maj7(no3)",
  "0,4,11": "maj7(no5)",
  "0,3,7,10": "m7",
  "0,4,7": "",
  "0,3,7": "m",
  "0,7": "5",
  "0,4,7,10": "7",
  "0,3,6": "dim",
  "0,4,7,9": "6",
  "0,2,7": "sus2",
  "0,5,7": "sus4",
  "0,2,4,7": "add9",
  "0,2,4,7,11": "maj9",
  "0,3,6,10": "m7b5",
  "0,3,7,9": "m6",
  "0,4,8": "aug",
  "0,2,3,7,10": "m9",
};
export function analyze(c: Chord) {
  const a = pitches(c),
    pcs = [...new Set(a.map((v) => v % 12))];
  const candidates = pcs.flatMap((r) => {
    const intervals = pcs.map((v) => (v - r + 12) % 12).sort((a, b) => a - b);
    const suffix = patterns[intervals.join()];
    if (suffix === undefined) return [];
    const slash = r === pcs[0] ? "" : "/" + pc(a[0]);
    return [
      {
        label:
          pc(r) +
          suffix.replace(/\(.*/, "") +
          slash +
          (suffix.match(/\(.*/)?.[0] ?? ""),
        root: r,
      },
    ];
  });
  return {
    label: candidates[0]?.label || pcs.map(pc).join(" · ") || "Empty",
    root: candidates[0]?.root ?? pcs[0],
    candidates,
  };
}
export function sounds(p: Project, c: Chord) {
  return timedNotes(p, c).map(({ note: _, ...sound }) => sound);
}
export function timedNotes(p: Project, c: Chord) {
  const d = duration(p, p.events.indexOf(c));
  const sorted = [...c.notes].sort(
    (a, b) =>
      onset(a) - onset(b) ||
      ((a.string ?? a.pitch) - (b.string ?? b.pitch)) *
        ((c.strum ?? 0) < 0 ? -1 : 1),
  );
  let first = 0;
  return sorted.map((n, i) => {
    if (onset(n) !== onset(sorted[first])) first = i;
    const end = onset(n) + (n.length ?? d - onset(n));
    const offset = Math.min(
      d - 1,
      end - 1,
      onset(n) + Math.abs(c.strum ?? 0) * (i - first),
    );
    return {
      note: n,
      pitch: n.pitch,
      start: c.start + offset,
      length: end - offset,
      velocity: n.velocity ?? c.velocity,
    };
  });
}
export function summary(p: Project): string {
  if (p.schemaVersion === 2)
    return lanes(p)
      .map(
        ({ score, index, track }) =>
          "Track " +
          (index + 1) +
          " · " +
          track.name +
          (index === p.selectedTrack ? " (selected)" : "") +
          "\n" +
          summary({
            ...score,
            schemaVersion: 1,
            tracks: ["Guitar"],
            selectedTrack: undefined,
          }),
      )
      .join("\n\n");

  const a = active(p);
  const columns = a.map((c) => {
    const times = attacks(c);
    return times.length ? times : [0];
  });
  return [
    p.title +
      " · " +
      p.tempo +
      " BPM · " +
      p.timeSignature.join("/") +
      " · " +
      p.ppq +
      " PPQ",
    ...a.map((c, i) =>
      [
        c.id,
        c.start,
        c.label || analyze(c).label,
        pitches(c).map(name).join(" "),
        columns[i]
          .map(
            (t) =>
              "@" +
              t +
              " " +
              tab(c, t)
                .map((x) => x ?? "x")
                .join("-"),
          )
          .join("  "),
      ].join("  "),
    ),
    "",
    ...p.tuning
      .map(
        (t, s) =>
          name(t).padEnd(4) +
          "|" +
          a
            .map((c, i) =>
              columns[i]
                .map(
                  (t) =>
                    String(
                      c.notes.find((n) => n.string === s && onset(n) === t)
                        ?.fret ?? "-",
                    ).padStart(3, "-") + "-",
                )
                .join(""),
            )
            .join("|") +
          "|",
      )
      .reverse(),
  ].join("\n");
}
