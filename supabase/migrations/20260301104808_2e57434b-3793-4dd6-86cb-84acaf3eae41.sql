
-- One-off cleanup: delete subset game_words and their guesses
-- First delete guesses referencing subset words
DELETE FROM game_guesses WHERE word_id IN (
  SELECT a.id
  FROM game_words a
  JOIN game_words b ON a.game_id = b.game_id
    AND a.id != b.id
    AND a.direction = b.direction
    AND length(a.word) < length(b.word)
  WHERE
    (a.direction = 'horizontal' AND a.start_row = b.start_row
      AND a.start_col >= b.start_col
      AND a.start_col + length(a.word) - 1 <= b.start_col + length(b.word) - 1)
    OR
    (a.direction = 'vertical' AND a.start_col = b.start_col
      AND a.start_row >= b.start_row
      AND a.start_row + length(a.word) - 1 <= b.start_row + length(b.word) - 1)
);

-- Then delete the subset words themselves
DELETE FROM game_words WHERE id IN (
  SELECT a.id
  FROM game_words a
  JOIN game_words b ON a.game_id = b.game_id
    AND a.id != b.id
    AND a.direction = b.direction
    AND length(a.word) < length(b.word)
  WHERE
    (a.direction = 'horizontal' AND a.start_row = b.start_row
      AND a.start_col >= b.start_col
      AND a.start_col + length(a.word) - 1 <= b.start_col + length(b.word) - 1)
    OR
    (a.direction = 'vertical' AND a.start_col = b.start_col
      AND a.start_row >= b.start_row
      AND a.start_row + length(a.word) - 1 <= b.start_row + length(b.word) - 1)
);
