import { useMemo } from "react";
import { History, Info, ZoomIn, ZoomOut, CircleFadingPlus, Skull } from "lucide-react";
import { getCellsForWord } from "@/lib/wordSearchGenerator";
import { getScrabbleLetterValue, getLetterMultiplier, getWordMultiplier } from "@/lib/scrabbleValues";
import type { GameWord } from "@/types/game";
import { getWordLen } from "@/types/game";
import type { BoardCell } from "@/lib/wordSearchGenerator";
import DictionarySearch from "./DictionarySearch";

interface GameToolbarProps {
  activeWordId: string | null;
  words: GameWord[];
  guesses: Map<string, string>;
  guessHistory?: Map<string, Array<import('@/types/game').GuessHistoryEntry>>;
  profiles?: Record<string, { displayName: string; avatarUrl: string | null }>;
  showHistory: boolean;
  onToggleHistory: () => void;
  showDefinition: boolean;
  onToggleDefinition: (word?: string) => void;
  isZoomed: boolean;
  onToggleZoom: () => void;
  dictionary: Set<string>;
  board: BoardCell[][];
  solvedCells: Set<string>;
  confirmedCorrect: Map<string, Map<number, string>>;
  evilMode?: boolean;
}

const GameToolbar = ({ activeWordId, words, guesses, guessHistory, profiles, showHistory, onToggleHistory, showDefinition, onToggleDefinition, isZoomed, onToggleZoom, dictionary, board, solvedCells, confirmedCorrect, evilMode }: GameToolbarProps) => {
  const activeWord = activeWordId ? words.find(w => w.id === activeWordId) : null;

  // Derive word text only when the word is actually solved or all its cells are known via crossovers.
  // Do NOT reveal `activeWord.word` directly — in solo (and freshly-inserted multiplayer) games the
  // unmasked answer is present on the client, but the toolbar must only show it after the player has
  // earned it (is_solved or every position confirmed).
  const activeWordText = useMemo(() => {
    if (!activeWord) return null;
    const cells = getCellsForWord(activeWord.start_row, activeWord.start_col, getWordLen(activeWord), activeWord.direction);
    const confirmed = confirmedCorrect.get(activeWord.id);
    const allKnown = cells.every((c, idx) =>
      solvedCells.has(`${c.row}-${c.col}`) || confirmed?.has(idx)
    );
    if (activeWord.is_solved && activeWord.word) return activeWord.word;
    if (!allKnown) return null;
    // Build text: prefer confirmed letter, fall back to board cell
    return cells.map((c, idx) => confirmed?.get(idx) || board[c.row]?.[c.col]?.letter || '').join('');
  }, [activeWord, board, solvedCells, confirmedCorrect]);

  const guessValue = useMemo(() => {
    if (!activeWord || activeWord.is_solved) return 0;
    const guess = guesses.get(activeWord.id) || '';
    const cells = getCellsForWord(activeWord.start_row, activeWord.start_col, getWordLen(activeWord), activeWord.direction);
    let sum = 0;
    for (let i = 0; i < cells.length; i++) {
      const ch = guess[i];
      if (ch && ch !== ' ') {
        sum += getScrabbleLetterValue(ch) * getLetterMultiplier(cells[i].row, cells[i].col);
      }
    }
    return sum * getWordMultiplier(activeWord.start_row, activeWord.start_col, getWordLen(activeWord), activeWord.direction);
  }, [activeWord, guesses]);

  const hasGuessLetters = activeWord ? (guesses.get(activeWord.id) || '').replace(/ /g, '').length > 0 : false;
  const wordGuesses = activeWord ? (guessHistory?.get(activeWord.id) || []) : [];

  const isSolvedOrFullyCrossed = !!(activeWord && (activeWord.is_solved || activeWordText));

  return (
    <div className="w-full">
      <div className="relative flex items-center justify-between h-10 px-4"
        style={{ background: 'hsl(var(--muted) / 0.7)', borderBottom: '1px solid hsl(var(--border) / 0.5)' }}
      >
        {/* Evil Mode skull — centered on the toolbar */}
        {evilMode && (
          <span title="Evil Mode" aria-label="Evil Mode enabled" className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5 text-white/85">
            <Skull className="h-4 w-4 shrink-0" />
            <span className="text-[10px] font-semibold tracking-wide">EVIL MODE</span>
          </span>
        )}
        {/* Guess score */}
        {!activeWord ? (
          <span className="text-xs font-medium text-white/30">Select a word</span>
        ) : !isSolvedOrFullyCrossed ? (
          <span className="text-xs font-medium text-white/50 tabular-nums whitespace-nowrap flex items-center gap-1.5">
            <CircleFadingPlus className="h-3.5 w-3.5" />
            Guess value: <span className="text-white/80">{hasGuessLetters ? guessValue : '—'}</span>
          </span>
        ) : (
          <span className="text-xs font-medium text-white/50">
            {activeWordText?.toUpperCase()} • {activeWord.points}pts
          </span>
        )}

        {/* Buttons */}
        <div className="flex items-center gap-2">
          {wordGuesses.length > 0 && (
            <button
              onClick={onToggleHistory} aria-label="Guess history" aria-pressed={showHistory}
              className={`flex items-center justify-center rounded-full shadow-md transition-colors border-[3px] border-primary ${showHistory ? 'bg-primary text-black' : 'bg-gray-800/90 hover:bg-gray-700/90 text-white/70'}`}
              style={{ width: 30, height: 30 }}
            >
              <History className="h-3.5 w-3.5" />
            </button>
          )}
          {activeWord && (
            <button
              onClick={onToggleZoom} aria-label={isZoomed ? "Zoom out" : "Zoom in"}
              className={`flex items-center justify-center rounded-full shadow-md transition-colors border-[3px] border-primary ${isZoomed ? 'bg-primary text-black' : 'bg-gray-800/90 hover:bg-gray-700/90 text-white/70'}`}
              style={{ width: 30, height: 30 }}
            >
              {isZoomed ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
            </button>
          )}
          {activeWordText && (
            <button
              onClick={() => onToggleDefinition(activeWordText)} aria-label="Word definition"
              className={`flex items-center justify-center rounded-full shadow-md transition-colors border-[3px] border-primary ${showDefinition ? 'bg-primary text-black' : 'bg-gray-800/90 hover:bg-gray-700/90 text-white/70'}`}
              style={{ width: 30, height: 30 }}
            >
              <Info className="h-3.5 w-3.5" />
            </button>
          )}
          <DictionarySearch dictionary={dictionary} />
        </div>
      </div>
    </div>
  );
};

export default GameToolbar;
