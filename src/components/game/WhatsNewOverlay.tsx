import { useState, useCallback } from "react";
import { X, Sparkles } from "lucide-react";
import babbleBattleLogo from "@/assets/babble-battle-logo.png";

const WHATS_NEW_VERSION = "v2";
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

const STAR_POINTS = "50,0 64.54,14.90 85.36,14.64 85.10,35.46 100,50 85.10,64.54 85.36,85.36 64.54,85.10 50,100 35.46,85.10 14.64,85.36 14.90,64.54 0,50 14.90,35.46 14.64,14.64 35.46,14.90";

const ROSE = "#E8869A";
const ROSE_LIGHT = "#F2A8B6";
const BLUE = "#4B7BD6";
const BLUE_LIGHT = "#7AA0E5";

const PremiumRow = ({
  shape,
  filled,
  color,
  label,
  description,
}: {
  shape: "diamond" | "star";
  filled: boolean;
  color: string;
  label: string;
  description: string;
}) => (
  <div className="flex items-center gap-3">
    <div className="relative flex items-center justify-center rounded bg-gray-900 flex-shrink-0" style={{ width: 40, height: 40 }}>
      {shape === "diamond" ? (
        <div
          style={{
            width: "65%",
            height: "65%",
            transform: "rotate(45deg)",
            backgroundColor: filled ? color : "transparent",
            border: filled ? "none" : `2.5px solid ${color}`,
            borderRadius: "3px",
          }}
        />
      ) : (
        <div style={{ position: "relative", width: "85%", height: "85%", transform: "rotate(22.5deg)" }}>
          {filled ? (
            <div
              style={{
                position: "absolute",
                inset: 0,
                backgroundColor: color,
                clipPath: `polygon(${STAR_POINTS.split(" ").map(p => p.split(",").map(n => n + "%").join(" ")).join(", ")})`,
              }}
            />
          ) : (
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ width: "100%", height: "100%", overflow: "visible" }}>
              <polygon points={STAR_POINTS} fill="none" stroke={color} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
            </svg>
          )}
        </div>
      )}
    </div>
    <div className="flex items-baseline gap-2 min-w-0">
      <span className="text-sm font-black tracking-wide flex-shrink-0" style={{ color }}>{label}</span>
      <span className="text-xs text-muted-foreground">{description}</span>
    </div>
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

          {/* Premium tile shapes */}
          <div className="px-6 pb-4">
            <div className="rounded-xl bg-secondary/60 border border-border/50 p-4">
              <h3 className="text-sm font-bold text-foreground mb-1">New Premium Tile Look</h3>
              <p className="text-xs text-muted-foreground leading-relaxed mb-4">
                Bonus squares now use shapes you can spot at a glance.
              </p>

              <div className="grid grid-cols-4 gap-2 mb-4">
                <PremiumTile shape="diamond" filled={true} color={ROSE} label="2W" />
                <PremiumTile shape="diamond" filled={false} color={ROSE_LIGHT} label="2L" />
                <PremiumTile shape="star" filled={true} color={BLUE} label="3W" />
                <PremiumTile shape="star" filled={false} color={BLUE_LIGHT} label="3L" />
              </div>

              <div className="space-y-1.5 text-xs text-muted-foreground leading-relaxed">
                <p>
                  <span className="font-semibold" style={{ color: ROSE }}>◆ Diamonds</span> = word multipliers.
                </p>
                <p>
                  <span className="font-semibold" style={{ color: BLUE_LIGHT }}>★ Stars</span> = letter multipliers.
                </p>
                <p>
                  <span className="text-foreground font-medium">Solid</span> shapes triple, <span className="text-foreground font-medium">outlined</span> shapes double.
                </p>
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
