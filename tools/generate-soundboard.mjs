#!/usr/bin/env node
// Renders the Aether soundboard's original comic effects to real WAV files under
// public/sounds/ plus an ES module manifest. Everything here is synthesized from
// scratch (oscillators, noise, envelopes, filters) - no sampled or third-party audio.
//
//   node tools/generate-soundboard.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const RATE = 22050;
const TAU = Math.PI * 2;
const OUT = resolve(import.meta.dirname, '..', 'public', 'sounds');
mkdirSync(OUT, { recursive: true });

function envelope(t, decay, attack = 0.005) {
  if (t < 0 || t > decay) return 0;
  const attackPart = t < attack ? t / attack : 1;
  const tail = Math.max(0, 1 - t / decay);
  return attackPart * Math.exp(-3 * (t / decay)) * Math.min(1, tail * 10);
}

function waveform(type, phase) {
  if (type === 'square') return Math.sin(phase) >= 0 ? 1 : -1;
  if (type === 'sawtooth') return 2 * ((phase / TAU) % 1) - 1;
  if (type === 'triangle') return (2 / Math.PI) * Math.asin(Math.sin(phase));
  return Math.sin(phase);
}

function addOsc(buffer, { type = 'sine', from, to = from, start = 0, decay = 0.3, gain = 0.5, detune = 0, vibrato = 0, vibratoRate = 12, lowpass = null, lowpassTo = null }) {
  let phase = 0;
  let filtered = 0;
  const ratio = Math.pow(2, detune / 1200);
  const first = Math.floor(start * RATE);
  const last = Math.min(buffer.length, Math.ceil((start + decay) * RATE));
  for (let index = first; index < last; index++) {
    const t = (index - first) / RATE;
    const progress = Math.min(1, t / decay);
    const frequency = Math.max(20, from * Math.pow(to / from, progress) * ratio + vibrato * Math.sin(TAU * vibratoRate * t));
    phase += TAU * frequency / RATE;
    let sample = waveform(type, phase) * gain * envelope(t, decay);
    if (lowpass) {
      const cutoff = lowpass * Math.pow((lowpassTo || lowpass) / lowpass, progress);
      const alpha = 1 - Math.exp(-TAU * Math.min(cutoff, RATE / 2.5) / RATE);
      filtered += alpha * (sample - filtered);
      sample = filtered;
    }
    buffer[index] += sample;
  }
}

function addNoise(buffer, { start = 0, decay = 0.3, gain = 0.3, filter = 4000, filterTo = null, type = 'bandpass' }) {
  let low = 0;
  let band = 0;
  const first = Math.floor(start * RATE);
  const last = Math.min(buffer.length, Math.ceil((start + decay) * RATE));
  for (let index = first; index < last; index++) {
    const t = (index - first) / RATE;
    const progress = Math.min(1, t / decay);
    const cutoff = Math.min(RATE / 6, filter * Math.pow((filterTo || filter) / filter, progress));
    const coefficient = 2 * Math.sin(Math.PI * cutoff / RATE);
    const input = Math.random() * 2 - 1;
    const high = input - low - 0.7 * band;
    band += coefficient * high;
    low += coefficient * band;
    const output = type === 'lowpass' ? low : type === 'highpass' ? high : band;
    buffer[index] += output * gain * envelope(t, decay);
  }
}

function seconds(value) { return new Float32Array(Math.ceil(value * RATE)); }

function normalize(buffer, peak = 0.89) {
  let maximum = 0;
  for (const sample of buffer) maximum = Math.max(maximum, Math.abs(sample));
  if (!maximum) return buffer;
  const scale = peak / maximum;
  for (let index = 0; index < buffer.length; index++) buffer[index] *= scale;
  return buffer;
}

function encodeWav(samples) {
  const buffer = Buffer.alloc(44 + samples.length * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples.length * 2, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(RATE, 24);
  buffer.writeUInt32LE(RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples.length * 2, 40);
  for (let index = 0; index < samples.length; index++) {
    const clamped = Math.max(-1, Math.min(1, samples[index]));
    buffer.writeInt16LE(Math.round(clamped * 32767), 44 + index * 2);
  }
  return buffer;
}

const SOUNDS = [
  // ---- Farts ----
  { id: 'squeaky-fart', name: 'Squeaky Fart', group: 'Farts', duration: 0.5, render(buffer) {
    addOsc(buffer, { type: 'sawtooth', from: 240, to: 150, decay: 0.45, gain: 0.8, vibrato: 40, vibratoRate: 22, lowpass: 1400, lowpassTo: 500 });
  } },
  { id: 'long-fart', name: 'Long Fart', group: 'Farts', duration: 1.35, render(buffer) {
    addOsc(buffer, { type: 'sawtooth', from: 95, to: 55, decay: 1.3, gain: 0.8, vibrato: 16, vibratoRate: 7, lowpass: 700, lowpassTo: 220 });
    addNoise(buffer, { start: 0.15, decay: 1.1, gain: 0.2, filter: 500, type: 'lowpass' });
  } },
  // ---- Reactions ----
  { id: 'scratch', name: 'Record Scratch', group: 'Reactions', duration: 0.55, render(buffer) {
    addNoise(buffer, { decay: 0.5, gain: 0.8, filter: 2600, filterTo: 320 });
  } },
  { id: 'sad-trombone', name: 'Sad Trombone', group: 'Reactions', duration: 1.2, render(buffer) {
    [233, 220, 196, 175].forEach((frequency, index) => addOsc(buffer, {
      type: 'sawtooth', from: frequency, to: frequency * 0.94, start: index * 0.22,
      decay: index === 3 ? 0.55 : 0.2, gain: 0.45, vibrato: 6, vibratoRate: 7,
    }));
  } },
  { id: 'rimshot', name: 'Rimshot', group: 'Reactions', duration: 0.85, render(buffer) {
    addOsc(buffer, { type: 'sine', from: 170, to: 90, decay: 0.12, gain: 0.8 });
    addOsc(buffer, { type: 'sine', from: 170, to: 90, start: 0.13, decay: 0.12, gain: 0.8 });
    addNoise(buffer, { start: 0.26, decay: 0.5, gain: 0.5, filter: 6000 });
  } },
  { id: 'sting', name: 'Dramatic Sting', group: 'Reactions', duration: 0.8, render(buffer) {
    for (const frequency of [220, 261.6, 329.6]) addOsc(buffer, { type: 'sawtooth', from: frequency, decay: 0.7, gain: 0.3 });
    addNoise(buffer, { decay: 0.3, gain: 0.4, filter: 2500 });
  } },
  { id: 'applause', name: 'Tiny Applause', group: 'Reactions', duration: 1.1, render(buffer) {
    for (let index = 0; index < 10; index++) addNoise(buffer, { start: Math.random() * 0.9, decay: 0.06, gain: 0.25, filter: 1800 + Math.random() * 1200 });
  } },
  { id: 'airhorn', name: 'Airhorn', group: 'Reactions', duration: 0.75, render(buffer) {
    for (let blast = 0; blast < 3; blast++) for (const detune of [-8, 0, 8]) addOsc(buffer, { type: 'sawtooth', from: 466, start: blast * 0.19, decay: 0.16, gain: 0.25, detune });
  } },
  // ---- Cartoon ----
  { id: 'bonk', name: 'Cartoon Bonk', group: 'Cartoon', duration: 0.2, render(buffer) {
    addOsc(buffer, { type: 'square', from: 320, to: 110, decay: 0.12, gain: 0.5 });
    addNoise(buffer, { decay: 0.05, gain: 0.35, filter: 1500 });
  } },
  { id: 'boing', name: 'Boing', group: 'Cartoon', duration: 0.5, render(buffer) {
    addOsc(buffer, { type: 'sine', from: 180, to: 520, decay: 0.45, gain: 0.7, vibrato: 40, vibratoRate: 18 });
  } },
  { id: 'rubber-duck', name: 'Rubber Duck', group: 'Cartoon', duration: 0.35, render(buffer) {
    addOsc(buffer, { type: 'sine', from: 900, to: 520, decay: 0.12, gain: 0.6, vibrato: 60, vibratoRate: 30 });
    addOsc(buffer, { type: 'sine', from: 780, to: 460, start: 0.16, decay: 0.1, gain: 0.45, vibrato: 50, vibratoRate: 28 });
  } },
  { id: 'slide', name: 'Slide Whistle', group: 'Cartoon', duration: 0.6, render(buffer) {
    addOsc(buffer, { type: 'sine', from: 1100, to: 180, decay: 0.55, gain: 0.55, vibrato: 12, vibratoRate: 9 });
  } },
  { id: 'powerup', name: 'Power Up', group: 'Cartoon', duration: 0.55, render(buffer) {
    [523, 659, 784, 1047].forEach((frequency, index) => addOsc(buffer, { type: 'square', from: frequency, start: index * 0.07, decay: index === 3 ? 0.25 : 0.07, gain: 0.35 }));
  } },
  { id: 'pop', name: 'Pop', group: 'Cartoon', duration: 0.12, render(buffer) {
    addOsc(buffer, { type: 'sine', from: 700, to: 160, decay: 0.08, gain: 0.8 });
  } },
];

const manifest = [];
for (const sound of SOUNDS) {
  const buffer = normalize(sound.render(seconds(sound.duration)) || seconds(sound.duration));
  const wav = encodeWav(buffer);
  writeFileSync(join(OUT, `${sound.id}.wav`), wav);
  manifest.push({ id: sound.id, name: sound.name, group: sound.group, file: `/sounds/${sound.id}.wav`, duration: Number(sound.duration.toFixed(2)), bytes: wav.length });
  console.log(`${sound.id}.wav`, `${(wav.length / 1024).toFixed(1)} KB`, sound.group);
}
writeFileSync(join(OUT, 'manifest.js'),
  `// Generated by tools/generate-soundboard.mjs. Original synthesized audio (no samples).\nexport default ${JSON.stringify(manifest, null, 2)};\n`);
console.log(`Wrote ${manifest.length} sounds and manifest.js to ${OUT}`);
