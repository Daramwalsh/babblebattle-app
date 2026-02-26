import { useState, useEffect, useCallback } from "react";
import { X, Share, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

const appIcon = "/pwa-192x192.png";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type PointerPosition =
  | "top-right"
  | "top-left"
  | "bottom-center"
  | "bottom-right"
  | "none";

interface BrowserEnv {
  browser: string;
  os: "ios" | "android" | "other";
  pointerPosition: PointerPosition;
}

function detectBrowserEnv(): BrowserEnv {
  const ua = navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
  const isAndroid = /Android/i.test(ua);

  if (isIos) {
    // Chrome on iOS
    if (/CriOS/i.test(ua))
      return { browser: "chrome", os: "ios", pointerPosition: "top-right" };
    // Firefox on iOS
    if (/FxiOS/i.test(ua))
      return { browser: "firefox", os: "ios", pointerPosition: "top-right" };
    // Default Safari
    return { browser: "safari", os: "ios", pointerPosition: "bottom-right" };
  }

  if (isAndroid) {
    // Order matters — Brave includes "Chrome" in UA
    if ((navigator as any).brave) 
      return { browser: "brave", os: "android", pointerPosition: "bottom-right" };
    if (/SamsungBrowser/i.test(ua))
      return { browser: "samsung", os: "android", pointerPosition: "bottom-center" };
    if (/Firefox/i.test(ua))
      return { browser: "firefox", os: "android", pointerPosition: "top-right" };
    if (/Chrome/i.test(ua))
      return { browser: "chrome", os: "android", pointerPosition: "top-right" };
  }

  return { browser: "other", os: "other", pointerPosition: "none" };
}

const PwaInstallPrompt = () => {
  const [show, setShow] = useState(false);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [env, setEnv] = useState<BrowserEnv>({
    browser: "other",
    os: "other",
    pointerPosition: "none",
  });

  useEffect(() => {
    // Standalone — never show
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as any).standalone === true;
    if (isStandalone) return;

    // Max 2 dismissals per session
    const count = parseInt(sessionStorage.getItem("pwa-dismiss-count") || "0", 10);
    if (count >= 2) return;

    const detected = detectBrowserEnv();
    setEnv(detected);

    const showBanner = () => {
      // Only show if user is logged in
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (session) setShow(true);
      });
    };

    if (detected.os === "ios") {
      const timer = setTimeout(showBanner, 2000);
      return () => clearTimeout(timer);
    }

    // Android / desktop: listen for beforeinstallprompt
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      showBanner();
    };
    window.addEventListener("beforeinstallprompt", handler);

    // Also listen for auth changes — show after login
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (!session) setShow(false);
      }
    );

    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      subscription.unsubscribe();
    };
  }, []);

  const handleInstall = useCallback(async () => {
    if (env.os === "ios") {
      // On iOS there's no programmatic install — the button text IS the instruction
      return;
    }
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") setShow(false);
      setDeferredPrompt(null);
    }
  }, [env.os, deferredPrompt]);

  const handleDismiss = () => {
    setShow(false);
    const count = parseInt(sessionStorage.getItem("pwa-dismiss-count") || "0", 10);
    sessionStorage.setItem("pwa-dismiss-count", (count + 1).toString());
  };

  if (!show) return null;

  const isTop = env.pointerPosition === "top-right" || env.pointerPosition === "top-left";
  const isBottom =
    env.pointerPosition === "bottom-center" || env.pointerPosition === "bottom-right";
  const hasPointer = env.pointerPosition !== "none";

  // Pointer horizontal offset
  const pointerHorizontalClass =
    env.pointerPosition === "top-right" || env.pointerPosition === "bottom-right"
      ? "right-6"
      : env.pointerPosition === "bottom-center" || env.pointerPosition === "top-left"
        ? "left-1/2 -translate-x-1/2"
        : "";

  // The iOS share icon: Safari uses the "upload" style, Chrome uses three dots
  const isIos = env.os === "ios";

  return (
    <div
      className={`fixed left-0 right-0 z-50 p-3 ${
        isTop
          ? "top-0 pt-[max(0.75rem,env(safe-area-inset-top))]"
          : "bottom-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      }`}
    >
      <div className="relative mx-auto max-w-md">
        {/* Pointer triangle pointing UP (banner at top, share button is above) */}
        {hasPointer && isTop && (
          <div
            className={`absolute -top-2 ${pointerHorizontalClass} w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-b-[10px] border-b-foreground/95`}
          />
        )}

        <div className="rounded-2xl border border-primary/30 bg-foreground/95 backdrop-blur-lg shadow-2xl shadow-primary/20">
          <button
            onClick={isIos ? undefined : handleInstall}
            className="flex items-center gap-3 w-full p-3 text-left"
          >
            <img
              src={appIcon}
              alt="BabbleBattle"
              className="h-12 w-12 rounded-xl flex-shrink-0 border border-background/20"
            />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-background leading-tight">
                Install to get notified when it's your turn!
              </p>
              {isIos ? (
                <p className="text-xs text-background/70 mt-1 flex items-center gap-1 flex-wrap">
                  {env.browser === "safari" ? (
                    <>
                      <span className="text-primary font-bold flex-shrink-0">•••</span>
                      <span>
                        Tap <strong className="text-background">•••</strong> →{" "}
                        <strong className="text-background">Share</strong> →{" "}
                        <strong className="text-background">Add to Home Screen</strong>
                      </span>
                    </>
                  ) : env.browser === "chrome" ? (
                    <>
                      <span className="text-primary font-bold flex-shrink-0">•••</span>
                      <span>
                        Tap <strong className="text-background">•••</strong> →{" "}
                        <strong className="text-background">Add to Home Screen</strong>
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-primary font-bold flex-shrink-0">•••</span>
                      <span>
                        Tap <strong className="text-background">•••</strong> → <strong className="text-background">Share</strong> →{" "}
                        <strong className="text-background">Add to Home Screen</strong>
                      </span>
                    </>
                  )}
                </p>
              ) : (
                <p className="text-xs text-background/60 mt-0.5">
                  Tap Install for the best experience
                </p>
              )}
            </div>
            {!isIos && (
              <span className="flex-shrink-0 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground">
                Install
              </span>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleDismiss();
              }}
              className="flex-shrink-0 p-1 text-background/40"
              aria-label="Dismiss"
            >
              <X size={16} />
            </button>
          </button>
        </div>

        {/* Pointer triangle pointing DOWN (banner at bottom, share button is below) */}
        {hasPointer && isBottom && (
          <div
            className={`absolute -bottom-2 ${pointerHorizontalClass} w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-t-[10px] border-t-foreground/95`}
          />
        )}
      </div>
    </div>
  );
};

export default PwaInstallPrompt;
