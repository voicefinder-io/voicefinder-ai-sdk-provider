import { NoSuchModelError } from '@ai-sdk/provider';
import { generateSpeech } from 'ai';
import { describe, expect, it, vi } from 'vitest';
import { createVoicefinder } from './voicefinder-provider';
import { VoicefinderSpeechModel } from './voicefinder-speech-model';
import { DEFAULT_VOICE_ID } from './voicefinder-speech-options';

/** A tiny 16-bit mono WAV with a C2PA chunk after the samples, like the API's. */
function wavWithC2pa(): Uint8Array<ArrayBuffer> {
  const samples = new Uint8Array(48); // 24 silent samples
  const manifest = new TextEncoder().encode('c2pa-manifest-bytes');
  const chunks: Uint8Array[] = [];
  const u32 = (n: number) => {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, n, true);
    return b;
  };
  const ascii = (s: string) => new TextEncoder().encode(s);
  const fmt = new Uint8Array(16);
  const dv = new DataView(fmt.buffer);
  dv.setUint16(0, 1, true); // PCM
  dv.setUint16(2, 1, true); // mono
  dv.setUint32(4, 24000, true);
  dv.setUint32(8, 48000, true);
  dv.setUint16(12, 2, true);
  dv.setUint16(14, 16, true);
  const body = [
    ascii('WAVE'),
    ascii('fmt '),
    u32(16),
    fmt,
    ascii('data'),
    u32(samples.length),
    samples,
    ascii('C2PA'),
    u32(manifest.length),
    manifest,
    new Uint8Array(manifest.length & 1),
  ];
  const size = body.reduce((n, b) => n + b.length, 0);
  chunks.push(ascii('RIFF'), u32(size), ...body);
  const out = new Uint8Array(chunks.reduce((n, b) => n + b.length, 0));
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

const MP3 = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0, 0, 0, 0, 0, 0, 0xff, 0xfb]);

type Call = { url: string; init: RequestInit; body: any; headers: Headers };

function fakeFetch(
  respond: (call: Call) => Response = () =>
    new Response(MP3, {
      status: 200,
      headers: { 'content-type': 'audio/mpeg' },
    }),
) {
  const calls: Call[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const call: Call = {
      url: String(input),
      init,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      headers: new Headers(init.headers),
    };
    calls.push(call);
    return respond(call);
  });
  return { fetch, calls };
}

function setup(respond?: (call: Call) => Response) {
  const { fetch, calls } = fakeFetch(respond);
  const provider = createVoicefinder({ apiKey: 'vf_test', fetch });
  return { provider, model: provider.speech('voyager-1'), calls, fetch };
}

describe('createVoicefinder', () => {
  it('creates speech models, defaulting to voyager-1', () => {
    const provider = createVoicefinder({ apiKey: 'vf_test' });
    expect(provider.speech()).toBeInstanceOf(VoicefinderSpeechModel);
    expect(provider.speechModel('voyager-1')).toBeInstanceOf(
      VoicefinderSpeechModel,
    );
    expect(provider().modelId).toBe('voyager-1');
    expect(provider.speech().provider).toBe('voicefinder.speech');
    expect(provider.speech().specificationVersion).toBe('v4');
  });

  it('throws NoSuchModelError for model types it does not provide', () => {
    const provider = createVoicefinder({ apiKey: 'vf_test' });
    expect(() => provider.languageModel('x')).toThrow(NoSuchModelError);
    expect(() => provider.embeddingModel('x')).toThrow(NoSuchModelError);
    expect(() => provider.imageModel('x')).toThrow(NoSuchModelError);
  });

  it('reads the API key from VOICEFINDER_API_KEY', async () => {
    vi.stubEnv('VOICEFINDER_API_KEY', 'vf_from_env');
    try {
      const { fetch, calls } = fakeFetch();
      await createVoicefinder({ fetch }).speech().doGenerate({ text: 'Hi' });
      expect(calls[0].headers.get('x-api-key')).toBe('vf_from_env');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('fails clearly without an API key', async () => {
    vi.stubEnv('VOICEFINDER_API_KEY', undefined);
    try {
      const { fetch } = fakeFetch();
      await expect(
        createVoicefinder({ fetch }).speech().doGenerate({ text: 'Hi' }),
      ).rejects.toThrow(/VOICEFINDER_API_KEY/);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('VoicefinderSpeechModel.doGenerate', () => {
  it('posts to /text-to-speech/{voice}/stream with the minimal body', async () => {
    const { model, calls } = setup();

    await model.doGenerate({ text: 'Hello, world!', voice: 'voice-123' });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      'https://api.voicefinder.io/v1/text-to-speech/voice-123/stream?output_format=mp3',
    );
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].body).toStrictEqual({
      text: 'Hello, world!',
      model_id: 'voyager-1',
    });
  });

  it('sends the API key and a user agent suffix', async () => {
    const { model, calls } = setup();

    await model.doGenerate({ text: 'Hi' });

    expect(calls[0].headers.get('x-api-key')).toBe('vf_test');
    expect(calls[0].headers.get('user-agent')).toContain(
      'ai-sdk-voicefinder/',
    );
  });

  it('uses the default voice when none is given', async () => {
    const { model, calls } = setup();

    await model.doGenerate({ text: 'Hi' });

    expect(calls[0].url).toContain(`/text-to-speech/${DEFAULT_VOICE_ID}/stream`);
  });

  it('honours a custom baseURL without a trailing slash', async () => {
    const { fetch, calls } = fakeFetch();
    const provider = createVoicefinder({
      apiKey: 'vf_test',
      baseURL: 'https://example.test/v1/',
      fetch,
    });

    await provider.speech().doGenerate({ text: 'Hi', voice: 'v' });

    expect(calls[0].url).toBe(
      'https://example.test/v1/text-to-speech/v/stream?output_format=mp3',
    );
  });

  it('maps language, speed and instructions', async () => {
    const { model, calls } = setup();

    const result = await model.doGenerate({
      text: 'Hola',
      language: 'es',
      speed: 1.15,
      instructions: 'warm and unhurried',
    });

    expect(calls[0].body).toStrictEqual({
      text: 'Hola',
      model_id: 'voyager-1',
      language: 'es',
      voice_settings: { speed: 1.15 },
      direction: 'warm and unhurried',
    });
    expect(result.warnings).toStrictEqual([]);
  });

  it('omits language "auto"', async () => {
    const { model, calls } = setup();

    await model.doGenerate({ text: 'Hola', language: 'auto' });

    expect(calls[0].body).not.toHaveProperty('language');
  });

  it('warns when speed is outside 0.85-1.25 and lets the API clamp it', async () => {
    const { model, calls } = setup();

    const result = await model.doGenerate({ text: 'Hi', speed: 2 });

    expect(calls[0].body.voice_settings).toStrictEqual({ speed: 2 });
    expect(result.warnings).toStrictEqual([
      expect.objectContaining({ type: 'other' }),
    ]);
  });

  it('passes provider options through', async () => {
    const { model, calls } = setup();

    await model.doGenerate({
      text: '[excited] We did it!',
      instructions: 'ignored in favour of direction',
      providerOptions: {
        voicefinder: {
          styleId: 'style-1',
          emotionIntensity: 4.5,
          seed: 42,
          direction: 'stadium announcer',
          naturalDirection: false,
        },
      },
    });

    expect(calls[0].body).toStrictEqual({
      text: '[excited] We did it!',
      model_id: 'voyager-1',
      direction: 'stadium announcer',
      style_id: 'style-1',
      emotion_intensity: 4.5,
      seed: 42,
      natural_direction: false,
    });
  });

  it('rejects invalid provider options before calling the API', async () => {
    const { model, fetch } = setup();

    await expect(
      model.doGenerate({
        text: 'Hi',
        providerOptions: { voicefinder: { emotionIntensity: 9 } },
      }),
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['mp3', 'mp3'],
    ['wav', 'wav'],
    ['wav_8000', 'wav_8000'],
    ['wav_16000', 'wav_16000'],
    ['wav_24000', 'wav_24000'],
    ['wav_44100', 'wav_44100'],
    ['WAV_48000', 'wav_48000'],
    ['mp3_44100_128', 'mp3_44100_128'],
  ])('passes output format %s as %s without warnings', async (input, sent) => {
    const { model, calls } = setup();

    const result = await model.doGenerate({ text: 'Hi', outputFormat: input });

    expect(new URL(calls[0].url).searchParams.get('output_format')).toBe(sent);
    expect(result.warnings).toStrictEqual([]);
  });

  it.each([
    ['pcm', 'wav_24000'],
    ['pcm_16000', 'wav_16000'],
    ['pcm_22050', 'wav_24000'],
    ['opus', 'mp3'],
    ['ulaw_8000', 'mp3'],
    ['flac', 'mp3'],
  ])('falls back from %s to %s with a warning', async (input, sent) => {
    const { model, calls } = setup();

    const result = await model.doGenerate({ text: 'Hi', outputFormat: input });

    expect(new URL(calls[0].url).searchParams.get('output_format')).toBe(sent);
    expect(result.warnings).toStrictEqual([
      expect.objectContaining({ type: 'unsupported', feature: 'outputFormat' }),
    ]);
  });

  it('returns the WAV untouched, C2PA chunk included', async () => {
    const wav = wavWithC2pa();
    const { model } = setup(
      () =>
        new Response(wav, {
          status: 200,
          headers: { 'content-type': 'audio/wav' },
        }),
    );

    const result = await model.doGenerate({ text: 'Hi', outputFormat: 'wav_24000' });

    expect(result.audio).toBeInstanceOf(Uint8Array);
    expect(Array.from(result.audio as Uint8Array)).toStrictEqual(Array.from(wav));
    const tail = new TextDecoder().decode((result.audio as Uint8Array).slice(-28));
    expect(tail).toContain('C2PA');
  });

  it('returns response metadata and Voicefinder headers as provider metadata', async () => {
    const date = new Date('2026-12-18T10:00:00Z');
    const { fetch } = fakeFetch(
      () =>
        new Response(MP3, {
          status: 200,
          headers: {
            'content-type': 'audio/mpeg',
            'x-request-id': 'req-1',
            'x-character-count': '13',
            'x-audio-duration-s': '0.890',
            'x-output-format': 'mp3_48000_192',
            'x-model-id': 'voyager-1',
            'x-language': 'en',
            'x-watermarked': 'true',
            'x-c2pa-signed': 'true',
            'x-language-warning': 'voice has no recording in "fr"',
          },
        }),
    );
    const model = new VoicefinderSpeechModel('voyager-1', {
      provider: 'voicefinder.speech',
      url: ({ path }) => `https://api.voicefinder.io/v1${path}`,
      headers: { 'x-api-key': 'vf_test' },
      fetch,
      _internal: { currentDate: () => date },
    });

    const result = await model.doGenerate({ text: 'Hello, world!' });

    expect(result.response).toMatchObject({
      timestamp: date,
      modelId: 'voyager-1',
    });
    expect(result.response.headers).toMatchObject({ 'x-request-id': 'req-1' });
    expect(result.providerMetadata).toStrictEqual({
      voicefinder: {
        requestId: 'req-1',
        characterCount: 13,
        audioDurationSeconds: 0.89,
        outputFormat: 'mp3_48000_192',
        contentType: 'audio/mpeg',
        language: 'en',
        watermarked: true,
        c2paSigned: true,
      },
    });
    expect(result.warnings).toStrictEqual([
      {
        type: 'other',
        message: 'Voicefinder (language): voice has no recording in "fr"',
      },
    ]);
  });

  it('surfaces API errors with their message and code', async () => {
    const { model } = setup(
      () =>
        new Response(
          JSON.stringify({
            error: { status: 404, message: 'Voice not found.' },
            detail: {
              type: 'not_found_error',
              code: 'voice_not_found',
              message: 'Voice not found.',
              request_id: 'abc',
            },
          }),
          { status: 404, headers: { 'content-type': 'application/json' } },
        ),
    );

    await expect(
      model.doGenerate({ text: 'Hi', voice: 'nope' }),
    ).rejects.toThrow('Voice not found. (code: voice_not_found, request_id: abc)');
  });

  it('marks 429 as retryable', async () => {
    const { model } = setup(
      () =>
        new Response(
          JSON.stringify({
            error: { status: 429, message: 'Too many requests.' },
            detail: { code: 'rate_limited', message: 'Too many requests.' },
          }),
          { status: 429, headers: { 'content-type': 'application/json' } },
        ),
    );

    await expect(model.doGenerate({ text: 'Hi' })).rejects.toMatchObject({
      statusCode: 429,
      isRetryable: true,
    });
  });
});

describe('generateSpeech integration', () => {
  it('works end to end through the AI SDK', async () => {
    const wav = wavWithC2pa();
    const { provider, calls } = setup(
      () =>
        new Response(wav, {
          status: 200,
          headers: { 'content-type': 'audio/wav', 'x-request-id': 'req-9' },
        }),
    );

    const result = await generateSpeech({
      model: provider.speech('voyager-1'),
      text: 'Hello from Voicefinder!',
      voice: 'voice-123',
      outputFormat: 'wav_24000',
      language: 'en',
      providerOptions: { voicefinder: { emotionIntensity: 3 } },
    });

    expect(calls[0].body).toMatchObject({
      text: 'Hello from Voicefinder!',
      language: 'en',
      emotion_intensity: 3,
    });
    expect(result.audio.uint8Array).toStrictEqual(wav);
    expect(result.audio.mediaType).toBe('audio/wav');
    expect(result.providerMetadata.voicefinder).toMatchObject({
      requestId: 'req-9',
    });
  });
});

describe('listVoices', () => {
  it('follows pagination and maps the fields', async () => {
    const pages = [
      {
        voices: [
          {
            voice_id: 'a',
            name: 'Abel',
            language: 'Spanish (Spain)',
            languages: ['es'],
            gender: 'male',
            age_range: 'young',
            preview_url: 'https://x/a.mp3',
            labels: { accent: 'standard peninsular' },
            styles: [],
            category: 'premade',
          },
        ],
        has_more: true,
        next_page_token: 'tok',
      },
      {
        voices: [{ voice_id: 'b', name: 'Bea' }],
        has_more: false,
        next_page_token: null,
      },
    ];
    let i = 0;
    const { fetch, calls } = fakeFetch(
      () =>
        new Response(JSON.stringify(pages[i++]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    );
    const provider = createVoicefinder({ apiKey: 'vf_test', fetch });

    const voices = await provider.listVoices({ language: 'es', pageSize: 1 });

    expect(calls.map(c => c.url)).toStrictEqual([
      'https://api.voicefinder.io/v1/voices?page_size=1&language=es',
      'https://api.voicefinder.io/v1/voices?page_size=1&language=es&next_page_token=tok',
    ]);
    expect(calls[0].headers.get('x-api-key')).toBe('vf_test');
    expect(voices.map(v => v.voiceId)).toStrictEqual(['a', 'b']);
    expect(voices[0]).toMatchObject({
      name: 'Abel',
      language: 'Spanish (Spain)',
      languages: ['es'],
      gender: 'male',
      ageRange: 'young',
      previewUrl: 'https://x/a.mp3',
      labels: { accent: 'standard peninsular' },
    });
    expect(voices[1]).toMatchObject({ languages: [], labels: {}, styles: [] });
  });
});
