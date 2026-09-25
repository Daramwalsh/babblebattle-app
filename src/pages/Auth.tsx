import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

const REDIRECT_GUARD_KEY = "babble_auth_redirect_guard";

// Auth page now redirects to Index which handles everything
const Auth = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const invite = searchParams.get("invite");

  useEffect(() => {
    // Safety valve: if some upstream bug ping-pongs between /auth and the
    // app, stop redirecting after 5 attempts within 10 seconds instead of
    // spamming history.replaceState() until the browser kills the page.
    try {
      const now = Date.now();
      const raw = sessionStorage.getItem(REDIRECT_GUARD_KEY);
      const guard = raw ? (JSON.parse(raw) as { ts: number; count: number }) : null;
      const inWindow = !!guard && now - guard.ts < 10_000;
      if (inWindow && guard.count >= 5) return;
      sessionStorage.setItem(
        REDIRECT_GUARD_KEY,
        JSON.stringify({ ts: inWindow ? guard!.ts : now, count: inWindow ? guard!.count + 1 : 1 })
      );
    } catch {
      // sessionStorage unavailable — redirect anyway
    }
    navigate(invite ? `/?invite=${invite}` : "/", { replace: true });
  }, [navigate, invite]);

  return null;
};

export default Auth;
