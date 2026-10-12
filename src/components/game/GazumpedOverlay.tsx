import { useEscapeKey } from "@/hooks/useEscapeKey";
import { motion, AnimatePresence } from "framer-motion";

const REACTION_EMOJIS = [
  { emoji: "😡", label: "Angry" },
  { emoji: "🤬", label: "Cursing" },
  { emoji: "😂", label: "Laughing" },
  { emoji: "😢", label: "Crying" },
  { emoji: "👏", label: "Clapping" },
  { emoji: "❤️", label: "Heart" },
];

const GAZUMPED_LETTERS = "GAZUMPED!".split("");

export interface GazumpedNotice {
  victimName: string;
  solverName: string;
}

interface GazumpedOverlayProps {
  visible: boolean;
  /**
   * When set, the overlay is shown in "spectator" mode: it tells players who
   * were NOT involved in the near-miss that someone else was gazumped.
   * Same full-screen style, different message, and no reaction bar.
   */
  notice?: GazumpedNotice | null;
  onReaction?: (emoji: string) => void;
  onDismiss: () => void;
}

const GazumpedOverlay = ({ visible, notice, onReaction, onDismiss }: GazumpedOverlayProps) => {
  const isNotice = !!notice;
  useEscapeKey(onDismiss, visible);
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Gazumped"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          onClick={onDismiss}
        >
          <motion.div
            className="flex flex-col items-center gap-4 px-6 py-5"
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.7, opacity: 0 }}
            transition={{ type: "spring", damping: 15, stiffness: 300, delay: 0.1 }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Gazumped message */}
            <motion.div
              className="text-center"
              initial={{ y: -20 }}
              animate={{ y: 0 }}
              transition={{ type: "spring", damping: 12, delay: 0.2 }}
            >
              <p className="text-3xl sm:text-4xl font-black text-white drop-shadow-lg tracking-tight">
                {isNotice ? `${notice!.victimName} was` : "You've been"}
              </p>
              <div className="flex justify-center mt-1">
                {GAZUMPED_LETTERS.map((letter, i) => (
                  <motion.span
                    key={i}
                    className="text-4xl sm:text-5xl font-black tracking-tight"
                    style={{
                      color: "#ef4444",
                      WebkitTextStroke: "1px rgba(252, 165, 165, 0.7)",
                      textShadow:
                        "0 0 20px rgba(239, 68, 68, 0.5), 0 0 40px rgba(239, 68, 68, 0.3), 0 0 8px rgba(252, 165, 165, 0.4)",
                      display: "inline-block",
                    }}
                    animate={{
                      scale: [1, 1.35, 1],
                    }}
                    transition={{
                      delay: 0.4 + i * 0.07,
                      duration: 0.35,
                      ease: "easeInOut",
                    }}
                  >
                    {letter}
                  </motion.span>
                ))}
              </div>
              {isNotice && (
                <p className="text-2xl sm:text-3xl font-black text-white drop-shadow-lg tracking-tight mt-1">
                  by {notice!.solverName}!
                </p>
              )}
            </motion.div>

            {/* Reaction bar — victim only */}
            {!isNotice && (
              <motion.div
                className="flex flex-col items-center gap-2 mt-2"
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.5 }}
              >
                <p className="text-sm font-medium text-white/70">Send a reaction</p>
                <div className="flex gap-3 bg-black/50 backdrop-blur-sm rounded-full px-5 py-3">
                  {REACTION_EMOJIS.map(({ emoji, label }) => (
                    <motion.button
                      key={label}
                      className="text-3xl sm:text-4xl bg-white/10 rounded-full w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center active:bg-white/25 transition-colors"
                      whileTap={{ scale: 0.8 }}
                      onClick={() => onReaction?.(emoji)}
                      aria-label={label}
                    >
                      {emoji}
                    </motion.button>
                  ))}
                </div>
              </motion.div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default GazumpedOverlay;
