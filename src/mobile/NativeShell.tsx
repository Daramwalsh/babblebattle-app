import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { mobile } from "./platform";
import { handleBack, mobileRoute } from "./navigation";
import { listenForPush, setPushUser } from "./push";

declare global {
  interface Window { battleBack?: () => boolean }
}

export function NativeShell() {
  const navigate = useNavigate();
  const router = useRef(navigate);
  router.current = navigate;

  useEffect(() => {
    window.battleBack = () => handleBack(router.current);
    let active = true;
    let userId: string | null = null;
    let queued: string | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const open = (path: string) => {
      if (!active) return;
      if (path.startsWith("/?invite=")) {
        localStorage.setItem("babble_invite_token", path.slice("/?invite=".length));
      }
      queued = path;
      if (!userId && !path.startsWith("/?invite=")) return;
      clearTimeout(timer);
      // Wait until the index page has finished its initial session redirect.
      timer = setTimeout(() => {
        if (queued && queued !== window.location.pathname + window.location.search) router.current(queued);
        queued = undefined;
      }, 0);
    };
    const links = mobile.addListener("link", ({ url }) => {
      const path = mobileRoute(url);
      if (path) open(path);
    });
    const listeners = listenForPush(open);

    const resume = () => {
      if (!active || document.visibilityState !== "visible") return;

      window.dispatchEvent(
        new CustomEvent("babble:native-message", {
          detail: { type: "APP_RESUMED" },
        })
      );
    };

    document.addEventListener("visibilitychange", resume);
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      userId = session?.user.id ?? null;
      if (event === "SIGNED_OUT") {
        clearTimeout(timer);
        queued = undefined;
      }
      if (userId && queued) open(queued);
      void listeners.then(() => { if (active) setPushUser(userId); });
    });
    return () => {
      active = false;
      clearTimeout(timer);
      subscription.unsubscribe();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      delete window.battleBack;
      void links.then(handle => handle.remove());
      void listeners.then(stop => stop());
    };
  }, []);
  return null;
}
