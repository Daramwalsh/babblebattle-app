import { useState } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Crosshair, CircleDot, Star, Trophy, Keyboard, Wrench, History, ZoomIn, Info, BookOpen, Skull, CircleFadingPlus } from "lucide-react";
import { cn } from "@/lib/utils";

// Worked examples are illustrative answers, never live game clues.
const EX_STYLES = {
  correct: "example-correct",
  present: "example-present",
  purple: "example-purple",
  absent: "example-absent",
  answer: "example-answer",
} as const;
type ExState = keyof typeof EX_STYLES;
const ExTile = ({ letter, state, size = "h-9 w-9 text-base", ring }: {
  letter: string; state: ExState; size?: string; ring?: string;
}) => <span className={cn("inline-flex shrink-0 items-center justify-center rounded font-bold", size, EX_STYLES[state], ring)}>{letter}</span>;

const CROSS_ROWS: (string | null)[][] = [
  [null, null, "R", null, null],
  ["C", "H", "A", "I", "R"],
  [null, null, "I", null, null],
  [null, null, "N", null, null],
];
const CROSS_CASES = [
  { letter: "A", guess: "FEAST", downGuess: "SALT", state: "correct", title: "Green · Right square", across: [2], down: [1], acrossText: "A: right spot", downText: "A: right spot" },
  { letter: "R", guess: "WORDS", downGuess: "FROG", state: "present", title: "Orange · Both words, wrong square", across: [4], down: [0], acrossText: "R: elsewhere", downText: "R: elsewhere" },
  { letter: "N", guess: "PONDS", downGuess: "SNOW", state: "purple", title: "Purple · One word, wrong square", across: [], down: [3], acrossText: "No N", downText: "N: elsewhere" },
  { letter: "S", guess: "DUSTY", downGuess: "USED", state: "absent", title: "Grey · Neither word", across: [], down: [], acrossText: "No S", downText: "No S" },
] satisfies { letter: string; guess: string; downGuess: string; state: ExState; title: string; across: number[]; down: number[]; acrossText: string; downText: string }[];

const ColourExamples = () => {
  const [selected, setSelected] = useState("N");
  const current = CROSS_CASES.find(item => item.letter === selected) ?? CROSS_CASES[2];
  return (
    <section aria-labelledby="colour-guide-title" className="border-b border-border py-4 space-y-6">
      <h2 id="colour-guide-title" className="font-semibold text-foreground flex items-center gap-2"><CircleDot className="h-4 w-4 text-primary" /> Colour Codes</h2>
      <div className="space-y-3">
        <div className="grid grid-cols-[64px_1fr] items-center gap-2">
          <span className="text-xs">Answer</span>
          <div className="flex gap-1">{"TRAIN".split("").map((letter, i) => <ExTile key={i} letter={letter} state={i === 3 ? "present" : "answer"} />)}</div>
          <span className="text-xs">Guess</span>
          <div className="flex gap-1">{"TRIES".split("").map((letter, i) => <ExTile key={i} letter={letter} state={i < 2 ? "correct" : i === 2 ? "present" : "absent"} />)}</div>
        </div>
        <div className="space-y-2 pt-1">
          <div className="flex items-center gap-3"><ExTile letter="T" state="correct" /><span className="text-foreground"><strong>Green</strong> · Right spot</span></div>
          <div className="flex items-center gap-3"><ExTile letter="I" state="present" /><span className="text-foreground"><strong>Orange</strong> · Wrong spot</span></div>
          <div className="flex items-center gap-3"><ExTile letter="E" state="absent" /><span className="text-foreground"><strong>Grey</strong> · Not in the word</span></div>
        </div>
      </div>
      <div className="space-y-4 border-t border-border pt-4">
        <h3 className="font-semibold text-foreground">At a crossing: check both words</h3>
        <Tabs value={selected} onValueChange={setSelected} className="w-full">
          <TabsList className="grid w-full grid-cols-4 h-auto p-1">
            {CROSS_CASES.map(item => (
              <TabsTrigger key={item.letter} value={item.letter} className="flex-col gap-1 py-2 px-1 data-[state=active]:bg-card">
                <ExTile letter={item.letter} state={item.state} size="h-7 w-7 text-sm" />
                <span className="text-[11px] font-medium">{item.title.split(" · ")[0]}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div role="status" aria-live="polite" aria-atomic="true" className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border bg-card p-2 space-y-1.5">
              <p className="text-[11px] font-semibold text-muted-foreground">Your guess</p>
              <div className="flex flex-col gap-0.5" role="img" aria-label={`Guessed words ${current.guess} across and ${current.downGuess} down, sharing the crossing square. Only the shared letter ${current.letter} shows the feedback colour; the rest of both guesses stay plain.`}>
                {[0, 1, 2, 3].map(r => <div key={r} className="flex gap-0.5">{[0, 1, 2, 3, 4].map(c => {
                  const across = r === 1;
                  const down = c === 2;
                  if (!across && !down) return <span key={c} className="h-6 w-6 sm:h-8 sm:w-8" />;
                  const crossing = across && down;
                  const letter = across ? current.guess[c] : current.downGuess[r];
                  return <ExTile key={c} letter={letter} size="h-6 w-6 sm:h-8 sm:w-8 text-sm" state={crossing ? current.state : "answer"} ring={crossing ? "ring-2 ring-primary ring-offset-1 ring-offset-background" : undefined} />;
                })}</div>)}
              </div>
            </div>
            <div className="rounded-lg border bg-card p-2 space-y-1.5">
              <p className="text-[11px] font-semibold text-muted-foreground">Answers</p>
              <div className="flex flex-col gap-0.5" role="img" aria-label={`Answers: CHAIR across and RAIN down. ${current.acrossText} in CHAIR; ${current.downText} in RAIN. Green marks where the letter sits in each answer; no green means the word does not contain it.`}>
                {CROSS_ROWS.map((row, r) => <div key={r} className="flex gap-0.5">{row.map((letter, c) => {
                  if (letter === null) return <span key={c} className="h-6 w-6 sm:h-8 sm:w-8" />;
                  const crossing = r === 1 && c === 2;
                  const match = r === 1 ? current.across.includes(c) : c === 2 && current.down.includes(r);
                  return <ExTile key={c} letter={letter} size="h-6 w-6 sm:h-8 sm:w-8 text-sm" state={match ? "correct" : "answer"} ring={crossing ? "ring-2 ring-primary ring-offset-1 ring-offset-background" : undefined} />;
                })}</div>)}
              </div>
            </div>
          </div>
          <p className="text-[11px] text-center text-muted-foreground">Ring = crossing square · Green shows the letter's home in each answer</p>
          <p className="min-h-8 flex items-center justify-center text-center font-semibold text-foreground text-sm">{current.title}</p>
          <div className="grid grid-cols-2 gap-3 text-center text-xs">
            <div><p className="font-semibold text-foreground">CHAIR →</p><p className="mt-0.5">{current.acrossText}</p></div>
            <div><p className="font-semibold text-foreground">RAIN ↓</p><p className="mt-0.5">{current.downText}</p></div>
          </div>
        </div>
        <p className="text-xs text-center">Purple: one word has it. Which word stays hidden.</p>
      </div>
    </section>
  );
};

const ExhaustedKeyMini = () => (
  <span
    className="relative inline-flex h-6 w-6 items-center justify-center rounded font-bold bg-white text-black shrink-0 overflow-hidden"
    style={{ opacity: 0.85 }}
    aria-hidden
  >
    E
    <span
      className="absolute inset-0 pointer-events-none"
      style={{
        background:
          'linear-gradient(to top right, transparent calc(50% - 1.5px), rgba(107, 114, 128, 0.7) calc(50% - 1.5px), rgba(107, 114, 128, 0.7) calc(50% + 1.5px), transparent calc(50% + 1.5px))',
      }}
    />
  </span>
);

// Miniature of a toolbar button: round, pink-ringed, dark fill.
const ToolChip = ({ children }: { children: React.ReactNode }) => (
  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-primary bg-gray-800 text-white/80">
    {children}
  </span>
);

const HowToPlayContent = () => (
  <div className="space-y-3 text-sm text-muted-foreground">
    <div className="rounded-lg border bg-card p-4 space-y-1">
      <p className="font-medium text-foreground flex items-center gap-1.5">
        <Crosshair className="h-4 w-4 text-primary shrink-0" /> How It Works
      </p>
      <p>Challenge a friend or play solo. Take turns guessing hidden words on the board.</p>
    </div>

    <ColourExamples />

    <div className="rounded-lg border bg-card p-4 space-y-1">
      <p className="font-medium text-foreground flex items-center gap-1.5">
        <Star className="h-4 w-4 text-yellow-500 shrink-0" /> Scoring
      </p>
      <p>Guess a word correctly to win its points. Letter values plus <span className="text-blue-400 font-medium">2L/3L</span> and <span className="text-primary font-medium">2W/3W</span> board multipliers.</p>
    </div>

    <div className="rounded-lg border bg-card p-4 space-y-2">
      <p className="font-medium text-foreground flex items-center gap-1.5">
        <Keyboard className="h-4 w-4 text-primary shrink-0" /> Exhausted Letters
      </p>
      <div className="flex items-center gap-2 text-xs">
        <ExhaustedKeyMini />
        <span>A diagonal line through a keyboard key means every instance of that letter on the board has already been guessed.</span>
      </div>
    </div>

    <div className="rounded-lg border bg-card p-4 space-y-2">
      <p className="font-medium text-foreground flex items-center gap-1.5">
        <Wrench className="h-4 w-4 text-primary shrink-0" /> Game Toolbar
      </p>
      <p className="text-xs">The strip above the keyboard tracks your guess and holds the tools for the selected word.</p>
      <div className="space-y-2 text-xs">
        <div className="flex items-start gap-2">
          <span aria-hidden className="flex h-6 shrink-0 items-center gap-1 rounded border border-border bg-muted/60 px-1.5 text-[10px] text-white/60">
            <CircleFadingPlus className="h-3 w-3" /> 12
          </span>
          <span><span className="text-foreground font-medium">Guess value</span> — live score your current guess would earn, including letter and word multipliers.</span>
        </div>
        <div className="flex items-start gap-2">
          <ToolChip aria-hidden><History className="h-3.5 w-3.5" /></ToolChip>
          <span><span className="text-foreground font-medium">Guess history</span> — every guess made on the selected word, oldest first. Appears once that word has a guess.</span>
        </div>
        <div className="flex items-start gap-2">
          <ToolChip aria-hidden><ZoomIn className="h-3.5 w-3.5" /></ToolChip>
          <span><span className="text-foreground font-medium">Zoom</span> — enlarges the selected word so it fills the board. Tap again to zoom back out.</span>
        </div>
        <div className="flex items-start gap-2">
          <ToolChip aria-hidden><Info className="h-3.5 w-3.5" /></ToolChip>
          <span><span className="text-foreground font-medium">Definition</span> — opens the meaning of the word. Appears once a word is solved or fully revealed.</span>
        </div>
        <div className="flex items-start gap-2">
          <ToolChip aria-hidden><BookOpen className="h-3.5 w-3.5" /></ToolChip>
          <span><span className="text-foreground font-medium">Dictionary</span> — look up any word, check a spelling, or confirm letter values. Always available.</span>
        </div>
        <div className="flex items-start gap-2">
          <span aria-hidden className="flex h-6 shrink-0 items-center gap-1 rounded border border-border bg-muted/60 px-1.5 text-white/70">
            <Skull className="h-3 w-3" />
          </span>
          <span><span className="text-foreground font-medium">Evil Mode</span> — a skull in the centre of the strip means wrong guesses cost points.</span>
        </div>
      </div>
    </div>

    <div className="rounded-lg border bg-card p-4 space-y-1">
      <p className="font-medium text-foreground flex items-center gap-1.5">
        <Trophy className="h-4 w-4 text-yellow-500 shrink-0" /> Win
      </p>
      <p>Most points when all words are solved wins!</p>
    </div>
  </div>
);

export default HowToPlayContent;
