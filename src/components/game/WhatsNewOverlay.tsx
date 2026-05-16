import { useState, useCallback } from "react";
import { X, Sparkles, BookOpen } from "lucide-react";
import babbleBattleLogo from "@/assets/babble-battle-logo.png";
import { PremiumTilePreview, type PremiumTileType } from "./PremiumTilePreview";

const WHATS_NEW_VERSION = "v4";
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

const LABEL_COLORS: Record<PremiumTileType, string> = {
  "2L": "#F2A8B6",
  "2W": "#E8869A",
  "3L": "#7AA0E5",
  "3W": "#4B7BD6",
};

const PremiumRow = ({ type, description }: { type: PremiumTileType; description: string }) => (
  <div className="flex items-center gap-3">
    <PremiumTilePreview type={type} size={44} />
    <div className="flex items-baseline gap-2 min-w-0">
      <span className="text-sm font-black tracking-wide flex-shrink-0" style={{ color: LABEL_COLORS[type] }}>{type}</span>
      <span className="text-xs text-muted-foreground">{description}</span>
    </div>
  </div>
);

const ExhaustedKeyPreview = () => (
  <div
    className="relative flex items-center justify-center font-bold text-black bg-white rounded-md border-2 border-t-white/90 border-l-white/80 border-b-gray-300 border-r-gray-300 overflow-hidden flex-shrink-0"
    style={{
      width: 44,
      height: 44,
      boxShadow: '0 2px 3px rgba(0,0,0,0.3), 0 4px 6px rgba(0,0,0,0.12), inset 0 1px 0 rgba(255,255,255,0.3)',
      opacity: 0.85,
    }}
    aria-hidden
  >
    <span className="text-lg">E</span>
    <span className="absolute top-[2px] right-[2px] text-[11px] font-bold opacity-70 leading-none">1</span>
    <span
      className="absolute inset-0 pointer-events-none"
      style={{
        background:
          'linear-gradient(to top right, transparent calc(50% - 2px), rgba(107, 114, 128, 0.6) calc(50% - 2px), rgba(107, 114, 128, 0.6) calc(50% + 2px), transparent calc(50% + 2px))',
      }}
    />
  </div>
);

const WhatsNewOverlay = ({ onDismiss }: WhatsNewOverlayProps) => {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" style={{ background: "hsla(228, 25%, 6%, 0.85)" }}>
      <div
        className="relative w-full max-w-sm rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
        style={{ maxHeight: "85dvh" }}
      >
        <button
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

          {/* Exhausted key */}
          <div className="px-6 pb-3">
            <div className="rounded-xl bg-secondary/60 border border-border/50 p-4">
              <h3 className="text-sm font-bold text-foreground mb-1">Exhausted Letters</h3>
              <p className="text-xs text-muted-foreground leading-relaxed mb-3">
                A diagonal line through a key means every instance of that letter on the board has already been guessed — no more uses remain.
              </p>
              <div className="flex items-center gap-3">
                <ExhaustedKeyPreview />
                <span className="text-xs text-muted-foreground">All E's are accounted for</span>
              </div>
            </div>
          </div>

          {/* Dictionary update */}
          <div className="px-6 pb-3">
            <div className="rounded-xl bg-secondary/60 border border-border/50 p-4">
              <div className="flex items-center gap-2 mb-1">
                <BookOpen className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-bold text-foreground">Updated Dictionary</h3>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Definitions now come from our own built-in dictionary — faster lookups and broader coverage for every solved word.
              </p>
            </div>
          </div>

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

          {/* Premium tile shapes */}
          <div className="px-6 pb-4">
            <div className="rounded-xl bg-secondary/60 border border-border/50 p-4">
              <h3 className="text-sm font-bold text-foreground mb-1">New Bonus Tile Look</h3>
              <p className="text-xs text-muted-foreground leading-relaxed mb-4">
                Bonus squares updated to a simpler shape system
              </p>

              <div className="space-y-2.5">
                <PremiumRow type="2L" description="Double Letter Points" />
                <PremiumRow type="2W" description="Double Word Points" />
                <PremiumRow type="3L" description="Triple Letter Points" />
                <PremiumRow type="3W" description="Triple Word Points" />
              </div>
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
