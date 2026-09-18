import { motion, AnimatePresence } from "framer-motion";
import { Zap } from "lucide-react";

interface GazumpedNoticeBannerProps {
  notice: { victimName: string; solverName: string } | null;
  onDismiss: () => void;
}

/**
 * Passive banner shown to players NOT involved in a gazump near-miss.
 * Informs them that another player was gazumped — no reaction bar.
 */
const GazumpedNoticeBanner = ({ notice, onDismiss }: GazumpedNoticeBannerProps) => {
  return (
    <AnimatePresence>
      {notice && (
        <motion.div
          className="fixed top-[max(env(safe-area-inset-top),0.5rem)] left-1/2 z-50 -translate-x-1/2"
          initial={{ opacity: 0, y: -30, x: "-50%" }}
          animate={{ opacity: 1, y: 0, x: "-50%" }}
          exit={{ opacity: 0, y: -30, x: "-50%" }}
          transition={{ type: "spring", damping: 20, stiffness: 300 }}
        >
          <button
            onClick={onDismiss}
            className="flex items-center gap-2 rounded-full bg-red-950/90 border border-red-500/50 px-4 py-2 shadow-lg shadow-red-500/20 backdrop-blur-sm"
          >
            <Zap className="w-4 h-4 text-red-400 flex-shrink-0" />
            <p className="text-xs sm:text-sm font-semibold text-red-100 whitespace-nowrap">
              {notice.victimName} was gazumped by {notice.solverName}!
            </p>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default GazumpedNoticeBanner;
