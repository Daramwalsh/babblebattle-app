// Scrabble-style word search board generator

export interface WordPlacement {
  word: string;
  startRow: number;
  startCol: number;
  direction: 'horizontal' | 'vertical';
  points: number;
}

export interface BoardCell {
  letter: string;
  row: number;
  col: number;
  isWordCell: boolean;
}

// Dictionary is now passed in from the caller (loaded via dictionaryLoader)
let ACTIVE_DICTIONARY: Set<string> = new Set();

const DIRECTIONS = ['horizontal', 'vertical'] as const;

// ============= Scrabble Letter Distribution & Points =============

const SCRABBLE_LETTER_POINTS: Record<string, number> = {
  E: 1, A: 1, I: 1, O: 1, N: 1, R: 1, T: 1, L: 1, S: 1, U: 1,
  D: 2, G: 2,
  B: 3, C: 3, M: 3, P: 3,
  F: 4, H: 4, V: 4, W: 4, Y: 4,
  K: 5,
  J: 8, X: 8,
  Q: 10, Z: 10,
};

const SCRABBLE_TILE_COUNTS: Record<string, number> = {
  E: 12, A: 9, I: 9, O: 8, N: 6, R: 6, T: 6, L: 4, S: 4, U: 4,
  D: 4, G: 3,
  B: 2, C: 2, M: 2, P: 2,
  F: 2, H: 2, V: 2, W: 2, Y: 2,
  K: 1,
  J: 1, X: 1,
  Q: 1, Z: 1,
};

function calculateWordPoints(word: string): number {
  let points = 0;
  for (const letter of word) {
    points += SCRABBLE_LETTER_POINTS[letter.toUpperCase()] || 0;
  }
  return points;
}

// Premium square definitions matching the board layout
function getPremiumSquareType(row: number, col: number): 'triple-word' | 'double-word' | 'triple-letter' | 'double-letter' | 'center' | 'normal' {
  if (row === 7 && col === 7) return 'center';

  const tripleWord = [
    [0, 0], [0, 7], [0, 14],
    [7, 0], [7, 14],
    [14, 0], [14, 7], [14, 14]
  ];
  if (tripleWord.some(([r, c]) => r === row && c === col)) return 'triple-word';

  const doubleWord = [
    [1, 1], [2, 2], [3, 3], [4, 4],
    [1, 13], [2, 12], [3, 11], [4, 10],
    [13, 1], [12, 2], [11, 3], [10, 4],
    [13, 13], [12, 12], [11, 11], [10, 10]
  ];
  if (doubleWord.some(([r, c]) => r === row && c === col)) return 'double-word';

  const tripleLetter = [
    [1, 5], [1, 9], [5, 1], [5, 5], [5, 9], [5, 13],
    [9, 1], [9, 5], [9, 9], [9, 13], [13, 5], [13, 9]
  ];
  if (tripleLetter.some(([r, c]) => r === row && c === col)) return 'triple-letter';

  const doubleLetter = [
    [0, 3], [0, 11], [2, 6], [2, 8], [3, 0], [3, 7], [3, 14],
    [6, 2], [6, 6], [6, 8], [6, 12], [7, 3], [7, 11],
    [8, 2], [8, 6], [8, 8], [8, 12], [11, 0], [11, 7], [11, 14],
    [12, 6], [12, 8], [14, 3], [14, 11]
  ];
  if (doubleLetter.some(([r, c]) => r === row && c === col)) return 'double-letter';

  return 'normal';
}

// Calculate word points with premium square multipliers (standard Scrabble rules)
export function calculateWordPointsWithBonuses(
  word: string,
  startRow: number,
  startCol: number,
  direction: 'horizontal' | 'vertical'
): number {
  const rowDelta = direction === 'vertical' ? 1 : 0;
  const colDelta = direction === 'horizontal' ? 1 : 0;

  let letterSum = 0;
  let wordMultiplier = 1;

  for (let i = 0; i < word.length; i++) {
    const row = startRow + rowDelta * i;
    const col = startCol + colDelta * i;
    let letterValue = SCRABBLE_LETTER_POINTS[word[i].toUpperCase()] || 0;

    const premium = getPremiumSquareType(row, col);
    switch (premium) {
      case 'double-letter':
        letterValue *= 2;
        break;
      case 'triple-letter':
        letterValue *= 3;
        break;
      case 'double-word':
      case 'center':
        wordMultiplier *= 2;
        break;
      case 'triple-word':
        wordMultiplier *= 3;
        break;
    }

    letterSum += letterValue;
  }

  return letterSum * wordMultiplier;
}

function canFormWordFromTiles(word: string, availableTiles: Record<string, number>): boolean {
  const needed: Record<string, number> = {};
  for (const letter of word.toUpperCase()) {
    needed[letter] = (needed[letter] || 0) + 1;
  }
  for (const [letter, count] of Object.entries(needed)) {
    if ((availableTiles[letter] || 0) < count) return false;
  }
  return true;
}

/** Check if we can form a word considering letters already on the board (intersections don't cost tiles). */


function consumeTilesForWord(word: string, availableTiles: Record<string, number>): void {
  for (const letter of word.toUpperCase()) {
    availableTiles[letter]--;
  }
}

// ============= Core Validation Functions =============

function extractAllSequences(board: BoardCell[][]): Array<{ word: string; row: number; col: number; direction: 'horizontal' | 'vertical' }> {
  const sequences: Array<{ word: string; row: number; col: number; direction: 'horizontal' | 'vertical' }> = [];
  const size = board.length;

  for (let row = 0; row < size; row++) {
    let word = '';
    let startCol = -1;

    for (let col = 0; col <= size; col++) {
      const letter = col < size ? board[row][col].letter : '';

      if (letter) {
        if (word === '') startCol = col;
        word += letter;
      } else {
        if (word.length >= 2) {
          sequences.push({ word, row, col: startCol, direction: 'horizontal' });
        }
        word = '';
        startCol = -1;
      }
    }
  }

  for (let col = 0; col < size; col++) {
    let word = '';
    let startRow = -1;

    for (let row = 0; row <= size; row++) {
      const letter = row < size ? board[row][col].letter : '';

      if (letter) {
        if (word === '') startRow = row;
        word += letter;
      } else {
        if (word.length >= 2) {
          sequences.push({ word, row: startRow, col, direction: 'vertical' });
        }
        word = '';
        startRow = -1;
      }
    }
  }

  return sequences;
}

function isValidWord(word: string): boolean {
  return ACTIVE_DICTIONARY.has(word.toUpperCase());
}

function validateAllSequences(board: BoardCell[][]): { valid: boolean; invalidWords: string[] } {
  const sequences = extractAllSequences(board);
  const invalidWords: string[] = [];

  for (const seq of sequences) {
    if (!isValidWord(seq.word)) {
      invalidWords.push(seq.word);
    }
  }

  return { valid: invalidWords.length === 0, invalidWords };
}

function findWordAtPosition(board: BoardCell[][], row: number, col: number, direction: 'horizontal' | 'vertical'): string {
  const size = board.length;
  let word = '';

  if (direction === 'horizontal') {
    let startCol = col;
    while (startCol > 0 && board[row][startCol - 1].letter) {
      startCol--;
    }
    let c = startCol;
    while (c < size && board[row][c].letter) {
      word += board[row][c].letter;
      c++;
    }
  } else {
    let startRow = row;
    while (startRow > 0 && board[startRow - 1][col].letter) {
      startRow--;
    }
    let r = startRow;
    while (r < size && board[r][col].letter) {
      word += board[r][col].letter;
      r++;
    }
  }

  return word;
}

// ============= Intersection Validation =============

function validateIntersection(
  board: BoardCell[][],
  word: string,
  startRow: number,
  startCol: number,
  direction: 'horizontal' | 'vertical'
): boolean {
  const size = board.length;
  const rowDelta = direction === 'vertical' ? 1 : 0;
  const colDelta = direction === 'horizontal' ? 1 : 0;
  const perpDir = direction === 'horizontal' ? 'vertical' : 'horizontal';

  for (let i = 0; i < word.length; i++) {
    const row = startRow + rowDelta * i;
    const col = startCol + colDelta * i;
    const existingLetter = board[row][col].letter;

    if (existingLetter) {
      if (existingLetter !== word[i]) {
        return false;
      }

      const crossWord = findWordAtPosition(board, row, col, perpDir);
      if (crossWord.length >= 2 && !isValidWord(crossWord)) {
        return false;
      }
    }
  }

  return true;
}

// ============= Adjacency Validation =============

function hasInvalidAdjacent(
  board: BoardCell[][],
  startRow: number,
  startCol: number,
  word: string,
  direction: 'horizontal' | 'vertical',
  size: number
): boolean {
  const rowDelta = direction === 'vertical' ? 1 : 0;
  const colDelta = direction === 'horizontal' ? 1 : 0;
  const perpDir = direction === 'horizontal' ? 'vertical' : 'horizontal';

  // Check that placing this word doesn't extend an existing word in the SAME direction
  if (direction === 'horizontal') {
    if (startCol > 0 && board[startRow][startCol - 1].letter) return true;
    if (startCol + word.length < size && board[startRow][startCol + word.length].letter) return true;
  } else {
    if (startRow > 0 && board[startRow - 1][startCol].letter) return true;
    if (startRow + word.length < size && board[startRow + word.length][startCol].letter) return true;
  }

  // For each NEW letter cell (not an intersection), check perpendicular neighbors.
  // Instead of rejecting outright, temporarily place the letter and check if the
  // resulting cross-word in the perpendicular direction is a valid dictionary word.
  // DENSITY CONTROL: Limit the number of cells that run parallel to existing words
  // to prevent overly dense clusters. At most MAX_PARALLEL_CONTACT new cells may
  // touch an existing parallel word.
  const MAX_PARALLEL_CONTACT = 2;
  let parallelContactCount = 0;

  for (let i = 0; i < word.length; i++) {
    const row = startRow + rowDelta * i;
    const col = startCol + colDelta * i;

    // If this cell already has the matching letter, it's a valid intersection — skip
    if (board[row][col].letter === word[i]) continue;

    // Check if there are perpendicular neighbors
    let hasPerpNeighbor = false;
    if (direction === 'horizontal') {
      if (row > 0 && board[row - 1][col].letter) hasPerpNeighbor = true;
      if (row < size - 1 && board[row + 1][col].letter) hasPerpNeighbor = true;
    } else {
      if (col > 0 && board[row][col - 1].letter) hasPerpNeighbor = true;
      if (col < size - 1 && board[row][col + 1].letter) hasPerpNeighbor = true;
    }

    if (hasPerpNeighbor) {
      parallelContactCount++;
      // Too many cells running parallel — reject to keep board spread out
      if (parallelContactCount > MAX_PARALLEL_CONTACT) {
        return true;
      }

      // Temporarily place the letter to check the cross-word
      const prevLetter = board[row][col].letter;
      board[row][col].letter = word[i];

      const crossWord = findWordAtPosition(board, row, col, perpDir);

      // Restore
      board[row][col].letter = prevLetter;

      // A single letter isn't a word — this means no actual cross-word forms, which is fine
      // But if a 2+ letter sequence forms, it MUST be a valid word
      if (crossWord.length >= 2 && !isValidWord(crossWord)) {
        return true; // invalid cross-word, reject placement
      }
    }
  }

  return false;
}

// ============= Connectivity Validation =============

function validateConnectivity(board: BoardCell[][]): boolean {
  const size = board.length;
  const visited = Array(size).fill(null).map(() => Array(size).fill(false));

  let startRow = -1, startCol = -1;
  for (let row = 0; row < size && startRow === -1; row++) {
    for (let col = 0; col < size; col++) {
      if (board[row][col].letter) {
        startRow = row;
        startCol = col;
        break;
      }
    }
  }

  if (startRow === -1) return true;

  const queue: Array<[number, number]> = [[startRow, startCol]];
  visited[startRow][startCol] = true;
  let reachableCount = 0;
  let totalLetters = 0;

  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (board[row][col].letter) totalLetters++;
    }
  }

  while (queue.length > 0) {
    const [row, col] = queue.shift()!;
    reachableCount++;

    const neighbors = [
      [row - 1, col], [row + 1, col],
      [row, col - 1], [row, col + 1]
    ];

    for (const [nr, nc] of neighbors) {
      if (nr >= 0 && nr < size && nc >= 0 && nc < size &&
          !visited[nr][nc] && board[nr][nc].letter) {
        visited[nr][nc] = true;
        queue.push([nr, nc]);
      }
    }
  }

  return reachableCount === totalLetters;
}

// ============= Word Placement Functions =============

function findAllIntersections(
  newWord: string,
  existingWord: WordPlacement,
  newDirection: 'horizontal' | 'vertical'
): Array<{ row: number; col: number; newWordIndex: number; existingWordIndex: number }> {
  const intersections: Array<{ row: number; col: number; newWordIndex: number; existingWordIndex: number }> = [];

  if (newDirection === existingWord.direction) return intersections;

  for (let i = 0; i < newWord.length; i++) {
    for (let j = 0; j < existingWord.word.length; j++) {
      if (newWord[i] === existingWord.word[j]) {
        let row: number, col: number;

        if (newDirection === 'horizontal' && existingWord.direction === 'vertical') {
          row = existingWord.startRow + j;
          col = existingWord.startCol - i;
        } else if (newDirection === 'vertical' && existingWord.direction === 'horizontal') {
          row = existingWord.startRow - i;
          col = existingWord.startCol + j;
        } else {
          continue;
        }

        intersections.push({ row, col, newWordIndex: i, existingWordIndex: j });
      }
    }
  }

  return intersections;
}

function canPlaceWord(
  board: BoardCell[][],
  word: string,
  startRow: number,
  startCol: number,
  direction: 'horizontal' | 'vertical',
  size: number
): boolean {
  const rowDelta = direction === 'vertical' ? 1 : 0;
  const colDelta = direction === 'horizontal' ? 1 : 0;

  if (startRow < 0 || startCol < 0) return false;
  if (startRow + rowDelta * (word.length - 1) >= size) return false;
  if (startCol + colDelta * (word.length - 1) >= size) return false;

  for (let i = 0; i < word.length; i++) {
    const row = startRow + rowDelta * i;
    const col = startCol + colDelta * i;
    const cell = board[row][col];

    if (cell.letter && cell.letter !== word[i]) {
      return false;
    }
  }

  if (!validateIntersection(board, word, startRow, startCol, direction)) {
    return false;
  }

  if (hasInvalidAdjacent(board, startRow, startCol, word, direction, size)) {
    return false;
  }

  return true;
}

function placeWord(
  board: BoardCell[][],
  word: string,
  startRow: number,
  startCol: number,
  direction: 'horizontal' | 'vertical'
): void {
  const rowDelta = direction === 'vertical' ? 1 : 0;
  const colDelta = direction === 'horizontal' ? 1 : 0;

  for (let i = 0; i < word.length; i++) {
    const row = startRow + rowDelta * i;
    const col = startCol + colDelta * i;
    board[row][col].letter = word[i];
    board[row][col].isWordCell = true;
  }
}

// ============= Main Generation Algorithm =============

const TOTAL_TILES = 98;

function countTilesOnBoard(placedWords: WordPlacement[], board: BoardCell[][]): number {
  let count = 0;
  const size = board.length;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r][c].letter) count++;
    }
  }
  return count;
}

/** Shared letters at intersections that were already on the board before placement. */
type PlaceResult = { row: number; col: number; direction: 'horizontal' | 'vertical'; sharedLetters: string[] } | null;

/** Calculate a premium penalty score for a placement — higher means more premium square overlap. */
function calculatePlacementPremiumPenalty(
  word: string,
  startRow: number,
  startCol: number,
  direction: 'horizontal' | 'vertical'
): number {
  const rowDelta = direction === 'vertical' ? 1 : 0;
  const colDelta = direction === 'horizontal' ? 1 : 0;
  let penalty = 0;

  for (let i = 0; i < word.length; i++) {
    const row = startRow + rowDelta * i;
    const col = startCol + colDelta * i;
    const premium = getPremiumSquareType(row, col);
    switch (premium) {
      case 'triple-word': penalty += 10; break;
      case 'triple-letter': penalty += 5; break;
      case 'double-word': penalty += 3; break;
      case 'double-letter': penalty += 1; break;
    }
  }
  return penalty;
}

function tryPlaceWordOnBoard(
  board: BoardCell[][],
  word: string,
  existingWords: WordPlacement[],
  size: number,
  seededRandom: () => number,
  maxAttempts: number
): PlaceResult {
  let attempts = 0;
  const avoidPremium = word.length >= 8;

  // Collect all valid candidate positions
  type Candidate = { row: number; col: number; direction: 'horizontal' | 'vertical'; penalty: number };
  const candidates: Candidate[] = [];

  while (attempts < maxAttempts) {
    attempts++;

    const shuffledWords = [...existingWords].sort(() => seededRandom() - 0.5);

    for (const existingWord of shuffledWords) {
      for (const direction of DIRECTIONS) {
        const possibleIntersections = findAllIntersections(word, existingWord, direction);

        for (const intersection of possibleIntersections) {
          if (canPlaceWord(board, word, intersection.row, intersection.col, direction, size)) {
            const penalty = avoidPremium
              ? calculatePlacementPremiumPenalty(word, intersection.row, intersection.col, direction)
              : 0;
            candidates.push({ row: intersection.row, col: intersection.col, direction, penalty });
          }
        }
      }
    }

    if (candidates.length > 0) break;
  }

  // Sort candidates: prefer lower premium penalty for long words, add some randomness
  if (avoidPremium && candidates.length > 1) {
    candidates.sort((a, b) => a.penalty - b.penalty || (seededRandom() - 0.5));
  } else if (candidates.length > 1) {
    candidates.sort(() => seededRandom() - 0.5);
  }

  // Try candidates in order
  for (const candidate of candidates) {
    const { row, col, direction } = candidate;
    const rowDelta = direction === 'vertical' ? 1 : 0;
    const colDelta = direction === 'horizontal' ? 1 : 0;

    const newCells: Array<{ r: number; c: number; prevLetter: string; prevIsWord: boolean }> = [];
    for (let i = 0; i < word.length; i++) {
      const r = row + rowDelta * i;
      const c = col + colDelta * i;
      newCells.push({ r, c, prevLetter: board[r][c].letter, prevIsWord: board[r][c].isWordCell });
      board[r][c].letter = word[i];
      board[r][c].isWordCell = true;
    }

    const connected = validateConnectivity(board);
    const seqValid = connected ? validateAllSequences(board).valid : false;

    if (connected && seqValid) {
      const sharedLetters = newCells.filter(c => c.prevLetter !== '').map(c => c.prevLetter.toUpperCase());
      return { row, col, direction, sharedLetters };
    }

    for (const cell of newCells) {
      board[cell.r][cell.c].letter = cell.prevLetter;
      board[cell.r][cell.c].isWordCell = cell.prevIsWord;
    }
  }

  return null;
}

function tryPlaceWordRelaxed(
  board: BoardCell[][],
  word: string,
  size: number,
  seededRandom: () => number
): PlaceResult {
  const positions: Array<{ row: number; col: number; direction: 'horizontal' | 'vertical' }> = [];

  for (const direction of DIRECTIONS) {
    const rowDelta = direction === 'vertical' ? 1 : 0;
    const colDelta = direction === 'horizontal' ? 1 : 0;
    const maxRow = size - rowDelta * (word.length - 1);
    const maxCol = size - colDelta * (word.length - 1);

    for (let row = 0; row < maxRow; row++) {
      for (let col = 0; col < maxCol; col++) {
        positions.push({ row, col, direction });
      }
    }
  }

  positions.sort(() => seededRandom() - 0.5);

  for (const pos of positions) {
    if (!canPlaceWord(board, word, pos.row, pos.col, pos.direction, size)) continue;

    const rowDelta = pos.direction === 'vertical' ? 1 : 0;
    const colDelta = pos.direction === 'horizontal' ? 1 : 0;
    let touchesExisting = false;

    for (let i = 0; i < word.length; i++) {
      const r = pos.row + rowDelta * i;
      const c = pos.col + colDelta * i;

      if (board[r][c].letter) { touchesExisting = true; break; }

      const neighbors = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]];
      for (const [nr, nc] of neighbors) {
        if (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr][nc].letter) {
          touchesExisting = true;
          break;
        }
      }
      if (touchesExisting) break;
    }

    if (!touchesExisting) continue;

    const newCells: Array<{ r: number; c: number; prevLetter: string; prevIsWord: boolean }> = [];
    for (let i = 0; i < word.length; i++) {
      const r = pos.row + rowDelta * i;
      const c = pos.col + colDelta * i;
      newCells.push({ r, c, prevLetter: board[r][c].letter, prevIsWord: board[r][c].isWordCell });
      board[r][c].letter = word[i];
      board[r][c].isWordCell = true;
    }

    const connected = validateConnectivity(board);
    const seqValid = connected ? validateAllSequences(board).valid : false;

    if (connected && seqValid) {
      const sharedLetters = newCells.filter(c => c.prevLetter !== '').map(c => c.prevLetter.toUpperCase());
      return { ...pos, sharedLetters };
    }

    for (const cell of newCells) {
      board[cell.r][cell.c].letter = cell.prevLetter;
      board[cell.r][cell.c].isWordCell = cell.prevIsWord;
    }
  }

  return null;
}

export function generateBoard(seed: string, size: number = 15, dictionary?: Set<string>, wordPool?: Set<string>): { board: BoardCell[][], words: WordPlacement[] } {
  if (dictionary) {
    ACTIVE_DICTIONARY = dictionary;
  }

  const center = Math.floor(size / 2);

  let seedNum = 0;
  for (let i = 0; i < seed.length; i++) {
    seedNum += seed.charCodeAt(i);
  }
  const seededRandom = () => {
    seedNum = (seedNum * 9301 + 49297) % 233280;
    return seedNum / 233280;
  };

  const board: BoardCell[][] = Array(size).fill(null).map((_, row) =>
    Array(size).fill(null).map((_, col) => ({
      letter: '',
      row,
      col,
      isWordCell: false
    }))
  );

  const words: WordPlacement[] = [];
  const availableTiles = { ...SCRABBLE_TILE_COUNTS };

  // Use the filtered word pool for word selection; fall back to dictionary
  const selectionSource = wordPool && wordPool.size > 0 ? wordPool : ACTIVE_DICTIONARY;
  const allWords = Array.from(selectionSource);
  const bucketPools: Record<string, string[]> = {
    '8+': allWords.filter(w => w.length >= 8 && w.length <= 10),
    '7': allWords.filter(w => w.length === 7),
    '6': allWords.filter(w => w.length === 6),
    '5': allWords.filter(w => w.length === 5),
    '4': allWords.filter(w => w.length === 4),
    '3': allWords.filter(w => w.length === 3),
    '2': allWords.filter(w => w.length === 2),
  };
  for (const key of Object.keys(bucketPools)) {
    bucketPools[key].sort(() => seededRandom() - 0.5);
  }

  const targetCounts: Array<{ key: string; target: number }> = [
    { key: '8+', target: 2 },
    { key: '7', target: 4 },
    { key: '6', target: 6 },
    { key: '5', target: 8 },
    { key: '4', target: 12 },
    { key: '3', target: 10 },
    { key: '2', target: 12 },
  ];

  // ---- Place first word through center ----
  let firstPlaced = false;
  for (const bucket of targetCounts) {
    if (firstPlaced) break;
    const pool = bucketPools[bucket.key];
    for (let wi = 0; wi < pool.length; wi++) {
      if (firstPlaced) break;
      const w = pool[wi];
      if (!canFormWordFromTiles(w, availableTiles)) continue;

      for (const direction of ['horizontal', 'vertical'] as const) {
        let startRow: number, startCol: number;
        if (direction === 'horizontal') {
          startRow = center;
          startCol = Math.max(0, center - Math.floor(w.length / 2));
        } else {
          startRow = Math.max(0, center - Math.floor(w.length / 2));
          startCol = center;
        }

        if (canPlaceWord(board, w, startRow, startCol, direction, size)) {
          placeWord(board, w, startRow, startCol, direction);
          words.push({ word: w, startRow, startCol, direction, points: calculateWordPointsWithBonuses(w, startRow, startCol, direction) });
          consumeTilesForWord(w, availableTiles);
          pool.splice(wi, 1);
          bucket.target--;
          firstPlaced = true;
          break;
        }
      }
    }
  }

  if (!firstPlaced) {
    console.error('Failed to place first word through center');
    return { board, words: [] };
  }

  // ---- Pass 1: Strict intersection placement (Fibonacci-inspired order, with retries) ----
  // Fibonacci sequence mapped to word lengths: 2, 3, 5, 8+, then fill gaps: 4, 7, 6
  // This interleaves sizes for better intersection density
  const fibOrder = ['2', '3', '5', '8+', '4', '7', '6'];
  const fibBuckets = fibOrder.map(key => targetCounts.find(b => b.key === key)!).filter(Boolean);
  const fibBucketsReversed = [...fibBuckets].reverse();
  let pass1Flip = false; // alternates order each retry iteration

  let pass1Changed = true;
  while (pass1Changed) {
    pass1Changed = false;
    const pass1Order = pass1Flip ? fibBucketsReversed : fibBuckets;
    pass1Flip = !pass1Flip;
    for (const bucket of pass1Order) {
      const pool = bucketPools[bucket.key];
      let poolIdx = 0;
      const maxAttemptsPerWord = bucket.key === '2' || bucket.key === '3' ? 500 : 200;

      while (bucket.target > 0 && poolIdx < pool.length) {
        const tilesUsed = countTilesOnBoard(words, board);
        if (tilesUsed >= TOTAL_TILES) break;

        const w = pool[poolIdx];
        if (!canFormWordFromTiles(w, availableTiles)) {
          poolIdx++;
          continue;
        }

        const result = tryPlaceWordOnBoard(board, w, words, size, seededRandom, maxAttemptsPerWord);
        if (result) {
          words.push({ word: w, startRow: result.row, startCol: result.col, direction: result.direction, points: calculateWordPointsWithBonuses(w, result.row, result.col, result.direction) });
          consumeTilesForWord(w, availableTiles);
          // Refund shared intersection tiles (already on board)
          for (const letter of result.sharedLetters) availableTiles[letter]++;
          pool.splice(poolIdx, 1);
          bucket.target--;
          pass1Changed = true; // new word placed, retry all buckets
        } else {
          poolIdx++;
        }
      }
    }
  }

  // ---- Pass 2: Relaxed placement for remaining tiles (small words first, with retries) ----
  const tilesAfterPass1 = countTilesOnBoard(words, board);
  if (tilesAfterPass1 < TOTAL_TILES) {
    let pass2Changed = true;
    let pass2Flip = false;
    while (pass2Changed) {
      pass2Changed = false;
      const pass2Order = pass2Flip ? fibBucketsReversed : fibBuckets;
      pass2Flip = !pass2Flip;
      for (const bucket of pass2Order) {
        const pool = bucketPools[bucket.key];
        let poolIdx = 0;

        while (bucket.target > 0 && poolIdx < pool.length) {
          const tilesUsed = countTilesOnBoard(words, board);
          if (tilesUsed >= TOTAL_TILES) break;

          const w = pool[poolIdx];
          if (!canFormWordFromTiles(w, availableTiles)) {
            poolIdx++;
            continue;
          }

          const result = tryPlaceWordRelaxed(board, w, size, seededRandom);
          if (result) {
            words.push({ word: w, startRow: result.row, startCol: result.col, direction: result.direction, points: calculateWordPointsWithBonuses(w, result.row, result.col, result.direction) });
            consumeTilesForWord(w, availableTiles);
            for (const letter of result.sharedLetters) availableTiles[letter]++;
            pool.splice(poolIdx, 1);
            bucket.target--;
            pass2Changed = true;
          } else {
            poolIdx++;
          }
        }
      }
    }
  }

  // ---- Pass 3+: Keep placing words until no more can be placed ----
  let passNum = 3;
  let keepGoing = true;
  while (keepGoing) {
    keepGoing = false;
    const tilesUsedNow = countTilesOnBoard(words, board);
    if (tilesUsedNow >= TOTAL_TILES) break;

    // Gather all remaining placeable words from every bucket, ignoring quotas
    const remainingWords: string[] = [];
    for (const bucket of targetCounts) {
      remainingWords.push(...bucketPools[bucket.key]);
    }
    if (remainingWords.length === 0) break;

    // Alternate order each pass: odd passes small-first, even passes large-first
    remainingWords.sort(() => seededRandom() - 0.5);
    if (passNum % 2 === 1) {
      remainingWords.sort((a, b) => a.length - b.length);
    } else {
      remainingWords.sort((a, b) => b.length - a.length);
    }

    let passPlaced = 0;
    const placedInPass = new Set<string>();
    for (let i = 0; i < remainingWords.length; i++) {
      const w = remainingWords[i];
      const tilesUsed = countTilesOnBoard(words, board);
      if (tilesUsed >= TOTAL_TILES) break;

      if (!canFormWordFromTiles(w, availableTiles)) continue;

      let result = tryPlaceWordOnBoard(board, w, words, size, seededRandom, 100);
      if (!result) {
        result = tryPlaceWordRelaxed(board, w, size, seededRandom);
      }

      if (result) {
        words.push({ word: w, startRow: result.row, startCol: result.col, direction: result.direction, points: calculateWordPointsWithBonuses(w, result.row, result.col, result.direction) });
        consumeTilesForWord(w, availableTiles);
        for (const letter of result.sharedLetters) availableTiles[letter]++;
        // Remove from its bucket pool
        for (const bucket of targetCounts) {
          const idx = bucketPools[bucket.key].indexOf(w);
          if (idx !== -1) { bucketPools[bucket.key].splice(idx, 1); break; }
        }
        passPlaced++;
        keepGoing = true; // placed something, try another pass
      }
    }
    if (passPlaced > 0) {
      console.log(`Pass ${passNum}: placed ${passPlaced} additional words`);
    }
    passNum++;
  }

  const validation = validateAllSequences(board);
  if (!validation.valid) {
    console.warn('Board has invalid sequences:', validation.invalidWords);
  }
  if (!validateConnectivity(board)) {
    console.warn('Board has disconnected sections');
  }

  // ---- Final pass: discover all valid word sequences on the board (including parallel cross-words) ----
  const allSequences = extractAllSequences(board);
  const existingWordKeys = new Set(
    words.map(w => `${w.word}-${w.startRow}-${w.startCol}-${w.direction}`)
  );

  let discoveredCount = 0;
  for (const seq of allSequences) {
    const key = `${seq.word}-${seq.row}-${seq.col}-${seq.direction}`;
    if (!existingWordKeys.has(key) && isValidWord(seq.word)) {
      words.push({
        word: seq.word,
        startRow: seq.row,
        startCol: seq.col,
        direction: seq.direction,
        points: calculateWordPointsWithBonuses(seq.word, seq.row, seq.col, seq.direction),
      });
      existingWordKeys.add(key);
      discoveredCount++;
    }
  }
  if (discoveredCount > 0) {
    console.log(`Discovered ${discoveredCount} additional cross-words from parallel placements`);
  }

  // Deduplicate: remove words that are subsets of longer words in the same direction
  const toRemove = new Set<number>();
  for (let i = 0; i < words.length; i++) {
    for (let j = 0; j < words.length; j++) {
      if (i === j) continue;
      const a = words[i];
      const b = words[j];
      if (a.direction !== b.direction) continue;

      if (a.direction === 'horizontal') {
        if (a.startRow !== b.startRow) continue;
        const aEnd = a.startCol + a.word.length - 1;
        const bEnd = b.startCol + b.word.length - 1;
        if (a.startCol >= b.startCol && aEnd <= bEnd && a.word.length < b.word.length) {
          toRemove.add(i);
        }
      } else {
        if (a.startCol !== b.startCol) continue;
        const aEnd = a.startRow + a.word.length - 1;
        const bEnd = b.startRow + b.word.length - 1;
        if (a.startRow >= b.startRow && aEnd <= bEnd && a.word.length < b.word.length) {
          toRemove.add(i);
        }
      }
    }
  }

  if (toRemove.size > 0) {
    const removed = [...toRemove].map(i => words[i].word);
    const sortedIndices = [...toRemove].sort((a, b) => b - a);
    for (const idx of sortedIndices) {
      words.splice(idx, 1);
    }
    console.log(`Removed ${removed.length} subset words: ${removed.join(', ')}`);
  }

  // ---- Outlier rebalance: cap any word exceeding 25% of total board points ----
  const totalBoardPoints = words.reduce((sum, w) => sum + w.points, 0);
  const outlierThreshold = totalBoardPoints * 0.25;
  const outliers = words.filter(w => w.points > outlierThreshold && w.word.length >= 6);

  if (outliers.length > 0) {
    console.log(`Outlier check: ${outliers.length} words exceed 25% of total (${totalBoardPoints} pts)`);
    for (const outlier of outliers) {
      // Try to find a lower-scoring position for this word
      // Remove it from the board first
      const rowDelta = outlier.direction === 'vertical' ? 1 : 0;
      const colDelta = outlier.direction === 'horizontal' ? 1 : 0;
      const savedCells: Array<{ r: number; c: number; letter: string; isWordCell: boolean }> = [];

      for (let i = 0; i < outlier.word.length; i++) {
        const r = outlier.startRow + rowDelta * i;
        const c = outlier.startCol + colDelta * i;
        savedCells.push({ r, c, letter: board[r][c].letter, isWordCell: board[r][c].isWordCell });
      }

      // Check if removing would break connectivity — if so, skip
      // Clear cells that aren't shared with other words
      const otherWords = words.filter(w => w !== outlier);
      const sharedCells = new Set<string>();
      for (const ow of otherWords) {
        const oRowD = ow.direction === 'vertical' ? 1 : 0;
        const oColD = ow.direction === 'horizontal' ? 1 : 0;
        for (let i = 0; i < ow.word.length; i++) {
          sharedCells.add(`${ow.startRow + oRowD * i},${ow.startCol + oColD * i}`);
        }
      }

      const removableCells: Array<{ r: number; c: number }> = [];
      for (let i = 0; i < outlier.word.length; i++) {
        const r = outlier.startRow + rowDelta * i;
        const c = outlier.startCol + colDelta * i;
        if (!sharedCells.has(`${r},${c}`)) {
          removableCells.push({ r, c });
        }
      }

      // Temporarily remove
      for (const cell of removableCells) {
        board[cell.r][cell.c].letter = '';
        board[cell.r][cell.c].isWordCell = false;
      }

      // Check connectivity
      if (!validateConnectivity(board)) {
        // Restore — can't remove this word
        for (const cell of savedCells) {
          board[cell.r][cell.c].letter = cell.letter;
          board[cell.r][cell.c].isWordCell = cell.isWordCell;
        }
        continue;
      }

      // Try to re-place in a lower-scoring position
      const wordsWithoutOutlier = words.filter(w => w !== outlier);
      const result = tryPlaceWordOnBoard(board, outlier.word, wordsWithoutOutlier, size, seededRandom, 50);

      if (result) {
        const newPoints = calculateWordPointsWithBonuses(outlier.word, result.row, result.col, result.direction);
        if (newPoints < outlier.points) {
          // Accept new position
          outlier.startRow = result.row;
          outlier.startCol = result.col;
          outlier.direction = result.direction;
          outlier.points = newPoints;
          console.log(`Rebalanced "${outlier.word}": ${outlier.points} → ${newPoints} pts`);
          continue;
        }
      }

      // Couldn't find better position — restore original
      for (const cell of removableCells) {
        const saved = savedCells.find(s => s.r === cell.r && s.c === cell.c);
        if (saved) {
          board[cell.r][cell.c].letter = saved.letter;
          board[cell.r][cell.c].isWordCell = saved.isWordCell;
        }
      }
    }
  }

  const totalTiles = countTilesOnBoard(words, board);
  console.log(`Board generated: ${words.length} words, ${totalTiles} tiles used out of ${TOTAL_TILES}`);

  return { board, words };
}

// ============= Board Reconstruction =============

export function reconstructBoardFromWords(
  words: Array<{ word: string | null; word_length?: number; start_row: number; start_col: number; direction: string }>,
  seed: string,
  size: number = 15
): BoardCell[][] {
  const board: BoardCell[][] = Array(size).fill(null).map((_, row) =>
    Array(size).fill(null).map((_, col) => ({
      letter: '',
      row,
      col,
      isWordCell: false
    }))
  );

  words.forEach(word => {
    const direction = word.direction as 'horizontal' | 'vertical';
    const len = word.word ? word.word.length : (word.word_length ?? 0);
    for (let i = 0; i < len; i++) {
      const row = direction === 'horizontal' ? word.start_row : word.start_row + i;
      const col = direction === 'horizontal' ? word.start_col + i : word.start_col;

      if (row >= 0 && row < size && col >= 0 && col < size) {
        board[row][col].letter = word.word ? word.word[i] : '';
        board[row][col].isWordCell = true;
      }
    }
  });

  return board;
}

// ============= Utility Functions =============

export function getCellsForWord(
  startRow: number,
  startCol: number,
  wordOrLength: string | number,
  direction: string
): { row: number; col: number }[] {
  const cells: { row: number; col: number }[] = [];
  const rowDelta = direction === 'vertical' ? 1 : 0;
  const colDelta = direction === 'horizontal' ? 1 : 0;
  const len = typeof wordOrLength === 'string' ? wordOrLength.length : wordOrLength;

  for (let i = 0; i < len; i++) {
    cells.push({
      row: startRow + rowDelta * i,
      col: startCol + colDelta * i
    });
  }
  return cells;
}
