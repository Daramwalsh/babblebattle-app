import { useState, useEffect, memo } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface TileScoreAnimationProps {
  basePoints: number;
  multiplier: number;
  startDelay: number; // seconds
  negative?: boolean;
}

const TileScoreAnimation = memo(({ basePoints, multiplier, startDelay, negative = false }: TileScoreAnimationProps) => {
  const [floats, setFloats] = useState<Array<{ id: string; text: string }>>([]);
  const [flipAngle, setFlipAngle] = useState(0); // 0 = front, 180 = back

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    let t = startDelay * 1000;
    let floatCounter = 0;

    // Phase 1: Base points float up
    timers.push(setTimeout(() => {
      setFloats(prev => [...prev, { id: `b-${floatCounter++}`, text: `${negative ? '-' : '+'}${basePoints}pt` }]);
    }, t));
    t += 800;

    if (multiplier > 1) {
      // Phase 2: Flip tile top-down to show multiplier label
      timers.push(setTimeout(() => setFlipAngle(180), t));
      t += 500; // wait for flip to complete
      t += 250; // pause so player can see the multiplier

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
      timers.push(setTimeout(() => setFlipAngle(0), t));
    }

    return () => timers.forEach(clearTimeout);
  }, [basePoints, multiplier, startDelay]);

  const multiplierLabel = multiplier === 3 ? '3L' : '2L';
  const multiplierBg = multiplier === 3
    ? '#1565c0'
    : '#2e7d32';

  return (
    <>
      {/* Floating point labels */}
      <AnimatePresence>
        {floats.map((f) => (
          <motion.div
            key={f.id}
            initial={{ opacity: 1, y: 0, x: '-50%' }}
            animate={{ opacity: [1, 1, 0], y: [0, -20, -44] }}
            transition={{
              duration: negative ? 2.2 : 1.4,
              times: negative ? [0, 0.55, 1] : [0, 0.7, 1],
              ease: "easeOut",
            }}

            className="absolute left-1/2 -top-2 z-[100] pointer-events-none"
          >
            <span
              className={`${negative ? '' : 'text-white'} font-extrabold text-sm xs:text-base sm:text-lg whitespace-nowrap`}
              style={{
                color: negative ? '#FF5A52' : undefined,
                textShadow: negative
                  ? '0 1px 6px rgba(0,0,0,0.95)'
                  : '0 1px 6px rgba(0,0,0,0.95), 0 0 12px rgba(0,0,0,0.7)',
              }}
            >
              {f.text}
            </span>
          </motion.div>
        ))}
      </AnimatePresence>

      {/* 3D flip container - covers the tile */}
      {multiplier > 1 && (
        <div
          className="absolute inset-0 z-40 pointer-events-none"
          style={{ perspective: '300px' }}
        >
          <motion.div
            animate={{ rotateX: flipAngle }}
            transition={{ duration: 0.45, ease: "easeInOut" }}
            className="relative w-full h-full"
            style={{ transformStyle: 'preserve-3d' }}
          >
            {/* Front face - covers green tile during flip so it appears to turn */}
            <div
              className="absolute inset-0 rounded"
              style={{ backfaceVisibility: 'hidden' }}
            />
            {/* Back face - multiplier label */}
            <div
              className="absolute inset-0 rounded border-2 border-white/40 flex items-center justify-center"
              style={{
                backfaceVisibility: 'hidden',
                transform: 'rotateX(180deg)',
                backgroundColor: multiplierBg,
              }}
            >
              <span className="text-white font-extrabold text-[9px] xs:text-sm sm:text-lg drop-shadow-md">
                {multiplierLabel}
              </span>
            </div>
          </motion.div>
        </div>
      )}
    </>
  );
});

TileScoreAnimation.displayName = 'TileScoreAnimation';
export default TileScoreAnimation;
