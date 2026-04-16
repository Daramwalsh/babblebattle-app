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

  // Edge detection for adaptive layouts
  const edgeLayout = useMemo(() => {
    if (!activeWordBounds) return null;
    const isVert = activeWordBounds.minCol === activeWordBounds.maxCol
      && activeWordBounds.minRow !== activeWordBounds.maxRow;
    const gridCols = board[0]?.length || 15;
    const gridRows = board.length || 15;
    const isAtLeftEdge = activeWordBounds.minCol === 0;
    const isAtRightEdge = activeWordBounds.maxCol === gridCols - 1;
    const isAtTopEdge = activeWordBounds.minRow === 0;
    const isAtBottomEdge = activeWordBounds.maxRow === gridRows - 1;
    return {
      isVert,
      isAtLeftEdge,
      isAtRightEdge,
      isAtTopEdge,
      isAtBottomEdge,
      // Vertical: utility moves below when at left edge
      vertUtilBelow: isVert && isAtLeftEdge,
      // Vertical: tabs move to left when at right edge
      vertTabsLeft: isVert && isAtRightEdge,
      // Horizontal: tabs go below only when word is at the topmost row
      horizReversed: !isVert && isAtTopEdge,
    };
  }, [activeWordBounds, board]);

  // Backdrop style (larger than overlay, behind it)
  const [backdropStyle, setBackdropStyle] = useState<React.CSSProperties | null>(null);
  // Tab size capped at 50% of tile size
  const [tabSizePx, setTabSizePx] = useState(14);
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
    tabSizePx,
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
      setBackdropStyle(null);
      return;
    }

    const grid = gridRef.current;
    const gridRect = grid.getBoundingClientRect();

    // Detect CSS transform scale on the grid (or any ancestor)
    // getBoundingClientRect returns screen-space (transformed) values,
    // but absolute positioning inside a transformed container uses local (untransformed) space.
    const scale = grid.offsetWidth > 0 ? gridRect.width / grid.offsetWidth : 1;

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

    // Backdrop only shows behind premium tabs strip, not a full box
    const isVertWord = activeWordBounds.minCol === activeWordBounds.maxCol
      && activeWordBounds.minRow !== activeWordBounds.maxRow;

    // Check if active word has any premium tiles WITH letters typed (tabs only show when cell has a letter)
    const activeWord = words.find(w => w.id === activeWordId);
    const activeCells = activeWord
      ? getCellsForWord(activeWord.start_row, activeWord.start_col, getWordLen(activeWord), activeWord.direction)
      : [];
    const hasPremiumTabsVisible = activeCells.some((c) => {
      const key = `${c.row}-${c.col}`;
      const isPremium = TRIPLE_WORD.has(key) || DOUBLE_WORD.has(key) || TRIPLE_LETTER.has(key) || DOUBLE_LETTER.has(key) || (c.row === 7 && c.col === 7);
      if (!isPremium) return false;
      // Check if cell has any letter (typed, solved, or previous guess)
      if (activeTypedCells.has(key) || solvedCells.has(key)) return true;
      // Check previous guess letters on the active word
      const cellEntries = cellToWordMap.get(key) || [];
      const activeEntry = cellEntries.find(e => e.word.id === activeWord?.id);
      if (activeEntry) {
        const prevGuess = previousGuesses.get(activeEntry.word.id) || '';
        if (prevGuess[activeEntry.cellIndex] && prevGuess[activeEntry.cellIndex] !== ' ') {
          return true;
        }
      }
      return false;
    });

    if (!hasPremiumTabsVisible) {
      setBackdropStyle(null);
    } else {
      const gridCols = board[0]?.length || 15;
      const gridRows = board.length || 15;
      const atRight = activeWordBounds.maxCol === gridCols - 1;
      const atBottom = activeWordBounds.maxRow === gridRows - 1;

      const selTop = (tlRect.top - gridRect.top) / scale - 4;
      const selLeft = (tlRect.left - gridRect.left) / scale - 4;
      const selWidth = (brRect.right - tlRect.left) / scale + 8;
      const selHeight = (brRect.bottom - tlRect.top) / scale + 8;

      // Cap tab size at 50% of tile dimension (use unscaled tile size)
      const tileW = tlRect.width / scale;
      const tileH = tlRect.height / scale;
      const computedTabSize = Math.floor(Math.min(tileW, tileH) * (isVertWord ? 0.6 : 0.5));
      setTabSizePx(computedTabSize);

      let bStyle: React.CSSProperties;
      const gap = 2;

      if (isVertWord) {
        const tabW = computedTabSize;
        if (atRight) {
          bStyle = {
            position: 'absolute',
            top: selTop,
            left: selLeft - tabW - gap,
            width: selWidth + tabW + gap,
            height: selHeight,
            background: 'linear-gradient(90deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.35) 100%)',
            borderRadius: '0.4rem',
            boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
            pointerEvents: 'none',
            zIndex: 19,
            animation: 'tab-slide-in 0.25s ease-out both',
          };
        } else {
          bStyle = {
            position: 'absolute',
            top: selTop,
            left: selLeft,
            width: selWidth + tabW + gap,
            height: selHeight,
            background: 'linear-gradient(270deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.35) 100%)',
            borderRadius: '0.4rem',
            boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
            pointerEvents: 'none',
            zIndex: 19,
            animation: 'tab-slide-in 0.25s ease-out both',
          };
        }
      } else {
        const tabH = computedTabSize;
        const atTop = activeWordBounds.minRow === 0;
        if (atTop) {
          // Tabs go below when word is at the topmost row
          bStyle = {
            position: 'absolute',
            top: selTop,
            left: selLeft,
            width: selWidth,
            height: selHeight + tabH + gap,
            background: 'linear-gradient(0deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.35) 100%)',
            borderRadius: '0.4rem',
            boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
            pointerEvents: 'none',
            zIndex: 19,
            animation: 'tab-slide-in 0.25s ease-out both',
          };
        } else {
          // Tabs go above by default
          bStyle = {
            position: 'absolute',
            top: selTop - tabH - gap,
            left: selLeft,
            width: selWidth,
            height: selHeight + tabH + gap,
            background: 'linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.35) 100%)',
            borderRadius: '0.4rem',
            boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
            pointerEvents: 'none',
            zIndex: 19,
            animation: 'tab-slide-in 0.25s ease-out both',
          };
        }
      }

      setBackdropStyle(bStyle);
    }
  }, [activeWordBounds?.minRow, activeWordBounds?.maxRow, activeWordBounds?.minCol, activeWordBounds?.maxCol, activeTypedCells, guesses, words, activeWordId, isZoomed, zoomTick, previousFeedback, previousGuesses, solvedCells, cellToWordMap]);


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
                  "w-full aspect-square flex items-center justify-center relative overflow-hidden",
                  "rounded transition-all duration-200",
                  boardBgColor,
                  isWordCell && !isSolved && "hover:brightness-95 cursor-pointer",
                  (!isWordCell || isSolved) && "cursor-default",
                  (isActive || scoreAnim || (wordScoreAnim && wordScoreAnimCell === cellKey)) && "overflow-visible"
                )}
                style={isActive ? { zIndex: 21, position: 'relative' } : undefined}
                onClick={() => {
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
                      const pillBg = premiumTileLabel.includes('W') ? 'rgb(251 113 133)' : premiumTileLabel === '3L' ? 'rgb(34 211 238)' : 'rgb(103 232 249)';
                      // Active tiles with a letter: show floating tab above (horizontal) or left (vertical)
                       if (isActive && !!activeWordId && showActivePremiumTab && letter) {
                         const aw = words.find(w => w.id === activeWordId);
                         const isVert = aw?.direction === 'vertical';
                         // Edge-aware tab positioning
                         const vertTabGoesLeft = edgeLayout?.vertTabsLeft;
                         const horizTabGoesBottom = edgeLayout?.horizReversed;
                         let tabStyle: React.CSSProperties;
                          if (isVert) {
                            if (vertTabGoesLeft) {
                              tabStyle = { position: 'absolute', right: 'calc(100% + 5px)', top: 0, width: tabSizePx, height: '100%', backgroundColor: pillBg, borderRadius: '4px 0 0 4px', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: -1 };
                            } else {
                              tabStyle = { position: 'absolute', left: 'calc(100% + 5px)', top: 0, width: tabSizePx, height: '100%', backgroundColor: pillBg, borderRadius: '0 4px 4px 0', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: -1 };
                            }
                          } else {
                            if (horizTabGoesBottom) {
                              tabStyle = { position: 'absolute', top: 'calc(100% + 5px)', left: 0, width: '100%', height: tabSizePx, backgroundColor: pillBg, borderRadius: '0 0 4px 4px', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: -1 };
                            } else {
                              tabStyle = { position: 'absolute', bottom: 'calc(100% + 5px)', left: 0, width: '100%', height: tabSizePx, backgroundColor: pillBg, borderRadius: '4px 4px 0 0', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: -1 };
                            }
                          }
                         return (
                           <div style={tabStyle}>
                             <span className="text-[7px] font-black leading-none whitespace-nowrap" style={{ color: premiumTileLabel.includes('L') ? 'rgb(30 58 138)' : 'white' }}>{premiumTileLabel}</span>
                           </div>
                         );
                       }
                      // Only show centered label when tile has no letter (untyped)
                      if (letter) return null;
                      const labelColor = premiumTileLabel.includes('W')
                        ? 'rgb(251 113 133)' // rose-400
                        : premiumTileLabel === '3L'
                          ? 'rgb(34 211 238)' // cyan-400
                          : 'rgb(103 232 249)'; // cyan-300
                      return (
                        <span
                          className="absolute inset-0 flex items-center justify-center text-[8px] font-black leading-none pointer-events-none"
                          style={{
                            color: labelColor,
                            opacity: 0.8,
                            zIndex: 2,
                          }}
                        >
                          {premiumTileLabel}
                        </span>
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
          <div style={backdropStyle} />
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

          // Check if the word has any premium cells at all
          const wordCells = activeWord
            ? getCellsForWord(activeWord.start_row, activeWord.start_col, getWordLen(activeWord), activeWord.direction)
            : [];
          // Premium tabs are only visible when cell has a non-previous letter
          const wordHasPremium = wordCells.some(c => {
            const key = `${c.row}-${c.col}`;
            const isPremiumSquare = TRIPLE_WORD.has(key) || DOUBLE_WORD.has(key) || TRIPLE_LETTER.has(key) || DOUBLE_LETTER.has(key) || (c.row === 7 && c.col === 7);
            if (!isPremiumSquare) return false;
            const { letter: cellLetter } = getCellContent(c.row, c.col);
            return !!cellLetter;
          });

          const gridW = gridRef.current!.offsetWidth;
          const gridH = gridRef.current!.offsetHeight;
          const panelW = 140;
          const panelMaxH = 200; // max-h-[200px]

          let panelStyle: React.CSSProperties;
          if (isVert) {
            // Position beside the selection, same side as premium tabs
            const tabsGoLeft = edgeLayout?.vertTabsLeft;
            const selRight = (overlayStyle.left as number) + (overlayStyle.width as number);
            const selLeft = overlayStyle.left as number;
            const gap = wordHasPremium ? tabSizePx + 10 : 6; // closer if no premium tabs
            let preferLeft = !!tabsGoLeft;

            // Check bounds and flip if needed
            if (preferLeft) {
              const leftPos = selLeft - gap - panelW;
              if (leftPos < 0) preferLeft = false; // flip to right
            } else {
              const rightPos = selRight + gap + panelW;
              if (rightPos > gridW) preferLeft = true; // flip to left
            }

            {
              let panelLeft = preferLeft ? selLeft - gap - panelW : selRight + gap;
              panelLeft = Math.max(0, Math.min(panelLeft, gridW - panelW));
              panelStyle = { top: overlayStyle.top as number, left: panelLeft, minWidth: panelW, zIndex: 35 };
            }
          } else {
            // Horizontal: above the premium tab area
            const tabsAtBottom = edgeLayout?.horizReversed;
            const tabH = wordHasPremium ? tabSizePx : 0; // no tab height offset if no premium
            const selTop = overlayStyle.top as number;
            const selBottom = selTop + (overlayStyle.height as number);
            let placeAbove = true; // default: above

            // Check if panel would go off the top
            const topPos = selTop - (wordHasPremium ? tabH + 4 : 2) - panelMaxH;
            if (topPos < 0) placeAbove = false;

            // If placing below, check it doesn't go off bottom
            if (!placeAbove) {
              const bottomPos = selBottom + (wordHasPremium ? tabH + 4 : 2) + panelMaxH;
              if (bottomPos > gridH) placeAbove = true; // flip back, top is lesser evil
            }

            if (placeAbove) {
              const offset = wordHasPremium ? tabH + 4 : 2;
              const panelLeft = Math.max(0, Math.min(overlayStyle.left as number, gridW - Math.max(overlayStyle.width as number, panelW)));
              panelStyle = {
                top: selTop - offset,
                left: panelLeft,
                minWidth: Math.max(overlayStyle.width as number, panelW),
                zIndex: 35,
                transform: 'translateY(-100%)',
              };
            } else {
              const offset = wordHasPremium ? tabH + 4 : 2;
              const panelLeft = Math.max(0, Math.min(overlayStyle.left as number, gridW - Math.max(overlayStyle.width as number, panelW)));
              panelStyle = {
                top: selBottom + offset,
                left: panelLeft,
                minWidth: Math.max(overlayStyle.width as number, panelW),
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

          const wordCellsForPremium = getCellsForWord(activeWord.start_row, activeWord.start_col, getWordLen(activeWord), activeWord.direction);
          const wordHasPremium = wordCellsForPremium.some(c => {
            const key = `${c.row}-${c.col}`;
            const isPremiumSquare = TRIPLE_WORD.has(key) || DOUBLE_WORD.has(key) || TRIPLE_LETTER.has(key) || DOUBLE_LETTER.has(key) || (c.row === 7 && c.col === 7);
            if (!isPremiumSquare) return false;
            const { letter: cellLetter } = getCellContent(c.row, c.col);
            return !!cellLetter;
          });

          const gridW = gridRef.current!.offsetWidth;
          const gridH = gridRef.current!.offsetHeight;
          const panelW = 160;
          const panelMaxH = 100;

          let panelStyle: React.CSSProperties;
          if (isVert) {
            const tabsGoLeft = edgeLayout?.vertTabsLeft;
            const selRight = (overlayStyle.left as number) + (overlayStyle.width as number);
            const selLeft = overlayStyle.left as number;
            const gap = wordHasPremium ? tabSizePx + 10 : 6;
            let preferLeft = !!tabsGoLeft;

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
            const tabsAtBottom = edgeLayout?.horizReversed;
            const tabH = wordHasPremium ? tabSizePx : 0;
            const selTop = overlayStyle.top as number;
            const selBottom = selTop + (overlayStyle.height as number);
            let placeAbove = true;

            const topPos = selTop - (wordHasPremium ? tabH + 4 : 2) - panelMaxH;
            if (topPos < 0) placeAbove = false;

            if (!placeAbove) {
              const bottomPos = selBottom + (wordHasPremium ? tabH + 4 : 2) + panelMaxH;
              if (bottomPos > gridH) placeAbove = true;
            }

            if (placeAbove) {
              const offset = wordHasPremium ? tabH + 4 : 2;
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
              const offset = wordHasPremium ? tabH + 4 : 2;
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
