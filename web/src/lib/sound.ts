"use client";

// Small sound effects, made in the browser with the Web Audio API: no audio
// files to download or license. Sounds are on by default and can be muted from
// the header (remembered in this browser). Nothing plays until the person has
// clicked something, which is also what browsers require before audio can start.

export type Channel = "effects" | "music";
type Name = "click" | "tick" | "pick" | "land";

// Each channel can be turned off on its own (remembered in this browser). The
// effects key predates the others, so an old "off" still mutes the effects.
const KEYS: Record<Channel, string> = { effects: "gully11:sound", music: "gully11:music" };
const listeners = new Set<(ch: Channel, on: boolean) => void>();
const cache: Partial<Record<Channel, boolean>> = {};

export function channelOn(ch: Channel): boolean {
  if (cache[ch] !== undefined) return cache[ch]!;
  try {
    return (cache[ch] = localStorage.getItem(KEYS[ch]) !== "off");
  } catch {
    return true;
  }
}

export function setChannel(ch: Channel, on: boolean) {
  try {
    localStorage.setItem(KEYS[ch], on ? "on" : "off");
  } catch { /* storage blocked: still applies for this page */ }
  cache[ch] = on;
  listeners.forEach((f) => f(ch, on));
}

export function onChannelChange(f: (ch: Channel, on: boolean) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

// The effects switch, as the rest of the app has always called it.
export const soundOn = () => channelOn("effects");
export const setSoundOn = (on: boolean) => setChannel("effects", on);
export function onSoundChange(f: (on: boolean) => void): () => void {
  return onChannelChange((ch, on) => ch === "effects" && f(on));
}

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

/** The page's one AudioContext, made on first use (after a click, as browsers require). */
export function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Two seconds of white noise, shared by every sound made from noise. */
export function noiseBuffer(): AudioBuffer | null {
  audioContext();
  return noise;
}

function audio(): AudioContext | null {
  return channelOn("effects") ? audioContext() : null;
}

/** A tone that starts at ``at`` (seconds from now), gliding from ``from`` to ``to`` Hz. */
function tone(ac: AudioContext, at: number, dur: number, from: number, to: number, gain: number,
              type: OscillatorType = "sine") {
  const t = ac.currentTime + at;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(to, 1), t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** A burst of filtered noise: the "crack" of a click or of bat on ball. */
function burst(ac: AudioContext, at: number, dur: number, freq: number, q: number, gain: number) {
  if (!noise) return;
  const t = ac.currentTime + at;
  const src = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  src.buffer = noise;
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(ac.destination);
  src.start(t);
  src.stop(t + dur + 0.02);
}

/** Filtered noise whose pitch slides from ``f0`` to ``f1``, swelling in then out:
 * a crowd's rising murmur. */
function swell(ac: AudioContext, at: number, dur: number, f0: number, f1: number, gain: number) {
  if (!noise) return;
  const t = ac.currentTime + at;
  const src = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  src.buffer = noise;
  src.loop = true;
  f.type = "bandpass";
  f.Q.value = 0.8;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(ac.destination);
  src.start(t);
  src.stop(t + dur + 0.02);
}

export function play(name: Name) {
  const ac = audio();
  if (!ac) return;
  switch (name) {
    case "click":                       // a light wooden tap
    case "tick":
      tone(ac, 0, 0.05, 380, 260, 0.08);
      burst(ac, 0, 0.015, 900, 4, 0.04);
      break;
    case "pick":                        // two knocks of the bat on the pitch
      burst(ac, 0, 0.02, 1400, 3, 0.12);
      tone(ac, 0, 0.07, 520, 470, 0.16);
      tone(ac, 0.08, 0.06, 760, 700, 0.12);
      break;
    case "land":                        // ball hits the stumps, the crowd goes up
      burst(ac, 0, 0.08, 2500, 1, 0.22);
      tone(ac, 0, 0.35, 140, 70, 0.28);
      swell(ac, 0.03, 0.7, 500, 900, 0.07);
      break;
  }
}

/** The spin: a crowd murmur rising for ``ms`` milliseconds over a soft drum
 * roll that slows as the spin settles. */
export function reel(ms: number) {
  const ac = audio();
  if (!ac) return;
  const end = ms / 1000;
  swell(ac, 0, end, 300, 1600, 0.09);
  let t = 0;
  let gap = 0.09;
  while (t < end) {
    tone(ac, t, 0.08, 120, 95, 0.07);
    t += gap;
    gap *= 1.05;
  }
}
