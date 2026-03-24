

## Simplified Gazumped Logic

### New Rule
Trigger gazumped when:
1. The current player previously guessed the word and got **all but one letter correct** (i.e., `correctCount === wordLength - 1`)
2. The opponent then solves that word on a subsequent guess
3. The word is **longer than 2 letters**
4. The solve doesn't end the game

### Changes — `src/pages/Game.tsx` (lines ~791-821)

Replace the current gazumped detection block with:

```typescript
// ─── Gazumped detection ───
const wordObj = wordsRef.current.find(w => w.id === g.word_id);
const wordLength = wordObj?.word?.length || 0;

if (wordLength > 2) {
  const wordHistory = allGuessHistoryRef.current.get(g.word_id) || [];
  
  // Check if current player ever had an "all but one" guess on this word
  const myGuesses = wordHistory.filter(e => e.userId === userIdRef.current);
  const hadNearMiss = myGuesses.some(entry => {
    const fb = Array.isArray(entry.feedback) ? entry.feedback : [];
    const correctCount = fb.filter(f => f === 'correct').length;
    return correctCount === wordLength - 1;
  });

  const remainingUnsolved = wordsRef.current.filter(
    w => !w.is_solved && w.id !== g.word_id
  );
  const isGameEnding = remainingUnsolved.length === 0;

  console.log('[Gazumped check]', {
    wordId: g.word_id, wordLength, hadNearMiss, isGameEnding
  });

  if (hadNearMiss && !isGameEnding) {
    setTimeout(() => setShowGazumped(true), 1200);
  }
}
```

This is simpler than the previous approach — no need for opponent progress comparison or complex deduplication. Just check if the current player ever had a near-miss on the word.

