// Live check against the real API (spends a few credits).
// Usage: VOICEFINDER_API_KEY=vf_... node scripts/live-test.mjs <output-dir>
// Run `npm run build` first: it imports the built package from dist/.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { generateSpeech } from 'ai';
import { voicefinder } from '../dist/index.js';

const outDir = process.argv[2] ?? '.';
await mkdir(outDir, { recursive: true });

function chunks(bytes) {
  if (String.fromCharCode(...bytes.slice(0, 4)) !== 'RIFF') return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = [];
  for (let i = 12; i + 8 <= bytes.length; ) {
    const id = String.fromCharCode(...bytes.slice(i, i + 4));
    const size = dv.getUint32(i + 4, true);
    out.push(`${id.trim()}:${size}`);
    i += 8 + size + (size & 1);
  }
  return out;
}

const [en] = await voicefinder.listVoices({ language: 'en', search: 'Abigail', pageSize: 5 });
const es = (await voicefinder.listVoices({ language: 'es', pageSize: 100, maxPages: 1 }))
  .find(v => v.language === 'Spanish (Spain)');

const jobs = [
  {
    file: 'voicefinder-en.wav',
    voice: en?.voiceId,
    language: 'en',
    outputFormat: 'wav_24000',
    text: 'Hello! This audio was generated with the Voicefinder provider for the Vercel AI SDK.',
  },
  {
    file: 'voicefinder-es.mp3',
    voice: es?.voiceId,
    language: 'es',
    outputFormat: 'mp3',
    text: 'Hola. Este audio se ha generado con el proveedor de Voicefinder para el AI SDK de Vercel.',
  },
];

for (const job of jobs) {
  const t0 = performance.now();
  const result = await generateSpeech({
    model: voicefinder.speech('voyager-1'),
    text: job.text,
    voice: job.voice,
    language: job.language,
    outputFormat: job.outputFormat,
  });
  const ms = Math.round(performance.now() - t0);
  const bytes = result.audio.uint8Array;
  await writeFile(join(outDir, job.file), bytes);
  console.log(JSON.stringify({
    file: job.file,
    voice: job.voice,
    ms,
    bytes: bytes.length,
    mediaType: result.audio.mediaType,
    wavChunks: chunks(bytes),
    warnings: result.warnings,
    metadata: result.providerMetadata.voicefinder,
  }));
}
