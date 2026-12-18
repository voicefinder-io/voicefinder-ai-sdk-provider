import {
  createJsonErrorResponseHandler,
  lazySchema,
  zodSchema,
  type InferSchema,
} from '@ai-sdk/provider-utils';
import { z } from 'zod/v4';

// Voicefinder errors look like:
// { "error": { "status": 404, "message": "Voice not found." },
//   "detail": { "type": "not_found_error", "code": "voice_not_found",
//               "message": "Voice not found.", "request_id": "…" } }
export const voicefinderErrorDataSchema = lazySchema(() =>
  zodSchema(
    z.object({
      error: z
        .object({
          status: z.number().nullish(),
          message: z.string().nullish(),
        })
        .nullish(),
      detail: z
        .object({
          type: z.string().nullish(),
          code: z.string().nullish(),
          message: z.string().nullish(),
          request_id: z.string().nullish(),
        })
        .nullish(),
    }),
  ),
);

export type VoicefinderErrorData = InferSchema<
  typeof voicefinderErrorDataSchema
>;

export function voicefinderErrorMessage(data: VoicefinderErrorData): string {
  const message =
    data.detail?.message ?? data.error?.message ?? 'Unknown Voicefinder error';
  const code = data.detail?.code;
  const requestId = data.detail?.request_id;
  const extras = [
    code ? `code: ${code}` : null,
    requestId ? `request_id: ${requestId}` : null,
  ].filter(Boolean);
  return extras.length > 0 ? `${message} (${extras.join(', ')})` : message;
}

export const voicefinderFailedResponseHandler = createJsonErrorResponseHandler({
  errorSchema: voicefinderErrorDataSchema,
  errorToMessage: voicefinderErrorMessage,
});
