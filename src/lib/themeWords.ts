/**
 * Parsing and validation helpers for admin-uploaded theme word lists.
 * Accepts CSV (one word per line, or a "word" column) and JSON
 * (array of strings, or { words: [...] }, or array of objects with a word field).
 */

export interface ParsedThemeWords {
  words: string[];
  skipped: number;
  byLength: Record<number, number>;
}

const MIN_LEN = 2;
const MAX_LEN = 10;

function sanitise(raw: string): string | null {
  const cleaned = raw.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (cleaned.length < MIN_LEN || cleaned.length > MAX_LEN) return null;
  return cleaned;
}

function finalise(candidates: string[]): ParsedThemeWords {
  const seen = new Set<string>();
  let skipped = 0;
  for (const c of candidates) {
    const w = sanitise(c);
    if (!w) { if (c.trim()) skipped += 1; continue; }
    seen.add(w);
  }
  const words = Array.from(seen).sort();
  const byLength: Record<number, number> = {};
  words.forEach(w => { byLength[w.length] = (byLength[w.length] || 0) + 1; });
  return { words, skipped, byLength };
}

export function parseThemeFile(fileName: string, contents: string): ParsedThemeWords {
  const isJson = fileName.toLowerCase().endsWith('.json') || contents.trim().startsWith('[') || contents.trim().startsWith('{');

  if (isJson) {
    try {
      const parsed = JSON.parse(contents);
      let list: unknown[] = [];
      if (Array.isArray(parsed)) list = parsed;
      else if (parsed && Array.isArray((parsed as any).words)) list = (parsed as any).words;

      const candidates = list.map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const o = item as Record<string, unknown>;
          const v = o.word ?? o.Word ?? o.term ?? o.value;
          return typeof v === 'string' ? v : '';
        }
        return '';
      });
      return finalise(candidates);
    } catch {
      // fall through to CSV handling
    }
  }

  const lines = contents.split(/\r?\n/);
  const candidates: string[] = [];
  lines.forEach((line, index) => {
    const cells = line.split(/[,;\t]/);
    // Skip a header row that names a word column
    if (index === 0 && /^\s*"?word"?\s*$/i.test(cells[0] ?? '')) return;
    cells.forEach(cell => candidates.push(cell));
  });
  return finalise(candidates);
}

/** A theme needs enough short and medium words to fill a 15x15 board. */
export function validateThemeWords(parsed: ParsedThemeWords): { ok: boolean; warnings: string[] } {
  const warnings: string[] = [];
  const count = (n: number) => parsed.byLength[n] || 0;
  const short = count(2) + count(3);
  const medium = count(4) + count(5) + count(6);

  if (parsed.words.length < 30) {
    warnings.push(`Only ${parsed.words.length} usable words. Boards work best with 60 or more.`);
  }
  if (short < 8) {
    warnings.push(`Only ${short} words of 2–3 letters. These fill the gaps between longer words.`);
  }
  if (medium < 10) {
    warnings.push(`Only ${medium} words of 4–6 letters. Add more for a fuller board.`);
  }
  return { ok: parsed.words.length >= 15, warnings };
}
