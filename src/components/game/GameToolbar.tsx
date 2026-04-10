import { useState, useCallback, useRef, useMemo } from "react";
import { History, Info, X } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { getCellsForWord } from "@/lib/wordSearchGenerator";
import { getScrabbleLetterValue, getLetterMultiplier, getWordMultiplier } from "@/lib/scrabbleValues";
import type { GameWord } from "@/types/game";
import { getWordLen } from "@/types/game";

interface GameToolbarProps {
  activeWordId: string | null;
  words: GameWord[];
  guesses: Map<string, string>;
  guessHistory?: Map<string, Array<{ guess: string; feedback: string[]; userId: string }>>;
  profiles?: Record<string, { displayName: string; avatarUrl: string | null }>;
}

const GameToolbar = ({ activeWordId, words, guesses, guessHistory, profiles }: GameToolbarProps) => {
  const [showHistory, setShowHistory] = useState(false);
  const [showDefinition, setShowDefinition] = useState(false);
  const [definition, setDefinition] = useState<string | null>(null);
  const [definitionLoading, setDefinitionLoading] = useState(false);

  const prevActiveRef = useRef(activeWordId);
  if (prevActiveRef.current !== activeWordId) {
    prevActiveRef.current = activeWordId;
    if (showHistory) setShowHistory(false);
    if (showDefinition) setShowDefinition(false);
    setDefinition(null);
  }

  const activeWord = activeWordId ? words.find(w => w.id === activeWordId) : null;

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

  const hasGuessLetters = activeWord ? (guesses.get(activeWord.id) || '').replace(/ /g, '').length > 0 : false;
  const wordGuesses = activeWord ? (guessHistory?.get(activeWord.id) || []) : [];

  return (
    <div className="w-full">
      <div className="flex items-center justify-between h-10 px-4"
        style={{ background: 'hsl(var(--muted) / 0.7)', borderBottom: '1px solid hsl(var(--border) / 0.5)' }}
      >
        {/* Guess score */}
        {!activeWord ? (
          <span className="text-xs font-medium text-white/30">Select a word</span>
        ) : !activeWord.is_solved ? (
          <span className="text-xs font-medium text-white/50 tabular-nums whitespace-nowrap">
            Guess value: <span className="text-white/80">{hasGuessLetters ? guessValue : '—'}</span>
          </span>
        ) : (
          <span className="text-xs font-medium text-white/50">
            {activeWord.word?.toUpperCase()} • {activeWord.points}pts
          </span>
        )}

        {/* Buttons */}
        <div className="flex items-center gap-2">
          {wordGuesses.length > 0 && (
            <button
              onClick={() => setShowHistory(prev => !prev)}
              className="flex items-center justify-center bg-gray-800/90 hover:bg-gray-700/90 rounded-full text-white/70 shadow-md transition-colors border-[3px] border-primary/60"
              style={{ width: 30, height: 30 }}
            >
              <History className="h-3.5 w-3.5" />
            </button>
          )}
          {activeWord?.is_solved && activeWord.word && (
            <button
              onClick={() => {
                if (!showDefinition && !definition) fetchDefinition(activeWord.word!);
                setShowDefinition(prev => !prev);
              }}
              className="flex items-center justify-center bg-gray-800/90 hover:bg-gray-700/90 rounded-full text-white/70 shadow-md transition-colors border-[3px] border-primary/60"
              style={{ width: 30, height: 30 }}
            >
              <Info className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Guess History Panel */}
      {showHistory && wordGuesses.length > 0 && (
        <div className="mt-1 bg-card border border-border rounded-lg shadow-2xl flex flex-col max-h-[200px] overflow-hidden animate-scale-in">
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
      )}

      {/* Definition Panel */}
      {showDefinition && activeWord?.is_solved && activeWord.word && (
        <div className="mt-1 bg-card border border-border rounded-lg shadow-xl p-3">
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
      )}
    </div>
  );
};

export default GameToolbar;
