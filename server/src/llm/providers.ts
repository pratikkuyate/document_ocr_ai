import type { ProviderName } from '@workbench/shared';
import type { Config } from '../config';
import { createGeminiProvider } from './gemini';
import { mockProvider } from './mock';
import type { LlmProvider } from './provider';

export type Providers = ReadonlyMap<ProviderName, LlmProvider>;

/** The mock is always there. Gemini is added only when the server has a key for it. */
export function createProviders({ gemini }: Pick<Config, 'gemini'>): Providers {
  const providers = new Map<ProviderName, LlmProvider>([['mock', mockProvider]]);
  if (gemini) providers.set('gemini', createGeminiProvider(gemini));
  return providers;
}
