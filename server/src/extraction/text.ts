import type { Extractor } from './types';

/** Upload validation has already checked that the content is UTF-8. */
export function decodeText(content: Buffer): string {
  // Also removes a byte order mark at the start.
  return new TextDecoder('utf-8').decode(content);
}

export const textExtractor: Extractor = {
  async extract(content) {
    const lines = decodeText(content).split(/\r\n|\n|\r/);
    const segments = lines
      .map((text, index) => ({
        text,
        location: { kind: 'text' as const, lineStart: index + 1, lineEnd: index + 1 },
      }))
      .filter((segment) => segment.text.trim() !== '');
    return { segments, context: null, warning: null, ocrConfidence: null };
  },
};
