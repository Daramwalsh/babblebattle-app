import { describe, it, expect } from 'vitest';
import { deriveGuessState } from '@/lib/gameLogic';
import type { GameWord, GuessRecord } from '@/types/game';

/**
 * Regression: a crossover result that has since been overwritten on the board
 * (a newer guess put a different letter on the shared tile) must still keep the
 * letter-level knowledge it carried on the crossing word's keyboard.
 */
describe('deriveGuessState — superseded crossover feedback', () => {
  const horizontal: GameWord = {
    id: 'h', word: null, word_length: 5, start_row: 2, start_col: 0,
    direction: 'horizontal', is_solved: false, solved_by_user_id: null, points: 10,
  };
  const vertical: GameWord = {
    id: 'v', word: null, word_length: 5, start_row: 0, start_col: 0,
    direction: 'vertical', is_solved: false, solved_by_user_id: null, points: 10,
  };
  const words = [horizontal, vertical];

  // Guesses are stored newest-first
  const guesses: GuessRecord[] = [
    {
      word_id: 'h', guess: 'SWANG',
      feedback: ['present', 'absent', 'absent', 'absent', 'absent'],
      is_correct: false, user_id: 'u1', created_at: '2026-01-01T02:00:00Z',
      crossover_feedback: [{ word_id: 'v', index: 2, letter: 'S', feedback: 'absent' }],
    },
    {
      word_id: 'h', guess: 'MIDST',
      feedback: ['absent', 'absent', 'absent', 'present', 'absent'],
      is_correct: false, user_id: 'u1', created_at: '2026-01-01T01:00:00Z',
      crossover_feedback: [{ word_id: 'v', index: 2, letter: 'M', feedback: 'absent' }],
    },
  ];

  it('keeps the older absent letter greyed on the crossing word keyboard', () => {
    const derived = deriveGuessState(guesses, words, 'u1');
    const verticalKeys = derived.perWordUsedKeys.get('v');
    expect(verticalKeys?.get('M')).toBe('absent');
    expect(verticalKeys?.get('S')).toBe('absent');
  });

  it('does not colour the shared tile using the superseded letter', () => {
    const derived = deriveGuessState(guesses, words, 'u1');
    const shown = derived.previousGuesses.get('v') ?? '';
    expect(shown[2]).toBe('S');
  });
});
