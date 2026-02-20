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

  // Get crossover feedback: returns feedback from both horizontal and vertical words
  const getCrossoverFeedback = (rowIdx: number, colIdx: number): {
    letter: string;
    feedback: 'correct' | 'present' | 'absent' | undefined | null;
    isPrevious: boolean;
    isCrossover: boolean;
    isActivelyTypingHere: boolean;
    horizontalFeedback: 'correct' | 'present' | 'absent' | null;
    verticalFeedback: 'correct' | 'present' | 'absent' | null;
  } => {
    const cellKey = `${rowIdx}-${colIdx}`;

    // Find which words (horizontal/vertical) cover this cell
    const horizontalWords: { word: GameWord; cellIndex: number }[] = [];
    const verticalWords: { word: GameWord; cellIndex: number }[] = [];

    for (const word of words) {
      const cells = getCellsForWord(word.start_row, word.start_col, word.word, word.direction);
      const cellIndex = cells.findIndex(c => `${c.row}-${c.col}` === cellKey);
      if (cellIndex !== -1) {
        if (word.direction === 'horizontal') {
          horizontalWords.push({ word, cellIndex });
        } else {
          verticalWords.push({ word, cellIndex });
        }
      }
    }

    const isCrossover = horizontalWords.length > 0 && verticalWords.length > 0;

    // Helper to get feedback for a word at a cell index
    const getWordFeedback = (entry: { word: GameWord; cellIndex: number }): {
      letter: string;
      feedback: 'correct' | 'present' | 'absent' | undefined | null;
      isPrevious: boolean;
      dirFeedback: 'correct' | 'present' | 'absent' | null;
    } => {
      const { word, cellIndex } = entry;

      // Solved word = correct
      if (word.is_solved) {
        return { letter: word.word[cellIndex], feedback: 'correct', isPrevious: false, dirFeedback: 'correct' };
      }

      // Active word with current guess
      if (word.id === activeWordId) {
        // Check previous correct feedback first
        const prevFb = previousFeedback.get(word.id);
        const prevGuessOwn = previousGuesses.get(word.id) || '';
        if (prevFb?.get(cellIndex) === 'correct' && prevGuessOwn[cellIndex] && prevGuessOwn[cellIndex] !== ' ') {
          return { letter: prevGuessOwn[cellIndex], feedback: 'correct', isPrevious: false, dirFeedback: 'correct' };
        }

        const guess = guesses.get(word.id) || '';
        if (guess[cellIndex] && guess[cellIndex] !== ' ') {
          // Check if letterFeedback has feedback for this cell (just submitted)
          const lfb = letterFeedback.get(word.id)?.get(cellIndex);
          if (lfb) {
            return { letter: guess[cellIndex], feedback: lfb, isPrevious: false, dirFeedback: lfb };
          }
          return { letter: guess[cellIndex], feedback: undefined, isPrevious: false, dirFeedback: null };
        }

        // Previous guess
        const prevGuessStr = previousGuesses.get(word.id) || '';
        const prevFeedbackMap = previousFeedback.get(word.id);
        if (prevGuessStr[cellIndex] && prevGuessStr[cellIndex] !== ' ') {
          const fb = prevFeedbackMap?.get(cellIndex) || null;
          return { letter: prevGuessStr[cellIndex], feedback: fb, isPrevious: true, dirFeedback: fb };
        }

        return { letter: '', feedback: null, isPrevious: false, dirFeedback: null };
      }

      // Non-active unsolved word: use previousGuesses only
      const prevGuess = previousGuesses.get(word.id) || '';
      const prevFb = previousFeedback.get(word.id);
      if (prevGuess[cellIndex] && prevGuess[cellIndex] !== ' ') {
        const fb = prevFb?.get(cellIndex) || null;
        return { letter: prevGuess[cellIndex], feedback: fb, isPrevious: false, dirFeedback: fb };
      }

      return { letter: '', feedback: null, isPrevious: false, dirFeedback: null };
    };

    // Get feedback for each direction
    const hEntry = horizontalWords[0];
    const vEntry = verticalWords[0];

    const hResult = hEntry ? getWordFeedback(hEntry) : null;
    const vResult = vEntry ? getWordFeedback(vEntry) : null;

    const horizontalFeedback = hResult?.dirFeedback ?? null;
    const verticalFeedback = vResult?.dirFeedback ?? null;

    // Determine primary display: prefer the active word, then solved, then whichever has content
    let primary = hResult || vResult;
    
    // Check if the user is actively typing at this cell (active word has a guess letter here)
    const activeEntry = [hResult, vResult].find((_, i) => {
      const entry = i === 0 ? hEntry : vEntry;
      return entry && entry.word.id === activeWordId;
    });
    const isActivelyTypingHere = activeEntry && activeEntry.feedback === undefined;

    if (isActivelyTypingHere) {
      // When actively typing, always use the active word's result — don't override with solved/correct
      primary = activeEntry;
    } else {
      // Priority: active word > solved word > word with feedback > word with letter
      if (activeEntry) primary = activeEntry;

      // For crossovers where a solved word intersects: always show the solved letter as correct
      const solvedEntry = [hResult, vResult].find((_, i) => {
        const entry = i === 0 ? hEntry : vEntry;
        return entry && entry.word.is_solved;
      });
      if (solvedEntry) primary = solvedEntry;

      // Correct from another word's previous guess at crossover
      if (isCrossover) {
        if (hResult && hResult.dirFeedback === 'correct') primary = hResult;
        if (vResult && vResult.dirFeedback === 'correct') primary = vResult;
      }
    }

    if (!primary) {
      return { letter: '', feedback: null, isPrevious: false, isCrossover: false, isActivelyTypingHere: false, horizontalFeedback: null, verticalFeedback: null };
    }

    return {
      letter: primary.letter,
      feedback: primary.feedback,
      isPrevious: primary.isPrevious,
      isCrossover,
      isActivelyTypingHere: !!isActivelyTypingHere,
      horizontalFeedback,
      verticalFeedback,
    };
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
            const { letter, feedback, isPrevious, isCrossover, isActivelyTypingHere, horizontalFeedback, verticalFeedback } = getCrossoverFeedback(rowIdx, colIdx);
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

            // Determine if we need a split tile for crossover with mixed feedback
            // Don't split while actively typing on this cell
            const needsSplit = isCrossover
              && !isActivelyTypingHere
              && horizontalFeedback !== verticalFeedback
              && (horizontalFeedback === 'present' || horizontalFeedback === 'absent' || horizontalFeedback === null)
              && (verticalFeedback === 'present' || verticalFeedback === 'absent' || verticalFeedback === null)
              && !(horizontalFeedback === null && verticalFeedback === null);

            if (!needsSplit) {
              if (feedback === 'correct') {
                tileBgColor = "bg-green-500";
                tileTextColor = "text-white";
              } else if (feedback === 'present') {
                tileBgColor = "bg-orange-500";
                tileTextColor = "text-white";
              } else if (feedback === 'absent') {
                tileBgColor = "bg-gray-500";
                tileTextColor = "text-white";
              }
            }

            // Color mapping for split triangles
            const feedbackToColor = (fb: 'correct' | 'present' | 'absent' | null) => {
              switch (fb) {
                case 'correct': return 'bg-green-500';
                case 'present': return 'bg-orange-500';
                case 'absent': return 'bg-gray-500';
                default: return 'bg-white';
              }
            };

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
                {showTile && isPrevious && !needsSplit && (
                  <div className={cn(
                    "absolute inset-0 flex items-center justify-center",
                    "rounded",
                    "bg-white",
                    "shadow-[0_2px_4px_rgba(0,0,0,0.3),0_4px_8px_rgba(0,0,0,0.15)]",
                    "border-t-2 border-l-2 border-white/40",
                    "border-b-2 border-r-2 border-gray-400/60"
                  )} />
                )}

                {/* Split tile for crossover with mixed feedback */}
                {/* Orange bars on edges denote direction: left+right bars = horizontal word is orange, top+bottom bars = vertical word is orange */}
                {showTile && needsSplit && (() => {
                  const hIsOrange = horizontalFeedback === 'present';
                  return (
                    <div className={cn(
                      "absolute inset-0 rounded border-2 overflow-hidden",
                      "shadow-[0_2px_4px_rgba(0,0,0,0.3),0_4px_8px_rgba(0,0,0,0.15)]",
                      premiumBorderClass || "border-t-white/40 border-l-white/40 border-b-gray-400/60 border-r-gray-400/60",
                      isPrevious && "opacity-60"
                    )}>
                      {/* Gray base */}
                      <div className="absolute inset-0 bg-gray-500" />
                      {hIsOrange ? (
                        <>
                          {/* Left orange bar */}
                          <div className="absolute top-0 left-0 w-[5px] h-full bg-orange-500" />
                          {/* Right orange bar */}
                          <div className="absolute top-0 right-0 w-[5px] h-full bg-orange-500" />
                        </>
                      ) : (
                        <>
                          {/* Top orange bar */}
                          <div className="absolute top-0 left-0 w-full h-[5px] bg-orange-500" />
                          {/* Bottom orange bar */}
                          <div className="absolute bottom-0 left-0 w-full h-[5px] bg-orange-500" />
                        </>
                      )}
                      {/* Letter on top */}
                      <span className="relative z-10 flex items-center justify-center w-full h-full text-[10px] xs:text-sm sm:text-xl md:text-2xl font-bold text-white" style={{ textShadow: '0 0 4px rgba(0,0,0,0.8), 0 1px 2px rgba(0,0,0,0.9)' }}>
                        {letter}
                      </span>
                    </div>
                  );
                })()}

                {/* Normal tile (non-split) */}
                {showTile && !needsSplit && (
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
