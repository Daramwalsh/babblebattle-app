import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { BookOpen, Search, X } from "lucide-react";
import { getScrabbleLetterValue } from "@/lib/scrabbleValues";

interface DictionarySearchProps {
  dictionary: Set<string>;
}

const DictionarySearch = ({ dictionary }: DictionarySearchProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ word: string; found: boolean; definition: string | null; defLoading: boolean } | null>(null);
  const [viewportHeight, setViewportHeight] = useState(typeof window !== "undefined" ? window.innerHeight : 0);
  const [viewportTop, setViewportTop] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const proxyInputRef = useRef<HTMLInputElement>(null);
  const shouldFocusRef = useRef(false);

  // Fetch definition from free dictionary API
  const fetchDefinition = useCallback(async (word: string) => {
    setResult(prev => prev ? { ...prev, defLoading: true } : null);
    try {
      const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${word.toLowerCase()}`);
      if (res.ok) {
        const data = await res.json();
        const meaning = data?.[0]?.meanings?.[0]?.definitions?.[0]?.definition;
        setResult(prev => prev ? { ...prev, definition: meaning || "No definition found.", defLoading: false } : null);
      } else {
        setResult(prev => prev ? { ...prev, definition: "No definition found.", defLoading: false } : null);
      }
    } catch {
      setResult(prev => prev ? { ...prev, definition: "Unable to load definition.", defLoading: false } : null);
    }
  }, []);

  const handleSearch = useCallback(() => {
    const word = query.trim().toUpperCase();
    if (!word) return;
    const found = dictionary.has(word);
    setResult({ word, found, definition: null, defLoading: false });
    if (found) {
      fetchDefinition(word);
    }
  }, [query, dictionary, fetchDefinition]);

  // Viewport handling (same pattern as GameChat)
  useEffect(() => {
    if (!isOpen) {
      setViewportHeight(typeof window !== "undefined" ? window.innerHeight : 0);
      setViewportTop(0);
      return;
    }

    const html = document.documentElement;
    const origBodyOverflow = document.body.style.overflow;
    const origHtmlOverflow = html.style.overflow;
    document.body.style.overflow = "hidden";
    html.style.overflow = "hidden";

    const handleViewportChange = () => {
      const vv = window.visualViewport;
      if (vv) {
        setViewportHeight(vv.height);
        setViewportTop(vv.offsetTop);
      } else {
        setViewportHeight(window.innerHeight);
        setViewportTop(0);
      }
    };

    const vv = window.visualViewport;
    vv?.addEventListener("resize", handleViewportChange);
    vv?.addEventListener("scroll", handleViewportChange);
    window.addEventListener("resize", handleViewportChange);
    handleViewportChange();

    return () => {
      vv?.removeEventListener("resize", handleViewportChange);
      vv?.removeEventListener("scroll", handleViewportChange);
      window.removeEventListener("resize", handleViewportChange);
      document.body.style.overflow = origBodyOverflow;
      html.style.overflow = origHtmlOverflow;
    };
  }, [isOpen]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      handleSearch();
    }
  };

  const baseScore = result?.found
    ? result.word.split("").reduce((sum, ch) => sum + getScrabbleLetterValue(ch), 0)
    : 0;

  return (
    <>
      {/* Hidden proxy input for iOS keyboard */}
      <input
        ref={proxyInputRef}
        type="text"
        aria-hidden="true"
        tabIndex={-1}
        className="fixed opacity-0 pointer-events-none"
        style={{ fontSize: "16px", top: "-9999px", left: "-9999px" }}
      />

      {/* Toolbar icon rendered by parent via slot — this is the trigger */}
      <button
        onClick={() => {
          const opening = !isOpen;
          if (opening) {
            proxyInputRef.current?.focus();
            shouldFocusRef.current = true;
          }
          setIsOpen(opening);
          if (opening) {
            setQuery("");
            setResult(null);
          }
        }}
        className="flex items-center justify-center rounded-full shadow-md transition-colors border-[3px] border-primary bg-gray-800/90 hover:bg-gray-700/90 text-white/70"
        style={{ width: 30, height: 30 }}
      >
        <BookOpen className="h-3.5 w-3.5" />
      </button>

      {isOpen && createPortal(
        <div
          className="fixed inset-x-0 z-50 overflow-hidden"
          style={{ top: `${viewportTop}px`, height: `${viewportHeight}px` }}
          onClick={(e) => { if (e.target === e.currentTarget) setIsOpen(false); }}
        >
          <div className="relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-card">
            {/* Header */}
            <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-border">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-primary" />
                Dictionary Search
              </h3>
              <button onClick={() => setIsOpen(false)} className="text-muted-foreground hover:text-foreground transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Content area */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4 py-4 [touch-action:pan-y]">
              {!result && (
                <div className="flex items-center justify-center h-32 text-muted-foreground text-sm">
                  Search for a word to check if it's valid
                </div>
              )}

              {result && (
                <div className="space-y-4">
                  {/* Status badge */}
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${result.found ? 'bg-green-500/20 text-green-400' : 'bg-destructive/20 text-destructive'}`}>
                      {result.found ? "VALID WORD" : "NOT FOUND"}
                    </span>
                  </div>

                  {/* Word tiles - scale to fit instead of wrapping */}
                  <div className="flex flex-nowrap gap-1 justify-center py-2 overflow-hidden">
                    {result.word.split("").map((letter, i) => {
                      const pts = getScrabbleLetterValue(letter);
                      const tileSize = Math.min(40, Math.max(24, 320 / result.word.length));
                      const fontSize = Math.min(18, Math.max(14, 160 / result.word.length));
                      const ptsSize = Math.min(10, Math.max(8, 80 / result.word.length));
                      return (
                        <div
                          key={i}
                          className={`relative flex items-center justify-center rounded-md font-bold select-none shrink-0 ${
                            result.found
                              ? 'bg-white text-black'
                              : 'bg-gray-600 text-gray-300'
                          }`}
                          style={{
                            width: tileSize,
                            height: tileSize,
                            fontSize: fontSize,
                            boxShadow: result.found
                              ? 'inset 0 -2px 0 0 rgba(0,0,0,0.15), inset 0 2px 0 0 rgba(255,255,255,0.3), 0 2px 4px rgba(0,0,0,0.3)'
                              : '0 2px 4px rgba(0,0,0,0.3)',
                          }}
                        >
                          {letter}
                          <span
                            className="absolute font-bold"
                            style={{
                              top: 2,
                              right: 3,
                              fontSize: ptsSize,
                              color: result.found ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.3)',
                            }}
                          >
                            {pts}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Base point value */}
                  {result.found && (
                    <div className="text-center">
                      <span className="text-xs text-muted-foreground">Base value: </span>
                      <span className="text-sm font-bold text-primary">{baseScore} pts</span>
                      <span className="text-xs text-muted-foreground ml-1">(before multipliers)</span>
                    </div>
                  )}

                  {/* Definition */}
                  {result.found && (
                    <div className="bg-secondary/50 rounded-lg p-3 mt-2">
                      <p className="text-xs font-semibold text-muted-foreground mb-1 uppercase tracking-wider">Definition</p>
                      {result.defLoading ? (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <div className="h-3 w-3 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                          Loading...
                        </div>
                      ) : (
                        <p className="text-sm text-foreground leading-relaxed">{result.definition}</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Search input bar */}
            <div className="sticky bottom-0 shrink-0 border-t border-border bg-card px-3 py-2 flex items-center gap-2">
              <input
                ref={(el) => {
                  inputRef.current = el;
                  if (el && shouldFocusRef.current) {
                    shouldFocusRef.current = false;
                    requestAnimationFrame(() => el.focus());
                  }
                }}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value.replace(/[^a-zA-Z]/g, "").slice(0, 15))}
                onKeyDown={handleKeyDown}
                placeholder="Type a word..."
                className="flex-1 bg-secondary text-foreground text-base rounded-full px-4 py-2 outline-none focus:ring-2 focus:ring-primary/50 placeholder:text-muted-foreground uppercase tracking-wider"
                autoCapitalize="characters"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
              />
              <button
                onMouseDown={(e) => e.preventDefault()}
                onTouchStart={(e) => e.preventDefault()}
                onClick={handleSearch}
                disabled={!query.trim()}
                className="rounded-full h-9 w-9 flex-shrink-0 flex items-center justify-center bg-primary text-primary-foreground disabled:opacity-50"
              >
                <Search className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export default DictionarySearch;
