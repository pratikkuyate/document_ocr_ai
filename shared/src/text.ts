/**
 * Removes the two things that Postgres cannot store: NUL characters, and half of
 * a character such as an emoji. Broken PDFs can contain both.
 */
export function toStorableText(text: string): string {
  return text.replaceAll('\u0000', '').toWellFormed();
}
