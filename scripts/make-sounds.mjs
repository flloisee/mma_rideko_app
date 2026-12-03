// Synthesises the four UI cues so the app ships without third-party audio.
// Run: node scripts/make-sounds.mjs
import { writeFile, mkdir } from 'node:fs/promises';

const RATE = 22050;

function wav(samples) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

/** Short sine with an exponential decay; no clicks at the edges. */
function tone({ freq, ms, gain = 0.5, delay = 0, sweep = 0 }) {
  const n = Math.round((ms / 1000) * RATE);
  const skip = Math.round((delay / 1000) * RATE);
  const out = new Float32Array(skip + n);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const f = freq + sweep * (i / n);
    const env = Math.min(1, i / (RATE * 0.004)) * Math.exp((-3.2 * i) / n);
    out[skip + i] += Math.sin(2 * Math.PI * f * t) * env * gain;
  }
  return out;
}

function mix(...parts) {
  const len = Math.max(...parts.map((p) => p.length));
  const out = new Float32Array(len);
  for (const p of parts) for (let i = 0; i < p.length; i++) out[i] += p[i];
  return out;
}

const cues = {
  // soft UI tick
  tap: mix(tone({ freq: 1200, ms: 45, gain: 0.16 })),
  // "PING" — incoming message / new request
  ping: mix(tone({ freq: 1320, ms: 320, gain: 0.3 }), tone({ freq: 1980, ms: 260, gain: 0.12 })),
  // booking alert: two rising notes
  request: mix(
    tone({ freq: 880, ms: 160, gain: 0.34 }),
    tone({ freq: 1320, ms: 240, gain: 0.34, delay: 150 }),
  ),
  // accepted
  accept: mix(
    tone({ freq: 660, ms: 130, gain: 0.26 }),
    tone({ freq: 990, ms: 220, gain: 0.26, delay: 110 }),
  ),
  // trip complete / fare
  complete: mix(
    tone({ freq: 1050, ms: 140, gain: 0.24 }),
    tone({ freq: 780, ms: 280, gain: 0.24, delay: 120 }),
  ),
};

await mkdir('assets/sounds', { recursive: true });
for (const [name, samples] of Object.entries(cues)) {
  const buf = wav(samples);
  await writeFile(`assets/sounds/${name}.wav`, buf);
  console.log(`${name}.wav ${(buf.length / 1024).toFixed(1)} kB`);
}
