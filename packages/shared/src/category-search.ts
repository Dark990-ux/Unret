/** Text without diacritics, in lower case: "Instalații" → "instalatii". */
export const foldText = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Whether a service category matches what the person typed: every typed word must start a word of the
 * category's name (in any language) or of its group's name. "inst sanit", "plumb" and "zugrav" all work.
 * Longer words also match by their stem, so "plumber" finds "Plumbing" and "electrician" finds "Electrical".
 */
export function categoryMatches(query: string, names: (string | null | undefined)[]): boolean {
  const words = foldText(query).split(/[^a-z0-9]+/).filter(Boolean);
  if (!words.length) return true;
  const hay = foldText(names.filter(Boolean).join(' ')).split(/[^a-z0-9]+/).filter(Boolean);
  return words.every((w) => {
    if (hay.some((h) => h.startsWith(w))) return true;
    const stems = [...(w.length >= 5 ? [w.slice(0, -1)] : []), ...(w.length >= 6 ? [w.slice(0, -2)] : []), ...(w.length >= 9 ? [w.slice(0, 6)] : [])];
    return hay.some((h) => stems.some((st) => h.startsWith(st)));
  });
}
