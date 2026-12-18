import {
  createJsonResponseHandler,
  getFromApi,
  lazySchema,
  resolve,
  zodSchema,
} from '@ai-sdk/provider-utils';
import { z } from 'zod/v4';
import type { VoicefinderConfig } from './voicefinder-config';
import { voicefinderFailedResponseHandler } from './voicefinder-error';

const voiceSchema = z.looseObject({
  voice_id: z.string(),
  name: z.string(),
  language: z.string().nullish(),
  languages: z.array(z.string()).nullish(),
  gender: z.string().nullish(),
  age_range: z.string().nullish(),
  preview_url: z.string().nullish(),
  category: z.string().nullish(),
  labels: z.record(z.string(), z.unknown()).nullish(),
  styles: z.array(z.unknown()).nullish(),
});

const voicesPageSchema = lazySchema(() =>
  zodSchema(
    z.looseObject({
      voices: z.array(voiceSchema),
      has_more: z.boolean().nullish(),
      next_page_token: z.string().nullish(),
      total_count: z.number().nullish(),
    }),
  ),
);

/**
 * A voice of the Voicefinder catalogue, as returned by `GET /v1/voices`.
 * Pass `voiceId` as the `voice` option of `generateSpeech`.
 */
export type VoicefinderVoice = {
  voiceId: string;
  name: string;
  /** Display language and accent, e.g. "Spanish (Spain)". */
  language?: string;
  /** Language codes the voice is recorded in, e.g. ["es"]. */
  languages: string[];
  gender?: string;
  ageRange?: string;
  previewUrl?: string;
  category?: string;
  /** Accent, use case, descriptive traits… */
  labels: Record<string, unknown>;
  /** Recorded styles; use their IDs as `providerOptions.voicefinder.styleId`. */
  styles: unknown[];
};

export type VoicefinderListVoicesOptions = {
  /** Filter by language: "en", "es", "pt-BR"… */
  language?: string;
  /** Filter by gender: "female", "male" or "neutral". */
  gender?: string;
  /** Filter by voice name (partial match). */
  search?: string;
  /** Voices per request, 1 to 100. Defaults to 100. */
  pageSize?: number;
  /** Safety cap on the number of pages fetched. Defaults to 20. */
  maxPages?: number;
  abortSignal?: AbortSignal;
};

/**
 * Lists voices with `GET /v1/voices`, following pagination. Listing voices
 * does not spend credits.
 */
export async function listVoices(
  config: VoicefinderConfig,
  {
    language,
    gender,
    search,
    pageSize = 100,
    maxPages = 20,
    abortSignal,
  }: VoicefinderListVoicesOptions = {},
): Promise<VoicefinderVoice[]> {
  const params = new URLSearchParams({ page_size: String(pageSize) });
  if (language) params.set('language', language);
  if (gender) params.set('gender', gender);
  if (search) params.set('search', search);

  const voices: VoicefinderVoice[] = [];
  for (let page = 0; page < maxPages; page++) {
    const { value } = await getFromApi({
      url: config.url({ path: `/voices?${params.toString()}` }),
      headers: await resolve(config.headers),
      failedResponseHandler: voicefinderFailedResponseHandler,
      successfulResponseHandler: createJsonResponseHandler(voicesPageSchema),
      abortSignal,
      fetch: config.fetch,
    });

    for (const v of value.voices) {
      voices.push({
        voiceId: v.voice_id,
        name: v.name,
        language: v.language ?? undefined,
        languages: v.languages ?? [],
        gender: v.gender ?? undefined,
        ageRange: v.age_range ?? undefined,
        previewUrl: v.preview_url ?? undefined,
        category: v.category ?? undefined,
        labels: v.labels ?? {},
        styles: v.styles ?? [],
      });
    }

    if (!value.has_more || !value.next_page_token) break;
    params.set('next_page_token', value.next_page_token);
  }
  return voices;
}
