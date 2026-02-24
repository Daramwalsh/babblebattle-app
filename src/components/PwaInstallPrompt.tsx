import { useState, useEffect, useCallback } from "react";
import { X, Share, Plus } from "lucide-react";
const appIcon = "/pwa-192x192.png";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const PwaInstallPrompt = () => {
  const [show, setShow] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    // Don't show if already installed (standalone)
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as any).standalone === true;
    if (isStandalone) return;

    // Don't show if dismissed recently (24h)
    const dismissed = localStorage.getItem("pwa-install-dismissed");
    if (dismissed && Date.now() - parseInt(dismissed) < 86400000) return;

    const ua = navigator.userAgent;
    const ios = /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
    setIsIos(ios);

    if (ios) {
      // iOS: no beforeinstallprompt, show after short delay
      const timer = setTimeout(() => setShow(true), 2000);
      return () => clearTimeout(timer);
    }

    // Android / Chrome: listen for beforeinstallprompt
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setShow(true);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstall = useCallback(async () => {
    if (isIos) {
      setShowIosGuide(true);
      return;
    }
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") setShow(false);
      setDeferredPrompt(null);
    }
  }, [isIos, deferredPrompt]);

  const handleDismiss = () => {
    setShow(false);
    setShowIosGuide(false);
    localStorage.setItem("pwa-install-dismissed", Date.now().toString());
  };

  if (!show) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto max-w-md rounded-2xl border border-primary/30 bg-foreground/95 backdrop-blur-lg shadow-2xl shadow-primary/20">
        {showIosGuide ? (
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-background">Add to Home Screen</span>
              <button onClick={handleDismiss} className="text-background/50 p-1">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-2 text-sm text-background/70">
              <div className="flex items-center gap-2">
                <span className="flex items-center justify-center h-6 w-6 rounded-full bg-primary text-primary-foreground text-xs font-bold">1</span>
                <span>Tap the <Share size={14} className="inline -mt-0.5 text-primary" /> Share button in Safari</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="flex items-center justify-center h-6 w-6 rounded-full bg-primary text-primary-foreground text-xs font-bold">2</span>
                <span>Scroll down and tap <Plus size={14} className="inline -mt-0.5 text-primary" /> <strong className="text-background">Add to Home Screen</strong></span>
              </div>
            </div>
          </div>
        ) : (
          <button
            onClick={handleInstall}
            className="flex items-center gap-3 w-full p-3 text-left"
          >
            <img
              src={appIcon}
              alt="BabbleBattle"
              className="h-12 w-12 rounded-xl flex-shrink-0 border border-background/20"
            />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-background leading-tight">
                Install BabbleBattle
              </p>
              <p className="text-xs text-background/60 mt-0.5">
                Save to home screen for notifications & the best experience
              </p>
            </div>
            <span className="flex-shrink-0 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground">
              Install
            </span>
            <button
              onClick={(e) => { e.stopPropagation(); handleDismiss(); }}
              className="flex-shrink-0 p-1 text-background/40"
              aria-label="Dismiss"
            >
              <X size={16} />
            </button>
          </button>
        )}
      </div>
    </div>
  );
};

export default PwaInstallPrompt;
