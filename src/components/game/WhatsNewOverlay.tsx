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

// Border colors per premium type (matches in-game tile borders)
const BORDER_COLORS: Record<string, string> = {
  "2L": "#EC7A92",
  "2W": "#E04B6F",
  "3L": "#4A85E8",
  "3W": "#1E5FD9",
};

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
}) => {
  const isStar = shape === "star";
  const isStroke = !filled;
  const isSolid = filled;
  // Empty-tile (no letter) opacities, matching WordSearchGrid baseOpacity
  const shapeOpacity = isStar
    ? (isSolid ? 0.18 : 0.28)
    : (isSolid ? 0.25 : 0.35);
  const SIZE = 44;
  const borderColor = BORDER_COLORS[label];
  return (
    <div className="flex items-center gap-3">
      {/* 3D white tile matching in-game empty premium tile */}
      <div
        className="relative flex items-center justify-center flex-shrink-0 rounded box-border"
        style={{
          width: SIZE,
          height: SIZE,
          background: "#FFFFFF",
          border: `2px solid ${borderColor}`,
          boxShadow: "0 2px 4px rgba(0,0,0,0.3), 0 4px 8px rgba(0,0,0,0.15)",
        }}
      >
        {/* Shape behind the label */}
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
          style={{ zIndex: 1, opacity: shapeOpacity }}
        >
          {shape === "diamond" ? (
            <div
              style={{
                width: "73%",
                height: "73%",
                transform: isStroke ? "translateY(0.01em) rotate(45deg)" : "rotate(45deg)",
                backgroundColor: isSolid ? color : "transparent",
                border: isStroke ? `2.5px solid ${color}` : "none",
                borderRadius: "3px",
              }}
            />
          ) : (
            <div style={{ position: "relative", width: "85%", height: "85%", transform: "translateY(0.02em) rotate(22.5deg)" }}>
              {isSolid ? (
                <div
                  style={{
                    position: "absolute",
                    top: "-1px",
                    left: "-1px",
                    right: "-1px",
                    bottom: "-1px",
                    backgroundColor: color,
                    clipPath: `polygon(${STAR_POINTS.split(" ").map(p => p.split(",").map(n => n + "%").join(" ")).join(", ")})`,
                  }}
                />
              ) : (
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }}>
                  <polygon points={STAR_POINTS} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="miter" />
                </svg>
              )}
            </div>
          )}
        </div>
        {/* Faint colored label centered, matches in-game empty premium tile */}
        <span
          className="absolute inset-0 flex items-center justify-center font-black leading-none pointer-events-none"
          style={{ color, opacity: 0.5, zIndex: 2, fontSize: 10 }}
        >
          {label}
        </span>
      </div>
      <div className="flex items-baseline gap-2 min-w-0">
        <span className="text-sm font-black tracking-wide flex-shrink-0" style={{ color }}>{label}</span>
        <span className="text-xs text-muted-foreground">{description}</span>
      </div>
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

          {/* Premium tile shapes */}
          <div className="px-6 pb-4">
            <div className="rounded-xl bg-secondary/60 border border-border/50 p-4">
              <h3 className="text-sm font-bold text-foreground mb-1">New Bonus Tile Look</h3>
              <p className="text-xs text-muted-foreground leading-relaxed mb-4">
                Bonus squares updated to a simpler shape system
              </p>

              <div className="space-y-2.5">
                <PremiumRow shape="diamond" filled={false} color={ROSE_LIGHT} label="2L" description="Double Letter Points" />
                <PremiumRow shape="diamond" filled={true} color={ROSE} label="2W" description="Double Word Points" />
                <PremiumRow shape="star" filled={false} color={BLUE_LIGHT} label="3L" description="Triple Letter Points" />
                <PremiumRow shape="star" filled={true} color={BLUE} label="3W" description="Triple Word Points" />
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
