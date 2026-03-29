import { motion, AnimatePresence } from "framer-motion";
import { useEffect } from "react";

interface MultiplierFlashProps {
  multiplier: 2 | 3 | null;
  onComplete: () => void;
}

const DOUBLE_LETTERS = "DOUBLE POINTS!".split("");
const TRIPLE_LETTERS = "TRIPLE POINTS!".split("");

const MultiplierFlash = ({ multiplier, onComplete }: MultiplierFlashProps) => {
  useEffect(() => {
    if (!multiplier) return;
    const timer = setTimeout(onComplete, 2200);
    return () => clearTimeout(timer);
  }, [multiplier, onComplete]);

  const letters = multiplier === 3 ? TRIPLE_LETTERS : DOUBLE_LETTERS;

  // Rose/coral palette matching 2W/3W board squares
  const color = multiplier === 3
    ? "#fb7185"   // rose-400 (3W tile color)
    : "#fda4af";  // rose-300 (2W tile color)
  const glowColor = multiplier === 3
    ? "rgba(251, 113, 133, 0.5)"
    : "rgba(253, 164, 175, 0.5)";
  const strokeColor = multiplier === 3
    ? "rgba(255, 200, 210, 0.7)"
    : "rgba(255, 220, 225, 0.7)";

  return (
    <AnimatePresence>
      {multiplier && (
        <motion.div
          className="absolute inset-0 z-[200] flex items-center justify-center pointer-events-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
        >
          <div className="flex flex-wrap justify-center">
            {letters.map((letter, i) => (
              <motion.span
                key={`${multiplier}-${i}`}
                className="text-3xl sm:text-4xl font-black"
                style={{
                  color,
                  WebkitTextStroke: `1px ${strokeColor}`,
                  textShadow: `0 0 20px ${glowColor}, 0 0 40px ${glowColor}, 0 0 8px ${strokeColor}`,
                  display: "inline-block",
                }}
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{
                  opacity: [0, 1, 1, 1],
                  scale: [0.5, 1.4, 1, 1],
                }}
                transition={{
                  delay: 0.1 + i * 0.05,
                  duration: 0.4,
                  ease: "easeOut",
                }}
              >
                {letter === " " ? "\u00A0" : letter}
              </motion.span>
            ))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default MultiplierFlash;
