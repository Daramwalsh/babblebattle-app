import { useEffect, useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface EmojiRainProps {
  emoji: string | null;
  onComplete: () => void;
}

interface FallingEmoji {
  id: number;
  emoji: string;
  x: number; // percentage from left
  delay: number;
  duration: number;
  size: number;
  rotation: number;
}

const EmojiRain = ({ emoji, onComplete }: EmojiRainProps) => {
  const [emojis, setEmojis] = useState<FallingEmoji[]>([]);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!emoji) {
      setEmojis([]);
      return;
    }

    const count = 40;
    const generated: FallingEmoji[] = [];
    for (let i = 0; i < count; i++) {
      generated.push({
        id: i,
        emoji,
        x: Math.random() * 100,
        delay: Math.random() * 1.5,
        duration: 2 + Math.random() * 2,
        size: 20 + Math.random() * 24,
        rotation: Math.random() * 360,
      });
    }
    setEmojis(generated);

    const timeout = setTimeout(() => {
      setEmojis([]);
      onCompleteRef.current();
    }, 4500);

    return () => clearTimeout(timeout);
  }, [emoji]);

  return (
    <AnimatePresence>
      {emojis.length > 0 && (
        <div className="fixed inset-0 z-[100] pointer-events-none overflow-hidden">
          {emojis.map((e) => (
            <motion.div
              key={e.id}
              className="absolute select-none"
              style={{
                left: `${e.x}%`,
                fontSize: `${e.size}px`,
                top: -50,
              }}
              initial={{ y: -50, opacity: 1, rotate: 0 }}
              animate={{
                y: window.innerHeight + 50,
                opacity: [1, 1, 0.8, 0],
                rotate: e.rotation,
              }}
              transition={{
                duration: e.duration,
                delay: e.delay,
                ease: "easeIn",
              }}
            >
              {e.emoji}
            </motion.div>
          ))}
        </div>
      )}
    </AnimatePresence>
  );
};

export default EmojiRain;
