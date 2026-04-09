import { useRef, useState, useLayoutEffect, useMemo, useEffect, useCallback } from "react";
import { cn } from "@/lib/utils";
import type { BoardCell } from "@/lib/wordSearchGenerator";
import { getCellsForWord } from "@/lib/wordSearchGenerator";
import { History, X, Info } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { ScoreAnimData } from "@/lib/scrabbleValues";
import { getScrabbleLetterValue, getLetterMultiplier, getWordMultiplier } from "@/lib/scrabbleValues";
import TileScoreAnimation from "./TileScoreAnimation";
import WordScoreAnimation from "./WordScoreAnimation";
import type { GameWord } from "@/types/game";
import { resolveGridCellCrossoverColor, resolveInactiveCrossoverColor } from "@/lib/feedbackEngine";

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
  lastPlayedWordId: string | null;
  guessHistory?: Map<string, Array<{ guess: string; feedback: string[]; userId: string }>>;
  profiles?: Record<string, { displayName: string; avatarUrl: string | null }>;
  scoreAnims?: ScoreAnimData[];
  wordScoreAnim?: { wordId: string; points: number; delay: number } | null;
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

import { getWordLen } from "@/types/game";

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
  previousFeedback,
  lastPlayedWordId,
  guessHistory,
  profiles,
  scoreAnims,
  wordScoreAnim
}: WordSearchGridProps) => {
  const gridRef = useRef<HTMLDivElement>(null);
  const [overlayStyle, setOverlayStyle] = useState<React.CSSProperties | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const prevActiveWordRef = useRef(activeWordId);
  if (prevActiveWordRef.current !== activeWordId) {
    prevActiveWordRef.current = activeWordId;
    if (showHistory) setShowHistory(false);
  }

  // ─── Pre-computed cell-to-word map for O(1) lookups ───
  const cellToWordMap = useMemo(() => {
    const map = new Map<string, Array<{ word: GameWord; cellIndex: number }>>();
    for (const word of words) {
      const cells = getCellsForWord(word.start_row, word.start_col, getWordLen(word), word.direction);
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

  // Pre-compute last played word cells with their sequential index for animation
  const lastPlayedCellMap = useMemo(() => {
    if (!lastPlayedWordId) return new Map<string, number>();
    const word = words.find(w => w.id === lastPlayedWordId);
    if (!word) return new Map<string, number>();
    const cells = getCellsForWord(word.start_row, word.start_col, getWordLen(word), word.direction);
    const map = new Map<string, number>();
    cells.forEach((c, idx) => map.set(`${c.row}-${c.col}`, idx));
    return map;
  }, [lastPlayedWordId, words]);

  // Pre-compute score animation lookup by cell key
  const scoreAnimMap = useMemo(() => {
    if (!scoreAnims?.length) return new Map<string, ScoreAnimData>();
    const map = new Map<string, ScoreAnimData>();
    for (const anim of scoreAnims) {
      map.set(`${anim.row}-${anim.col}`, anim);
    }
    return map;
  }, [scoreAnims]);

  // Pre-compute word score animation center cell
  const wordScoreAnimCell = useMemo(() => {
    if (!wordScoreAnim) return null;
    const word = words.find(w => w.id === wordScoreAnim.wordId);
    if (!word) return null;
    const cells = getCellsForWord(word.start_row, word.start_col, getWordLen(word), word.direction);
    const midIdx = Math.floor(cells.length / 2);
    return `${cells[midIdx].row}-${cells[midIdx].col}`;
  }, [wordScoreAnim, words]);

  const activeWordBounds = useMemo(() => {
    if (!activeWordId) return null;
    const activeWord = words.find(w => w.id === activeWordId);
    if (!activeWord) return null;

    const cells = getCellsForWord(activeWord.start_row, activeWord.start_col, getWordLen(activeWord), activeWord.direction);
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

  // Edge detection for adaptive layouts
  const edgeLayout = useMemo(() => {
    if (!activeWordBounds) return null;
    const isVert = activeWordBounds.minCol === activeWordBounds.maxCol
      && activeWordBounds.minRow !== activeWordBounds.maxRow;
    const gridCols = board[0]?.length || 15;
    const gridRows = board.length || 15;
    const isAtLeftEdge = activeWordBounds.minCol === 0;
    const isAtRightEdge = activeWordBounds.maxCol === gridCols - 1;
    const isAtBottomEdge = activeWordBounds.maxRow === gridRows - 1;
    return {
      isVert,
      isAtLeftEdge,
      isAtRightEdge,
      isAtBottomEdge,
      // Vertical: utility moves below when at left edge
      vertUtilBelow: isVert && isAtLeftEdge,
      // Vertical: tabs move to left when at right edge
      vertTabsLeft: isVert && isAtRightEdge,
      // Horizontal: reverse layout (utility top, tabs bottom) when at bottom edge
      horizReversed: !isVert && isAtBottomEdge,
    };
  }, [activeWordBounds, board]);

  // Backdrop style (larger than overlay, behind it)
  const [backdropStyle, setBackdropStyle] = useState<React.CSSProperties | null>(null);

  // Live guess score calculator
  const guessValue = useMemo(() => {
    if (!activeWordId) return 0;
    const activeWord = words.find(w => w.id === activeWordId);
    if (!activeWord || activeWord.is_solved) return 0;
    const guess = guesses.get(activeWordId) || '';
    const cells = getCellsForWord(activeWord.start_row, activeWord.start_col, getWordLen(activeWord), activeWord.direction);
    let sum = 0;
    for (let i = 0; i < cells.length; i++) {
      const ch = guess[i];
      if (ch && ch !== ' ') {
        sum += getScrabbleLetterValue(ch) * getLetterMultiplier(cells[i].row, cells[i].col);
      }
    }
    return sum * getWordMultiplier(activeWord.start_row, activeWord.start_col, getWordLen(activeWord), activeWord.direction);
  }, [activeWordId, words, guesses]);

  // Definition state for solved words
  const [showDefinition, setShowDefinition] = useState(false);
  const [definition, setDefinition] = useState<string | null>(null);
  const [definitionLoading, setDefinitionLoading] = useState(false);
  const prevActiveDefRef = useRef(activeWordId);
  if (prevActiveDefRef.current !== activeWordId) {
    prevActiveDefRef.current = activeWordId;
    if (showDefinition) setShowDefinition(false);
    setDefinition(null);
  }

  const fetchDefinition = useCallback(async (word: string) => {
    setDefinitionLoading(true);
    try {
      const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${word.toLowerCase()}`);
      if (res.ok) {
        const data = await res.json();
        const meaning = data?.[0]?.meanings?.[0]?.definitions?.[0]?.definition;
        setDefinition(meaning || 'No definition found.');
      } else {
        setDefinition('No definition found.');
      }
    } catch {
      setDefinition('Unable to load definition.');
    } finally {
      setDefinitionLoading(false);
    }
  }, []);

  // Measure actual cell positions from the DOM for pixel-perfect overlay
  useLayoutEffect(() => {
    if (!activeWordBounds || !gridRef.current) {
      setOverlayStyle(null);
      setBackdropStyle(null);
      return;
    }

    const grid = gridRef.current;
    const gridRect = grid.getBoundingClientRect();

    const topLeftCell = grid.querySelector(`[data-cell="${activeWordBounds.minRow}-${activeWordBounds.minCol}"]`);
    const bottomRightCell = grid.querySelector(`[data-cell="${activeWordBounds.maxRow}-${activeWordBounds.maxCol}"]`);

    if (!topLeftCell || !bottomRightCell) {
      setOverlayStyle(null);
      setBackdropStyle(null);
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
      zIndex: 25,
    });

    // Backdrop extends further than the border overlay
    const isVertWord = activeWordBounds.minCol === activeWordBounds.maxCol
      && activeWordBounds.minRow !== activeWordBounds.maxRow;
    const pad = 6;

    // Edge-aware padding
    const gridCols = board[0]?.length || 15;
    const gridRows = board.length || 15;
    const atLeft = activeWordBounds.minCol === 0;
    const atRight = activeWordBounds.maxCol === gridCols - 1;
    const atBottom = activeWordBounds.maxRow === gridRows - 1;

    let topPad: number, leftPad: number, rightPad: number, bottomExtra: number;

    if (isVertWord) {
      if (atLeft) {
        // Utility below, tabs right
        topPad = pad + 11;
        leftPad = pad;
        rightPad = pad + 16;
        bottomExtra = 32;
      } else if (atRight) {
        // Tabs left, utility below
        topPad = pad + 11;
        leftPad = pad + 16;
        rightPad = pad;
        bottomExtra = 32;
      } else {
        // Normal: utility left, tabs right
        topPad = pad + 11;
        leftPad = pad + 44;
        rightPad = pad + 16;
        bottomExtra = 0;
      }
    } else {
      if (atBottom) {
        // Reversed: utility on top, tabs at bottom
        topPad = pad + 32;
        leftPad = pad + 8;
        rightPad = pad;
        bottomExtra = 14;
      } else {
        // Normal: tabs on top, utility at bottom
        topPad = pad + 14;
        leftPad = pad + 8;
        rightPad = pad;
        bottomExtra = 32;
      }
    }

    setBackdropStyle({
      position: 'absolute',
      top: tlRect.top - gridRect.top - topPad,
      left: tlRect.left - gridRect.left - leftPad,
      width: brRect.right - tlRect.left + leftPad + rightPad,
      height: brRect.bottom - tlRect.top + topPad + pad + bottomExtra,
      backgroundColor: 'rgba(0,0,0,0.70)',
      borderRadius: '0.5rem',
      pointerEvents: 'none',
      zIndex: 19,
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
          return { letter: solvedCross.word.word![solvedCross.cellIndex], feedback: 'correct' as const, isPrevious: false };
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
          // Resolve crossover color using centralized engine
          if (activeFb === 'present' || activeFb === 'absent' || activeFb === undefined) {
            const crossoverEntries = cellEntries
              .filter(e => !e.word.is_solved && e.word.id !== activeWordId)
              .map(e => ({ wordId: e.word.id, cellIndex: e.cellIndex, isSolved: e.word.is_solved }));
            const resolved = resolveGridCellCrossoverColor(activeFb, crossoverEntries, previousFeedback, activeWordId);
            if (resolved !== undefined) activeFb = resolved as any;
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
      return { letter: solvedEntry.word.word![solvedEntry.cellIndex], feedback: 'correct' as const, isPrevious: false };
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
          // Server feedback is authoritative — no client-side word comparison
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

      // Crossover color resolution using centralized engine
      if (bestLetter && intersecting.length >= 2 && bestFeedback !== 'correct') {
        const entries = intersecting.map(e => ({ wordId: e.word.id, cellIndex: e.cellIndex }));
        const resolved = resolveInactiveCrossoverColor(entries, previousFeedback);
        if (resolved) bestFeedback = resolved;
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
            const lastPlayedIndex = lastPlayedCellMap.get(cellKey);


            // Determine premium square background
            let boardBgColor = "bg-gray-800";
            let premiumLabel = "";

            let premiumLabelColor = "";
            switch (premiumSquare) {
              case 'center':
                boardBgColor = "bg-gradient-to-br from-rose-800/70 to-rose-900/70";
                premiumLabel = "2W";
                premiumLabelColor = "text-rose-200/60";
                break;
              case 'triple-word':
                boardBgColor = "bg-gradient-to-br from-rose-400/40 to-rose-500/25";
                premiumLabel = "3W";
                premiumLabelColor = "text-rose-300/70";
                break;
              case 'double-word':
                boardBgColor = "bg-gradient-to-br from-rose-300/30 to-rose-400/18";
                premiumLabel = "2W";
                premiumLabelColor = "text-rose-200/60";
                break;
              case 'triple-letter':
                boardBgColor = "bg-gradient-to-br from-cyan-400/40 to-cyan-500/25";
                premiumLabel = "3L";
                premiumLabelColor = "text-cyan-300/70";
                break;
              case 'double-letter':
                boardBgColor = "bg-gradient-to-br from-cyan-300/30 to-cyan-400/18";
                premiumLabel = "2L";
                premiumLabelColor = "text-cyan-200/60";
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
            let premiumTriangleColor = "";
            if (isOnPremium && showTile) {
              switch (premiumSquare) {
                case 'triple-word':
                  premiumBorderClass = "border-rose-400";
                  premiumTileLabel = "3W";
                  premiumTriangleColor = "rgb(251 113 133)"; // rose-400
                  break;
                case 'double-word':
                  premiumBorderClass = "border-rose-300";
                  premiumTileLabel = "2W";
                  premiumTriangleColor = "rgb(253 164 175)"; // rose-300
                  break;
                case 'triple-letter':
                  premiumBorderClass = "border-cyan-400";
                  premiumTileLabel = "3L";
                  premiumTriangleColor = "rgb(34 211 238)"; // cyan-400
                  break;
                case 'double-letter':
                  premiumBorderClass = "border-cyan-300";
                  premiumTileLabel = "2L";
                  premiumTriangleColor = "rgb(103 232 249)"; // cyan-300
                  break;
                case 'center':
                  premiumBorderClass = "border-rose-400";
                  premiumTileLabel = "2W";
                  premiumTriangleColor = "rgb(251 113 133)"; // rose-400
                  break;
              }
            }

            if (feedback === 'correct') {
              tileBgColor = "bg-green-500";
              tileTextColor = "text-white";
            } else if (feedback === 'purple') {
              tileBgColor = "bg-purple-500";
              tileTextColor = "text-white";
            } else if (feedback === 'present') {
              tileBgColor = "bg-orange-500";
              tileTextColor = "text-white";
            } else if (feedback === 'absent') {
              tileBgColor = "bg-gray-500";
              tileTextColor = "text-white";
            }

            const scoreAnim = scoreAnimMap.get(cellKey);

            return (
              <button
                key={cellKey}
                data-cell={cellKey}
                className={cn(
                  "w-full aspect-square flex items-center justify-center relative",
                  "rounded transition-all duration-200",
                  boardBgColor,
                  isWordCell && !isSolved && "hover:brightness-95 cursor-pointer",
                  (!isWordCell || isSolved) && "cursor-default",
                  (scoreAnim || (wordScoreAnim && wordScoreAnimCell === cellKey)) && "overflow-visible"
                )}
                style={isActive ? { zIndex: 21, position: 'relative' } : undefined}
                onClick={() => {
                  if (!isWordCell) return;
                  onCellClick(rowIdx, colIdx);
                }}
                disabled={false}
              >
                {/* Premium square label — empty tile shows filled premium background */}
                {!showTile && premiumLabel && (() => {
                  const fillBg = premiumSquare === 'triple-word' ? 'rgba(251,113,133,0.25)'
                    : premiumSquare === 'double-word' || premiumSquare === 'center' ? 'rgba(253,164,175,0.22)'
                    : premiumSquare === 'triple-letter' ? 'rgba(34,211,238,0.25)'
                    : 'rgba(103,232,249,0.22)';
                  return (
                    <div className="absolute inset-0 rounded flex items-center justify-center" style={{ backgroundColor: fillBg }}>
                      <span className={cn("text-[10px] xs:text-xs sm:text-sm font-extrabold text-center leading-tight", premiumLabelColor)}>
                        {premiumLabel}
                      </span>
                    </div>
                  );
                })()}
                {!showTile && premiumSquare === 'center' && (
                  <div className="absolute inset-0 rounded flex items-center justify-center" style={{ backgroundColor: 'rgba(253,164,175,0.22)' }}>
                    <span className="text-sm sm:text-2xl text-white">★</span>
                  </div>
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
                  <div
                    className={cn(
                      "absolute inset-0 flex items-center justify-center",
                      "rounded border-2",
                      tileBgColor,
                      "shadow-[0_2px_4px_rgba(0,0,0,0.3),0_4px_8px_rgba(0,0,0,0.15)]",
                      premiumBorderClass || "border-t-white/40 border-l-white/40 border-b-gray-400/60 border-r-gray-400/60",
                      tileTextColor,
                      isPrevious && "opacity-60"
                    )}
                    style={lastPlayedIndex !== undefined ? {
                      animation: `tile-pop 1s ease-out ${0.5 + lastPlayedIndex * 0.1}s 3 both`,
                    } : undefined}
                  >
                    <span
                      className="text-[17px] sm:text-2xl md:text-3xl font-bold drop-shadow-sm leading-none"
                    >
                      {letter}
                    </span>
                    {/* Premium indicator: tab or pill depending on active state */}
                    {premiumTileLabel && (() => {
                      const pillBg = premiumTileLabel.includes('W') ? 'rgb(251 113 133)' : premiumTileLabel === '3L' ? 'rgb(34 211 238)' : 'rgb(251 146 60)';
                      // Active tiles with a letter: show floating tab above (horizontal) or left (vertical)
                      if (isActive && letter) {
                         const aw = words.find(w => w.id === activeWordId);
                         const isVert = aw?.direction === 'vertical';
                         // Edge-aware tab positioning
                         const vertTabGoesLeft = edgeLayout?.vertTabsLeft;
                         const horizTabGoesBottom = edgeLayout?.horizReversed;
                         let tabStyle: React.CSSProperties;
                         if (isVert) {
                           if (vertTabGoesLeft) {
                             // Tabs on LEFT side of tiles
                             tabStyle = { position: 'absolute', right: '100%', top: 0, width: 18, height: '100%', backgroundColor: pillBg, borderRadius: '4px 0 0 4px', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: -1, paddingRight: 3 };
                           } else {
                             // Normal: tabs on RIGHT side
                             tabStyle = { position: 'absolute', left: '100%', top: 0, width: 18, height: '100%', backgroundColor: pillBg, borderRadius: '0 4px 4px 0', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: -1, paddingLeft: 3 };
                           }
                         } else {
                           if (horizTabGoesBottom) {
                             // Tabs BELOW tiles
                             tabStyle = { position: 'absolute', top: '100%', left: 0, width: '100%', height: 16, backgroundColor: pillBg, borderRadius: '0 0 4px 4px', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', zIndex: -1, paddingBottom: 3 };
                           } else {
                             // Normal: tabs ABOVE tiles
                             tabStyle = { position: 'absolute', bottom: '100%', left: 0, width: '100%', height: 16, backgroundColor: pillBg, borderRadius: '4px 4px 0 0', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', zIndex: -1, paddingTop: 3 };
                           }
                         }
                         return (
                           <div style={tabStyle}>
                             <span className="text-[6px] font-black text-white leading-none whitespace-nowrap">{premiumTileLabel}</span>
                           </div>
                         );
                       }
                      // Inactive or empty active tiles: pill at bottom-center
                      return (
                        <div
                          className="absolute bottom-0 left-1/2 -translate-x-1/2 flex items-center justify-center rounded-full"
                          style={{
                            backgroundColor: pillBg,
                            minWidth: 14,
                            height: 10,
                            padding: '0 2px',
                            opacity: feedback ? 0.5 : 1,
                            zIndex: 2,
                          }}
                        >
                          <span className="text-[5px] font-black text-white leading-none">{premiumTileLabel}</span>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Score animation overlay */}
                {scoreAnim && (
                  <TileScoreAnimation
                    basePoints={scoreAnim.basePoints}
                    multiplier={scoreAnim.multiplier}
                    startDelay={scoreAnim.startDelay}
                  />
                )}

                {/* Word solve score animation - rendered on the center cell */}
                {wordScoreAnim && wordScoreAnimCell === cellKey && (
                  <WordScoreAnimation
                    points={wordScoreAnim.points}
                    delay={wordScoreAnim.delay}
                  />
                )}
              </button>
            );
          })
        )}

        {/* Black backdrop behind the selection */}
        {backdropStyle && (
          <div style={backdropStyle}>
            {(() => {
              const activeWord = words.find(w => w.id === activeWordId);
              if (!activeWord) return null;
              const wordGuesses = guessHistory?.get(activeWord.id) || [];
              const hasGuessLetters = (guesses.get(activeWord.id) || '').replace(/ /g, '').length > 0;
              const isVert = activeWord.direction === 'vertical';
              if (isVert && !edgeLayout?.vertUtilBelow) {
                // Normal vertical: utility column on left
                return (
                  <div className="absolute left-0 top-0 bottom-0 flex flex-col items-center justify-between px-1" style={{ width: 44, pointerEvents: 'auto', paddingTop: 32, paddingBottom: 6 }}>
                    {!activeWord.is_solved ? (
                      <span className="text-[10px] font-medium text-white/50 tabular-nums text-center leading-tight">
                        {hasGuessLetters ? (
                          <>Guess:<br/><span className="text-white/80">{guessValue}</span></>
                        ) : (
                          <>Guess:<br/>—</>
                        )}
                      </span>
                    ) : <span />}
                    <div className="flex-1" />
                    <div className="flex flex-col items-center gap-1.5">
                      {wordGuesses.length > 0 && (
                        <button
                          onClick={(e) => { e.stopPropagation(); setShowHistory(prev => !prev); }}
                          className="flex items-center justify-center bg-gray-800/90 hover:bg-gray-700/90 rounded-full text-white/70 shadow-md transition-colors"
                          style={{ width: 26, height: 26 }}
                        >
                          <History className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {activeWord.is_solved && activeWord.word && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!showDefinition && !definition) fetchDefinition(activeWord.word!);
                            setShowDefinition(prev => !prev);
                          }}
                          className="flex items-center justify-center bg-gray-800/90 hover:bg-gray-700/90 rounded-full text-white/70 shadow-md transition-colors"
                          style={{ width: 26, height: 26 }}
                        >
                          <Info className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              }

              // Horizontal utility bar (used for: normal horizontal, reversed horizontal top, vertical edge-below)
              const utilPosition = edgeLayout?.horizReversed
                ? "absolute top-0 left-0 right-0"
                : "absolute bottom-0 left-0 right-0";

              return (
                <div className={`${utilPosition} flex items-center justify-between px-2.5`} style={{ height: 32, pointerEvents: 'auto' }}>
                  {!activeWord.is_solved && (
                    <span className="text-[12px] font-medium text-white/50 tabular-nums whitespace-nowrap">
                      {hasGuessLetters ? (
                         <>Guess: <span className="text-white/80">{guessValue}</span></>
                       ) : (
                         <>Guess: —</>
                       )}
                    </span>
                  )}
                  {activeWord.is_solved && <span />}
                  <div className="flex items-center gap-1.5">
                    {wordGuesses.length > 0 && (
                      <button
                        onClick={(e) => { e.stopPropagation(); setShowHistory(prev => !prev); }}
                        className="flex items-center justify-center bg-gray-800/90 hover:bg-gray-700/90 rounded-full text-white/70 shadow-md transition-colors"
                        style={{ width: 26, height: 26 }}
                      >
                        <History className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {activeWord.is_solved && activeWord.word && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!showDefinition && !definition) fetchDefinition(activeWord.word!);
                          setShowDefinition(prev => !prev);
                        }}
                        className="flex items-center justify-center bg-gray-800/90 hover:bg-gray-700/90 rounded-full text-white/70 shadow-md transition-colors"
                        style={{ width: 26, height: 26 }}
                      >
                        <Info className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* Pixel-perfect border overlay using measured cell positions */}
        {overlayStyle && (
          <div style={overlayStyle} />
        )}

        {/* Points badge - rendered separately at highest z-index */}
        {overlayStyle && (() => {
          const activeWord = words.find(w => w.id === activeWordId);
          if (!activeWord) return null;
          const isVert = activeWord.direction === 'vertical';
          return (
            <div
              className="absolute flex items-center justify-center bg-primary rounded-full text-primary-foreground font-bold text-[10px] sm:text-xs shadow-lg"
              style={{
                width: 22,
                height: 22,
                top: isVert
                  ? (overlayStyle.top as number) - 11
                  : (overlayStyle.top as number) + (overlayStyle.height as number) - 13,
                left: (overlayStyle.left as number) - 9,
                zIndex: 30,
                pointerEvents: 'none',
              }}
            >
              {activeWord.points}
            </div>
          );
        })()}

        {/* Definition popover */}
        {showDefinition && activeWordId && (() => {
          const activeWord = words.find(w => w.id === activeWordId);
          if (!activeWord || !backdropStyle) return null;
          const top = (backdropStyle.top as number) + (backdropStyle.height as number) + 4;
          return (
            <div
              className="absolute z-[61] bg-card border border-border rounded-lg shadow-xl p-3 max-w-[220px]"
              style={{ top, left: backdropStyle.left as number, pointerEvents: 'auto' }}
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-foreground uppercase">{activeWord.word}</span>
                <button onClick={() => setShowDefinition(false)} className="text-muted-foreground hover:text-foreground ml-2">
                  <X className="h-3 w-3" />
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground leading-snug">
                {definitionLoading ? 'Loading...' : definition || 'No definition found.'}
              </p>
            </div>
          );
        })()}

        {/* Guess History Panel - positioned below the selection */}
        {showHistory && activeWordId && (() => {
          const wordGuesses = guessHistory?.get(activeWordId) || [];
          if (wordGuesses.length === 0) return null;
          if (!backdropStyle) return null;
          const top = (backdropStyle.top as number) + (backdropStyle.height as number) + 4;
          return (
            <div
              className="absolute z-[60] bg-card border border-border rounded-lg shadow-2xl flex flex-col max-h-[200px] overflow-hidden animate-scale-in"
              style={{
                top,
                left: backdropStyle.left as number,
                minWidth: backdropStyle.width as number,
                maxWidth: 320,
                pointerEvents: 'auto',
              }}
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-3 py-2 border-b border-border">
                <h3 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <History className="h-3 w-3 text-primary" />
                  Guess History
                </h3>
                <button onClick={() => setShowHistory(false)} className="text-muted-foreground hover:text-foreground transition-colors">
                  <X className="h-3 w-3" />
                </button>
              </div>
              <ScrollArea className="flex-1 px-2 py-2 max-h-[160px]">
                <div className="flex flex-col gap-1 items-center">
                  {wordGuesses.map((g, i) => (
                    <div key={i} className="flex items-center gap-1.5">
                      <span className="text-[10px] font-mono text-muted-foreground w-3 text-right">{i + 1}</span>
                      <div className="flex gap-0.5">
                        {g.guess.split('').map((letter, j) => {
                          const fb = g.feedback[j];
                          const bg = fb === 'correct' ? 'bg-green-600' : fb === 'present' ? 'bg-yellow-600' : 'bg-muted';
                          return (
                            <div key={j} className={`${bg} text-white font-bold text-[10px] w-5 h-5 flex items-center justify-center rounded-sm`}>
                              {letter.toUpperCase()}
                            </div>
                          );
                        })}
                      </div>
                      {profiles && (
                        <div className="w-4 h-4 rounded-full border border-muted-foreground flex items-center justify-center flex-shrink-0">
                          <span className="text-[7px] font-bold text-muted-foreground">
                            {(profiles[g.userId]?.displayName || '?').charAt(0).toUpperCase()}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
