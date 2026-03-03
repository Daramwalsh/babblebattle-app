import { useState, useEffect, memo } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface TileScoreAnimationProps {
  basePoints: number;
  multiplier: number;
  startDelay: number; // seconds
}

const TileScoreAnimation = memo(({ basePoints, multiplier, startDelay }: TileScoreAnimationProps) => {
  const [floats, setFloats] = useState<Array<{ id: string; text: string }>>([]);
  const [isFlipped, setIsFlipped] = useState(false);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    let t = startDelay * 1000;
    let floatCounter = 0;

    // Phase 1: Base points float up
    timers.push(setTimeout(() => {
      setFloats(prev => [...prev, { id: `b-${floatCounter++}`, text: `+${basePoints}pt` }]);
    }, t));
    t += 800;

    if (multiplier > 1) {
      // Phase 2: Flip tile to show multiplier label
      timers.push(setTimeout(() => setIsFlipped(true), t));
      t += 350;

      // Phase 3: Extra "+1pt" floats (total = base*mult - base)
      const extraPoints = (basePoints * multiplier) - basePoints;
      for (let i = 0; i < extraPoints; i++) {
        const capturedT = t;
        timers.push(setTimeout(() => {
          setFloats(prev => [...prev, { id: `e-${floatCounter++}`, text: '+1pt' }]);
        }, capturedT));
        t += 150;
      }
      t += 450; // let last float finish

      // Phase 4: Flip back
      timers.push(setTimeout(() => setIsFlipped(false), t));
    }

    return () => timers.forEach(clearTimeout);
  }, [basePoints, multiplier, startDelay]);

  const multiplierLabel = multiplier === 3 ? '3L' : '2L';
  // Vibrant navy blue for TL, vibrant forest green for DL
  const multiplierBg = multiplier === 3
    ? 'bg-[#1565c0]'
    : 'bg-[#2e7d32]';

  return (
    <>
      {/* Floating point labels */}
      <AnimatePresence>
        {floats.map((f) => (
          <motion.div
            key={f.id}
            initial={{ opacity: 1, y: 0, x: '-50%' }}
            animate={{ opacity: 0, y: -28 }}
            transition={{ duration: 0.65, ease: "easeOut" }}
            className="absolute left-1/2 -top-1 z-50 pointer-events-none"
          >
            <span
              className="text-white font-extrabold text-[9px] xs:text-[11px] sm:text-xs whitespace-nowrap"
              style={{ textShadow: '0 1px 4px rgba(0,0,0,0.95), 0 0 10px rgba(0,0,0,0.6)' }}
            >
              {f.text}
            </span>
          </motion.div>
        ))}
      </AnimatePresence>

      {/* Multiplier overlay (flip in/out) */}
      <AnimatePresence>
        {isFlipped && (
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            exit={{ scaleX: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className={`absolute inset-0 z-40 flex items-center justify-center rounded border-2 border-white/40 ${multiplierBg}`}
            style={{ transformOrigin: 'center', backfaceVisibility: 'hidden' }}
          >
            <span className="text-white font-extrabold text-[9px] xs:text-sm sm:text-lg drop-shadow-md">
              {multiplierLabel}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
});

TileScoreAnimation.displayName = 'TileScoreAnimation';
export default TileScoreAnimation;
