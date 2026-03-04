import { memo } from "react";
import { motion } from "framer-motion";

interface WordScoreAnimationProps {
  points: number;
  delay: number; // seconds before animation starts
}

const WordScoreAnimation = memo(({ points, delay }: WordScoreAnimationProps) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 0, scale: 0.5 }}
      animate={{ opacity: [0, 1, 1, 0], y: -48, scale: [0.5, 1.2, 1.1, 1] }}
      transition={{ duration: 2, ease: "easeOut", delay, times: [0, 0.15, 0.5, 1] }}
      className="absolute left-1/2 -top-3 z-[110] pointer-events-none"
      style={{ transform: 'translateX(-50%)' }}
    >
      <span
        className="text-white font-extrabold text-base xs:text-lg sm:text-2xl whitespace-nowrap"
        style={{ textShadow: '0 2px 8px rgba(0,0,0,0.95), 0 0 16px rgba(0,0,0,0.7), 0 0 4px hsl(142, 76%, 36%)' }}
      >
        +{points}pt
      </span>
    </motion.div>
  );
});

WordScoreAnimation.displayName = 'WordScoreAnimation';
export default WordScoreAnimation;
