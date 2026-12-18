import type {
  JSONObject,
  SharedV4Warning,
  SpeechModelV4,
} from '@ai-sdk/provider';
import {
  combineHeaders,
  createBinaryResponseHandler,
  parseProviderOptions,
  postJsonToApi,
  resolve,
  serializeModelOptions,
  WORKFLOW_DESERIALIZE,
  WORKFLOW_SERIALIZE,
} from '@ai-sdk/provider-utils';
import type { VoicefinderConfig } from './voicefinder-config';
import { voicefinderFailedResponseHandler } from './voicefinder-error';
import { voicefinderSpeechModelOptionsSchema } from './voicefinder-speech-model-options';
import {
  DEFAULT_VOICE_ID,
  type VoicefinderSpeechModelId,
} from './voicefinder-speech-options';

interface VoicefinderSpeechModelConfig extends VoicefinderConfig {
  _internal?: {
    currentDate?: () => Date;
  };
}

type SpeechCallOptions = Parameters<SpeechModelV4['doGenerate']>[0];

const DEFAULT_FORMAT = 'mp3';

// Rates the API delivers WAV at natively.
const WAV_RATES = [8000, 16000, 24000, 44100, 48000];

// Voyager 1 reads at 0.85 to 1.25; the API clamps values outside that range.
const MIN_SPEED = 0.85;
const MAX_SPEED = 1.25;

/**
 * Maps the AI SDK `outputFormat` to a Voicefinder `output_format`.
 *
 * Every Voicefinder file carries signed C2PA Content Credentials, which raw
 * PCM, μ-law, A-law and Opus cannot hold, so those are not available. A PCM
 * request is answered with a WAV at the same rate (a 16-bit PCM WAV), anything
 * else unknown with MP3, and both add a warning.
 */
function resolveFormat(
  outputFormat: string | undefined,
  warnings: SharedV4Warning[],
): string {
  if (outputFormat == null) {
    return DEFAULT_FORMAT;
  }

  const format = outputFormat.trim().toLowerCase();

  if (format === 'mp3' || format === 'wav') {
    return format;
  }
  if (/^mp3_\d+_\d+$/.test(format)) {
    return format;
  }

  const wav = /^wav_(\d+)$/.exec(format);
  if (wav != null && WAV_RATES.includes(Number(wav[1]))) {
    return format;
  }

  const pcm = /^pcm(?:_(\d+))?$/.exec(format);
  if (pcm != null) {
    const rate = pcm[1] != null ? Number(pcm[1]) : 24000;
    const fallback = WAV_RATES.includes(rate) ? `wav_${rate}` : 'wav_24000';
    warnings.push({
      type: 'unsupported',
      feature: 'outputFormat',
      details: `Voicefinder does not deliver raw PCM because it cannot carry the C2PA Content Credentials every Voicefinder audio has. Returning ${fallback} (16-bit PCM in a WAV container) instead.`,
    });
    return fallback;
  }

  warnings.push({
    type: 'unsupported',
    feature: 'outputFormat',
    details: `Voicefinder does not support the output format "${outputFormat}". Falling back to ${DEFAULT_FORMAT}. Supported formats are mp3, wav and ${WAV_RATES.map(rate => `wav_${rate}`).join(', ')}.`,
  });
  return DEFAULT_FORMAT;
}

function headerNumber(value: string | undefined): number | undefined {
  if (value == null || value === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function headerBoolean(value: string | undefined): boolean | undefined {
  if (value == null) return undefined;
  return value.toLowerCase() === 'true';
}

export class VoicefinderSpeechModel implements SpeechModelV4 {
  readonly specificationVersion = 'v4';

  get provider(): string {
    return this.config.provider;
  }

  static [WORKFLOW_SERIALIZE](model: VoicefinderSpeechModel) {
    return serializeModelOptions({
      modelId: model.modelId,
      config: model.config,
    });
  }

  static [WORKFLOW_DESERIALIZE](options: {
    modelId: VoicefinderSpeechModelId;
    config: VoicefinderSpeechModelConfig;
  }) {
    return new VoicefinderSpeechModel(options.modelId, options.config);
  }

  constructor(
    readonly modelId: VoicefinderSpeechModelId,
    private readonly config: VoicefinderSpeechModelConfig,
  ) {}

  private async getArgs({
    text,
    voice,
    outputFormat,
    instructions,
    speed,
    language,
    providerOptions,
  }: SpeechCallOptions) {
    const warnings: SharedV4Warning[] = [];

    const voicefinderOptions = await parseProviderOptions({
      provider: 'voicefinder',
      providerOptions,
      schema: voicefinderSpeechModelOptionsSchema,
    });

    const format = resolveFormat(outputFormat, warnings);

    const body: Record<string, unknown> = {
      text,
      model_id: this.modelId,
    };

    // "auto" (or no language) lets the API detect it from the text and voice.
    if (language != null && language !== '' && language !== 'auto') {
      body.language = language;
    }

    if (speed != null) {
      if (speed < MIN_SPEED || speed > MAX_SPEED) {
        warnings.push({
          type: 'other',
          message: `Voicefinder speed must be between ${MIN_SPEED} and ${MAX_SPEED}; the API clamps ${speed} to that range.`,
        });
      }
      body.voice_settings = { speed };
    }

    // The generic `instructions` become Voicefinder's natural-language
    // `direction` (up to 500 characters). An explicit provider option wins.
    const direction = voicefinderOptions?.direction ?? instructions;
    if (direction != null && direction !== '') {
      body.direction = direction;
    }

    if (voicefinderOptions?.styleId != null) {
      body.style_id = voicefinderOptions.styleId;
    }
    if (voicefinderOptions?.emotionIntensity != null) {
      body.emotion_intensity = voicefinderOptions.emotionIntensity;
    }
    if (voicefinderOptions?.seed != null) {
      body.seed = voicefinderOptions.seed;
    }
    if (voicefinderOptions?.naturalDirection != null) {
      body.natural_direction = voicefinderOptions.naturalDirection;
    }

    return {
      voiceId: voice ?? DEFAULT_VOICE_ID,
      format,
      body,
      warnings,
    };
  }

  async doGenerate(
    options: SpeechCallOptions,
  ): Promise<Awaited<ReturnType<SpeechModelV4['doGenerate']>>> {
    const currentDate = this.config._internal?.currentDate?.() ?? new Date();
    const { voiceId, format, body, warnings } = await this.getArgs(options);

    const path = `/text-to-speech/${encodeURIComponent(voiceId)}/stream?output_format=${encodeURIComponent(format)}`;

    const {
      value: audio,
      responseHeaders,
      rawValue: rawResponse,
    } = await postJsonToApi({
      url: this.config.url({ path, modelId: this.modelId }),
      headers: combineHeaders(
        await resolve(this.config.headers),
        options.headers,
      ),
      body,
      failedResponseHandler: voicefinderFailedResponseHandler,
      successfulResponseHandler: createBinaryResponseHandler(),
      abortSignal: options.abortSignal,
      fetch: this.config.fetch,
    });

    const h = responseHeaders ?? {};

    // Notices the API sends in headers become AI SDK warnings.
    for (const [header, label] of [
      ['x-language-warning', 'language'],
      ['x-speed-warning', 'speed'],
      ['x-direction-warning', 'direction'],
      ['x-model-id-warning', 'model'],
    ] as const) {
      const message = h[header];
      if (message) {
        warnings.push({ type: 'other', message: `Voicefinder (${label}): ${message}` });
      }
    }

    const metadata: JSONObject = {};
    const set = (key: string, value: string | number | boolean | undefined) => {
      if (value !== undefined) metadata[key] = value;
    };
    set('requestId', h['x-request-id'] ?? h['request-id']);
    set('characterCount', headerNumber(h['x-character-count'] ?? h['character-cost']));
    set('audioDurationSeconds', headerNumber(h['x-audio-duration-s']));
    set('outputFormat', h['x-output-format']);
    set('contentType', h['content-type']);
    set('language', h['x-language']);
    set('watermarked', headerBoolean(h['x-watermarked']));
    set('c2paSigned', headerBoolean(h['x-c2pa-signed']));
    set('directionStatus', h['x-direction-status']);
    set('directionApplied', h['x-direction-applied']);
    set('emotionIntensity', headerNumber(h['x-emotion-intensity']));

    return {
      audio,
      warnings,
      request: {
        body: JSON.stringify(body),
      },
      response: {
        timestamp: currentDate,
        modelId: h['x-model-id'] ?? this.modelId,
        headers: responseHeaders,
        body: rawResponse,
      },
      providerMetadata: {
        voicefinder: metadata,
      },
    };
  }
}
