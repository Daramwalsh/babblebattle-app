import { useState } from "react";
import { X, ZoomIn, History, Info, Sparkles } from "lucide-react";

const WHATS_NEW_VERSION = "v1";
const STORAGE_KEY = `babble_whats_new_dismissed_${WHATS_NEW_VERSION}`;

export function useWhatsNewOverlay() {
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(STORAGE_KEY) === "1");
  const dismiss = () => {
    localStorage.setItem(STORAGE_KEY, "1");
    setDismissed(true);
  };
  return { showWhatsNew: !dismissed, dismissWhatsNew: dismiss };
}

interface WhatsNewOverlayProps {
  onDismiss: () => void;
}

const ToolbarButton = ({ icon: Icon, label, active }: { icon: typeof ZoomIn; label: string; active?: boolean }) => (
  <div className="flex flex-col items-center gap-1.5">
    <div
      className={`flex items-center justify-center rounded-full border-[3px] border-primary shadow-md ${active ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}
      style={{ width: 36, height: 36 }}
    >
      <Icon className="h-4 w-4" />
    </div>
    <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
  </div>
);

const WhatsNewOverlay = ({ onDismiss }: WhatsNewOverlayProps) => {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" style={{ background: "hsla(228, 25%, 6%, 0.85)" }}>
      <div
        className="relative w-full max-w-sm rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
        style={{ maxHeight: "85dvh" }}
      >
        {/* Close button */}
        <button
          onClick={onDismiss}
          className="absolute top-3 right-3 z-10 rounded-full p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Scrollable content */}
        <div className="overflow-y-auto" style={{ maxHeight: "85dvh" }}>
          {/* Header */}
          <div className="px-6 pt-6 pb-4 text-center">
            <div className="inline-flex items-center gap-2 rounded-full bg-primary/15 px-3 py-1 mb-3">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              <span className="text-xs font-semibold text-primary tracking-wide uppercase">What's New</span>
            </div>
            <h2 className="text-xl font-bold text-foreground">New Features</h2>
            <p className="text-sm text-muted-foreground mt-1">Here's what we've added to improve your game</p>
          </div>

          {/* Feature 1: Premium tile tabs */}
          <div className="px-6 pb-5">
            <div className="rounded-xl bg-secondary/60 border border-border/50 p-4">
              <h3 className="text-sm font-bold text-foreground mb-2">Premium Tile Indicators</h3>
              <p className="text-xs text-muted-foreground leading-relaxed mb-3">
                Coloured tabs now appear on the grid as you type, showing you which letter and word multipliers apply to each cell.
              </p>
              <div className="flex items-center gap-2 justify-center">
                {[
                  { label: "2×L", colors: "bg-blue-500 text-white" },
                  { label: "3×L", colors: "bg-sky-400 text-white" },
                  { label: "2×W", colors: "bg-orange-500 text-white" },
                  { label: "3×W", colors: "bg-red-500 text-white" },
                ].map(({ label, colors }) => (
                  <div key={label} className="flex flex-col items-center gap-1">
                    <div className={`rounded px-2 py-0.5 text-[10px] font-bold ${colors}`}>{label}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Feature 2: Game toolbar */}
          <div className="px-6 pb-6">
            <div className="rounded-xl bg-secondary/60 border border-border/50 p-4">
              <h3 className="text-sm font-bold text-foreground mb-2">Game Toolbar</h3>
              <p className="text-xs text-muted-foreground leading-relaxed mb-4">
                A new toolbar sits above the keyboard with your current guess score and handy tools:
              </p>
              <div className="flex items-center justify-center gap-6">
                <ToolbarButton icon={ZoomIn} label="Zoom" />
                <ToolbarButton icon={History} label="History" active />
                <ToolbarButton icon={Info} label="Word Info" />
              </div>
              <div className="mt-4 space-y-2">
                <div className="flex items-start gap-2.5">
                  <ZoomIn className="h-3.5 w-3.5 text-primary mt-0.5 flex-shrink-0" />
                  <p className="text-xs text-muted-foreground"><span className="text-foreground font-medium">Zoom</span> — magnifies the selected word on the grid</p>
                </div>
                <div className="flex items-start gap-2.5">
                  <History className="h-3.5 w-3.5 text-primary mt-0.5 flex-shrink-0" />
                  <p className="text-xs text-muted-foreground"><span className="text-foreground font-medium">Guess History</span> — review past guesses with colour-coded feedback</p>
                </div>
                <div className="flex items-start gap-2.5">
                  <Info className="h-3.5 w-3.5 text-primary mt-0.5 flex-shrink-0" />
                  <p className="text-xs text-muted-foreground"><span className="text-foreground font-medium">Word Info</span> — see definitions for solved words</p>
                </div>
              </div>
            </div>
          </div>

          {/* Dismiss button */}
          <div className="px-6 pb-6">
            <button
              onClick={onDismiss}
              className="w-full rounded-xl bg-primary text-primary-foreground font-semibold py-3 text-sm hover:bg-primary/90 transition-colors"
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
