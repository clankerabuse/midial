import {
  lanes,
  outputLanes,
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
  "Round bass": {
    attack: 0.008,
    decay: 0.7,
    sustain: 0.52,
    partials: [
      [1, 1.3],
      [2, 0.36],
      [3, 0.12],
    ],
  },
  "Studio kit": { attack: 0.003, decay: 0.1, sustain: 0.1, partials: [] },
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
let noise: AudioBuffer | undefined;
function drum(out: GainNode, pitch: number, t: number, velocity: number) {
  const kick = pitch === 35 || pitch === 36,
    hat = pitch >= 42;
  const amp = ctx.createGain();
  amp.connect(out);
  amp.gain.setValueAtTime((0.3 * velocity) / 127, t);
  amp.gain.exponentialRampToValueAtTime(
    0.0001,
    t + (kick ? 0.42 : hat ? 0.095 : 0.23),
  );
  if (kick) {
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(165, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.08);
    osc.connect(amp);
    osc.start(t);
    osc.stop(t + 0.43);
  } else {
    if (!noise) {
      noise = ctx.createBuffer(
        1,
        Math.ceil(ctx.sampleRate * 0.25),
        ctx.sampleRate,
      );
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++)
        samples[i] = 2 * Math.random() - 1;
    }
    const src = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter();
    src.buffer = noise;
    filter.type = hat ? "highpass" : "bandpass";
    filter.frequency.value = hat ? 7300 : 1700;
    src.connect(filter).connect(amp);
    src.start(t);
  }
}
function voice(
  out: GainNode,
  key: string,
  pitch: number,
  velocity: number,
  t: number,
  length: number,
) {
  if (key === "Studio kit") return drum(out, pitch, t, velocity);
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
let channels: { gain: GainNode; pan: StereoPannerNode; meter: AnalyserNode }[] =
  [];
export function monitorLevel(
  index: number,
  field: "pan" | "volume",
  value: number,
) {
  const ch = channels[index];
  if (!ch) return;
  if (field === "pan")
    ch.pan.pan.setTargetAtTime(value / 100, ctx.currentTime, 0.006);
  else ch.gain.gain.setTargetAtTime(value / 100, ctx.currentTime, 0.006);
}
export function mixLevels(p: Project) {
  lanes(p).forEach(({ track, index, audible }) => {
    monitorLevel(index, "volume", audible ? (track.volume ?? 100) : 0);
    monitorLevel(index, "pan", track.pan ?? 0);
  });
}
const samples = new Float32Array(512);
export function meter(index: number) {
  const channel = channels[index];
  if (!channel) return 0;
  channel.meter.getFloatTimeDomainData(samples);
  let peak = 0;
  for (const x of samples) peak = Math.max(peak, Math.abs(x));
  return Math.min(100, Math.max(0, 100 + 30 * Math.log10(peak)));
}
export function stop() {
  channels = [];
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
  if (mix) {
    channels = lanes(p).map(() => {
      const gain = ctx.createGain(),
        pan = ctx.createStereoPanner(),
        meter = ctx.createAnalyser();
      meter.fftSize = 512;
      gain.connect(pan).connect(meter).connect(bus);
      return { gain, pan, meter };
    });
    mixLevels(p);
  }
  const notes = (
    mix
      ? outputLanes(p).flatMap(({ track, index, notes }) =>
          notes.map((n) => ({
            ...n,
            sound: track.sound,
            out: channels[index].gain,
          })),
        )
      : chords.flatMap((c) =>
          sounds(p, c).map((n) => ({ ...n, sound: undefined, out: bus })),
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
          n.out,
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
