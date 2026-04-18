import { cn } from "@/lib/utils";

export type PremiumTileType = "2L" | "2W" | "3L" | "3W";

interface PremiumTilePreviewProps {
  type: PremiumTileType;
  size?: number;
  className?: string;
}

const STAR_CLIP =
  "polygon(50% 0%, 64.54% 14.90%, 85.36% 14.64%, 85.10% 35.46%, 100% 50%, 85.10% 64.54%, 85.36% 85.36%, 64.54% 85.10%, 50% 100%, 35.46% 85.10%, 14.64% 85.36%, 14.90% 64.54%, 0% 50%, 14.90% 35.46%, 14.64% 14.64%, 35.46% 14.90%)";

/**
 * Renders an EMPTY premium square exactly as it appears on the game board
 * (no white tile placed yet). Mirrors the "!showTile && premiumLabel" branch
 * of WordSearchGrid: gradient background, dark tone-down overlay, faint shape,
 * and centered faint label.
 */
export const PremiumTilePreview = ({ type, size = 44, className }: PremiumTilePreviewProps) => {
  const isDouble = type === "2W" || type === "2L";
  const isTriple = type === "3W" || type === "3L";

  // Background gradient — match WordSearchGrid boardBgColor for each premium square
  const gradient =
    type === "3W" ? "linear-gradient(to bottom right, rgba(34,211,238,0.40), rgba(6,182,212,0.25))"
    : type === "3L" ? "linear-gradient(to bottom right, rgba(34,211,238,0.40), rgba(6,182,212,0.25))"
    : type === "2W" ? "linear-gradient(to bottom right, rgba(253,164,175,0.30), rgba(251,113,133,0.18))"
    : "linear-gradient(to bottom right, rgba(253,164,175,0.30), rgba(251,113,133,0.18))"; // 2L

  // Tint overlay (fillBg in board)
  const fillBg =
    type === "3W" || type === "3L" ? "rgba(96,165,250,0.18)"
    : "rgba(253,206,203,0.22)";

  // Shape colors
  const diamondColor = type === "2L" ? "#F2A8B6" : "#E8869A";
  const starColor = type === "3W" ? "#4B7BD6" : "#7AA0E5";
  const labelColor = isDouble ? diamondColor : starColor;

  return (
    <div
      className={cn("relative flex items-center justify-center flex-shrink-0 rounded overflow-hidden", className)}
      style={{ width: size, height: size, background: gradient }}
    >
      {/* Tint layer */}
      <div className="absolute inset-0" style={{ backgroundColor: fillBg }} aria-hidden />

      {/* Dark tone-down overlay */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ backgroundColor: "rgba(0,0,0,0.4)", zIndex: 3 }}
        aria-hidden
      />

      {/* Diamond shape (2L / 2W) */}
      {isDouble && (
        <div
          className="absolute pointer-events-none flex items-center justify-center"
          style={{ inset: 0, zIndex: 1 }}
          aria-hidden
        >
          <div
            style={{
              width: type === "2L" ? "72%" : "65%",
              height: type === "2L" ? "72%" : "65%",
              transform: "rotate(45deg)",
              backgroundColor: type === "2L" ? "transparent" : diamondColor,
              border: type === "2L" ? `2.5px solid ${diamondColor}` : "none",
              borderRadius: "3px",
              opacity: 0.1,
            }}
          />
        </div>
      )}

      {/* Star shape (3L / 3W) */}
      {isTriple && (
        <div
          className="absolute pointer-events-none flex items-center justify-center"
          style={{ inset: 0, zIndex: 1, opacity: 0.1 }}
          aria-hidden
        >
          <div
            style={{
              position: "relative",
              width: "77%",
              height: "77%",
              transform: "translateY(0.02em) rotate(22.5deg)",
            }}
          >
            {type === "3W" ? (
              <div
                style={{
                  position: "absolute",
                  top: "-1px",
                  left: "-1px",
                  right: "-1px",
                  bottom: "-1px",
                  backgroundColor: starColor,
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
                  points="50,0 64.54,14.90 85.36,14.64 85.10,35.46 100,50 85.10,64.54 85.36,85.36 64.54,85.10 50,100 35.46,85.10 14.64,85.36 14.90,64.54 0,50 14.90,35.46 14.64,14.64 35.46,14.90"
                  fill="none"
                  stroke={starColor}
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="miter"
                />
              </svg>
            )}
          </div>
        </div>
      )}

      {/* Faint label (matches empty premium square) */}
      <span
        className="text-[8px] font-black text-center leading-none relative"
        style={{ color: labelColor, zIndex: 2, opacity: 0.5 }}
      >
        {type}
      </span>
    </div>
  );
};

export default PremiumTilePreview;
