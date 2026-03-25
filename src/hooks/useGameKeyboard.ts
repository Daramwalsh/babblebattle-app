/**
 * Manages global keyboard event listeners for the game.
 * Uses ref-based forwarding so the listener always calls the latest
 * handler functions without re-subscribing.
 *
 * @module hooks/useGameKeyboard
 */
import { useEffect, useRef } from 'react';

export interface UseGameKeyboardParams {
  handleKeyPress: (key: string) => void;
  handleBackspace: () => void;
  handleEnter: () => void;
}

export function useGameKeyboard({ handleKeyPress, handleBackspace, handleEnter }: UseGameKeyboardParams) {
  const handleKeyPressRef = useRef(handleKeyPress);
  const handleBackspaceRef = useRef(handleBackspace);
  const handleEnterRef = useRef(handleEnter);

  useEffect(() => { handleKeyPressRef.current = handleKeyPress; }, [handleKeyPress]);
  useEffect(() => { handleBackspaceRef.current = handleBackspace; }, [handleBackspace]);
  useEffect(() => { handleEnterRef.current = handleEnter; }, [handleEnter]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      const key = event.key.toUpperCase();
      if (key.length === 1 && key >= 'A' && key <= 'Z') { event.preventDefault(); handleKeyPressRef.current(key); }
      else if (event.key === 'Backspace') { event.preventDefault(); handleBackspaceRef.current(); }
      else if (event.key === 'Enter') { event.preventDefault(); handleEnterRef.current(); }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => { window.removeEventListener('keydown', handleKeyDown); };
  }, []);
}
