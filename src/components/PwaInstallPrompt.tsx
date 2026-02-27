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
  | "bottom-left"
  | "none";

interface BrowserEnv {
  browser: string;
  os: "ios" | "android" | "other";
  isIpad: boolean;
  iosVersion: number | null;
  pointerPosition: PointerPosition;
}

function getIosVersion(): number | null {
  const match = navigator.userAgent.match(/OS (\d+)[_\.]/);
  return match ? parseInt(match[1], 10) : null;
}

function detectBrowserEnv(): BrowserEnv {
  const ua = navigator.userAgent;

  // iPadOS 13+ masquerades as desktop Safari
  const isIpad =
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ||
    /iPad/.test(ua);

  const isIos =
    isIpad || ((/iPhone|iPod/.test(ua)) && !(window as any).MSStream);
  const isAndroid = /Android/i.test(ua);

  if (isIos) {
    const iosVersion = getIosVersion();
    const base = { os: "ios" as const, isIpad, iosVersion };

    // --- Specific browsers first (their UAs contain "Safari" / "Chrome") ---

    // DuckDuckGo iOS — fire menu at bottom-right
    if (/DuckDuckGo/i.test(ua))
      return { ...base, browser: "duckduckgo", pointerPosition: "bottom-right" };

    // Edge iOS
    if (/EdgiOS/i.test(ua))
      return { ...base, browser: "edge", pointerPosition: "top-right" };

    // Opera iOS
    if (/OPT\//i.test(ua))
      return { ...base, browser: "opera", pointerPosition: "top-right" };

    // Chrome on iOS
    if (/CriOS/i.test(ua))
      return { ...base, browser: "chrome", pointerPosition: "top-right" };

    // Firefox on iOS — share button is bottom-left
    if (/FxiOS/i.test(ua))
      return { ...base, browser: "firefox", pointerPosition: "bottom-left" };

    // Safari — iPad always top-right, iPhone depends on version
    if (isIpad) {
      return { ...base, browser: "safari", pointerPosition: "top-right" };
    }
    if (iosVersion && iosVersion >= 18) {
      return { ...base, browser: "safari", pointerPosition: "bottom-right" };
    }
    return { ...base, browser: "safari", pointerPosition: "bottom-center" };
  }

  if (isAndroid) {
    const base = { iosVersion: null, isIpad: false, os: "android" as const };

    // --- Specific browsers first ---
    if (/DuckDuckGo/i.test(ua))
      return { ...base, browser: "duckduckgo", pointerPosition: "top-right" };
    if (/EdgA/i.test(ua))
      return { ...base, browser: "edge", pointerPosition: "top-right" };
    if (/OPR\//i.test(ua))
      return { ...base, browser: "opera", pointerPosition: "top-right" };
    if ((navigator as any).brave)
      return { ...base, browser: "brave", pointerPosition: "bottom-right" };
    if (/SamsungBrowser/i.test(ua))
      return { ...base, browser: "samsung", pointerPosition: "bottom-center" };
    if (/Firefox/i.test(ua))
      return { ...base, browser: "firefox", pointerPosition: "top-right" };
    if (/Chrome/i.test(ua))
      return { ...base, browser: "chrome", pointerPosition: "top-right" };
  }

  return { browser: "other", os: "other", isIpad: false, iosVersion: null, pointerPosition: "none" };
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

function getInstallSteps(env: BrowserEnv): React.ReactNode {
  const { browser, os, iosVersion, isIpad } = env;

  // ── iOS browsers ──
  if (os === "ios") {
    if (browser === "safari") {
      if (iosVersion && iosVersion >= 18) {
        return (
          <span className="whitespace-nowrap">
            <strong className="text-background">⋯</strong> Tap <StepArrow /> <ShareIcon />{" "}
            <strong className="text-background">Share</strong> <StepArrow /> <ChevronDownIcon />{" "}
            <strong className="text-background">More</strong> <StepArrow /> <PlusBoxIcon />{" "}
            <strong className="text-background">Add to Home Screen</strong>
          </span>
        );
      }
      return (
        <span className="whitespace-nowrap">
          Tap <ShareIcon /> <strong className="text-background">Share</strong> <StepArrow />{" "}
          <PlusBoxIcon /> <strong className="text-background">Add to Home Screen</strong>
        </span>
      );
    }

    if (browser === "chrome") {
      return (
        <span className="whitespace-nowrap">
          <ShareIcon /> <strong className="text-background">Share</strong> Tap <StepArrow />{" "}
          <strong className="text-background">More</strong> <StepArrow />{" "}
          <PlusBoxIcon /> <strong className="text-background">Add to Home Screen</strong>
        </span>
      );
    }

    if (browser === "edge") {
      return (
        <span className="whitespace-nowrap">
          <strong className="text-background">⋯</strong> Tap <StepArrow /> <ShareIcon />{" "}
          <strong className="text-background">Share</strong> <StepArrow />{" "}
          <PlusBoxIcon /> <strong className="text-background">Add to Home Screen</strong>
        </span>
      );
    }

    if (browser === "opera") {
      return (
        <span className="whitespace-nowrap">
          <strong className="text-background">⋯</strong> Tap <StepArrow />{" "}
          <PlusBoxIcon /> <strong className="text-background">Add to Home Screen</strong>
        </span>
      );
    }

    if (browser === "duckduckgo") {
      return (
        <span className="whitespace-nowrap">
          <strong className="text-background">☰</strong> Tap <StepArrow />{" "}
          <PlusBoxIcon /> <strong className="text-background">Add to Home Screen</strong>
        </span>
      );
    }

    // Firefox iOS — share button in bottom-left
    return (
      <span className="whitespace-nowrap">
        <ShareIcon /> <strong className="text-background">Share</strong> Tap <StepArrow />{" "}
        <PlusBoxIcon /> <strong className="text-background">Add to Home Screen</strong>
      </span>
    );
  }

  // ── Android browsers (fallback when beforeinstallprompt not available) ──
  if (os === "android") {
    if (browser === "edge") {
      return (
        <span className="whitespace-nowrap">
          <strong className="text-background">⋯</strong> Tap <StepArrow />{" "}
          <PlusBoxIcon /> <strong className="text-background">Add to phone</strong>
        </span>
      );
    }

    if (browser === "opera") {
      return (
        <span className="whitespace-nowrap">
          <strong className="text-background">⋯</strong> Tap <StepArrow />{" "}
          <PlusBoxIcon /> <strong className="text-background">Add to Home Screen</strong>
        </span>
      );
    }

    if (browser === "duckduckgo") {
      return (
        <span className="whitespace-nowrap">
          <strong className="text-background">⋮</strong> Tap <StepArrow />{" "}
          <PlusBoxIcon /> <strong className="text-background">Add to Home Screen</strong>
        </span>
      );
    }

    if (browser === "firefox") {
      return (
        <span className="whitespace-nowrap">
          <strong className="text-background">⋮</strong> Tap <StepArrow />{" "}
          <PlusBoxIcon /> <strong className="text-background">Add to Home Screen</strong>
        </span>
      );
    }

    // Chrome / Samsung / Brave — typically use beforeinstallprompt
    return (
      <span className="whitespace-nowrap">
        <strong className="text-background">⋮</strong> Tap <StepArrow />{" "}
        <PlusBoxIcon /> <strong className="text-background">Add to Home Screen</strong>
      </span>
    );
  }

  return null;
}

const PwaInstallPrompt = () => {
  const [show, setShow] = useState(false);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [env, setEnv] = useState<BrowserEnv>({
    browser: "other",
    os: "other",
    isIpad: false,
    iosVersion: null,
    pointerPosition: "none",
  });

  useEffect(() => {
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as any).standalone === true;
    if (isStandalone) return;

    const count = parseInt(sessionStorage.getItem("pwa-dismiss-count") || "0", 10);
    if (count >= 2) return;

    const detected = detectBrowserEnv();
    setEnv(detected);

    const showBanner = () => {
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

    // For Android browsers that don't fire beforeinstallprompt, show fallback after delay
    if (detected.os === "android") {
      const timer = setTimeout(() => {
        // Only show if beforeinstallprompt hasn't fired yet
        setDeferredPrompt((current) => {
          if (!current) showBanner();
          return current;
        });
      }, 3000);
      
      const { data: { subscription } } = supabase.auth.onAuthStateChange(
        (_event, session) => {
          if (!session) setShow(false);
        }
      );

      return () => {
        clearTimeout(timer);
        window.removeEventListener("beforeinstallprompt", handler);
        subscription.unsubscribe();
      };
    }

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
    if (env.os === "ios") return;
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
    env.pointerPosition === "bottom-center" || env.pointerPosition === "bottom-right" || env.pointerPosition === "bottom-left";
  const hasPointer = env.pointerPosition !== "none";
  const isIos = env.os === "ios";
  const showInstallButton = !isIos && !!deferredPrompt;
  const showManualSteps = isIos || (!deferredPrompt && env.os === "android");

  const pointerHorizontalClass =
    env.pointerPosition === "top-right" || env.pointerPosition === "bottom-right"
      ? "right-6"
      : env.pointerPosition === "bottom-left" || env.pointerPosition === "top-left"
        ? "left-6"
        : env.pointerPosition === "bottom-center"
          ? "left-1/2 -translate-x-1/2"
          : "";

  return (
    <div
      className={`fixed left-0 right-0 z-50 p-3 ${
        isTop
          ? "top-0 pt-[max(0.75rem,env(safe-area-inset-top))]"
          : "bottom-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      }`}
    >
      <div className="relative mx-auto max-w-md">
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
            onClick={showInstallButton ? handleInstall : undefined}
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
              {showManualSteps ? (
                <p className="text-background/70 mt-1 flex items-center gap-1 whitespace-nowrap text-[clamp(0.55rem,2.8vw,0.75rem)]">
                  {getInstallSteps(env)}
                </p>
              ) : (
                <p className="text-xs text-background/60 mt-0.5">
                  Tap Install for the best experience
                </p>
              )}
            </div>
            {showInstallButton && (
              <span className="flex-shrink-0 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground">
                Install
              </span>
            )}
          </button>
        </div>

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
