"use client";

// Background music, played by a small step sequencer in the browser: a dhol-style
// drum groove, a bass line and a plucked riff over four bars in A minor
// pentatonic. Original, made from oscillators and noise, so nothing to license.
// On the music channel; quiet by design.

import { audioContext, channelOn, noiseBuffer, onChannelChange } from "@/lib/sound";

type Style = "match" | "auction";

const STEPS = 16;                       // sixteenths per bar
const BARS = 4;
const VOLUME = 0.06;
// The groove: low dhol ("dha") and the sharp high side ("ta"), and a shaker.
const DHA = [0, 3, 8, 11, 14];
const TA = [4, 7, 12, 15];
const SHAKE = [2, 6, 10, 14];
// Bass roots per bar (Hz) and the steps they land on.
const ROOTS = [110, 110, 87.31, 98];
const BASS = [0, 3, 6, 8, 10, 13];
// Riff: [step, semitones above A4] per bar; the last bar answers the first.
const A4 = 440;
const RIFF: [number, number][][] = [
  [[0, 0], [2, 3], [4, 5], [6, 7], [8, 10], [11, 7], [13, 5]],
  [[0, 3], [3, 0], [6, -2], [8, 0], [12, 3]],
  [[0, -5], [2, -2], [4, 0], [8, 3], [10, 5], [12, 3], [14, 0]],
  [[0, -2], [3, 0], [6, 3], [8, 7], [11, 10], [12, 12]],
];

let master: GainNode | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let step = 0;
let nextAt = 0;
let wanted: Style | null = null;
let bpm = 100;
let loops = 0;

function hit(a: AudioContext, t: number, from: number, to: number, dur: number, gain: number, type: OscillatorType = "sine") {
  if (!master) return;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function hiss(a: AudioContext, t: number, dur: number, freq: number, gain: number) {
  const buf = noiseBuffer();
  if (!buf || !master) return;
  const src = a.createBufferSource();
  const f = a.createBiquadFilter();
  const g = a.createGain();
  src.buffer = buf;
  f.type = "highpass";
  f.frequency.value = freq;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 1.5);
  src.stop(t + dur + 0.02);
}

/** A plucked string (tumbi-ish): bright, quick decay. */
function pluck(a: AudioContext, t: number, freq: number, gain: number) {
  if (!master) return;
  const o = a.createOscillator();
  const o2 = a.createOscillator();
  const f = a.createBiquadFilter();
  const g = a.createGain();
  o.type = "sawtooth";
  o2.type = "square";
  o.frequency.value = freq;
  o2.frequency.value = freq * 2.003;
  f.type = "lowpass";
  f.frequency.setValueAtTime(freq * 8, t);
  f.frequency.exponentialRampToValueAtTime(freq * 1.5, t + 0.25);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  o.connect(f);
  o2.connect(f);
  f.connect(g).connect(master);
  o.start(t); o2.start(t);
  o.stop(t + 0.4); o2.stop(t + 0.4);
}

function schedule(a: AudioContext) {
  const sixteenth = 60 / bpm / 4;
  while (nextAt < a.currentTime + 0.15) {
    const bar = Math.floor(step / STEPS) % BARS;
    const s = step % STEPS;
    const t = nextAt;
    if (DHA.includes(s)) hit(a, t, 95, 52, 0.32, s === 0 ? 0.9 : 0.65);
    if (TA.includes(s)) { hiss(a, t, 0.07, 2500, 0.35); hit(a, t, 340, 300, 0.09, 0.3, "triangle"); }
    if (SHAKE.includes(s)) hiss(a, t, 0.04, 6000, 0.12);
    if (BASS.includes(s)) hit(a, t, ROOTS[bar], ROOTS[bar] * 0.99, sixteenth * 2.2, 0.35, "square");
    // The riff sits out every third time round, so it doesn't wear thin.
    if (loops % 3 !== 2) {
      for (const [at, semi] of RIFF[bar]) if (at === s) pluck(a, t, A4 * 2 ** (semi / 12), 0.22);
    }
    nextAt += sixteenth;
    step += 1;
    if (step % (STEPS * BARS) === 0) loops += 1;
  }
}

function start(style: Style) {
  const a = audioContext();
  if (!a || timer) return;
  bpm = style === "auction" ? 112 : 100;
  master = a.createGain();
  master.gain.setValueAtTime(0.0001, a.currentTime);
  master.gain.exponentialRampToValueAtTime(VOLUME, a.currentTime + 2);
  master.connect(a.destination);
  step = 0; loops = 0;
  nextAt = a.currentTime + 0.1;
  timer = setInterval(() => schedule(a), 40);
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
  const m = master;
  master = null;
  if (m) {
    const t = m.context.currentTime;
    m.gain.cancelScheduledValues(t);
    m.gain.setValueAtTime(Math.max(m.gain.value, 0.0002), t);
    m.gain.exponentialRampToValueAtTime(0.0001, t + 1);
    setTimeout(() => m.disconnect(), 1200);
  }
}

/** Play (``style``) or stop (null) the music. Remembers what's wanted, so the
 * music switch in the header can bring it back. */
export function music(style: Style | null) {
  wanted = style;
  if (style && channelOn("music")) start(style);
  else stop();
}


if (typeof window !== "undefined") {
  onChannelChange((ch, on) => {
    if (ch !== "music") return;
    if (!on) stop();
    else if (wanted) start(wanted);
  });
}
