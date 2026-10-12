import { useState, useCallback } from "react";
import { motion } from "framer-motion";
import { X, Sparkles, Skull } from "lucide-react";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import babbleBattleLogo from "@/assets/babble-battle-logo.png";

const WHATS_NEW_VERSION = "v7";
const STORAGE_KEY = `babble_whats_new_dismissed_${WHATS_NEW_VERSION}`;

export function useWhatsNewOverlay() {
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(STORAGE_KEY) === "1");
  const [manualShow, setManualShow] = useState(false);
  const dismiss = useCallback(() => {
    localStorage.setItem(STORAGE_KEY, "1");
    setDismissed(true);
    setManualShow(false);
  }, []);
  const reshow = useCallback(() => setManualShow(true), []);
  return { showWhatsNew: manualShow || !dismissed, dismissWhatsNew: dismiss, reshowWhatsNew: reshow };
}

interface WhatsNewOverlayProps {
  onDismiss: () => void;
}

const WhatsNewOverlay = ({ onDismiss }: WhatsNewOverlayProps) => {
  useEscapeKey(onDismiss);
  return (
    <div role="dialog" aria-modal="true" aria-label="What's new" className="fixed inset-0 z-[100] flex items-center justify-center p-4" style={{ background: "hsla(228, 25%, 6%, 0.85)" }}>
      <div
        className="relative w-full max-w-sm rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
        style={{ maxHeight: "85dvh" }}
      >
        <button
          aria-label="Close what's new"
          autoFocus
          onClick={onDismiss}
          className="absolute top-3 right-3 z-10 rounded-full p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="overflow-y-auto" style={{ maxHeight: "85dvh" }}>
          {/* Header */}
          <div className="px-6 pt-4 pb-3 text-center">
            <img src={babbleBattleLogo} alt="BabbleBattle" className="h-8 mx-auto mb-2" />
            <div className="inline-flex items-center gap-2 rounded-full bg-primary px-3 py-1 shadow-md">
              <Sparkles className="h-4 w-4 text-primary-foreground" />
              <span className="text-sm font-bold text-primary-foreground tracking-wide uppercase">What's New</span>
            </div>
          </div>

          {/* Evil mode */}
          <div className="px-6 pb-3">
            <div className="rounded-xl bg-secondary/60 border border-border/50 p-4">
              <div className="flex items-center gap-2 mb-1">
                <Skull className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-bold text-foreground">Evil Mode</h3>
              </div>
              <div className="flex items-center gap-3">
                <div className="relative flex-shrink-0" aria-hidden>
                  <motion.span
                    className="absolute -left-5 top-1.5 z-10 pointer-events-none font-extrabold text-sm whitespace-nowrap"
                    style={{ color: '#FF5A52', textShadow: '0 1px 6px rgba(0,0,0,0.95)' }}
                    animate={{ opacity: [0, 1, 1, 0], y: [4, -16, -40] }}
                    transition={{ duration: 2.2, times: [0, 0.2, 0.55, 1], ease: "easeOut", repeat: Infinity, repeatDelay: 0.8 }}
                  >
                    -2pt
                  </motion.span>
                  <div className="w-9 h-9 rounded bg-gray-500 flex items-center justify-center border-t border-t-white/40 border-l border-l-white/40 border-b border-b-gray-700/60 border-r border-r-gray-700/60 shadow-[0_1px_2px_rgba(0,0,0,0.3),0_2px_4px_rgba(0,0,0,0.15)]">
                    <span className="text-lg font-bold text-white leading-none drop-shadow-sm">K</span>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Turn on Evil Mode when creating a game and every grey letter in a wrong guess costs you points. Scores can even go negative, so choose it if you dare!
                </p>
              </div>
            </div>
          </div>

          {/* Themed games */}
          <div className="px-6 pb-4">
            <div className="rounded-xl bg-secondary/60 border border-border/50 p-4">
              <div className="flex items-center gap-2 mb-1">
                <Sparkles className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-bold text-foreground">Themed Games</h3>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Watch out for limited-time themed games, where all the words on the board are associated with that theme. Only available to play once!
              </p>
            </div>
          </div>

          {/* Dismiss */}
          <div className="px-6 pb-5">
            <button
              onClick={onDismiss}
              className="w-full rounded-xl bg-primary text-primary-foreground font-semibold py-2.5 text-sm hover:bg-primary/90 transition-colors"
            >
              Got it!
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default WhatsNewOverlay;
