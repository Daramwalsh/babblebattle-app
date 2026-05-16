CREATE TABLE public.dictionary (
  word text PRIMARY KEY,
  meaning text NOT NULL
);

ALTER TABLE public.dictionary ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Dictionary is readable by authenticated users"
ON public.dictionary
FOR SELECT
TO authenticated
USING (true);

CREATE INDEX idx_dictionary_word ON public.dictionary (word);