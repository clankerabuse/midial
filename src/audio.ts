import {
  performance,
  ringing,
  onset,
  sounds,
  type Chord,
  type Project,
} from "./music";

type Preset = {
  attack: number;
  decay: number;
  sustain: number;
  // Frequency multiplier, relative gain and optional shorter decay for transients.
  partials: [number, number, number?][];
  wave?: OscillatorType;
};
const presets: Record<string, Preset> = {
  "Classic pluck": {
    attack: 0.005,
    decay: 1.4,
    sustain: 0.16,
    wave: "triangle",
    partials: [[1, 1]],
  },
  "Nylon guitar": {
    attack: 0.009,
    decay: 1.1,
    sustain: 0.18,
    partials: [
      [1, 0.84],
      [2, 0.34, 0.45],
      [3, 0.16, 0.25],
      [5, 0.08, 0.07],
    ],
  },
  "Steel guitar": {
    attack: 0.003,
    decay: 1.65,
    sustain: 0.18,
    partials: [
      [1, 0.69],
      [2, 0.35, 0.8],
      [3, 0.25, 0.6],
      [4, 0.14, 0.32],
      [6, 0.12, 0.15],
      [8, 0.08, 0.06],
    ],
  },
  "Electric piano": {
    attack: 0.007,
    decay: 1.8,
    sustain: 0.21,
    partials: [
      [1, 0.9],
      [2, 0.17, 0.7],
      [3.01, 0.21, 0.25],
      [7.02, 0.1, 0.09],
    ],
  },
  "Glass bells": {
    attack: 0.004,
    decay: 2.2,
    sustain: 0.12,
    partials: [
      [1, 0.71],
      [2.76, 0.3, 0.6],
      [5.4, 0.18, 0.32],
      [8.93, 0.1, 0.15],
    ],
  },
  "Warm pad": {
    attack: 0.15,
    decay: 3,
    sustain: 0.75,
    partials: [
      [1, 0.53],
      [1.004, 0.37],
      [2, 0.16],
      [2.994, 0.09],
    ],
  },
  "Drawbar organ": {
    attack: 0.016,
    decay: 3,
    sustain: 0.9,
    partials: [
      [1, 0.56],
      [2, 0.35],
      [3, 0.24],
      [4, 0.14],
      [6, 0.1],
    ],
  },
  "Pure sine": { attack: 0.01, decay: 2, sustain: 0.5, partials: [[1, 0.92]] },
};
export const instruments = Object.keys(presets);
function preference(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Session-only when browser storage is blocked. */
  }
}
let sound = preference("midial-sound") ?? "";
if (!instruments.includes(sound)) sound = instruments[0];
let full = preference("midial-chord-preview") === "true";
export const currentSound = () => sound;
export const chordPreview = () => full;
export function setChordPreview(value: boolean) {
  full = value;
  remember("midial-chord-preview", String(value));
}
let ctx: AudioContext,
  master: GainNode,
  bus: GainNode,
  monitor: GainNode | undefined,
  volume = 0.65;
function connect() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  const output = ctx.createGain();
  output.connect(master);
  return output;
}
export function level(v: number) {
  volume = v;
  if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.008);
}
function voice(
  out: GainNode,
  key: string,
  pitch: number,
  velocity: number,
  t: number,
  length: number,
) {
  const preset = presets[key],
    d = Math.max(0.03, length);
  const frequency = 440 * 2 ** ((pitch - 69) / 12);
  for (const [ratio, amp, transient] of preset.partials) {
    if (frequency * ratio >= ctx.sampleRate / 2) continue;
    const osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.type = preset.wave ?? "sine";
    osc.frequency.value = frequency * ratio;
    const peak = (velocity / 127) * 0.14 * amp;
    const attack = Math.min(preset.attack, d * 0.32);
    const decay = Math.min(transient ?? preset.decay, d * 0.8);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(peak, t + attack);
    gain.gain.exponentialRampToValueAtTime(
      peak * (transient ? 0.01 : preset.sustain),
      t + Math.max(attack + 0.001, decay),
    );
    gain.gain.exponentialRampToValueAtTime(
      0.00001,
      t + (transient ? Math.min(d, transient) : d) + 0.04,
    );
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + Math.min(d, transient ?? d) + 0.05);
  }
}
export function stopPreview() {
  const previous = monitor;
  if (!previous) return;
  monitor = undefined;
  previous.gain.setTargetAtTime(0, ctx.currentTime, 0.003);
  setTimeout(() => previous.disconnect(), 30);
}
export function previewNotes(c: Chord, index: number) {
  stopPreview();
  const notes = full
    ? c.notes.filter((n) => ringing(n, onset(c.notes[index])))
    : [c.notes[index]];
  if (!notes.length) return;
  const out = (monitor = connect());
  out.gain.value = Math.min(1, 3 / Math.sqrt(notes.length));
  const t = ctx.currentTime;
  for (const n of notes)
    voice(out, sound, n.pitch, n.velocity ?? c.velocity, t, 0.8);
}
export function selectSound(key: string) {
  if (!instruments.includes(key)) return;
  sound = key;
  remember("midial-sound", key);
}
export function stop() {
  bus?.disconnect();
}
export function start(
  p: Project,
  chords: Chord[],
  tick: number,
  metro: boolean,
  mix = false,
) {
  stop();
  stopPreview();
  bus = connect();
  const origin = ctx.currentTime + 0.025,
    sec = 60 / p.tempo / p.ppq;
  let index = 0,
    next = Math.ceil(tick / p.ppq) * p.ppq;
  const notes = (
    mix
      ? performance(p)
      : chords.flatMap((c) =>
          sounds(p, c).map((n) => ({ ...n, sound: undefined })),
        )
  ).sort((a, b) => a.start - b.start);
  return (end: number) => {
    const now = tick + (ctx.currentTime - origin) / sec,
      until = Math.min(end, now + 0.18 / sec);
    while (index < notes.length && notes[index].start < until) {
      const n = notes[index++],
        at = Math.max(tick, n.start);
      if (at < n.start + n.length)
        voice(
          bus,
          n.sound && instruments.includes(n.sound) ? n.sound : sound,
          n.pitch,
          n.velocity,
          origin + (at - tick) * sec,
          (n.start + n.length - at) * sec,
        );
    }
    if (metro)
      while (next < until) {
        voice(bus, "Classic pluck", 96, 65, origin + (next - tick) * sec, 0.06);
        next += p.ppq;
      }
    return now;
  };
}
export function previewPitch(pitch: number) {
  stopPreview();
  const out = (monitor = connect());
  voice(out, sound, pitch, 94, ctx.currentTime, 0.8);
}
