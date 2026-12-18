/**
 * Voicefinder speech model IDs. `voyager-1` is the HTTP text-to-speech model.
 * (Pulsar, the low-latency streaming model, is not part of this package.)
 */
export type VoicefinderSpeechModelId = 'voyager-1' | (string & {});

/**
 * A voice ID from `GET https://api.voicefinder.io/v1/voices`
 * (or `voicefinder.listVoices()`).
 */
export type VoicefinderSpeechVoiceId = string & {};

/**
 * Output formats the Voicefinder API delivers. Every file carries signed C2PA
 * Content Credentials and an inaudible AI-content watermark, so only
 * containers that can hold them are available: no raw PCM, μ-law, A-law or
 * Opus.
 *
 * - `mp3` (the default): delivered as 48 kHz, 192 kbps. `mp3_*` names
 *   (`mp3_44100_128`…) are accepted and delivered the same way.
 * - `wav`: 16-bit mono at 48 kHz.
 * - `wav_8000`, `wav_16000`, `wav_24000`, `wav_44100`, `wav_48000`: 16-bit mono
 *   at that rate (8 and 16 kHz are meant for telephony).
 */
export type VoicefinderOutputFormat =
  | 'mp3'
  | 'wav'
  | 'wav_8000'
  | 'wav_16000'
  | 'wav_24000'
  | 'wav_44100'
  | 'wav_48000'
  | (string & {});

/** Abigail, English (United States). Used when no `voice` is given. */
export const DEFAULT_VOICE_ID = 'ece473e1-5f02-44b3-9042-3f25d79f6679';
