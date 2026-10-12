import { Button } from "@/components/ui/button";
import { Delete, CheckCircle } from "lucide-react";
import { useRef, useState, useEffect, useCallback } from "react";

interface KeyboardProps {
  onKeyPress: (key: string) => void;
  onBackspace: () => void;
  onEnter: () => void;
  usedKeys?: Map<string, 'correct' | 'present' | 'absent' | 'purple'>;
  exhaustedKeys?: Set<string>;
  disabled?: boolean;
}

const KEYBOARD_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['ENTER', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'BACK']
];

const LETTER_POINTS: Record<string, number> = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5,
  L: 1, M: 3, N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4,
  W: 4, X: 8, Y: 4, Z: 10,
};

export const Keyboard = ({ onKeyPress, onBackspace, onEnter, usedKeys = new Map(), exhaustedKeys, disabled = false }: KeyboardProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [keySize, setKeySize] = useState(0);

  const computeKeySize = useCallback(() => {
    if (!containerRef.current) return;
    const containerWidth = containerRef.current.clientWidth;
    const containerHeight = containerRef.current.clientHeight;
    // Top row has 10 keys with gaps
    const gap = window.innerWidth >= 640 ? 4 : 2; // sm:gap-1 vs gap-0.5
    const rowGap = window.innerWidth >= 640 ? 4 : 2;
    const keyWidthBased = (containerWidth - gap * 9) / 10;
    // Height based: 3 rows with gaps
    const keyHeightBased = (containerHeight - rowGap * 2) / 3;
    // Use the smaller to keep square, but don't exceed available height
    setKeySize(Math.floor(Math.min(keyWidthBased, keyHeightBased)));
  }, []);

  useEffect(() => {
    computeKeySize();
    const observer = new ResizeObserver(computeKeySize);
    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [computeKeySize]);

  const getKeyStyle = (key: string) => {
    const status = usedKeys.get(key);
    if (!status) return "bg-white hover:bg-white/90 text-black";

    switch (status) {
      case 'correct':
        return "bg-green-500 hover:bg-green-600 text-white";
      case 'present':
        return "bg-orange-500 hover:bg-orange-600 text-white";
      case 'purple':
        return "bg-purple-500 hover:bg-purple-600 text-white";
      case 'absent':
        return "bg-gray-500 hover:bg-gray-600 text-white";
      default:
        return "bg-muted hover:bg-muted/80";
    }
  };

  const [pressedKey, setPressedKey] = useState<string | null>(null);

  const handleKeyClick = (key: string) => {
    if (disabled) return;
    if (key !== 'ENTER' && key !== 'BACK' && exhaustedKeys?.has(key)) return;

    setPressedKey(key);
    setTimeout(() => setPressedKey(null), 150);

    if (key === 'ENTER') {
      onEnter();
    } else if (key === 'BACK') {
      onBackspace();
    } else {
      onKeyPress(key);
    }
  };

  return (
    <div ref={containerRef} className="w-full max-w-2xl mx-auto flex flex-col gap-0.5 sm:gap-1 h-full select-none">
      {KEYBOARD_ROWS.map((row, rowIdx) => (
        <div key={rowIdx} className="flex justify-center gap-0.5 sm:gap-1">
          {row.map((key) => {
            const isExhausted = key !== 'ENTER' && key !== 'BACK' && exhaustedKeys?.has(key);
            return (
            <Button
              key={key}
              onClick={() => handleKeyClick(key)}
              disabled={disabled || isExhausted}
              style={{
                height: keySize > 0 ? `${keySize}px` : undefined,
                minHeight: '2rem',
                transition: 'transform 0.08s ease-out, box-shadow 0.15s ease-out',
                transform: pressedKey === key ? 'scale(0.9)' : 'scale(1)',
                boxShadow: pressedKey === key
                  ? '0 0 12px 3px rgba(239, 68, 68, 0.5)'
                  : '0 2px 3px rgba(0,0,0,0.3), 0 4px 6px rgba(0,0,0,0.12), inset 0 1px 0 rgba(255,255,255,0.3)',
              }}
              className={`
                font-bold text-base sm:text-lg relative flex-1 min-w-0 p-0 select-none
                rounded-md border-2
                ${key === 'ENTER'
                  ? 'flex-[1.5] bg-primary hover:bg-primary/90 text-primary-foreground border-t-primary/70 border-l-primary/60 border-b-primary/120 border-r-primary/120'
                  : key === 'BACK'
                    ? 'flex-[1.5] border-t-white/90 border-l-white/80 border-b-gray-300 border-r-gray-300'
                    : 'border-t-white/90 border-l-white/80 border-b-gray-300 border-r-gray-300'
                }
                ${key !== 'ENTER' && key !== 'BACK' ? getKeyStyle(key) : key === 'BACK' ? getKeyStyle(key) : ''}
                ${isExhausted ? 'opacity-50 cursor-not-allowed overflow-hidden' : ''}
                active:scale-90
              `}
              variant="secondary"
              aria-label={key === "ENTER" ? "Submit guess" : key === "BACK" ? "Delete letter" : key}
            >
              {key === 'BACK' ? <Delete className="h-3.5 w-3.5 sm:h-4 sm:w-4 pointer-events-none text-primary" /> : 
               key === 'ENTER' ? <CheckCircle className="h-4 w-4 sm:h-5 sm:w-5 pointer-events-none" /> : key}
              {LETTER_POINTS[key] !== undefined && (
                <span className="absolute top-[2px] right-[2px] sm:top-1 sm:right-1 text-[11px] sm:text-[13px] font-bold opacity-70 leading-none pointer-events-none">
                  {LETTER_POINTS[key]}
                </span>
              )}
              {isExhausted && (
                <span
                  aria-hidden
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background: 'linear-gradient(to top right, transparent calc(50% - 2px), rgba(107, 114, 128, 0.6) calc(50% - 2px), rgba(107, 114, 128, 0.6) calc(50% + 2px), transparent calc(50% + 2px))',
                  }}
                />
              )}
            </Button>
            );
          })}
        </div>
      ))}
    </div>
  );
};
