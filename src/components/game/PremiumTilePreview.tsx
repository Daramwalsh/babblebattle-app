import { cn } from "@/lib/utils";

export type PremiumTileType = "2L" | "2W" | "3L" | "3W";

interface PremiumTilePreviewProps {
  type: PremiumTileType;
  size?: number;
  className?: string;
}

const STAR_CLIP =
  "polygon(50% 0%, 64.54% 14.90%, 85.36% 14.64%, 85.10% 35.46%, 100% 50%, 85.10% 64.54%, 85.36% 85.36%, 64.54% 85.10%, 50% 100%, 35.46% 85.10%, 14.64% 85.36%, 14.90% 64.54%, 0% 50%, 14.90% 35.46%, 14.64% 14.64%, 35.46% 14.90%)";

const STAR_POINTS =
  "50,0 64.54,14.90 85.36,14.64 85.10,35.46 100,50 85.10,64.54 85.36,85.36 64.54,85.10 50,100 35.46,85.10 14.64,85.36 14.90,64.54 0,50 14.90,35.46 14.64,14.64 35.46,14.90";

// Border colors per premium type (matching WordSearchGrid premiumBorderClass)
const BORDER_COLORS: Record<PremiumTileType, string> = {
  "3W": "#1E5FD9",
  "3L": "#4A85E8",
  "2W": "#8B1E3F",
  "2L": "#EC7A92",
};

/**
 * Renders an empty white premium tile exactly as it appears on the game board
 * when a tile has been placed but has no letter (`showTile && !letter` branch
 * of WordSearchGrid, lines 675–805): white background, colored 2px border,
 * 3D drop shadow, premium shape behind, and faint centered label.
 */
export const PremiumTilePreview = ({ type, size = 44, className }: PremiumTilePreviewProps) => {
  const isStar = type === "3L" || type === "3W";
  const isStroke = type === "2L" || type === "3L";
  const isSolid = type === "2W" || type === "3W";

  const solidColor = isStar
    ? type === "3W" ? "#4B7BD6" : "#7AA0E5"
    : type === "2L" ? "#F2A8B6" : "#E8869A";
  const strokeColor = solidColor;
  const labelColor = solidColor;

  // Empty white-tile shape opacities (no letter)
  const baseOpacity = isStar
    ? (isSolid ? 0.18 : 0.28)
    : (isSolid ? 0.25 : 0.35);

  return (
    <div
      className={cn("relative flex-shrink-0", className)}
      style={{ width: size, height: size }}
    >
      <div
        className="absolute inset-0 flex items-center justify-center box-border rounded border-2 bg-white shadow-[0_2px_4px_rgba(0,0,0,0.3),0_4px_8px_rgba(0,0,0,0.15)]"
        style={{ borderColor: BORDER_COLORS[type] }}
      >
        {/* Premium shape behind the label */}
        {isStar ? (
          <div
            className="absolute pointer-events-none flex items-center justify-center"
            style={{ inset: 0, zIndex: 1, opacity: baseOpacity }}
            aria-hidden
          >
            <div style={{ position: "relative", width: "85%", height: "85%", transform: "translateY(0.02em) rotate(22.5deg)" }}>
              {isSolid ? (
                <div
                  style={{
                    position: "absolute",
                    top: "-1px",
                    left: "-1px",
                    right: "-1px",
                    bottom: "-1px",
                    backgroundColor: solidColor,
                    clipPath: STAR_CLIP,
                  }}
                />
              ) : (
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", overflow: "visible" }}
                >
                  <polygon
                    points={STAR_POINTS}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                    strokeLinejoin="miter"
                  />
                </svg>
              )}
            </div>
          </div>
        ) : (
          <div
            className="absolute pointer-events-none flex items-center justify-center rounded"
            style={{ inset: 0, zIndex: 1 }}
            aria-hidden
          >
            <div
              style={{
                width: "73%",
                height: "73%",
                transform: isStroke ? "translateY(0.01em) rotate(45deg)" : "rotate(45deg)",
                backgroundColor: isSolid ? solidColor : "transparent",
                border: isStroke ? `2.5px solid ${strokeColor}` : "none",
                borderRadius: "3px",
                opacity: baseOpacity,
              }}
            />
          </div>
        )}

        {/* Faint centered label */}
        <span
          className="absolute inset-0 flex items-center justify-center text-[8px] font-black leading-none pointer-events-none"
          style={{ color: labelColor, opacity: 0.5, zIndex: 2 }}
        >
          {type}
        </span>
      </div>
    </div>
  );
};

export default PremiumTilePreview;
