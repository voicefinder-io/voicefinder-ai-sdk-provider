# Voicefinder provider for the AI SDK

The **Voicefinder provider** for the [AI SDK](https://ai-sdk.dev/docs) adds
text to speech with **Voyager 1**, Voicefinder's speech model: 800+ realistic
voices in 55+ languages and accents, emotion tags and natural-language
direction. It implements the AI SDK speech model specification (`SpeechModelV4`),
so it works with `generateSpeech` from `ai`.

Every file Voicefinder returns carries an inaudible AI-content watermark and
signed [C2PA Content Credentials](https://c2pa.org). The provider hands you the
file exactly as the API delivers it, with that marking intact.

## Setup

```bash
npm install @voicefinder/ai-sdk-provider ai
```

Requires AI SDK 7 (`ai@^7`) and Node.js 22 or later.

Get an API key at [voicefinder.io/app/developers](https://voicefinder.io/app/developers)
and set it as an environment variable:

```bash
export VOICEFINDER_API_KEY="vf_..."
```

## Usage

```ts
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
```

On AI SDK versions that still export it as `experimental_generateSpeech`,
import it under that name; the provider is the same.

### Provider instance

`voicefinder` reads `VOICEFINDER_API_KEY`. Use `createVoicefinder` for custom
settings:

```ts
import { createVoicefinder } from '@voicefinder/ai-sdk-provider';

const voicefinder = createVoicefinder({
  apiKey: process.env.VOICEFINDER_API_KEY, // string, promise or function
  // baseURL: 'https://api.voicefinder.io/v1',
  // headers: { ... },
  // fetch: customFetch,
});
```

## Voices

Pass a voice ID as `voice`. Without one, the provider uses Abigail
(English, United States). List the catalogue, free of charge, with
`listVoices`, which follows pagination for you:

```ts
const voices = await voicefinder.listVoices({ language: 'es', gender: 'female' });

for (const v of voices) {
  console.log(v.voiceId, v.name, v.language, v.labels.accent, v.previewUrl);
}
```

Filters: `language` (`en`, `es`, `pt-BR`…), `gender` (`female`, `male`,
`neutral`) and `search` (part of the name). You can also browse and listen to
the voices at [voicefinder.io](https://voicefinder.io), or call
`GET https://api.voicefinder.io/v1/voices` directly.

## Options

### Standard `generateSpeech` options

| Option         | Voicefinder behaviour |
| -------------- | --------------------- |
| `text`         | Up to 10,000 characters. May include emotion tags such as `[excited]` or `[whispers]` and notes in your own words in square brackets. |
| `voice`        | A voice ID from `listVoices()`. |
| `language`     | ISO 639-1 code or region tag (`en`, `es`, `pt-BR`). Omit it (or pass `auto`) to detect it from the text. The accent comes from the voice. |
| `outputFormat` | `mp3` (default, 48 kHz 192 kbps), `wav` (48 kHz), or `wav_8000`, `wav_16000`, `wav_24000`, `wav_44100`, `wav_48000`. See below. |
| `speed`        | 0.85 to 1.25. Values outside are clamped by the API, with a warning. |
| `instructions` | Natural-language direction for the whole read, up to 500 characters (sent as Voicefinder's `direction`). |

### Output formats

Voicefinder only delivers containers that can carry the C2PA Content
Credentials, so there is no raw PCM, μ-law, A-law or Opus:

- `pcm` / `pcm_<rate>` is answered with a 16-bit PCM WAV at that rate (or
  24 kHz), with a warning.
- Any other unsupported format falls back to `mp3`, with a warning.
- `mp3_*` names (`mp3_44100_128`…) are accepted and delivered as 48 kHz,
  192 kbps MP3.

WAV files include a `C2PA` chunk after the audio samples. Audio players and
decoders skip it; if you feed the bytes to something that only reads raw PCM,
read the `data` chunk instead of assuming a fixed 44-byte header.

### Provider options

```ts
const { audio } = await generateSpeech({
  model: voicefinder.speech('voyager-1'),
  text: '[excited] We did it!',
  voice: 'ece473e1-5f02-44b3-9042-3f25d79f6679',
  providerOptions: {
    voicefinder: {
      emotionIntensity: 4.5,
      seed: 42,
    },
  },
});
```

| Option             | Type      | Description |
| ------------------ | --------- | ----------- |
| `styleId`          | `string`  | One of the voice's recorded styles (`styles` in `listVoices()`). |
| `emotionIntensity` | `number`  | How strongly emotion tags come through: 1 natural (default), 3 marked, 4.5 very marked, 6 maximum. |
| `seed`             | `number`  | Integer from 0 to 2147483647 for a reproducible take. |
| `direction`        | `string`  | Natural-language direction, up to 500 characters. Overrides `instructions`. |
| `naturalDirection` | `boolean` | `false` for strict mode: bracketed notes are not interpreted and unknown tags return an error. |

### Provider metadata

`result.providerMetadata.voicefinder` reports what the API did:
`requestId`, `characterCount` (credits used), `audioDurationSeconds`,
`outputFormat` (the format actually delivered), `contentType`, `language`,
`watermarked`, `c2paSigned` and, when they apply, `directionStatus`,
`directionApplied` and `emotionIntensity`. Notices the API sends (for example
a voice without a recording in the requested language) come back in
`result.warnings`.

## Latency

Each `generateSpeech` call is one complete request: the API generates the whole
text, watermarks it and signs its Content Credentials before the first byte is
sent, so the time to first audio is the time to generate the full text (around
2 to 3 seconds for a sentence, longer for long texts). Nothing is streamed as
it is generated.

For voice agents, send the reply sentence by sentence. Low-latency streaming
over a WebSocket (Pulsar) is a separate Voicefinder product and is not part of
this package.

## Errors

API errors throw an `APICallError` with the message and code the API returns
(for example `Voice not found. (code: voice_not_found, request_id: …)`).
`429` and `5xx` responses are marked as retryable, so `generateSpeech` retries
them with its usual `maxRetries`.

## Links

- [Voicefinder API documentation](https://voicefinder.io/en/developers)
- [AI SDK speech documentation](https://ai-sdk.dev/docs/ai-sdk-core/speech)
- Support: support@voicefinder.io

## License

MIT
