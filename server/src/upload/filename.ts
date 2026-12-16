const MAX_LENGTH = 200;

/**
 * Makes an uploaded filename safe to show. It is never used as a path.
 * Removes folders, control characters, and invisible or direction-changing
 * characters that can make "fdp.exe" look like "exe.pdf".
 */
export function toDisplayName(original: string): string {
  const name = (original.split(/[\\/]/).pop() ?? '')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/gu, '')
    .trim();
  if (name === '') return 'unnamed file';

  const characters = Array.from(name);
  if (characters.length <= MAX_LENGTH) return name;
  // Keep the end, because it holds the extension.
  return `${characters.slice(0, MAX_LENGTH - 21).join('')}…${characters.slice(-20).join('')}`;
}

/** Lower-case extension without the dot, or an empty string. */
export function extensionOf(filename: string): string {
  return /\.([^.\s]+)$/.exec(filename)?.[1]?.toLowerCase() ?? '';
}
