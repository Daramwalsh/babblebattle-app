import { useState, useEffect, useCallback } from "react";
import { X } from "lucide-react";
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
  iosVersion: number | null; // major iOS version, e.g. 18
  pointerPosition: PointerPosition;
}

function getIosVersion(): number | null {
  const match = navigator.userAgent.match(/OS (\d+)[_\.]/);
  return match ? parseInt(match[1], 10) : null;
}

function detectBrowserEnv(): BrowserEnv {
  const ua = navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
  const isAndroid = /Android/i.test(ua);

  if (isIos) {
    const iosVersion = getIosVersion();

    // Chrome on iOS — ••• menu is top-right
    if (/CriOS/i.test(ua))
      return { browser: "chrome", os: "ios", iosVersion, pointerPosition: "top-right" };
    // Firefox on iOS — ≡ menu is top-right
    if (/FxiOS/i.test(ua))
      return { browser: "firefox", os: "ios", iosVersion, pointerPosition: "top-right" };
    // Safari: iOS 18+ moved share behind ••• at bottom-right
    // iOS 15-17: share button is bottom-center
    if (iosVersion && iosVersion >= 18) {
      return { browser: "safari", os: "ios", iosVersion, pointerPosition: "bottom-right" };
    }
    return { browser: "safari", os: "ios", iosVersion, pointerPosition: "bottom-center" };
  }

  if (isAndroid) {
    const base = { iosVersion: null } as const;
    if ((navigator as any).brave) 
      return { browser: "brave", os: "android", ...base, pointerPosition: "bottom-right" };
    if (/SamsungBrowser/i.test(ua))
      return { browser: "samsung", os: "android", ...base, pointerPosition: "bottom-center" };
    if (/Firefox/i.test(ua))
      return { browser: "firefox", os: "android", ...base, pointerPosition: "top-right" };
    if (/Chrome/i.test(ua))
      return { browser: "chrome", os: "android", ...base, pointerPosition: "top-right" };
  }

  return { browser: "other", os: "other", iosVersion: null, pointerPosition: "none" };
}

/** Small triangular arrow separator in accent color */
const StepArrow = () => (
  <svg width="8" height="8" viewBox="0 0 8 8" className="inline -mt-px mx-0.5 text-accent" fill="currentColor">
    <polygon points="0,0 8,4 0,8" />
  </svg>
);

/** Inline SVG icons matching native iOS UI */
const ShareIcon = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="inline -mt-0.5">
    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
    <polyline points="16 6 12 2 8 6" />
    <line x1="12" y1="2" x2="12" y2="15" />
  </svg>
);

const ChevronDownIcon = () => (
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="inline -mt-0.5">
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

const PlusBoxIcon = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="inline -mt-0.5">
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <line x1="12" y1="8" x2="12" y2="16" />
    <line x1="8" y1="12" x2="16" y2="12" />
  </svg>
);

function getIosInstallSteps(browser: string, iosVersion: number | null): React.ReactNode {
  if (browser === "safari") {
    if (iosVersion && iosVersion >= 18) {
      // iOS 18+: ••• → Share → More → Add to Home Screen
      return (
        <span className="whitespace-nowrap">
          <strong className="text-background">⋯</strong> Tap <StepArrow /> <ShareIcon />{" "}
          <strong className="text-background">Share</strong> <StepArrow /> <ChevronDownIcon />{" "}
          <strong className="text-background">More</strong> <StepArrow /> <PlusBoxIcon />{" "}
          <strong className="text-background">Add to Home Screen</strong>
        </span>
      );
    }
    // iOS 15–17: Share button visible directly → Add to Home Screen
    return (
      <span className="whitespace-nowrap">
        Tap <ShareIcon /> <strong className="text-background">Share</strong> <StepArrow />{" "}
        <PlusBoxIcon /> <strong className="text-background">Add to Home Screen</strong>
      </span>
    );
  }

  if (browser === "chrome") {
    // Chrome iOS: ••• → Add to Home Screen
    return (
      <span className="whitespace-nowrap">
        <strong className="text-background">⋯</strong> Tap <StepArrow />{" "}
        <PlusBoxIcon /> <strong className="text-background">Add to Home Screen</strong>
      </span>
    );
  }

  // Firefox iOS / other: ≡ → Share → Add to Home Screen
  return (
    <span className="whitespace-nowrap">
      <strong className="text-background">≡</strong> Tap <StepArrow /> <ShareIcon />{" "}
      <strong className="text-background">Share</strong> <StepArrow />{" "}
      <PlusBoxIcon /> <strong className="text-background">Add to Home Screen</strong>
    </span>
  );
}

const PwaInstallPrompt = () => {
  const [show, setShow] = useState(false);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [env, setEnv] = useState<BrowserEnv>({
    browser: "other",
    os: "other",
    iosVersion: null,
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

        <div className="relative rounded-2xl border border-primary/30 bg-foreground/95 backdrop-blur-lg shadow-2xl shadow-primary/20">
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleDismiss();
            }}
            className="absolute top-1.5 right-1.5 p-1 text-background/40 z-10"
            aria-label="Dismiss"
          >
            <X size={14} />
          </button>
          <button
            onClick={isIos ? undefined : handleInstall}
            className="flex items-center gap-3 w-full p-3 pr-7 text-left"
          >
            <img
              src={appIcon}
              alt="BabbleBattle"
              className="h-12 w-12 rounded-xl flex-shrink-0 border border-background/20"
            />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-accent leading-tight">
                Get notified when it's your turn
              </p>
              {isIos ? (
                <p className="text-background/70 mt-1 flex items-center gap-1 whitespace-nowrap text-[clamp(0.55rem,2.8vw,0.75rem)]">
                  {getIosInstallSteps(env.browser, env.iosVersion)}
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
