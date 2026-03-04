import { motion, AnimatePresence } from "framer-motion";

const REACTION_EMOJIS = [
  { emoji: "😡", label: "Angry" },
  { emoji: "🤬", label: "Cursing" },
  { emoji: "😂", label: "Laughing" },
  { emoji: "😢", label: "Crying" },
  { emoji: "👏", label: "Clapping" },
  { emoji: "❤️", label: "Heart" },
];

interface GazumpedOverlayProps {
  visible: boolean;
  onReaction: (emoji: string) => void;
  onDismiss: () => void;
}

const GazumpedOverlay = ({ visible, onReaction, onDismiss }: GazumpedOverlayProps) => {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm rounded"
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
                You've been
              </p>
              <p className="text-4xl sm:text-5xl font-black text-red-500 drop-shadow-[0_0_20px_rgba(239,68,68,0.5)] tracking-tight mt-1">
                GAZUMPED!
              </p>
            </motion.div>

            {/* Reaction bar */}
            <motion.div
              className="flex flex-col items-center gap-2 mt-2"
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.5 }}
            >
              <p className="text-sm font-medium text-white/70">Send a reaction</p>
              <div className="flex gap-2 sm:gap-3">
                {REACTION_EMOJIS.map(({ emoji, label }) => (
                  <motion.button
                    key={label}
                    className="text-3xl sm:text-4xl hover:scale-125 transition-transform active:scale-90 p-1"
                    whileHover={{ scale: 1.2 }}
                    whileTap={{ scale: 0.85 }}
                    onClick={() => onReaction(emoji)}
                    aria-label={label}
                  >
                    {emoji}
                  </motion.button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default GazumpedOverlay;
