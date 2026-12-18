import type { FetchFunction, Resolvable } from '@ai-sdk/provider-utils';

export type VoicefinderConfig = {
  provider: string;
  url: (options: { path: string; modelId?: string }) => string;
  headers: Resolvable<Record<string, string | undefined>>;
  fetch?: FetchFunction;
};
