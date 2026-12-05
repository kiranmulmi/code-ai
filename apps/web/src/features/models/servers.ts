import type { ModelProfile } from '@app/shared';

/** Ready-made server URLs for the model form. Empty means api.openai.com. */
export const SERVER_PRESETS = [
  { label: 'OpenAI', baseUrl: '', needsKey: true },
  { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', needsKey: true },
  { label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', needsKey: true },
  { label: 'Ollama', baseUrl: 'http://localhost:11434/v1', needsKey: false },
  { label: 'LM Studio', baseUrl: 'http://localhost:1234/v1', needsKey: false },
] as const;

/** "api.openai.com", "localhost:11434/v1": who serves the model, short enough for a list. */
export function serverLabel({ baseUrl }: Pick<ModelProfile, 'baseUrl'>): string {
  return (baseUrl ?? 'https://api.openai.com/v1').replace(/^https?:\/\//, '');
}

/**
 * Who serves the model, as a name for its avatar: the matching preset ("OpenAI", "Ollama"),
 * or the server's host for any other URL.
 */
export function providerName({ baseUrl }: Pick<ModelProfile, 'baseUrl'>): string {
  const url = (baseUrl ?? '').trim().replace(/\/+$/, '');
  const preset = SERVER_PRESETS.find((option) => option.baseUrl === url);
  if (preset) return preset.label;
  return url.replace(/^https?:\/\//, '').split(/[/:]/)[0] || 'Server';
}

/** "128K", "1M": a token count short enough for a chip. */
export function tokenLabel(tokens: number): string {
  return tokens >= 1_000_000
    ? `${Number((tokens / 1_000_000).toFixed(1))}M`
    : `${Math.round(tokens / 1_000)}K`;
}
