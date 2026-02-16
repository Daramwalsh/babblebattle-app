// Dictionary loader - fetches and caches word list files at runtime

export type DictionaryType = 'international' | 'us';

const DICTIONARY_FILES: Record<DictionaryType, string> = {
  international: '/dictionaries/library_english.txt',
  us: '/dictionaries/library_us_english.txt',
};

const cache = new Map<DictionaryType, Set<string>>();

export async function loadDictionary(type: DictionaryType): Promise<Set<string>> {
  const cached = cache.get(type);
  if (cached) return cached;

  const response = await fetch(DICTIONARY_FILES[type]);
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

  cache.set(type, words);
  return words;
}

export function isWordInDictionary(word: string, dictionary: Set<string>): boolean {
  return dictionary.has(word.toUpperCase());
}
