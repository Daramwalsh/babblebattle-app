import { useState, useCallback } from "react";
import { X, ZoomIn, History, Info, Sparkles } from "lucide-react";
import babbleBattleLogo from "@/assets/babble-battle-logo.png";

const WHATS_NEW_VERSION = "v1";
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
          {/* Header with logo */}
          <div className="px-6 pt-5 pb-4 text-center">
            <img src={babbleBattleLogo} alt="BabbleBattle" className="h-10 mx-auto mb-3" />
            <div className="inline-flex items-center gap-2 rounded-full bg-primary/15 px-3 py-1 mb-1">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              <span className="text-xs font-semibold text-primary tracking-wide uppercase">What's New</span>
            </div>
            <p className="text-sm text-muted-foreground mt-1.5">Here's what we've added to improve your game</p>
          </div>

          {/* Feature 1: Premium tile tabs */}
          <div className="px-6 pb-5">
            <div className="rounded-xl bg-secondary/60 border border-border/50 p-4">
              <h3 className="text-sm font-bold text-foreground mb-2">Premium Tile Indicators</h3>
              <p className="text-xs text-muted-foreground leading-relaxed mb-1">
                Coloured tabs now appear on the grid as you type, showing which multipliers apply to each cell.
              </p>
              {/* Realistic example: horizontal word "BLAST" with tabs above */}
              <div className="flex items-center justify-center pt-5">
                <div className="flex gap-[3px]">
                  {([
                    { letter: "B", tab: null },
                    { letter: "L", tab: { label: "2L", bg: "rgb(103 232 249)", textColor: "rgb(30 58 138)" } },
                    { letter: "A", tab: null },
                    { letter: "S", tab: { label: "2W", bg: "rgb(251 113 133)", textColor: "white" } },
                    { letter: "T", tab: null },
                  ] as const).map(({ letter, tab }, i) => (
                    <div key={i} className="relative" style={{ width: 36, height: 36 }}>
                      {/* Tab above tile */}
                      {tab && (
                        <div
                          className="absolute left-0 w-full flex items-center justify-center"
                          style={{
                            bottom: "calc(100% + 3px)",
                            height: 14,
                            backgroundColor: tab.bg,
                            borderRadius: "4px 4px 0 0",
                          }}
                        >
                          <span className="text-[7px] font-black leading-none whitespace-nowrap" style={{ color: tab.textColor }}>{tab.label}</span>
                        </div>
                      )}
                      {/* 3D tile */}
                      <div
                        className="absolute inset-0 flex items-center justify-center rounded border-2 bg-white border-t-white/40 border-l-white/40 border-b-gray-400/60 border-r-gray-400/60"
                        style={{ boxShadow: "0 2px 4px rgba(0,0,0,0.3), 0 4px 8px rgba(0,0,0,0.15)" }}
                      >
                        <span className="text-[17px] font-bold text-gray-900 drop-shadow-sm leading-none">{letter}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <p className="text-[10px] text-muted-foreground text-center mt-4">
                <span style={{ color: "rgb(103 232 249)" }}>●</span> Letter multipliers &nbsp;
                <span style={{ color: "rgb(251 113 133)" }}>●</span> Word multipliers
              </p>
            </div>
          </div>

          {/* Feature 2: Game toolbar */}
          <div className="px-6 pb-6">
            <div className="rounded-xl bg-secondary/60 border border-border/50 p-4">
              <h3 className="text-sm font-bold text-foreground mb-3">Game Toolbar</h3>
              <p className="text-xs text-muted-foreground leading-relaxed mb-3">
                A new toolbar above the keyboard with your guess score and handy tools:
              </p>
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="flex items-center justify-center rounded-full border-[3px] border-primary bg-secondary text-muted-foreground flex-shrink-0" style={{ width: 30, height: 30 }}>
                    <ZoomIn className="h-3.5 w-3.5" />
                  </div>
                  <p className="text-xs text-muted-foreground"><span className="text-foreground font-medium">Zoom</span> — magnifies the selected word</p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center justify-center rounded-full border-[3px] border-primary bg-primary text-primary-foreground flex-shrink-0" style={{ width: 30, height: 30 }}>
                    <History className="h-3.5 w-3.5" />
                  </div>
                  <p className="text-xs text-muted-foreground"><span className="text-foreground font-medium">Guess History</span> — review past guesses with colour-coded feedback</p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center justify-center rounded-full border-[3px] border-primary bg-secondary text-muted-foreground flex-shrink-0" style={{ width: 30, height: 30 }}>
                    <Info className="h-3.5 w-3.5" />
                  </div>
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
