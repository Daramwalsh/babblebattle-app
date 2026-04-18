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
 * Renders a single empty (no-letter) premium tile using the IDENTICAL
 * styling rules as WordSearchGrid for an empty white tile placed on a
 * premium square. Used in the "What's New" overlay so previews match the
 * game board exactly.
 */
export const PremiumTilePreview = ({ type, size = 44, className }: PremiumTilePreviewProps) => {
  const isStar = type === "3L" || type === "3W";
  const isStroke = type === "2L" || type === "3L";
  const isSolid = type === "2W" || type === "3W";

  // Border colors (match WordSearchGrid premiumBorderClass)
  const borderColor =
    type === "3W" ? "#1E5FD9"
    : type === "2W" ? "#E04B6F"
    : type === "3L" ? "#4A85E8"
    : "#EC7A92"; // 2L

  // Shape colors (match WordSearchGrid solidColor defaults)
  const shapeColor = isStar
    ? (type === "3W" ? "#4B7BD6" : "#7AA0E5")
    : (type === "2L" ? "#F2A8B6" : "#E8869A");

  // Empty-tile (no-letter) baseOpacity from WordSearchGrid
  const shapeOpacity = !isStar
    ? (isSolid ? 0.25 : 0.35)
    : (isSolid ? 0.18 : 0.28);

  // Faint label color (matches empty-premium-tile label in WordSearchGrid)
  const labelColor =
    type === "3W" ? "#4B7BD6"
    : type === "3L" ? "#7AA0E5"
    : type === "2W" ? "#E8869A"
    : "#F2A8B6";

  return (
    <div
      className={cn("relative flex items-center justify-center flex-shrink-0", className)}
      style={{ width: size, height: size }}
    >
      {/* The tile itself — mirrors the WordSearchGrid white tile div */}
      <div
        className={cn(
          "absolute inset-0 flex items-center justify-center box-border rounded",
          "bg-white text-gray-900",
          "shadow-[0_2px_4px_rgba(0,0,0,0.3),0_4px_8px_rgba(0,0,0,0.15)]",
          "border-2"
        )}
        style={{ borderColor }}
      >
        {/* Premium shape behind the label */}
        <div
          className="absolute pointer-events-none flex items-center justify-center"
          style={{ inset: 0, zIndex: 1, opacity: shapeOpacity }}
          aria-hidden
        >
          {isStar ? (
            <div
              style={{
                position: "relative",
                width: "85%",
                height: "85%",
                transform: "translateY(0.02em) rotate(22.5deg)",
              }}
            >
              {isSolid ? (
                <div
                  style={{
                    position: "absolute",
                    top: "-1px",
                    left: "-1px",
                    right: "-1px",
                    bottom: "-1px",
                    backgroundColor: shapeColor,
                    clipPath: STAR_CLIP,
                  }}
                />
              ) : (
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    display: "block",
                    overflow: "visible",
                  }}
                >
                  <polygon
                    points="50,0 64.54,14.90 85.36,14.64 85.10,35.46 100,50 85.10,64.54 85.36,85.36 64.54,85.10 50,100 35.46,85.10 14.64,85.36 14.90,64.54 0,50 14.90,35.46 14.64,14.64 35.46,14.90"
                    fill="none"
                    stroke={shapeColor}
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                    strokeLinejoin="miter"
                  />
                </svg>
              )}
            </div>
          ) : (
            <div
              style={{
                width: "73%",
                height: "73%",
                transform: isStroke ? "translateY(0.01em) rotate(45deg)" : "rotate(45deg)",
                backgroundColor: isSolid ? shapeColor : "transparent",
                border: isStroke ? `2.5px solid ${shapeColor}` : "none",
                borderRadius: "3px",
              }}
            />
          )}
        </div>

        {/* Faint label centered (matches empty premium tile) */}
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
