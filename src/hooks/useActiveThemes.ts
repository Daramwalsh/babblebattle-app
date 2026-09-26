import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface GameTheme {
  id: string;
  title: string;
  description: string | null;
  banner_headline: string | null;
  banner_image_path: string | null;
  gameboard_banner_path: string | null;
  banner_image_url?: string | null;
  banner_subtext: string | null;
  badge_label: string | null;
  words: string[];
  start_date: string;
  end_date: string;
  is_active: boolean;
}

/** Themes currently being promoted to players. Hides themes the user already started or accepted. */
export function useActiveThemes(userId?: string | null) {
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
      let loadedThemes = (data as unknown as GameTheme[]) || [];

      // Hide themes the user is already involved in (started, accepted, or invited)
      if (userId && loadedThemes.length > 0) {
        const { data: participation } = await supabase
          .from('game_participants')
          .select('game_id, games!inner(theme_id)')
          .eq('user_id', userId)
          .neq('status', 'declined')
          .not('games.theme_id', 'is', null);
        const usedThemeIds = new Set(
          (participation || [])
            .map((p: any) => p.games?.theme_id)
            .filter(Boolean)
        );
        if (usedThemeIds.size > 0) {
          loadedThemes = loadedThemes.filter((t) => !usedThemeIds.has(t.id));
        }
      }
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
  }, [userId]);

  return { themes, loading };
}
