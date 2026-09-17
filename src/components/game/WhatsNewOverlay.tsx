import { useState, useCallback } from "react";
import { X, Sparkles, Users, Swords } from "lucide-react";
import babbleBattleLogo from "@/assets/babble-battle-logo.png";

const WHATS_NEW_VERSION = "v6";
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

const MultiplayerPreview = () => {
  const players = [
    { initial: "Y", label: "You", active: true },
    { initial: "A", label: "Alex", active: false },
    { initial: "S", label: "Sam", active: false },
    { initial: "J", label: "Jo", active: false },
  ];
  return (
    <div className="grid grid-cols-2 gap-2 max-w-[180px] mx-auto" aria-hidden>
      {players.map((p) => (
        <div
          key={p.label}
          className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 ${
            p.active ? "border-primary bg-primary/10" : "border-border/50 bg-background/60"
          }`}
        >
          <span
            className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white flex-shrink-0"
            style={{ background: p.active ? "var(--primary)" : "hsl(var(--muted-foreground))" }}
          >
            {p.initial}
          </span>
          <span className="text-xs font-semibold text-foreground truncate">{p.label}</span>
        </div>
      ))}
    </div>
  );
};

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

          {/* Multiplayer mode */}
          <div className="px-6 pb-3">
            <div className="rounded-xl bg-secondary/60 border border-border/50 p-4">
              <div className="flex items-center gap-2 mb-1">
                <Users className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-bold text-foreground">Up to 4 Players</h3>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed mb-3">
                Battles are no longer just one-on-one — invite up to 3 friends and take turns in a 2, 3 or 4 player game.
              </p>
              <MultiplayerPreview />
            </div>
          </div>

          {/* Turn rotation */}
          <div className="px-6 pb-4">
            <div className="rounded-xl bg-secondary/60 border border-border/50 p-4">
              <div className="flex items-center gap-2 mb-1">
                <Swords className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-bold text-foreground">Fair Turn Rotation</h3>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Play order is shuffled at the start and rotates after each turn. If someone resigns, the rest carry on — the game only ends if all other players resign or someone wins the game!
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
