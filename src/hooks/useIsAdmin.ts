import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

/** Returns whether the signed-in user holds the system admin role. */
export function useIsAdmin() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        if (!cancelled) { setIsAdmin(false); setChecking(false); }
        return;
      }
      const { data } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id)
        .eq('role', 'admin')
        .maybeSingle();
      if (!cancelled) {
        setIsAdmin(!!data);
        setChecking(false);
      }
    };
    check();
    return () => { cancelled = true; };
  }, []);

  return { isAdmin, checking };
}
