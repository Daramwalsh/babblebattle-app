// Dictionary loader - fetches and caches word list files at runtime

export type DictionaryType = 'international' | 'us';

// Full dictionaries used for guess validation (SOWPODS / TWS)
const DICTIONARY_FILES: Record<DictionaryType, string> = {
  international: '/dictionaries/library_english.txt',
  us: '/dictionaries/library_us_english.txt',
};

// Filtered word pools used for board generation (shorter, more common words)
const WORDPOOL_FILES: Record<DictionaryType, string> = {
  international: '/dictionaries/wordpool_english.txt',
  us: '/dictionaries/wordpool_us_english.txt',
};

const cache = new Map<string, Set<string>>();

async function loadWordFile(url: string, cacheKey: string): Promise<Set<string>> {
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load dictionary: ${response.statusText}`);
  }

  const text = await response.text();
  const words = new Set(
    text
      .split(/\r?\n/)
      .map(w => w.trim().toUpperCase())
      .filter(w => w.length > 0)
  );

  cache.set(cacheKey, words);
  return words;
}

/** Load the full validation dictionary (for checking guesses). */
export async function loadDictionary(type: DictionaryType): Promise<Set<string>> {
  return loadWordFile(DICTIONARY_FILES[type], `dict-${type}`);
}

/** Load the filtered word pool (for board generation, max 10 letters). */
export async function loadWordPool(type: DictionaryType): Promise<Set<string>> {
  const pool = await loadWordFile(WORDPOOL_FILES[type], `pool-${type}`);
  // Cap at 10 letters for board playability
  const filtered = new Set<string>();
  for (const word of pool) {
    if (word.length <= 10) filtered.add(word);
  }
  return filtered;
}

export function isWordInDictionary(word: string, dictionary: Set<string>): boolean {
  return dictionary.has(word.toUpperCase());
}
