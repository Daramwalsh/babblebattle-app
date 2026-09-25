import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface GameTheme {
  id: string;
  title: string;
  description: string | null;
  banner_headline: string | null;
  banner_image_path: string | null;
  banner_image_url?: string | null;
  banner_subtext: string | null;
  badge_label: string | null;
  words: string[];
  start_date: string;
  end_date: string;
  is_active: boolean;
}

/** Themes currently being promoted to players. */
export function useActiveThemes() {
  const [themes, setThemes] = useState<GameTheme[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const nowIso = new Date().toISOString();
      const { data } = await supabase
        .from('game_themes')
        .select('*')
        .eq('is_active', true)
        .lte('start_date', nowIso)
        .gte('end_date', nowIso)
        .order('start_date', { ascending: false });
      const loadedThemes = (data as unknown as GameTheme[]) || [];
      const imagePaths = loadedThemes
        .map((theme) => theme.banner_image_path)
        .filter((path): path is string => Boolean(path));
      const signedByPath = new Map<string, string>();

      if (imagePaths.length > 0) {
        const { data: signedImages } = await supabase.storage
          .from('theme-banners')
          .createSignedUrls(imagePaths, 60 * 60);
        signedImages?.forEach((image, index) => {
          if (image.signedUrl) signedByPath.set(imagePaths[index], image.signedUrl);
        });
      }

      if (!cancelled) {
        setThemes(loadedThemes.map((theme) => ({
          ...theme,
          banner_image_url: theme.banner_image_path
            ? signedByPath.get(theme.banner_image_path) || null
            : null,
        })));
        setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, []);

  return { themes, loading };
}
