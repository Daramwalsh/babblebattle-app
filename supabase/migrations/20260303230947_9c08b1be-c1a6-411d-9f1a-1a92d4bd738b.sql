
CREATE OR REPLACE FUNCTION public.get_letter_multiplier(p_row int, p_col int)
RETURNS int
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN (p_row, p_col) IN (
      (0,3),(0,11),(2,6),(2,8),(3,0),(3,7),(3,14),
      (6,2),(6,6),(6,8),(6,12),(7,3),(7,11),
      (8,2),(8,6),(8,8),(8,12),(11,0),(11,7),(11,14),
      (12,6),(12,8),(14,3),(14,11)
    ) THEN 2
    WHEN (p_row, p_col) IN (
      (1,5),(1,9),(5,1),(5,5),(5,9),(5,13),
      (9,1),(9,5),(9,9),(9,13),(13,5),(13,9)
    ) THEN 3
    ELSE 1
  END;
$$;

CREATE OR REPLACE FUNCTION public.get_scrabble_letter_value(p_letter text)
RETURNS int
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE upper(p_letter)
    WHEN 'E' THEN 1 WHEN 'A' THEN 1 WHEN 'I' THEN 1 WHEN 'O' THEN 1
    WHEN 'N' THEN 1 WHEN 'R' THEN 1 WHEN 'T' THEN 1 WHEN 'L' THEN 1
    WHEN 'S' THEN 1 WHEN 'U' THEN 1
    WHEN 'D' THEN 2 WHEN 'G' THEN 2
    WHEN 'B' THEN 3 WHEN 'C' THEN 3 WHEN 'M' THEN 3 WHEN 'P' THEN 3
    WHEN 'F' THEN 4 WHEN 'H' THEN 4 WHEN 'V' THEN 4 WHEN 'W' THEN 4 WHEN 'Y' THEN 4
    WHEN 'K' THEN 5
    WHEN 'J' THEN 8 WHEN 'X' THEN 8
    WHEN 'Q' THEN 10 WHEN 'Z' THEN 10
    ELSE 0
  END;
$$;
