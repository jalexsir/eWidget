"use strict";
// Створює власні звуки тривоги й відбою: node android/tools/make-sounds.js
const { writeFileSync } = require("node:fs");
const { join } = require("node:path");

const RATE = 22050;

/** Нота: початок, тривалість, частота, гучність; hard додає обертони. */
function render(seconds, notes) {
  const samples = new Float64Array(Math.round(seconds * RATE));
  for (const { at, length, pitch, volume, hard } of notes) {
    for (let i = 0; i < length * RATE; i++) {
      const t = i / RATE;
      const edge = Math.min(1, t / 0.012, (length - t) / 0.05);
      const shape = hard ? edge : edge * Math.exp((-3.2 * t) / length);
      const wave = Math.sin(2 * Math.PI * pitch * t) + (hard ? 0.35 : 0.12) * Math.sin(4 * Math.PI * pitch * t) + (hard ? 0.2 : 0) * Math.sin(6 * Math.PI * pitch * t);
      const index = Math.round(at * RATE) + i;
      if (index < samples.length) samples[index] += volume * shape * wave;
    }
  }
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write("RIFF", 0); data.writeUInt32LE(data.length - 8, 4); data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24); data.writeUInt32LE(RATE * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write("data", 36); data.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((value, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, value)) * 32767), 44 + i * 2));
  return data;
}

const folder = join(__dirname, "../app/src/main/res/raw");
const pair = (at) => [{ at, length: 0.22, pitch: 740, volume: 0.5, hard: true }, { at: at + 0.24, length: 0.32, pitch: 988, volume: 0.5, hard: true }];
writeFileSync(join(folder, "alert.wav"), render(1.5, [...pair(0), ...pair(0.75)]));
writeFileSync(join(folder, "alert_clear.wav"), render(1.4, [
  { at: 0, length: 0.8, pitch: 784, volume: 0.4 }, { at: 0.22, length: 0.8, pitch: 659, volume: 0.4 }, { at: 0.44, length: 0.95, pitch: 523, volume: 0.45 },
]));
