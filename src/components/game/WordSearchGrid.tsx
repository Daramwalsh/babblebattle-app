import { useRef, useState, useEffect, useLayoutEffect, useMemo } from "react";
import { History, Info, X } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import type { BoardCell } from "@/lib/wordSearchGenerator";
import { getCellsForWord } from "@/lib/wordSearchGenerator";

import type { ScoreAnimData } from "@/lib/scrabbleValues";
import TileScoreAnimation from "./TileScoreAnimation";
import WordScoreAnimation from "./WordScoreAnimation";
import type { GameWord } from "@/types/game";
import { resolveGridCellCrossoverColor, resolveInactiveCrossoverColor, enrichBannerFeedbackWithPurple } from "@/lib/feedbackEngine";
import type { CrossoverFeedbackEntry } from "@/types/game";

interface WordSearchGridProps {
  board: BoardCell[][];
  solvedCells: Set<string>;
  onCellClick: (row: number, col: number) => void;
  wordCells: Set<string>;
  activeWordId: string | null;
  activeWordPrefilledGuess?: string;
  words: GameWord[];
  guesses: Map<string, string>;
  letterFeedback: Map<string, Map<number, 'correct' | 'present' | 'absent'>>;
  previousGuesses: Map<string, string>;
  previousFeedback: Map<string, Map<number, 'correct' | 'present' | 'absent'>>;
  lastPlayedWordId: string | null;
  scoreAnims?: ScoreAnimData[];
  wordScoreAnim?: { wordId: string; points: number; delay: number } | null;
  showHistory?: boolean;
  onToggleHistory?: () => void;
  guessHistory?: Map<string, Array<import('@/types/game').GuessHistoryEntry>>;
  profiles?: Record<string, { displayName: string; avatarUrl: string | null }>;
  isZoomed?: boolean;
  onZoomTargetChange?: (bounds: { wordId: string; left: number; top: number; width: number; height: number } | null) => void;
  showDefinition?: boolean;
  definition?: string | null;
  definitionLoading?: boolean;
  onToggleDefinition?: (word?: string) => void;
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
  activeWordPrefilledGuess,
  words,
  guesses,
  letterFeedback,
  previousGuesses,
  previousFeedback,
  lastPlayedWordId,
  scoreAnims,
  wordScoreAnim,
  showHistory,
  onToggleHistory,
  guessHistory,
  profiles,
  isZoomed,
  onZoomTargetChange,
  showDefinition,
  definition,
  definitionLoading,
  onToggleDefinition,
}: WordSearchGridProps) => {
  const gridRef = useRef<HTMLDivElement>(null);
  const [overlayStyle, setOverlayStyle] = useState<React.CSSProperties | null>(null);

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

  const activeTypedCells = useMemo(() => {
    if (!activeWordId) return new Set<string>();
    const activeWord = words.find(w => w.id === activeWordId);
    if (!activeWord) return new Set<string>();

    const currentGuess = guesses.get(activeWord.id) || '';
    const prefilledGuess = activeWordPrefilledGuess || '';
    const cells = getCellsForWord(activeWord.start_row, activeWord.start_col, getWordLen(activeWord), activeWord.direction);
    const result = new Set<string>();

    cells.forEach((cell, index) => {
      const currentChar = currentGuess[index] ?? ' ';
      const prefilledChar = prefilledGuess[index] ?? ' ';
      if (currentChar !== ' ' && currentChar !== prefilledChar) {
        result.add(`${cell.row}-${cell.col}`);
      }
    });

    return result;
  }, [activeWordId, words, guesses, activeWordPrefilledGuess]);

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

  // Re-measure after zoom CSS transition completes (350ms)
  const [zoomTick, setZoomTick] = useState(0);
  useEffect(() => {
    if (isZoomed === undefined) return;
    const t = setTimeout(() => setZoomTick(k => k + 1), 370);
    return () => clearTimeout(t);
  }, [isZoomed]);

  useLayoutEffect(() => {
    if (!onZoomTargetChange) return;
    if (!gridRef.current || !overlayStyle || !activeWordId) {
      onZoomTargetChange(null);
      return;
    }

    const grid = gridRef.current;
    const gridRect = grid.getBoundingClientRect();
    const scale = grid.offsetWidth > 0 ? gridRect.width / grid.offsetWidth : 1;
    const gridW = grid.offsetWidth || 1;
    const gridH = grid.offsetHeight || 1;

    let left = overlayStyle.left as number;
    let top = overlayStyle.top as number;
    let right = left + (overlayStyle.width as number);
    let bottom = top + (overlayStyle.height as number);

    // NOTE: intentionally exclude backdropStyle from zoom target
    // so that premium tabs appearing/disappearing don't shift the centering

    const activeWord = words.find(w => w.id === activeWordId);
    if (activeWord) {
      const isVert = activeWord.direction === 'vertical';
      const atLeftEdge = activeWord.start_col === 0;
      const badgeSize = 22;
      const badgeTop = isVert
        ? (overlayStyle.top as number) - 11
        : (overlayStyle.top as number) + (overlayStyle.height as number) - 13;
      const badgeLeft = atLeftEdge
        ? (overlayStyle.left as number) + (overlayStyle.width as number) - 13
        : (overlayStyle.left as number) - 9;
      left = Math.min(left, badgeLeft);
      top = Math.min(top, badgeTop);
      right = Math.max(right, badgeLeft + badgeSize);
      bottom = Math.max(bottom, badgeTop + badgeSize);
    }

    // Expand zoom target to include history or definition panel if visible
    const floatingPanel = showHistory
      ? (grid.querySelector('[data-history-panel="true"]') as HTMLDivElement | null)
      : showDefinition
        ? (grid.querySelector('[data-definition-panel="true"]') as HTMLDivElement | null)
        : null;

    if (floatingPanel) {
      const panelRect = floatingPanel.getBoundingClientRect();
      const panelLeft = (panelRect.left - gridRect.left) / scale;
      const panelTop = (panelRect.top - gridRect.top) / scale;
      const panelRight = panelLeft + panelRect.width / scale;
      const panelBottom = panelTop + panelRect.height / scale;
      left = Math.min(left, panelLeft);
      top = Math.min(top, panelTop);
      right = Math.max(right, panelRight);
      bottom = Math.max(bottom, panelBottom);
    }

    onZoomTargetChange({
      wordId: activeWordId,
      left: left / gridW,
      top: top / gridH,
      width: (right - left) / gridW,
      height: (bottom - top) / gridH,
    });
  }, [
    activeWordId,
    onZoomTargetChange,
    showHistory,
    showDefinition,
    definition,
    guessHistory,
    zoomTick,
    words,
    overlayStyle?.left,
    overlayStyle?.top,
    overlayStyle?.width,
    overlayStyle?.height,
  ]);

  // Measure actual cell positions from the DOM for pixel-perfect overlay
  useLayoutEffect(() => {
    if (!activeWordBounds || !gridRef.current) {
      setOverlayStyle(null);
      return;
    }

    const grid = gridRef.current;
    const gridRect = grid.getBoundingClientRect();
    const scale = grid.offsetWidth > 0 ? gridRect.width / grid.offsetWidth : 1;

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
      top: (tlRect.top - gridRect.top) / scale - 4,
      left: (tlRect.left - gridRect.left) / scale - 4,
      width: (brRect.right - tlRect.left) / scale + 8,
      height: (brRect.bottom - tlRect.top) / scale + 8,
      border: '3px solid hsl(var(--primary))',
      borderRadius: '0.5rem',
      pointerEvents: 'none',
      zIndex: 25,
      boxSizing: 'border-box',
    });
  }, [activeWordBounds?.minRow, activeWordBounds?.maxRow, activeWordBounds?.minCol, activeWordBounds?.maxCol, isZoomed, zoomTick]);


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
        const prevGuessStr = previousGuesses.get(activeWord.id) || '';
        const prevFeedbackMap = previousFeedback.get(activeWord.id);
        const draftChar = guess[cellIndex];
        const prevChar = prevGuessStr[cellIndex];
        const draftMatchesPrevious = !!draftChar && !!prevChar &&
          draftChar.toUpperCase() === prevChar.toUpperCase();

        // Show freshly typed letters without feedback. Letters that match the
        // board's known result keep their colour (orange/purple/grey).
        if (draftChar && draftChar !== ' ' && !draftMatchesPrevious) {
          return {
            letter: draftChar,
            feedback: undefined,
            isPrevious: false
          };
        }

        // Show previous guess with its feedback
        if (prevChar && prevChar !== ' ') {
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
            isPrevious: !draftMatchesPrevious
          };
        }

        // Don't return empty yet - fall through to check other words for guesses
      }
    }

    // Second priority: Check if any SOLVED word contains this cell
    const solvedEntry = cellEntries.find(e => e.word.is_solved && !!e.word.word);
    if (solvedEntry) {
      const solvedLetter = solvedEntry.word.word?.[solvedEntry.cellIndex];
      if (solvedLetter) {
        return { letter: solvedLetter, feedback: 'correct' as const, isPrevious: false };
      }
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
    <div className="w-full aspect-square rounded shadow-2xl overflow-visible">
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
            const showActivePremiumTab = isActive && !!letter;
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
                boardBgColor = "bg-gradient-to-br from-cyan-400/40 to-cyan-500/25";
                premiumLabel = "3W";
                premiumLabelColor = "text-cyan-300/70";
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
                boardBgColor = "bg-gradient-to-br from-rose-300/30 to-rose-400/18";
                premiumLabel = "2L";
                premiumLabelColor = "text-rose-200/60";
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
                  premiumBorderClass = "border-[#1E5FD9]";
                  premiumTileLabel = "3W";
                  premiumTriangleColor = "#4B7BD6";
                  break;
                case 'double-word':
                  premiumBorderClass = "border-[#B8324F]";
                  premiumTileLabel = "2W";
                  premiumTriangleColor = "#E8869A";
                  break;
                case 'triple-letter':
                  premiumBorderClass = "border-[#4A85E8]";
                  premiumTileLabel = "3L";
                  premiumTriangleColor = "#7AA0E5";
                  break;
                case 'double-letter':
                  premiumBorderClass = "border-[#EC7A92]";
                  premiumTileLabel = "2L";
                  premiumTriangleColor = "#F2A8B6";
                  break;
                case 'center':
                  premiumBorderClass = "border-[#B8324F]";
                  premiumTileLabel = "2W";
                  premiumTriangleColor = "#E8869A";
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
                  "w-full aspect-square flex items-center justify-center relative overflow-hidden",
                  "rounded transition-all duration-200",
                  boardBgColor,
                  isWordCell && !isSolved && "hover:brightness-95 cursor-pointer",
                  (!isWordCell || isSolved) && "cursor-default",
                  (isActive || scoreAnim || (wordScoreAnim && wordScoreAnimCell === cellKey) || lastPlayedIndex !== undefined) && "overflow-visible"
                )}
                style={isActive ? { zIndex: 21, position: 'relative' } : (lastPlayedIndex !== undefined ? { zIndex: 20, position: 'relative' } : undefined)}
                onClick={() => {
                  onCellClick(rowIdx, colIdx);
                }}
                disabled={false}
              >
                {/* Premium square label — empty tile shows filled premium background */}
                {!showTile && premiumLabel && (() => {
                  // Background tints: 2L/2W rose, 3L/3W blue
                  const fillBg = premiumSquare === 'triple-word' ? 'rgba(96,165,250,0.18)'
                    : premiumSquare === 'double-word' || premiumSquare === 'center' ? 'rgba(253,206,203,0.22)'
                    : premiumSquare === 'triple-letter' ? 'rgba(96,165,250,0.18)'
                    : 'rgba(253,206,203,0.22)'; // double-letter rose
                  // Shape styling: 2W/2L diamond rose; 3W solid blue 8-point star; 3L stroke blue 8-point star
                  const isDouble = premiumSquare === 'double-word' || premiumSquare === 'center' || premiumSquare === 'double-letter';
                  const isTriple = premiumSquare === 'triple-word' || premiumSquare === 'triple-letter';
                  const diamondColor = premiumSquare === 'double-letter' ? '#F2A8B6' : '#E8869A'; // rose for 2x
                  // Slate-blue shades: 3W deeper, 3L lighter
                  const starColor = premiumSquare === 'triple-word' ? '#4B7BD6' : '#7AA0E5';
                  const labelTextColor = isDouble ? diamondColor : starColor;
                  return (
                    <div className="absolute inset-0 rounded flex items-center justify-center" style={{ backgroundColor: fillBg }}>
                      {/* Dark semi-transparent overlay to tone down conspicuousness */}
                      <div className="absolute inset-0 rounded pointer-events-none" style={{ backgroundColor: 'rgba(0,0,0,0.4)', zIndex: 3 }} aria-hidden />
                      {isDouble && (
                        <div
                          className="absolute pointer-events-none flex items-center justify-center rounded"
                          style={{ inset: 0, zIndex: 1 }}
                          aria-hidden
                        >
                          <div
                            style={{
                              width: premiumSquare === 'double-letter' ? '72%' : '65%',
                              height: premiumSquare === 'double-letter' ? '72%' : '65%',
                              transform: 'rotate(45deg)',
                              backgroundColor: premiumSquare === 'double-letter' ? 'transparent' : diamondColor,
                              border: premiumSquare === 'double-letter' ? `2.5px solid ${diamondColor}` : 'none',
                              borderRadius: '3px',
                              opacity: 0.1,
                            }}
                          />
                        </div>
                      )}
                      {isTriple && (
                        <div
                          className="absolute pointer-events-none flex items-center justify-center"
                          style={{ inset: 0, zIndex: 1, opacity: 0.1 }}
                          aria-hidden
                        >
                          <div style={{ position: 'relative', width: '77%', height: '77%', transform: 'translateY(0.02em) rotate(22.5deg)' }}>
                            {premiumSquare === 'triple-word' ? (
                              <div
                                style={{
                                  position: 'absolute',
                                  top: '-1px',
                                  left: '-1px',
                                  right: '-1px',
                                  bottom: '-1px',
                                  backgroundColor: starColor,
                                  clipPath: 'polygon(50% 0%, 64.54% 14.90%, 85.36% 14.64%, 85.10% 35.46%, 100% 50%, 85.10% 64.54%, 85.36% 85.36%, 64.54% 85.10%, 50% 100%, 35.46% 85.10%, 14.64% 85.36%, 14.90% 64.54%, 0% 50%, 14.90% 35.46%, 14.64% 14.64%, 35.46% 14.90%)',
                                }}
                              />
                            ) : (
                              <svg
                                viewBox="0 0 100 100"
                                preserveAspectRatio="none"
                                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', overflow: 'visible' }}
                              >
                                <polygon
                                  points="50,0 64.54,14.90 85.36,14.64 85.10,35.46 100,50 85.10,64.54 85.36,85.36 64.54,85.10 50,100 35.46,85.10 14.64,85.36 14.90,64.54 0,50 14.90,35.46 14.64,14.64 35.46,14.90"
                                  fill="none"
                                  stroke={starColor}
                                  strokeWidth={2}
                                  vectorEffect="non-scaling-stroke"
                                  strokeLinejoin="miter"
                                />
                              </svg>
                            )}
                          </div>
                        </div>
                      )}
                      <span
                        className="text-[8px] font-black text-center leading-none relative"
                        style={{ color: labelTextColor, zIndex: 2, opacity: isDouble || isTriple ? 0.5 : 1 }}
                      >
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

                {/* 3D White tile (rendered fully opaque, even for previous guesses) */}
                {showTile && (
                    <div
                      className={cn(
                        "absolute inset-0 flex items-center justify-center box-border",
                        "rounded",
                        tileBgColor,
                        "shadow-[0_2px_4px_rgba(0,0,0,0.3),0_4px_8px_rgba(0,0,0,0.15)]",
                        premiumBorderClass
                          ? cn("border-2", premiumBorderClass)
                          : "border-2 border-t-gray-200/50 border-l-gray-200/50 border-b-gray-400/60 border-r-gray-400/60",
                        tileTextColor
                      )}
                      style={lastPlayedIndex !== undefined ? {

                        animation: `tile-pop 1s ease-out ${0.5 + lastPlayedIndex * 0.1}s 3 both`,
                      } : undefined}
                    >
                      {/* Premium shape behind the letter: diamond for 2L/2W, 8-point star for 3L/3W */}
                      {(premiumTileLabel === '2L' || premiumTileLabel === '2W' || premiumTileLabel === '3L' || premiumTileLabel === '3W') && (() => {
                        const isStar = premiumTileLabel === '3L' || premiumTileLabel === '3W';
                        const isStroke = premiumTileLabel === '2L' || premiumTileLabel === '3L';
                        const isSolid = premiumTileLabel === '2W' || premiumTileLabel === '3W';
                        // Defaults: diamonds rose, stars blue (3W deeper, 3L lighter)
                        let solidColor = isStar
                          ? (premiumTileLabel === '3W' ? '#4B7BD6' : '#7AA0E5')
                          : (premiumTileLabel === '2L' ? '#F2A8B6' : '#E8869A');
                        let strokeColor = solidColor;
                        let validatedOpacity: number | null = null;
                        if (feedback === 'correct') {
                          solidColor = '#26B261'; strokeColor = '#26B261'; validatedOpacity = 1;
                        } else if (feedback === 'purple') {
                          solidColor = '#914EDF'; strokeColor = '#914EDF'; validatedOpacity = 1;
                        } else if (feedback === 'present') {
                          solidColor = '#EB6206'; strokeColor = '#EB6206'; validatedOpacity = 1;
                        } else if (feedback === 'absent') {
                          solidColor = '#63636C'; strokeColor = '#63636C'; validatedOpacity = 1;
                        }
                        // When the tile has no letter (empty white premium tile), render the shape lighter than the label text (label opacity 0.5)
                        const baseOpacity = !letter
                          ? (isStar ? (isSolid ? 0.18 : 0.28) : (isSolid ? 0.25 : 0.35))
                          : isStar
                            ? (isSolid ? 0.3 : 0.5)
                            : (isSolid ? 0.5 : 0.85);
                        if (isStar) {
                          const clipPath = 'polygon(50% 0%, 64.54% 14.90%, 85.36% 14.64%, 85.10% 35.46%, 100% 50%, 85.10% 64.54%, 85.36% 85.36%, 64.54% 85.10%, 50% 100%, 35.46% 85.10%, 14.64% 85.36%, 14.90% 64.54%, 0% 50%, 14.90% 35.46%, 14.64% 14.64%, 35.46% 14.90%)';
                          return (
                            <div
                              className="absolute pointer-events-none flex items-center justify-center"
                              style={{ inset: 0, zIndex: 1, opacity: validatedOpacity ?? baseOpacity }}
                              aria-hidden
                            >
                              <div style={{ position: 'relative', width: '85%', height: '85%', transform: 'translateY(0.02em) rotate(22.5deg)' }}>
                                {isSolid ? (
                                  <div style={{ position: 'absolute', top: '-1px', left: '-1px', right: '-1px', bottom: '-1px', backgroundColor: solidColor, clipPath }} />
                                ) : (
                                  <svg
                                    viewBox="0 0 100 100"
                                    preserveAspectRatio="none"
                                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', overflow: 'visible' }}
                                  >
                                    <polygon
                                      points="50,0 64.54,14.90 85.36,14.64 85.10,35.46 100,50 85.10,64.54 85.36,85.36 64.54,85.10 50,100 35.46,85.10 14.64,85.36 14.90,64.54 0,50 14.90,35.46 14.64,14.64 35.46,14.90"
                                      fill="none"
                                      stroke={strokeColor}
                                      strokeWidth={2}
                                      vectorEffect="non-scaling-stroke"
                                      strokeLinejoin="miter"
                                    />
                                  </svg>
                                )}
                              </div>
                            </div>
                          );
                        }
                        return (
                          <div
                            className="absolute pointer-events-none flex items-center justify-center rounded"
                            style={{ inset: 0, zIndex: 1 }}
                            aria-hidden
                          >
                            <div
                              style={{
                                width: '73%',
                                height: '73%',
                              transform: isStroke ? 'translateY(0.01em) rotate(45deg)' : 'rotate(45deg)',
                                backgroundColor: isSolid ? solidColor : 'transparent',
                                border: isStroke ? `2.5px solid ${strokeColor}` : 'none',
                                borderRadius: '3px',
                                opacity: validatedOpacity ?? baseOpacity,
                              }}
                            />
                          </div>
                        );
                      })()}
                      <span
                        className={cn(
                          "absolute inset-0 flex items-center justify-center text-[15px] sm:text-xl md:text-2xl font-bold drop-shadow-sm",
                        )}
                        style={{ zIndex: 3, lineHeight: 'normal', display: 'flex', alignItems: 'center', justifyContent: 'center', transform: 'translateY(0.03em)', fontFamily: '"Roboto", sans-serif', fontWeight: 800, fontStretch: '100%' }}
                      >
                        {letter}
                      </span>
                      {/* Empty premium tile faint label (only when no letter) */}
                      {premiumTileLabel && !letter && (() => {
                        const labelColor = premiumTileLabel === '3W'
                          ? '#4B7BD6'
                          : premiumTileLabel === '3L'
                            ? '#7AA0E5'
                            : premiumTileLabel === '2W'
                              ? '#E8869A'
                              : '#F2A8B6'; // 2L
                        return (
                          <span
                            className="absolute inset-0 flex items-center justify-center text-[8px] font-black leading-none pointer-events-none"
                            style={{ color: labelColor, opacity: 0.5, zIndex: 2 }}
                          >
                            {premiumTileLabel}
                          </span>
                        );
                      })()}
                      {/* Small premium label in the bottom-right corner of guessed premium tiles */}
                      {premiumTileLabel && letter && (
                        <span
                          className="absolute bottom-0 right-0 leading-none pointer-events-none font-bold"
                          style={{ fontSize: '5px', zIndex: 4, letterSpacing: '0em', color: 'currentColor', opacity: 0.9, fontFamily: '"Asap Condensed", sans-serif', paddingRight: '1px' }}
                        >
                          {premiumTileLabel}
                        </span>
                      )}
                    </div>
                )}

                {/* Semi-transparent white overlay to "fade" previous guess tiles without altering the tile itself */}
                {showTile && isPrevious && (
                  <div
                    className="absolute inset-0 rounded pointer-events-none"
                    style={{ backgroundColor: 'rgba(255,255,255,0.4)', zIndex: 4 }}
                    aria-hidden
                  />
                )}

                {/* Score animation overlay */}
                {scoreAnim && (
                  <TileScoreAnimation
                    basePoints={scoreAnim.basePoints}
                    multiplier={scoreAnim.multiplier}
                    startDelay={scoreAnim.startDelay}
                    negative={scoreAnim.negative}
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


        {/* Pixel-perfect border overlay using measured cell positions */}
        {overlayStyle && (
          <div style={overlayStyle} />
        )}

        {/* Points badge - rendered separately at highest z-index */}
        {overlayStyle && (() => {
          const activeWord = words.find(w => w.id === activeWordId);
          if (!activeWord) return null;
          const isVert = activeWord.direction === 'vertical';
          const atLeftEdge = activeWord.start_col === 0;
          return (
            <div
              className="absolute flex items-center justify-center bg-primary rounded-full text-primary-foreground font-bold text-[10px] sm:text-xs shadow-lg"
              style={{
                width: 22,
                height: 22,
                top: isVert
                  ? (overlayStyle.top as number) - 11
                  : (overlayStyle.top as number) + (overlayStyle.height as number) - 13,
                left: atLeftEdge
                  ? (overlayStyle.left as number) + (overlayStyle.width as number) - 13
                  : (overlayStyle.left as number) - 9,
                zIndex: 40,
                pointerEvents: 'none',
              }}
            >
              {activeWord.points}
            </div>
          );
        })()}

        {/* Floating guess history panel */}
        {showHistory && overlayStyle && gridRef.current && (() => {
          const wordGuesses = activeWordId ? (guessHistory?.get(activeWordId) || []) : [];
          if (wordGuesses.length === 0) return null;
          const activeWord = words.find(w => w.id === activeWordId);
          const isVert = activeWord?.direction === 'vertical';
          const lastCol = (board[0]?.length || 15) - 1;
          const lastRow = (board.length || 15) - 1;

          const gridW = gridRef.current!.offsetWidth;
          const gridH = gridRef.current!.offsetHeight;
          // Dynamic width: grow with the longest guess so long words are never cropped.
          // Layout: px-2 (16) + index (12) + gap (6) + tiles (22 per letter) + gap (6) + avatar (16)
          const maxGuessLen = Math.max(1, ...wordGuesses.map(g => g.guess.length));
          const panelW = Math.max(180, 16 + 12 + 6 + (maxGuessLen * 22 - 2) + 6 + 16);
          const panelMaxH = 200; // max-h-[200px]
          const gap = 6;

          const selLeft = overlayStyle.left as number;
          const selRight = selLeft + (overlayStyle.width as number);
          const selTop = overlayStyle.top as number;
          const selBottom = selTop + (overlayStyle.height as number);

          let panelStyle: React.CSSProperties;
          if (isVert) {
            // Position beside the selection; prefer left when the word is in the last column
            const isRightEdge = (activeWord?.start_col ?? 0) >= lastCol - 1;
            const roomLeft = selLeft - gap;
            const roomRight = gridW - selRight - gap;
            const fitsLeft = roomLeft >= panelW;
            const fitsRight = roomRight >= panelW;

            let preferLeft: boolean;
            if (fitsLeft && fitsRight) preferLeft = isRightEdge;
            else if (fitsLeft) preferLeft = true;
            else if (fitsRight) preferLeft = false;
            else preferLeft = roomLeft >= roomRight; // neither side fits; pick the larger gap

            // Hard collision-safe placement: panel must sit fully outside the word rect.
            let panelLeft = preferLeft
              ? Math.max(0, selLeft - gap - panelW)
              : Math.min(gridW - panelW, selRight + gap);
            // Enforce non-overlap even if clamped to grid edge
            if (preferLeft) panelLeft = Math.min(panelLeft, selLeft - gap - panelW);
            else panelLeft = Math.max(panelLeft, selRight + gap);

            panelStyle = {
              top: selTop,
              left: panelLeft,
              minWidth: panelW,
              maxWidth: panelW,
              zIndex: 35,
            };
          } else {
            // Horizontal: above the word, or below when near the bottom edge
            const isBottomEdge = (activeWord?.start_row ?? 0) >= lastRow - 1;
            const roomAbove = selTop - 2;
            const roomBelow = gridH - selBottom - 2;
            const fitsAbove = roomAbove >= panelMaxH;
            const fitsBelow = roomBelow >= panelMaxH;

            let placeAbove: boolean;
            if (fitsAbove && fitsBelow) placeAbove = !isBottomEdge;
            else if (fitsAbove) placeAbove = true;
            else if (fitsBelow) placeAbove = false;
            else placeAbove = roomAbove >= roomBelow;

            const offset = 2;
            const actualW = Math.max(overlayStyle.width as number, panelW);
            const panelLeft = Math.max(0, Math.min(selLeft, gridW - actualW));

            if (placeAbove) {
              panelStyle = {
                top: selTop - offset,
                left: panelLeft,
                minWidth: actualW,
                maxWidth: actualW,
                zIndex: 35,
                transform: 'translateY(-100%)',
              };
            } else {
              panelStyle = {
                top: selBottom + offset,
                left: panelLeft,
                minWidth: actualW,
                maxWidth: actualW,
                zIndex: 35,
              };
            }
          }


          return (
            <div
              data-history-panel="true"
              className="absolute bg-card border border-border rounded-lg shadow-2xl flex flex-col max-h-[200px] overflow-hidden animate-scale-in"
              style={panelStyle}
            >
              <div className="flex items-center justify-between px-3 py-2 border-b border-border">
                <h3 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <History className="h-3 w-3 text-primary" />
                  Guess History
                </h3>
                <button onClick={onToggleHistory} className="text-muted-foreground hover:text-foreground transition-colors">
                  <X className="h-3 w-3" />
                </button>
              </div>
              <ScrollArea className="flex-1 px-2 py-2 max-h-[160px]">
                <div className="flex flex-col gap-1.5 items-center">
                  {wordGuesses.map((g, i) => (
                    <div key={i} className="flex items-center gap-1.5">
                      <span className="text-[10px] font-medium text-muted-foreground w-3 text-right tabular-nums">{i + 1}</span>
                      <div className="flex gap-0.5">
                        {(() => {
                          // Compute enriched feedback with purple for this history entry
                          const fbMap = new Map<number, 'correct' | 'present' | 'absent'>();
                          g.feedback.forEach((fb, idx) => fbMap.set(idx, fb as 'correct' | 'present' | 'absent'));
                          const enriched = activeWordId
                            ? enrichBannerFeedbackWithPurple(fbMap, activeWordId, (g.crossoverFeedback || null) as CrossoverFeedbackEntry[] | null, words)
                            : fbMap;
                          return g.guess.split('').map((letter, j) => {
                            const fb = enriched.get(j) || g.feedback[j];
                            const tileBg = fb === 'correct' ? 'bg-green-500' : fb === 'purple' ? 'bg-purple-500' : fb === 'present' ? 'bg-orange-500' : fb === 'absent' ? 'bg-gray-500' : 'bg-white';
                            const textColor = fb === 'correct' || fb === 'present' || fb === 'purple' || fb === 'absent' ? 'text-white' : 'text-gray-900';
                            const borderClass = fb === 'correct'
                              ? 'border-t-green-400/60 border-l-green-400/60 border-b-green-700/80 border-r-green-700/80'
                              : fb === 'purple'
                              ? 'border-t-purple-400/60 border-l-purple-400/60 border-b-purple-700/80 border-r-purple-700/80'
                              : fb === 'present'
                              ? 'border-t-orange-400/60 border-l-orange-400/60 border-b-orange-700/80 border-r-orange-700/80'
                              : fb === 'absent'
                              ? 'border-t-gray-400/60 border-l-gray-400/60 border-b-gray-600/80 border-r-gray-600/80'
                              : 'border-t-white/40 border-l-white/40 border-b-gray-400/60 border-r-gray-400/60';
                            return (
                              <div
                                key={j}
                                className={cn(
                                  "flex items-center justify-center rounded border",
                                  tileBg,
                                  borderClass,
                                  "shadow-[0_1px_2px_rgba(0,0,0,0.3),0_2px_4px_rgba(0,0,0,0.15)]"
                                )}
                                style={{ width: 20, height: 20 }}
                              >
                                <span className={cn("text-[13px] font-bold drop-shadow-sm leading-none", textColor)}>
                                  {letter.toUpperCase()}
                                </span>
                              </div>
                            );
                          });
                        })()}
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

        {/* Floating definition panel — same positioning as guess history */}
        {showDefinition && overlayStyle && gridRef.current && (() => {
          const activeWord = words.find(w => w.id === activeWordId);
          if (!activeWord) return null;
          // Derive word text only when actually solved or all positions confirmed via crossovers.
          // Don't trust activeWord.word alone — solo / freshly-inserted games expose the unmasked answer.
          const wCells = getCellsForWord(activeWord.start_row, activeWord.start_col, getWordLen(activeWord), activeWord.direction);
          const confirmed = previousFeedback.get(activeWord.id);
          const allKnown = wCells.every((c, idx) =>
            solvedCells.has(`${c.row}-${c.col}`) || confirmed?.get(idx) === 'correct'
          );
          let wordText: string | null = null;
          if (activeWord.is_solved && activeWord.word) {
            wordText = activeWord.word;
          } else if (allKnown) {
            wordText = wCells.map(c => board[c.row]?.[c.col]?.letter || '').join('');
          }
          if (!wordText) return null;
          const isVert = activeWord.direction === 'vertical';
          const lastCol = (board[0]?.length || 15) - 1;
          const lastRow = (board.length || 15) - 1;

          const gridW = gridRef.current!.offsetWidth;
          const gridH = gridRef.current!.offsetHeight;
          const panelW = 160;
          const panelMaxH = 100;

          let panelStyle: React.CSSProperties;
          if (isVert) {
            // Position beside the selection; prefer left when the word is in the last column
            const isRightEdge = activeWord.start_col >= lastCol - 1;
            const selRight = (overlayStyle.left as number) + (overlayStyle.width as number);
            const selLeft = overlayStyle.left as number;
            const gap = 6;
            let preferLeft = isRightEdge;

            if (preferLeft) {
              const leftPos = selLeft - gap - panelW;
              if (leftPos < 0) preferLeft = false;
            } else {
              const rightPos = selRight + gap + panelW;
              if (rightPos > gridW) preferLeft = true;
            }

            let panelLeft = preferLeft
              ? selLeft - gap - panelW
              : selRight + gap;
            // Clamp to grid boundaries (same fix as history panel)
            panelLeft = Math.max(0, Math.min(panelLeft, gridW - panelW));

            panelStyle = preferLeft
              ? { top: overlayStyle.top as number, left: panelLeft, minWidth: panelW, maxWidth: panelW, zIndex: 35 }
              : { top: overlayStyle.top as number, left: panelLeft, minWidth: panelW, maxWidth: panelW, zIndex: 35 };
          } else {
            // Horizontal: above the word, or below when near the bottom edge
            const isBottomEdge = activeWord.start_row >= lastRow - 1;
            const selTop = overlayStyle.top as number;
            const selBottom = selTop + (overlayStyle.height as number);
            let placeAbove = !isBottomEdge;


            const topPos = selTop - (2) - panelMaxH;
            if (topPos < 0) placeAbove = false;

            if (!placeAbove) {
              const bottomPos = selBottom + (2) + panelMaxH;
              if (bottomPos > gridH) placeAbove = true;
            }

            if (placeAbove) {
              const offset = 2;
              const actualW = Math.max(overlayStyle.width as number, panelW);
              const clampedLeft = Math.max(0, Math.min(overlayStyle.left as number, gridW - actualW));
              panelStyle = {
                top: selTop - offset,
                left: clampedLeft,
                minWidth: actualW,
                maxWidth: Math.max(overlayStyle.width as number, panelW + 40),
                zIndex: 35,
                transform: 'translateY(-100%)',
              };
            } else {
              const offset = 2;
              const actualW = Math.max(overlayStyle.width as number, panelW);
              const clampedLeft = Math.max(0, Math.min(overlayStyle.left as number, gridW - actualW));
              panelStyle = {
                top: selBottom + offset,
                left: clampedLeft,
                minWidth: actualW,
                maxWidth: Math.max(overlayStyle.width as number, panelW + 40),
                zIndex: 35,
              };
            }
          }

          return (
            <div
              data-definition-panel="true"
              className="absolute bg-card border border-border rounded-lg shadow-2xl flex flex-col overflow-hidden animate-scale-in"
              style={panelStyle}
            >
              <div className="flex items-center justify-between px-3 py-2 border-b border-border">
                <h3 className="text-xs font-bold text-foreground uppercase">{wordText}</h3>
                <button onClick={() => onToggleDefinition?.()} className="text-muted-foreground hover:text-foreground transition-colors">
                  <X className="h-3 w-3" />
                </button>
              </div>
              <div className="px-3 py-2">
                <p className="text-[11px] text-muted-foreground leading-snug">
                  {definitionLoading ? 'Loading...' : definition || 'No definition found.'}
                </p>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
