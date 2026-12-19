import {
  active,
  bar,
  check,
  duration,
  lanes,
  onset,
  read as readLegacy,
  drop,
  seed,
  type Chord,
  type Note,
  type Project,
  type Track,
} from "./music.ts";
import { demo } from "./demo.ts";

export const views = [
  "Piano roll",
  "Fretboard",
  "Tablature",
  "Sheet music",
  "Note list",
] as const;
export type View = (typeof views)[number];
// Saved projects retain all view preferences, including temporarily hidden editors.
export const visibleViews: readonly View[] = views.filter(
  (view) => view !== "Fretboard",
);
export function editorSession(song: Session): Session {
  if (song.channels.every((ch) => visibleViews.includes(ch.view))) return song;
  return {
    ...song,
    channels: song.channels.map((ch) =>
      visibleViews.includes(ch.view) ? ch : { ...ch, view: "Piano roll" },
    ),
  };
}
export type Clip = {
  id: string;
  name: string;
  start: number;
  duration: number;
  notes: Note[];
  velocity: number;
  strum?: number;
};
export type Channel = Omit<Track, "events" | "sound"> & {
  id: string;
  sound: string;
  view: View;
  clips: Clip[];
};
export type Session = Omit<
  Project,
  "events" | "tracks" | "selectedTrack" | "schemaVersion"
> & {
  schemaVersion: 3;
  channels: Channel[];
};
export const maxBars = 8192;
export const maxChannels = 15;
export const endOf = (c: Clip) => c.start + c.duration;
export function songEnd(s: Session) {
  return s.channels.reduce(
    (end, ch) => ch.clips.reduce((t, c) => Math.max(t, endOf(c)), end),
    0,
  );
}
export function channel(n: number): Channel {
  return {
    id: crypto.randomUUID(),
    name: "Channel " + (n + 1),
    sound: "Electric piano",
    view: "Piano roll",
    clips: [],
  };
}
export function newSession(): Session {
  const ppq = 480,
    timeSignature = [4, 4],
    tuning = [...drop],
    frets = 24,
    stretch = true,
    maxSpan = 3;
  return {
    schemaVersion: 3,
    title: "Untitled",
    tempo: 120,
    ppq,
    timeSignature,
    tuning,
    frets,
    stretch,
    maxSpan,
    channels: [channel(0)],
  };
}
export function findClip(s: Session, id: string) {
  for (const ch of s.channels) {
    const clip = ch.clips.find((c) => c.id === id);
    if (clip) return { ch, clip };
  }
}
export function requireClip(s: Session, id: string) {
  const match = findClip(s, id);
  if (!match) throw Error("Select a MIDI clip.");
  return match;
}
function event(c: Clip, start = c.start): Chord {
  return {
    id: c.id,
    start,
    duration: c.duration,
    notes: c.notes,
    velocity: c.velocity,
    strum: c.strum,
    role: "main",
    label: c.name,
  };
}
function header(s: Session | Project) {
  const { title, tempo, tuning, ppq, timeSignature, frets, maxSpan, stretch } =
    s;
  return { title, tempo, tuning, ppq, timeSignature, frets, maxSpan, stretch };
}
// A clip's local editor always starts at zero. The editor uses the original
// note references so a selection can be resolved inside the next transaction.
export function clipProject(s: Session, c: Clip): Project {
  return {
    ...header(s),
    schemaVersion: 1,
    tracks: ["Guitar"],
    events: [event(c, 0)],
  };
}
// Playback and MIDI use absolute attacks. Never lay these sparse events out sequentially.
export function performanceProject(s: Session): Project {
  const tracks: Track[] = s.channels.map(
    ({ clips, id, view, ...metadata }) => ({
      ...metadata,
      events: clips.map((c) => event(c)),
    }),
  );
  const events = tracks[0].events!;
  delete tracks[0].events;
  return { ...header(s), schemaVersion: 2, selectedTrack: 0, tracks, events };
}
export function migrate(p: Project): Session {
  const channels = lanes(p).map(({ track, score, index }) => {
    const id = "ch" + (index + 1);
    const { events: _, ...settings } = track;
    const clips: Clip[] = [];
    let previous: Clip | undefined;
    for (const e of active(score)) {
      const d = duration(score, score.events.indexOf(e));
      if (!e.notes.length && !e.label) {
        previous = undefined;
        continue;
      }
      // Consecutive unlabeled legacy events form one phrase. Bake implied
      // releases and velocities before removing their old boundaries.
      const merge =
        previous && !e.label && !e.strum && endOf(previous) === e.start;
      const c: Clip = merge
        ? previous!
        : {
            id: id + "-" + e.id,
            name: e.label || track.name + " " + (clips.length + 1),
            start: e.start,
            duration: d,
            velocity: e.velocity,
            notes: [],
            ...(e.strum ? { strum: e.strum } : {}),
          };
      if (merge) c.duration += d;
      else clips.push(c);
      for (const n of e.notes)
        c.notes.push({
          ...n,
          offset: e.start - c.start + onset(n),
          length: n.length ?? d - onset(n),
          velocity: n.velocity ?? e.velocity,
        });
      previous = e.label || e.strum ? undefined : c;
    }
    return {
      ...settings,
      id,
      sound:
        track.sound ||
        (track.name === "Guitar" ? "Classic pluck" : "Electric piano"),
      view: "Piano roll" as const,
      clips,
    };
  });
  return validate({ ...header(p), schemaVersion: 3, channels });
}
export const starter = () => migrate(demo());

export function duet(): Session {
  const song = starter();
  const keys = song.channels[0];
  const phrase = migrate(seed()).channels[0].clips[0];
  const guitar: Channel = {
    id: "duet-guitar",
    name: "Guitar",
    sound: "Nylon guitar",
    view: "Tablature",
    clips: keys.clips.map(({ start }, i) => ({
      ...structuredClone(phrase),
      start,
      id: "guitar" + (i + 1),
      name: "Open voicings",
    })),
  };
  return validate({
    ...song,
    title: "Keys & Guitar",
    channels: [{ ...keys, id: "duet-keys" }, guitar],
  });
}
export function read(raw: string): Session {
  if (new TextEncoder().encode(raw).length > 2e6)
    throw Error("Project exceeds 2 MB.");
  const value = JSON.parse(raw.replace(/^\uFEFF/, ""));
  return value.schemaVersion === 3 ? validate(value) : migrate(readLegacy(raw));
}
const integer = (n: unknown, min: number, max: number) =>
  Number.isInteger(n) && Number(n) >= min && Number(n) <= max;
const text = (s: unknown, limit = 100) =>
  typeof s === "string" && !!s.trim() && s.length <= limit;
export function validate(s: Session): Session {
  if (
    s.schemaVersion !== 3 ||
    !Array.isArray(s.channels) ||
    !integer(s.channels.length, 1, maxChannels)
  )
    throw Error("Expected 1–15 MIDI channels.");
  // Reuse the tuning and routing checks, including loop detection, on an
  // empty projection. Clip timing is checked independently in absolute ticks.
  for (const ch of s.channels) {
    if (
      !ch ||
      !text(ch.id, 256) ||
      !text(ch.name, 80) ||
      !text(ch.sound, 80) ||
      !views.includes(ch.view) ||
      !Array.isArray(ch.clips)
    )
      throw Error("Invalid instrument, view or channel name.");
  }
  const skeleton: Project = performanceProject({
    ...s,
    channels: s.channels.map((ch) => ({ ...ch, clips: [] })),
  });
  for (const lane of lanes(skeleton))
    lane.score.events.push({
      id: "check",
      duration: 1,
      start: 0,
      role: "main",
      notes: [],
      velocity: 94,
    });
  check(skeleton);
  const limit = bar(s) * maxBars;
  const ids = new Set<string>();
  for (const ch of s.channels) {
    if (ids.has(ch.id)) throw Error("Duplicate channel ID.");
    ids.add(ch.id);
    ch.clips.sort((a, b) => a.start - b.start);
    let end = 0;
    const held = Array(6).fill(0);
    for (const c of ch.clips) {
      if (
        !text(c.id, 300) ||
        ids.has(c.id) ||
        !text(c.name, 256) ||
        !integer(c.start, 0, limit - 1) ||
        !integer(c.duration, 1, limit - c.start) ||
        !integer(c.velocity, 1, 127) ||
        !Array.isArray(c.notes) ||
        (c.strum !== undefined && !integer(c.strum, -240, 240))
      )
        throw Error("Invalid clip or timeline limit exceeded.");
      ids.add(c.id);
      if (c.start < end)
        throw Error(
          "Clips overlap on " +
            ch.name +
            ". Move to open time or another channel.",
        );
      end = endOf(c);
      for (const n of [...c.notes].sort((a, b) => onset(a) - onset(b))) {
        if (
          !integer(n.pitch, 0, 127) ||
          !integer(onset(n), 0, c.duration - 1) ||
          (n.velocity !== undefined && !integer(n.velocity, 1, 127)) ||
          (n.length !== undefined &&
            !integer(n.length, 1, limit - c.start - onset(n))) ||
          (n.locked !== undefined && typeof n.locked !== "boolean")
        )
          throw Error(
            "Invalid MIDI note in " +
              c.name +
              ". Keep note starts inside the clip.",
          );
        if (n.string === undefined && n.fret === undefined) continue;
        if (
          !integer(n.string, 0, 5) ||
          !integer(n.fret, 0, s.frets) ||
          s.tuning[n.string!] + n.fret! !== n.pitch
        )
          throw Error("Check guitar string, fret and pitch in " + c.name + ".");
        if (c.start + onset(n) < held[n.string!])
          throw Error("Two notes overlap on one guitar string.");
        held[n.string!] =
          c.start + onset(n) + (n.length ?? c.duration - onset(n));
      }
    }
  }
  if (s.channels.some((ch) => ch.input)) {
    for (const ch of s.channels) {
      let source = ch,
        delta = 0;
      while (source.input) {
        delta += source.input.transpose;
        source = s.channels[source.input.from];
        if (
          source.clips.some((c) =>
            c.notes.some((n) => n.pitch + delta < 0 || n.pitch + delta > 127),
          )
        )
          throw Error("MIDI input exceeds pitch range.");
      }
    }
  }
  if (new TextEncoder().encode(JSON.stringify(s, null, 2)).length >= 2e6)
    throw Error("Project exceeds 2 MB.");
  return s;
}
export function createClip(ch: Channel, start: number, duration: number): Clip {
  const c = {
    id: crypto.randomUUID(),
    name: ch.name + " " + (ch.clips.length + 1),
    start,
    duration,
    notes: [],
    velocity: 94,
  };
  ch.clips.push(c);
  return c;
}
export function place(
  s: Session,
  id: string,
  to: number,
  start: number,
  copy = false,
) {
  const { ch, clip } = requireClip(s, id);
  const target = s.channels[to];
  if (!target) throw Error("Choose an instrument.");
  const c = copy ? { ...structuredClone(clip), id: crypto.randomUUID() } : clip;
  if (!copy) ch.clips.splice(ch.clips.indexOf(clip), 1);
  c.start = start;
  target.clips.push(c);
  return c;
}
export function duplicate(s: Session, id: string) {
  const { ch, clip } = requireClip(s, id);
  let t = endOf(clip);
  for (const x of ch.clips)
    if (x.start < t + clip.duration && endOf(x) > t) t = endOf(x);
  return place(s, id, s.channels.indexOf(ch), t, true);
}
export function resize(c: Clip, start: number, end: number) {
  const delta = start - c.start;
  if (
    start < 0 ||
    start >= end ||
    c.notes.some((n) => onset(n) < delta || c.start + onset(n) >= end)
  )
    throw Error(
      "Keep note starts inside the clip. Split it to remove a section.",
    );
  for (const n of c.notes) {
    n.length = Math.min(
      n.length ?? c.duration - onset(n),
      end - c.start - onset(n),
    );
    n.offset = onset(n) - delta;
  }
  c.start = start;
  c.duration = end - start;
}
export function split(s: Session, id: string, at: number) {
  const { ch, clip } = requireClip(s, id);
  const offset = at - clip.start;
  if (offset <= 0 || offset >= clip.duration)
    throw Error("Choose a point inside the clip.");
  const right: Clip = {
    ...clip,
    id: crypto.randomUUID(),
    start: at,
    duration: clip.duration - offset,
    notes: [],
  };
  clip.notes = clip.notes.filter((n) => {
    const t = onset(n);
    if (t >= offset) {
      right.notes.push({ ...n, offset: t - offset });
      return false;
    }
    // A sustained note remains a single attack even when it crosses the cut.
    n.length ??= clip.duration - t;
    return true;
  });
  clip.duration = offset;
  ch.clips.push(right);
  return right;
}
export function removeChannel(s: Session, index: number) {
  if (s.channels.length < 2) throw Error("Keep one MIDI channel.");
  s.channels.splice(index, 1);
  for (const c of s.channels) {
    if (c.input?.from === index) delete c.input;
    else if (c.input && c.input.from > index) c.input.from--;
  }
}
export function summary(s: Session) {
  return [
    s.title +
      " · " +
      s.tempo +
      " BPM · " +
      s.timeSignature.join("/") +
      " · " +
      s.ppq +
      " PPQ",
    ...s.channels.flatMap((ch) => [
      ch.name + " · " + ch.sound,
      ...ch.clips.map(
        (c) =>
          "  " +
          c.name +
          " · tick " +
          c.start +
          " · " +
          c.duration +
          " ticks · " +
          c.notes.length +
          " notes",
      ),
    ]),
  ].join("\n");
}
