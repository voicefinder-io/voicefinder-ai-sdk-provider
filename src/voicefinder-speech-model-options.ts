import {
  lazySchema,
  zodSchema,
  type InferSchema,
} from '@ai-sdk/provider-utils';
import { z } from 'zod/v4';

// https://voicefinder.io/en/developers (POST /v1/text-to-speech/{voice_id})
export const voicefinderSpeechModelOptionsSchema = lazySchema(() =>
  zodSchema(
    z.object({
      /**
       * One of the voice's recorded styles, from `styles` in `GET /v1/voices`.
       */
      styleId: z.string().optional(),

      /**
       * How strongly emotion tags such as `[excited]` come through:
       * 1 natural (default), 3 marked, 4.5 very marked, 6 maximum.
       */
      emotionIntensity: z.number().min(1).max(6).optional(),

      /**
       * Seed for a reproducible take, an integer from 0 to 2147483647.
       */
      seed: z.number().int().min(0).max(2_147_483_647).optional(),

      /**
       * Natural-language direction for the whole text, up to 500 characters
       * (e.g. "customer service, warm and unhurried"). Takes precedence over
       * the top-level `instructions` option.
       */
      direction: z.string().max(500).optional(),

      /**
       * Set to `false` for strict mode: free notes in square brackets inside
       * the text are not interpreted and any unknown tag returns a 422.
       */
      naturalDirection: z.boolean().optional(),
    }),
  ),
);

export type VoicefinderSpeechModelOptions = InferSchema<
  typeof voicefinderSpeechModelOptionsSchema
>;
