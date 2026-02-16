
-- Clean up orphaned game c2504317 with no participants
DELETE FROM game_guesses WHERE game_id = 'c2504317-f18a-4c62-85f2-f279bcd9ddb2';
DELETE FROM game_words WHERE game_id = 'c2504317-f18a-4c62-85f2-f279bcd9ddb2';
DELETE FROM games WHERE id = 'c2504317-f18a-4c62-85f2-f279bcd9ddb2';
