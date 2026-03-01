import { useRef, useState, useLayoutEffect, useMemo } from "react";
import { cn } from "@/lib/utils";
import type { BoardCell } from "@/lib/wordSearchGenerator";
import { getCellsForWord } from "@/lib/wordSearchGenerator";

interface GameWord {
  id: string;
  word: string;
  start_row: number;
  start_col: number;
  direction: string;
  is_solved: boolean;
  solved_by_user_id: string | null;
  points: number;
}

interface WordSearchGridProps {
  board: BoardCell[][];
  solvedCells: Set<string>;
  onCellClick: (row: number, col: number) => void;
  wordCells: Set<string>;
  activeWordId: string | null;
  words: GameWord[];
  guesses: Map<string, string>;
  letterFeedback: Map<string, Map<number, 'correct' | 'present' | 'absent'>>;
  previousGuesses: Map<string, string>;
  previousFeedback: Map<string, Map<number, 'correct' | 'present' | 'absent'>>;
}

// ─── Module-level premium square sets for O(1) lookup ───
const TRIPLE_WORD = new Set([
  "0-0", "0-7", "0-14", "7-0", "7-14", "14-0", "14-7", "14-14"
]);
const DOUBLE_WORD = new Set([
  "1-1", "2-2", "3-3", "4-4",
  "1-13", "2-12", "3-11", "4-10",
  "13-1", "12-2", "11-3", "10-4",
  "13-13", "12-12", "11-11", "10-10"
]);
const TRIPLE_LETTER = new Set([
  "1-5", "1-9", "5-1", "5-5", "5-9", "5-13",
  "9-1", "9-5", "9-9", "9-13", "13-5", "13-9"
]);
const DOUBLE_LETTER = new Set([
  "0-3", "0-11", "2-6", "2-8", "3-0", "3-7", "3-14",
  "6-2", "6-6", "6-8", "6-12", "7-3", "7-11",
  "8-2", "8-6", "8-8", "8-12", "11-0", "11-7", "11-14",
  "12-6", "12-8", "14-3", "14-11"
]);

// ─── Shared crossover feedback evaluator ───
// Evaluates crossover color for a letter at a cell that intersects multiple words.
// Returns 'correct' | 'present' | 'both-present' | 'absent'.
function evaluateCrossoverFeedback(
  letter: string,
  intersecting: Array<{ word: GameWord; cellIndex: number }>,
  previousFeedback: Map<string, Map<number, 'correct' | 'present' | 'absent'>>
): 'correct' | 'present' | 'both-present' | 'absent' {
  let correctForAny = false;
  let presentInCount = 0;

  for (const { word, cellIndex } of intersecting) {
    // Check position-correct in any crossing word
    if (letter.toUpperCase() === word.word[cellIndex]?.toUpperCase()) {
      correctForAny = true;
      break;
    }
    // Check if letter is still available in this crossing word after accounting for solved positions
    const storedFb = previousFeedback.get(word.id)?.get(cellIndex);
    {
      const upperLetter = letter.toUpperCase();
      const targetLetters = word.word.toUpperCase().split('');
      let totalCount = targetLetters.filter(l => l === upperLetter).length;

      // Subtract positions already confirmed correct for this letter
      const wordFeedback = previousFeedback.get(word.id);
      if (wordFeedback) {
        for (let i = 0; i < targetLetters.length; i++) {
          if (targetLetters[i] === upperLetter && wordFeedback.get(i) === 'correct') {
            totalCount--;
          }
        }
      }

      if (totalCount > 0) {
        presentInCount++;
      }
    }
  }

  if (correctForAny) return 'correct';
  if (presentInCount >= 2) return 'present';       // Orange: present in both directions
  if (presentInCount === 1) return 'both-present';  // Purple: present in only one direction
  return 'absent';
}

export const WordSearchGrid = ({
  board,
  solvedCells,
  onCellClick,
  wordCells,
  activeWordId,
  words,
  guesses,
  letterFeedback,
  previousGuesses,
  previousFeedback
}: WordSearchGridProps) => {
  const gridRef = useRef<HTMLDivElement>(null);
  const [overlayStyle, setOverlayStyle] = useState<React.CSSProperties | null>(null);

  // ─── Pre-computed cell-to-word map for O(1) lookups ───
  const cellToWordMap = useMemo(() => {
    const map = new Map<string, Array<{ word: GameWord; cellIndex: number }>>();
    for (const word of words) {
      const cells = getCellsForWord(word.start_row, word.start_col, word.word, word.direction);
      cells.forEach((cell, idx) => {
        const key = `${cell.row}-${cell.col}`;
        const arr = map.get(key) || [];
        arr.push({ word, cellIndex: idx });
        map.set(key, arr);
      });
    }
    return map;
  }, [words]);

  // Find active word cells using the pre-computed map
  const activeWordCells = useMemo(() => {
    if (!activeWordId) return new Set<string>();
    const result = new Set<string>();
    for (const [key, entries] of cellToWordMap) {
      if (entries.some(e => e.word.id === activeWordId)) {
        result.add(key);
      }
    }
    return result;
  }, [activeWordId, cellToWordMap]);

  const activeWordBounds = useMemo(() => {
    if (!activeWordId) return null;
    const activeWord = words.find(w => w.id === activeWordId);
    if (!activeWord) return null;

    const cells = getCellsForWord(activeWord.start_row, activeWord.start_col, activeWord.word, activeWord.direction);
    if (cells.length === 0) return null;

    const rows = cells.map(c => c.row);
    const cols = cells.map(c => c.col);

    return {
      minRow: Math.min(...rows),
      maxRow: Math.max(...rows),
      minCol: Math.min(...cols),
      maxCol: Math.max(...cols),
      cells
    };
  }, [activeWordId, words]);

  // Measure actual cell positions from the DOM for pixel-perfect overlay
  useLayoutEffect(() => {
    if (!activeWordBounds || !gridRef.current) {
      setOverlayStyle(null);
      return;
    }

    const grid = gridRef.current;
    const gridRect = grid.getBoundingClientRect();

    const topLeftCell = grid.querySelector(`[data-cell="${activeWordBounds.minRow}-${activeWordBounds.minCol}"]`);
    const bottomRightCell = grid.querySelector(`[data-cell="${activeWordBounds.maxRow}-${activeWordBounds.maxCol}"]`);

    if (!topLeftCell || !bottomRightCell) {
      setOverlayStyle(null);
      return;
    }

    const tlRect = topLeftCell.getBoundingClientRect();
    const brRect = bottomRightCell.getBoundingClientRect();

    setOverlayStyle({
      position: 'absolute',
      top: tlRect.top - gridRect.top - 2,
      left: tlRect.left - gridRect.left - 2,
      width: brRect.right - tlRect.left + 4,
      height: brRect.bottom - tlRect.top + 4,
      border: '3px solid hsl(var(--primary))',
      borderRadius: '0.5rem',
      pointerEvents: 'none',
      zIndex: 20,
    });
  }, [activeWordBounds?.minRow, activeWordBounds?.maxRow, activeWordBounds?.minCol, activeWordBounds?.maxCol]);

  // Determine premium square type based on position — O(1) Set lookups
  const getPremiumSquare = (row: number, col: number) => {
    if (row === 7 && col === 7) return 'center';
    const key = `${row}-${col}`;
    if (TRIPLE_WORD.has(key)) return 'triple-word';
    if (DOUBLE_WORD.has(key)) return 'double-word';
    if (TRIPLE_LETTER.has(key)) return 'triple-letter';
    if (DOUBLE_LETTER.has(key)) return 'double-letter';
    return 'normal';
  };

  // Get letter and feedback for a cell
  const getCellContent = (rowIdx: number, colIdx: number) => {
    const cellKey = `${rowIdx}-${colIdx}`;
    const cellEntries = cellToWordMap.get(cellKey) || [];

    // First priority: Check if this cell belongs to the ACTIVE word
    if (activeWordId) {
      const activeEntry = cellEntries.find(e => e.word.id === activeWordId);
      if (activeEntry && !activeEntry.word.is_solved) {
        const { word: activeWord, cellIndex } = activeEntry;

        // Check if this cell is a crossover with a SOLVED word — always show as green/locked
        const solvedCross = cellEntries.find(e => e.word.is_solved && e.word.id !== activeWordId);
        if (solvedCross) {
          return { letter: solvedCross.word.word[solvedCross.cellIndex], feedback: 'correct' as const, isPrevious: false };
        }

        // Check if this position had 'correct' feedback from a previous guess on THIS word
        const prevFb = previousFeedback.get(activeWord.id);
        const prevGuessOwn = previousGuesses.get(activeWord.id) || '';
        if (prevFb?.get(cellIndex) === 'correct' && prevGuessOwn[cellIndex] && prevGuessOwn[cellIndex] !== ' ') {
          return { letter: prevGuessOwn[cellIndex], feedback: 'correct' as const, isPrevious: false };
        }

        // Check if an INTERSECTING unsolved word has green feedback at this crossover position
        for (const entry of cellEntries) {
          if (entry.word.is_solved || entry.word.id === activeWordId) continue;
          const otherPrevFb = previousFeedback.get(entry.word.id);
          const otherPrevGuess = previousGuesses.get(entry.word.id) || '';
          if (otherPrevFb?.get(entry.cellIndex) === 'correct' && otherPrevGuess[entry.cellIndex] && otherPrevGuess[entry.cellIndex] !== ' ') {
            return { letter: otherPrevGuess[entry.cellIndex], feedback: 'correct' as const, isPrevious: false };
          }
        }

        const guess = guesses.get(activeWord.id) || '';

        // Show current guess if available (no feedback while typing)
        if (guess[cellIndex] && guess[cellIndex] !== ' ') {
          return {
            letter: guess[cellIndex],
            feedback: undefined,
            isPrevious: false
          };
        }

        // Show previous guess at 30% opacity if no current guess
        const prevGuessStr = previousGuesses.get(activeWord.id) || '';
        const prevFeedbackMap = previousFeedback.get(activeWord.id);
        if (prevGuessStr[cellIndex] && prevGuessStr[cellIndex] !== ' ') {
          let activeFb = prevFeedbackMap?.get(cellIndex);
          // Defensive: if the letter matches the target at this position, it's correct
          if (!activeFb || activeFb !== 'correct') {
            if (prevGuessStr[cellIndex].toUpperCase() === activeWord.word[cellIndex]?.toUpperCase()) {
              activeFb = 'correct';
            }
          }
          // Use shared crossover feedback evaluator for present → purple/orange logic
          if (activeFb === 'present') {
            const crossingEntries = cellEntries.filter(e => !e.word.is_solved && e.word.id !== activeWordId);
            if (crossingEntries.length > 0) {
              const crossResult = evaluateCrossoverFeedback(
                prevGuessStr[cellIndex],
                crossingEntries,
                previousFeedback
              );
              // If crossing word doesn't have present → purple; otherwise stay orange
              if (crossResult === 'absent' || crossResult === 'both-present') {
                activeFb = 'both-present' as any;
              }
              // If crossResult === 'present' or 'correct', keep activeFb as-is
            }
          }
          return {
            letter: prevGuessStr[cellIndex],
            feedback: activeFb,
            isPrevious: true
          };
        }

        // Don't return empty yet - fall through to check other words for guesses
      }
    }

    // Second priority: Check if any SOLVED word contains this cell
    const solvedEntry = cellEntries.find(e => e.word.is_solved);
    if (solvedEntry) {
      return { letter: solvedEntry.word.word[solvedEntry.cellIndex], feedback: 'correct' as const, isPrevious: false };
    }

    // Third priority: Check unsolved words for previous guesses
    // Two-pass: first collect guessed letters, then validate against ALL crossing words
    {
      const intersecting = cellEntries.filter(e => !e.word.is_solved);

      let bestLetter = '';
      let bestFeedback: string | null = null;
      let bestHasRealFeedback = false;

      // Pass 1: find the best guessed letter and its feedback
      // Letters with real (non-null) feedback always win over propagated-only letters.
      // Among letters with feedback, prefer higher-priority: correct > present > absent.
      for (const { word, cellIndex } of intersecting) {
        const prevGuess = previousGuesses.get(word.id) || '';
        const prevFeedback2 = previousFeedback.get(word.id);
        if (prevGuess[cellIndex] && prevGuess[cellIndex] !== ' ') {
          let fb = prevFeedback2?.get(cellIndex) || null;
          // Defensive: validate letter against THIS word's target at this position
          if (fb !== 'correct' && prevGuess[cellIndex].toUpperCase() === word.word[cellIndex]?.toUpperCase()) {
            fb = 'correct';
          }
          const hasRealFb = fb !== null;
          const fbPriority = fb === 'correct' ? 3 : fb === 'present' ? 2 : fb === 'absent' ? 1 : 0;
          const bestPriority = bestFeedback === 'correct' ? 3 : bestFeedback === 'present' ? 2 : bestFeedback === 'absent' ? 1 : 0;

          const shouldReplace = !bestLetter
            || (!bestHasRealFeedback && hasRealFb)
            || (hasRealFb && bestHasRealFeedback && fbPriority > bestPriority);

          if (shouldReplace) {
            bestLetter = prevGuess[cellIndex];
            bestFeedback = fb;
            bestHasRealFeedback = hasRealFb;
          }
        }
      }

      // Pass 2: use shared crossover evaluator for consistent color logic
      // but preserve 'correct' — green always wins at crossover cells
      if (bestLetter && intersecting.length >= 2 && bestFeedback !== 'correct') {
        const result = evaluateCrossoverFeedback(bestLetter, intersecting, previousFeedback);
        bestFeedback = result;
      }

      if (bestLetter) {
        return {
          letter: bestLetter,
          feedback: bestFeedback,
          isPrevious: false
        };
      }
    }

    // Not part of any word - return empty
    return { letter: '', feedback: null, isPrevious: false };
  };

  return (
    <div className="w-full aspect-square rounded shadow-2xl">
      <div
        ref={gridRef}
        className="grid gap-0.5 bg-gray-900 w-full h-full rounded-sm relative"
        style={{
          gridTemplateColumns: `repeat(${board[0]?.length || 15}, 1fr)`,
          gridTemplateRows: `repeat(${board.length || 15}, 1fr)`
        }}
      >
        {board.map((row, rowIdx) =>
          row.map((cell, colIdx) => {
            const cellKey = `${rowIdx}-${colIdx}`;
            const isSolved = solvedCells.has(cellKey);
            const isWordCell = wordCells.has(cellKey);
            const isActive = activeWordCells.has(cellKey);
            const { letter, feedback, isPrevious } = getCellContent(rowIdx, colIdx);
            const premiumSquare = getPremiumSquare(rowIdx, colIdx);


            // Determine premium square background
            let boardBgColor = "bg-gray-800";
            let premiumLabel = "";

            let premiumLabelColor = "";
            switch (premiumSquare) {
              case 'center':
                boardBgColor = "bg-gradient-to-br from-rose-800/70 to-rose-900/70";
                break;
              case 'triple-word':
                boardBgColor = "bg-gradient-to-br from-red-600/60 to-red-700/60";
                premiumLabel = "3W";
                premiumLabelColor = "text-red-300/50";
                break;
              case 'double-word':
                boardBgColor = "bg-gradient-to-br from-amber-700/40 to-amber-800/40";
                premiumLabel = "2W";
                premiumLabelColor = "text-amber-400/50";
                break;
              case 'triple-letter':
                boardBgColor = "bg-gradient-to-br from-blue-600/55 to-blue-700/55";
                premiumLabel = "3L";
                premiumLabelColor = "text-blue-300/50";
                break;
              case 'double-letter':
                boardBgColor = "bg-gradient-to-br from-teal-600/35 to-teal-700/35";
                premiumLabel = "2L";
                premiumLabelColor = "text-teal-300/50";
                break;
            }

            // Determine tile styling
            let tileBgColor = "bg-white";
            let tileTextColor = "text-gray-900";
            let showTile = isWordCell;
            const isOnPremium = premiumSquare !== 'normal';

            // Premium border and label colors for tiles on bonus squares
            let premiumBorderClass = "";
            let premiumTileLabel = "";
            let premiumTileLabelColor = "";
            if (isOnPremium && showTile && !isSolved) {
              switch (premiumSquare) {
                case 'triple-word':
                  premiumBorderClass = "border-red-500/70";
                  premiumTileLabel = "3W";
                  premiumTileLabelColor = "text-red-500/80";
                  break;
                case 'double-word':
                  premiumBorderClass = "border-amber-500/70";
                  premiumTileLabel = "2W";
                  premiumTileLabelColor = "text-amber-600/80";
                  break;
                case 'triple-letter':
                  premiumBorderClass = "border-blue-500/70";
                  premiumTileLabel = "3L";
                  premiumTileLabelColor = "text-blue-600/80";
                  break;
                case 'double-letter':
                  premiumBorderClass = "border-teal-500/70";
                  premiumTileLabel = "2L";
                  premiumTileLabelColor = "text-teal-600/80";
                  break;
                case 'center':
                  premiumBorderClass = "border-rose-500/70";
                  break;
              }
            }

            if (feedback === 'correct') {
              tileBgColor = "bg-green-500";
              tileTextColor = "text-white";
            } else if (feedback === 'both-present') {
              tileBgColor = "bg-purple-500";
              tileTextColor = "text-white";
            } else if (feedback === 'present') {
              tileBgColor = "bg-orange-500";
              tileTextColor = "text-white";
            } else if (feedback === 'absent') {
              tileBgColor = "bg-gray-500";
              tileTextColor = "text-white";
            }

            return (
              <button
                key={cellKey}
                data-cell={cellKey}
                className={cn(
                  "w-full aspect-square flex items-center justify-center relative",
                  "rounded transition-all duration-200",
                  boardBgColor,
                  isWordCell && !isSolved && "hover:brightness-95 cursor-pointer",
                  (!isWordCell || isSolved) && "cursor-default"
                )}
                onClick={() => isWordCell && onCellClick(rowIdx, colIdx)}
                disabled={isSolved}
              >
                {/* Premium square label */}
                {!showTile && premiumLabel && (
                  <span className={cn("text-[6px] xs:text-[8px] sm:text-xs font-extrabold text-center leading-tight", premiumLabelColor)}>
                    {premiumLabel}
                  </span>
                )}
                {!showTile && premiumSquare === 'center' && (
                  <span className="text-sm sm:text-2xl text-white">★</span>
                )}

                {/* Blank white tile base layer for previous guesses */}
                {showTile && isPrevious && (
                  <div className={cn(
                    "absolute inset-0 flex items-center justify-center",
                    "rounded",
                    "bg-white",
                    "shadow-[0_2px_4px_rgba(0,0,0,0.3),0_4px_8px_rgba(0,0,0,0.15)]",
                    "border-t-2 border-l-2 border-white/40",
                    "border-b-2 border-r-2 border-gray-400/60"
                  )} />
                )}

                {/* 3D White tile on top */}
                {showTile && (
                  <div className={cn(
                    "absolute inset-0 flex items-center justify-center",
                    "rounded border-2",
                    tileBgColor,
                    "shadow-[0_2px_4px_rgba(0,0,0,0.3),0_4px_8px_rgba(0,0,0,0.15)]",
                    premiumBorderClass || "border-t-white/40 border-l-white/40 border-b-gray-400/60 border-r-gray-400/60",
                    tileTextColor,
                    isPrevious && "opacity-60"
                  )}>
                    <span className="text-[10px] xs:text-sm sm:text-xl md:text-2xl font-bold drop-shadow-sm">
                      {letter}
                    </span>
                    {/* Premium label on tile */}
                    {premiumTileLabel && !feedback && (
                      <span className={cn(
                        "absolute bottom-0 right-0.5 text-[5px] xs:text-[7px] sm:text-[9px] font-black leading-none drop-shadow-sm",
                        premiumTileLabelColor
                      )}>
                        {premiumTileLabel}
                      </span>
                    )}
                  </div>
                )}
              </button>
            );
          })
        )}

        {/* Pixel-perfect border overlay using measured cell positions */}
        {overlayStyle && (
          <div style={overlayStyle}>
            {(() => {
              const activeWord = words.find(w => w.id === activeWordId);
              if (!activeWord) return null;
              return (
                <div
                  className="absolute flex items-center justify-center bg-primary rounded-full text-primary-foreground font-bold text-[10px] sm:text-xs shadow-md"
                  style={{
                    width: 22,
                    height: 22,
                    top: -11,
                    left: -11,
                    zIndex: 21,
                  }}
                >
                  {activeWord.points}
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
};
