"use client";

// Short match sounds: the crack of bat on ball and the stumps going over, plus the
// auctioneer's hammer and the tap of a paddle. Each lasts a fraction of a second,
// so they keep pace with the replay at any speed. They play short recordings
// from /sounds (generated with SFX Engine, under its licence: use in this app,
// not to be redistributed as standalone files). Until a file has loaded, or if
// it fails to, the sound is made in the browser from filtered noise and tones
// instead. On the effects channel.

import { audioContext, channelOn, noiseBuffer } from "@/lib/sound";

type Clip = "bat-soft" | "bat-hard" | "stumps" | "gavel" | "paddle";
const CLIPS: Clip[] = ["bat-soft", "bat-hard", "stumps", "gavel", "paddle"];

// Each clip is fetched and decoded once; null means it failed (use the synth).
const buffers = new Map<Clip, AudioBuffer | null>();
let loading = false;

function load(a: AudioContext) {
  if (loading) return;
  loading = true;
  for (const name of CLIPS) {
    fetch(`/sounds/${name}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.statusText))))
      .then((data) => a.decodeAudioData(data))
      .then((buf) => buffers.set(name, buf))
      .catch(() => buffers.set(name, null));
  }
}

function ac(): AudioContext | null {
  const a = channelOn("effects") ? audioContext() : null;
  if (a) load(a);
  return a;
}

/** Play a recorded clip ``at`` seconds from now; false if it isn't ready. */
function clip(a: AudioContext, name: Clip, gain: number, at = 0): boolean {
  const buf = buffers.get(name);
  if (!buf) return false;
  const src = a.createBufferSource();
  const g = a.createGain();
  src.buffer = buf;
  g.gain.value = gain;
  src.connect(g).connect(a.destination);
  src.start(a.currentTime + at);
  return true;
}

/** Noise through a band-pass, shaped by a sharp attack and a decay. */
function noiseHit(a: AudioContext, dur: number, freq: number, q: number, gain: number, at = 0) {
  const buf = noiseBuffer();
  if (!buf) return;
  const t = a.currentTime + at;
  const src = a.createBufferSource();
  const f = a.createBiquadFilter();
  const g = a.createGain();
  src.buffer = buf;
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.001);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t, Math.random());
  src.stop(t + dur + 0.05);
}

function tone(a: AudioContext, dur: number, from: number, to: number, gain: number, type: OscillatorType, at = 0) {
  const t = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** Bat on ball: a sharp wooden tock, louder the harder it's hit. */
export function bat(gain = 0.2) {
  const a = ac();
  if (!a) return;
  // Fours and sixes get the full crack, everything else the softer tock.
  if (clip(a, gain >= 0.24 ? "bat-hard" : "bat-soft", Math.min(gain * 2.5, 0.8))) return;
  noiseHit(a, 0.045, 2300, 2.5, gain);
  tone(a, 0.09, 1050, 700, gain * 0.7, "triangle");
}

/** Bowled: stumps and bails flying. */
export function stumps() {
  const a = ac();
  if (!a) return;
  if (clip(a, "stumps", 0.7)) return;
  noiseHit(a, 0.2, 3200, 0.9, 0.18);
  tone(a, 0.12, 2200, 1700, 0.08, "square");
}

/** The auctioneer's hammer on the block: a hard wooden knock, pitched where any
 * speaker can play it. Sold is "going… SOLD": a lighter knock, then a heavy one.
 * Unsold is a single dull knock. */
export function gavel(sold: boolean) {
  const a = ac();
  if (!a) return;
  const knock = (at: number, g: number) => {
    if (clip(a, "gavel", Math.min(g * 2.2, 0.9), at)) return;
    noiseHit(a, 0.03, 2600, 1.2, g, at);                   // the crack of wood on wood
    tone(a, 0.12, 620, 430, g * 0.9, "triangle", at);      // the block ringing
    tone(a, 0.16, 260, 150, g * 0.7, "sine", at);          // weight behind it
  };
  if (sold) { knock(0, 0.25); knock(0.38, 0.4); }
  else knock(0, 0.28);
}

/** A paddle goes up. */
export function paddle() {
  const a = ac();
  if (!a) return;
  if (clip(a, "paddle", 0.5)) return;
  tone(a, 0.05, 900, 820, 0.09, "triangle");
}
