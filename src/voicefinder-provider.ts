import {
  NoSuchModelError,
  type ExtensibleProviderOptions,
  type ProviderV4,
  type SpeechModelV4,
  type WithProviderOptions,
} from '@ai-sdk/provider';
import {
  loadApiKey,
  resolveWith,
  withoutTrailingSlash,
  withUserAgentSuffix,
  type FetchFunction,
  type Resolvable,
} from '@ai-sdk/provider-utils';
import type { VoicefinderConfig } from './voicefinder-config';
import { VoicefinderSpeechModel } from './voicefinder-speech-model';
import type { VoicefinderSpeechModelOptions } from './voicefinder-speech-model-options';
import type { VoicefinderSpeechModelId } from './voicefinder-speech-options';
import {
  listVoices,
  type VoicefinderListVoicesOptions,
  type VoicefinderVoice,
} from './voicefinder-voices';
import { VERSION } from './version';

type VoicefinderTypedSpeechModel = WithProviderOptions<
  SpeechModelV4,
  { voicefinder?: ExtensibleProviderOptions<VoicefinderSpeechModelOptions> }
>;

export interface VoicefinderProvider extends ProviderV4 {
  /**
   * Creates a speech model. Same as `voicefinder.speech(modelId)`.
   */
  (modelId?: VoicefinderSpeechModelId): VoicefinderTypedSpeechModel;

  /**
   * Creates a model for speech generation. Defaults to `voyager-1`.
   */
  speech(modelId?: VoicefinderSpeechModelId): VoicefinderTypedSpeechModel;

  /**
   * Creates a model for speech generation. Defaults to `voyager-1`.
   *
   * Narrowed to required: Voicefinder always provides speech models.
   */
  speechModel(modelId?: VoicefinderSpeechModelId): VoicefinderTypedSpeechModel;

  /**
   * Lists the voices available to your API key (`GET /v1/voices`), following
   * pagination. Free: it does not spend credits.
   */
  listVoices(
    options?: VoicefinderListVoicesOptions,
  ): Promise<VoicefinderVoice[]>;
}

export interface VoicefinderProviderSettings {
  /**
   * Voicefinder API key (`vf_…`). May be a string, a promise, or a function
   * called before each request. Defaults to the `VOICEFINDER_API_KEY`
   * environment variable.
   */
  apiKey?: Resolvable<string>;

  /**
   * Base URL for the API calls. Defaults to `https://api.voicefinder.io/v1`.
   */
  baseURL?: string;

  /**
   * Custom headers to include in the requests.
   */
  headers?: Record<string, string>;

  /**
   * Custom fetch implementation. You can use it as a middleware to intercept
   * requests, or to provide a custom fetch implementation for e.g. testing.
   */
  fetch?: FetchFunction;
}

const DEFAULT_BASE_URL = 'https://api.voicefinder.io/v1';
const DEFAULT_MODEL_ID: VoicefinderSpeechModelId = 'voyager-1';

/**
 * Creates a Voicefinder provider instance.
 */
export function createVoicefinder(
  options: VoicefinderProviderSettings = {},
): VoicefinderProvider {
  const baseURL = withoutTrailingSlash(options.baseURL) ?? DEFAULT_BASE_URL;

  const getHeaders = () =>
    resolveWith(options.apiKey, apiKey =>
      withUserAgentSuffix(
        {
          'x-api-key': loadApiKey({
            apiKey,
            environmentVariableName: 'VOICEFINDER_API_KEY',
            description: 'Voicefinder',
          }),
          ...options.headers,
        },
        `ai-sdk-voicefinder/${VERSION}`,
      ),
    );

  const config: VoicefinderConfig = {
    provider: 'voicefinder.speech',
    url: ({ path }) => `${baseURL}${path}`,
    headers: getHeaders,
    fetch: options.fetch,
  };

  const createSpeechModel = (
    modelId: VoicefinderSpeechModelId = DEFAULT_MODEL_ID,
  ) => new VoicefinderSpeechModel(modelId, config);

  const provider = function (modelId?: VoicefinderSpeechModelId) {
    if (new.target) {
      throw new Error(
        'The Voicefinder provider function cannot be called with the new keyword.',
      );
    }
    return createSpeechModel(modelId);
  };

  provider.specificationVersion = 'v4' as const;
  provider.speech = createSpeechModel;
  provider.speechModel = createSpeechModel;
  provider.listVoices = (listOptions?: VoicefinderListVoicesOptions) =>
    listVoices(config, listOptions);

  // Required ProviderV4 methods that Voicefinder does not provide.
  provider.languageModel = (modelId: string) => {
    throw new NoSuchModelError({
      modelId,
      modelType: 'languageModel',
      message: 'Voicefinder does not provide language models',
    });
  };
  provider.embeddingModel = (modelId: string) => {
    throw new NoSuchModelError({
      modelId,
      modelType: 'embeddingModel',
      message: 'Voicefinder does not provide embedding models',
    });
  };
  provider.imageModel = (modelId: string) => {
    throw new NoSuchModelError({
      modelId,
      modelType: 'imageModel',
      message: 'Voicefinder does not provide image models',
    });
  };

  return provider as VoicefinderProvider;
}

/**
 * Default Voicefinder provider instance. Reads the API key from the
 * `VOICEFINDER_API_KEY` environment variable.
 */
export const voicefinder = createVoicefinder();
