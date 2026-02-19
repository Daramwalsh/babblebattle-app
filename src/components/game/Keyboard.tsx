import { Button } from "@/components/ui/button";
import { Delete } from "lucide-react";

interface KeyboardProps {
  onKeyPress: (key: string) => void;
  onBackspace: () => void;
  onEnter: () => void;
  usedKeys?: Map<string, 'correct' | 'present' | 'absent'>;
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

export const Keyboard = ({ onKeyPress, onBackspace, onEnter, usedKeys = new Map(), disabled = false }: KeyboardProps) => {
  const getKeyStyle = (key: string) => {
    const status = usedKeys.get(key);
    if (!status) return "bg-muted hover:bg-muted/80";

    switch (status) {
      case 'correct':
        return "bg-green-500 hover:bg-green-600 text-white";
      case 'present':
        return "bg-orange-500 hover:bg-orange-600 text-white";
      case 'absent':
        return "bg-gray-500 hover:bg-gray-600 text-white";
      default:
        return "bg-muted hover:bg-muted/80";
    }
  };

  const handleKeyClick = (key: string) => {
    if (disabled) return;

    if (key === 'ENTER') {
      onEnter();
    } else if (key === 'BACK') {
      onBackspace();
    } else {
      onKeyPress(key);
    }
  };

  return (
    <div className="w-full max-w-2xl mx-auto flex flex-col gap-0.5 sm:gap-1 h-full">
      {KEYBOARD_ROWS.map((row, rowIdx) => (
        <div key={rowIdx} className="flex justify-center gap-0.5 sm:gap-1 flex-1 min-h-0">
          {row.map((key) => (
            <Button
              key={key}
              onClick={() => handleKeyClick(key)}
              disabled={disabled}
              className={`
                min-h-[2rem] sm:min-h-[2.5rem] h-full font-semibold text-xs sm:text-sm relative flex-1 min-w-0 rounded-sm
                ${key === 'ENTER' || key === 'BACK' ? 'flex-[1.5] rounded-md' : ''}
                ${getKeyStyle(key)}
              `}
              variant="secondary"
            >
              {key === 'BACK' ? <Delete className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : key}
              {LETTER_POINTS[key] !== undefined && (
                <span className="absolute top-0.5 right-0.5 sm:top-1 sm:right-1 text-[6px] sm:text-[7px] font-bold opacity-70 leading-none">
                  {LETTER_POINTS[key]}
                </span>
              )}
            </Button>
          ))}
        </div>
      ))}
    </div>
  );
};
