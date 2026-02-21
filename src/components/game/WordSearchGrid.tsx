import { useRef, useState, useLayoutEffect } from "react";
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

  // Find active word cells
  const getActiveWordCells = () => {
    if (!activeWordId) return new Set<string>();
    const activeWord = words.find(w => w.id === activeWordId);
    if (!activeWord) return new Set<string>();

    const cells = getCellsForWord(activeWord.start_row, activeWord.start_col, activeWord.word, activeWord.direction);
    return new Set(cells.map(c => `${c.row}-${c.col}`));
  };

  const getActiveWordBounds = () => {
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
  };

  const activeWordCells = getActiveWordCells();
  const activeWordBounds = getActiveWordBounds();

  // Measure actual cell positions from the DOM for pixel-perfect overlay
  useLayoutEffect(() => {
    if (!activeWordBounds || !gridRef.current) {
      setOverlayStyle(null);
      return;
    }

    const grid = gridRef.current;
    const gridRect = grid.getBoundingClientRect();

    // Find the first and last cells of the bounding box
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

  // Determine premium square type based on position
  const getPremiumSquare = (row: number, col: number) => {
    // Center star
    if (row === 7 && col === 7) return 'center';

    // Triple word scores (corners and specific positions)
    const tripleWord = [
      [0, 0], [0, 7], [0, 14],
      [7, 0], [7, 14],
      [14, 0], [14, 7], [14, 14]
    ];
    if (tripleWord.some(([r, c]) => r === row && c === col)) return 'triple-word';

    // Double word scores (diagonal pattern)
    const doubleWord = [
      [1, 1], [2, 2], [3, 3], [4, 4],
      [1, 13], [2, 12], [3, 11], [4, 10],
      [13, 1], [12, 2], [11, 3], [10, 4],
      [13, 13], [12, 12], [11, 11], [10, 10]
    ];
    if (doubleWord.some(([r, c]) => r === row && c === col)) return 'double-word';

    // Triple letter scores
    const tripleLetter = [
      [1, 5], [1, 9], [5, 1], [5, 5], [5, 9], [5, 13],
      [9, 1], [9, 5], [9, 9], [9, 13], [13, 5], [13, 9]
    ];
    if (tripleLetter.some(([r, c]) => r === row && c === col)) return 'triple-letter';

    // Double letter scores
    const doubleLetter = [
      [0, 3], [0, 11], [2, 6], [2, 8], [3, 0], [3, 7], [3, 14],
      [6, 2], [6, 6], [6, 8], [6, 12], [7, 3], [7, 11],
      [8, 2], [8, 6], [8, 8], [8, 12], [11, 0], [11, 7], [11, 14],
      [12, 6], [12, 8], [14, 3], [14, 11]
    ];
    if (doubleLetter.some(([r, c]) => r === row && c === col)) return 'double-letter';

    return 'normal';
  };

  // Get letter and feedback for a cell
  const getCellContent = (rowIdx: number, colIdx: number) => {
    const cellKey = `${rowIdx}-${colIdx}`;

    // First priority: Check if this cell belongs to the ACTIVE word
    if (activeWordId) {
      const activeWord = words.find(w => w.id === activeWordId);
      if (activeWord && !activeWord.is_solved) {
        const cells = getCellsForWord(activeWord.start_row, activeWord.start_col, activeWord.word, activeWord.direction);
        const cellIndex = cells.findIndex(c => `${c.row}-${c.col}` === cellKey);

        if (cellIndex !== -1) {
          // Check if this cell is a crossover with a SOLVED word — always show as green/locked
          for (const otherWord of words) {
            if (!otherWord.is_solved || otherWord.id === activeWordId) continue;
            const otherCells = getCellsForWord(otherWord.start_row, otherWord.start_col, otherWord.word, otherWord.direction);
            const otherIndex = otherCells.findIndex(c => `${c.row}-${c.col}` === cellKey);
            if (otherIndex !== -1) {
              return { letter: otherWord.word[otherIndex], feedback: 'correct' as const, isPrevious: false };
            }
          }

          // Check if this position had 'correct' feedback from a previous guess on THIS word
          const prevFb = previousFeedback.get(activeWord.id);
          const prevGuessOwn = previousGuesses.get(activeWord.id) || '';
          if (prevFb?.get(cellIndex) === 'correct' && prevGuessOwn[cellIndex] && prevGuessOwn[cellIndex] !== ' ') {
            return { letter: prevGuessOwn[cellIndex], feedback: 'correct' as const, isPrevious: false };
          }

          // Check if an INTERSECTING unsolved word has green feedback at this crossover position
          for (const otherWord of words) {
            if (otherWord.is_solved || otherWord.id === activeWordId) continue;
            const otherCells = getCellsForWord(otherWord.start_row, otherWord.start_col, otherWord.word, otherWord.direction);
            const otherIdx = otherCells.findIndex(c => `${c.row}-${c.col}` === cellKey);
            if (otherIdx !== -1) {
              const otherPrevFb = previousFeedback.get(otherWord.id);
              const otherPrevGuess = previousGuesses.get(otherWord.id) || '';
              if (otherPrevFb?.get(otherIdx) === 'correct' && otherPrevGuess[otherIdx] && otherPrevGuess[otherIdx] !== ' ') {
                return { letter: otherPrevGuess[otherIdx], feedback: 'correct' as const, isPrevious: false };
              }
            }
          }

          const guess = guesses.get(activeWord.id) || '';
          const feedback = letterFeedback.get(activeWord.id);

          // Show current guess if available (no feedback while typing)
          if (guess[cellIndex] && guess[cellIndex] !== ' ') {
            return {
              letter: guess[cellIndex],
              feedback: undefined, // No color coding for new guesses being typed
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
            // If active word has 'present' at a crossover, check crossing word:
            // - If crossing word also has 'present' → stay orange (both directions)
            // - If crossing word does NOT have 'present' → purple (only one direction)
            if (activeFb === 'present') {
              for (const otherWord of words) {
                if (otherWord.is_solved || otherWord.id === activeWordId) continue;
                const otherCells = getCellsForWord(otherWord.start_row, otherWord.start_col, otherWord.word, otherWord.direction);
                const otherIdx = otherCells.findIndex(c => `${c.row}-${c.col}` === cellKey);
                if (otherIdx !== -1) {
                  // This is a crossover cell - check the other word's feedback
                  const otherPrevFb = previousFeedback.get(otherWord.id);
                  const otherFb = otherPrevFb?.get(otherIdx);
                  if (otherFb !== 'present') {
                    // Present in only one direction → purple
                    activeFb = 'both-present' as any;
                  }
                  // If otherFb === 'present', both directions have present → stay orange
                  break;
                }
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
    }

    // Second priority: Check if any SOLVED word contains this cell
    for (const word of words) {
      if (!word.is_solved) continue;
      const cells = getCellsForWord(word.start_row, word.start_col, word.word, word.direction);
      const cellIndex = cells.findIndex(c => `${c.row}-${c.col}` === cellKey);

      if (cellIndex !== -1) {
        return { letter: word.word[cellIndex], feedback: 'correct' as const, isPrevious: false };
      }
    }

    // 2.5 priority: If an active word has a current guess at this crossover, show it
    if (activeWordId) {
      const activeWord = words.find(w => w.id === activeWordId);
      if (activeWord && !activeWord.is_solved) {
        const activeCells = getCellsForWord(activeWord.start_row, activeWord.start_col, activeWord.word, activeWord.direction);
        const activeIdx = activeCells.findIndex(c => `${c.row}-${c.col}` === cellKey);
        if (activeIdx !== -1) {
          const activeGuess = guesses.get(activeWordId) || '';
          if (activeGuess[activeIdx] && activeGuess[activeIdx] !== ' ') {
            return { letter: activeGuess[activeIdx], feedback: undefined, isPrevious: false };
          }
        }
      }
    }

    // Third priority: Check unsolved words for previous guesses
    // Two-pass: first collect guessed letters, then validate against ALL crossing words
    {
      let bestLetter = '';
      let bestFeedback: string | null = null;
      let presentCount = 0;

      // Collect all unsolved words intersecting this cell with their cell indices
      const intersecting: Array<{ word: typeof words[0]; cellIndex: number }> = [];
      for (const word of words) {
        if (word.is_solved) continue;
        const cells = getCellsForWord(word.start_row, word.start_col, word.word, word.direction);
        const cellIndex = cells.findIndex(c => `${c.row}-${c.col}` === cellKey);
        if (cellIndex !== -1) {
          intersecting.push({ word, cellIndex });
        }
      }

      // Pass 1: find the best guessed letter and its feedback
      for (const { word, cellIndex } of intersecting) {
        const prevGuess = previousGuesses.get(word.id) || '';
        const prevFeedback2 = previousFeedback.get(word.id);
        if (prevGuess[cellIndex] && prevGuess[cellIndex] !== ' ') {
          let fb = prevFeedback2?.get(cellIndex) || null;
          // Defensive: validate letter against THIS word's target at this position
          if (fb !== 'correct' && prevGuess[cellIndex].toUpperCase() === word.word[cellIndex]?.toUpperCase()) {
            fb = 'correct';
          }
          if (!bestLetter) {
            bestLetter = prevGuess[cellIndex];
            bestFeedback = fb;
          }
          if (fb === 'correct') {
            bestFeedback = 'correct';
          }
          if (fb === 'present') {
            presentCount++;
          }
        }
      }

      // Pass 2: evaluate letter against ALL crossing words for crossover color logic
      if (bestLetter && intersecting.length >= 2) {
        let correctForAny = false;
        let presentInCount = 0;

        for (const { word, cellIndex } of intersecting) {
          if (bestLetter.toUpperCase() === word.word[cellIndex]?.toUpperCase()) {
            correctForAny = true;
            break;
          }
          if (word.word.toUpperCase().includes(bestLetter.toUpperCase())) {
            presentInCount++;
          }
        }

        if (correctForAny) {
          bestFeedback = 'correct';         // Green: right letter, right position in at least one word
        } else if (presentInCount >= 2) {
          bestFeedback = 'present';         // Orange: letter exists in both words, wrong position in both
        } else if (presentInCount === 1) {
          bestFeedback = 'both-present';    // Purple: letter exists in only one word
        } else {
          bestFeedback = 'absent';          // Grey: letter not in either word
        }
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
            let showTile = isWordCell; // Show tile for all word positions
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
