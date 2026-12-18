import { voicefinder } from '@voicefinder/ai-sdk-provider';
import { generateSpeech } from 'ai';
import { writeFile } from 'node:fs/promises';

const { audio } = await generateSpeech({
  model: voicefinder.speech('voyager-1'),
  text: 'Hello from Voicefinder!',
  voice: 'ece473e1-5f02-44b3-9042-3f25d79f6679', // Abigail, English (US)
  language: 'en',
});

await writeFile('speech.mp3', audio.uint8Array);
