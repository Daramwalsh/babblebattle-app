// Fetches a word definition from the CSW21 `dictionary` table, with localStorage caching.
import { supabase } from "@/integrations/supabase/client";

const CACHE_KEY = "csw21-meaning-cache-v1";

const loadCache = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
  } catch {
    return {};
  }
};

const saveCache = (cache: Record<string, string>) => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // quota — silently drop
  }
};

let memCache: Record<string, string> | null = null;

export async function fetchWordMeaning(word: string): Promise<string> {
  const key = word.trim().toUpperCase();
  if (!key) return "No definition found.";

  if (!memCache) memCache = loadCache();
  if (memCache[key]) return memCache[key];

  const { data, error } = await supabase
    .from("dictionary")
    .select("meaning")
    .eq("word", key)
    .maybeSingle();

  if (error || !data?.meaning) return "No definition found.";

  memCache[key] = data.meaning;
  saveCache(memCache);
  return data.meaning;
}
