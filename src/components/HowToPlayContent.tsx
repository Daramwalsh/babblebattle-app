import { Crosshair, CircleDot, Star, Trophy, Keyboard, Wrench, History, ZoomIn, Info, BookOpen, Skull, CircleFadingPlus } from "lucide-react";
import { cn } from "@/lib/utils";

// Board palette, matched to WordSearchGrid: green-500 / orange-500 / purple-500 / gray-500.
const EX_STYLES = {
  correct: "bg-green-500 text-white",
  present: "bg-orange-500 text-white",
  purple: "bg-purple-500 text-white",
  absent: "bg-gray-500 text-white",
  answer: "bg-white text-gray-900",
} as const;

type ExState = keyof typeof EX_STYLES;

const ExTile = ({
  letter,
  state,
  size = "h-6 w-6 text-xs",
  ring,
}: {
  letter: string;
  state: ExState;
  size?: string;
  ring?: string;
}) => (
  <span
    className={cn(
      "inline-flex shrink-0 items-center justify-center rounded font-bold",
      size,
      EX_STYLES[state],
      ring
    )}
  >
    {letter}
  </span>
);

const RowLabel = ({ children }: { children: React.ReactNode }) => (
  <span className="w-16 shrink-0 text-[10px] uppercase tracking-wider text-muted-foreground">
    {children}
  </span>
);

// One crossing word, with the letters that match the dropped tile lit up.
const MiniWord = ({
  word,
  marks,
  state,
  marker,
}: {
  word: string;
  marks: number[];
  state: ExState;
  marker: string;
}) => (
  <div className="flex items-center gap-[4px]">
    <span className="w-3 shrink-0 text-[10px] leading-none text-muted-foreground">{marker}</span>
    {word.split("").map((ch, i) => (
      <span
        key={i}
        className={cn(
          "flex h-4 w-4 items-center justify-center rounded-[3px] text-[9px] font-bold",
          marks.includes(i)
            ? EX_STYLES[state]
            : "border border-white/15 bg-white/10 text-white/70"
        )}
      >
        {ch}
      </span>
    ))}
  </div>
);

const CROSS_ROWS: (string | null)[][] = [
  [null, null, "R", null, null],
  ["C", "H", "A", "I", "R"],
  [null, null, "I", null, null],
  [null, null, "N", null, null],
];

const CROSS_CASES: {
  letter: string;
  state: ExState;
  across: number[];
  down: number[];
  text: string;
}[] = [
  {
    letter: "A",
    state: "correct",
    across: [2],
    down: [1],
    text: "The letter this square really holds — both words agree.",
  },
  {
    letter: "R",
    state: "present",
    across: [4],
    down: [0],
    text: "In both words, just not on this square.",
  },
  {
    letter: "N",
    state: "purple",
    across: [],
    down: [3],
    text: "In one word only — the game won't say which.",
  },
  {
    letter: "S",
    state: "absent",
    across: [],
    down: [],
    text: "In neither word.",
  },
];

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

    <div className="rounded-lg border bg-card p-4 space-y-3">
      <p className="font-medium text-foreground flex items-center gap-1.5">
        <CircleDot className="h-4 w-4 text-primary shrink-0" /> Colour Codes
      </p>

      {/* Worked example: one guess against one hidden word */}
      <div className="rounded-md border border-border/60 bg-muted/30 p-3 space-y-2">
        <p className="text-[11px] text-muted-foreground">
          You guess <span className="text-foreground font-semibold">TRIES</span> into a five-letter slot.
          The word turns out to be <span className="text-foreground font-semibold">TRAIN</span>.
        </p>
        <div className="flex items-center gap-2">
          <RowLabel>You guess</RowLabel>
          <div className="flex gap-1">
            <ExTile letter="T" state="correct" />
            <ExTile letter="R" state="correct" />
            <ExTile letter="I" state="present" />
            <ExTile letter="E" state="absent" />
            <ExTile letter="S" state="absent" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <RowLabel>The word</RowLabel>
          <div className="flex gap-1">
            <ExTile letter="T" state="answer" />
            <ExTile letter="R" state="answer" />
            <ExTile letter="A" state="answer" />
            <ExTile letter="I" state="answer" ring="ring-2 ring-orange-400" />
            <ExTile letter="N" state="answer" />
          </div>
        </div>
        <div className="space-y-1 text-[11px] pt-1">
          <p>
            <span className="text-green-400 font-medium">Green</span> — right letter, right spot:
            your T and R already sit where they belong.
          </p>
          <p>
            <span className="text-orange-400 font-medium">Orange</span> — right letter, wrong spot:
            your I is in the word, but at the ringed square, not yours.
          </p>
          <p>
            <span className="text-gray-400 font-medium">Grey</span> — not in the word at all:
            E and S are gone for this word.
          </p>
        </div>
      </div>

      {/* Crossover squares */}
      <div className="pt-1 border-t border-border/40 space-y-2.5">
        <h3 className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
          Crossover squares
        </h3>
        <p className="text-[11px] text-muted-foreground">
          Where two words cross, one square belongs to both of them. A letter dropped there is
          checked against each word, and the two answers combine into one colour.
        </p>

        <div className="flex items-center gap-3">
          <div className="inline-flex shrink-0 flex-col gap-1">
            {CROSS_ROWS.map((row, r) => (
              <div key={r} className="flex gap-1">
                {row.map((ch, c) =>
                  ch === null ? (
                    <span key={c} className="h-5 w-5 shrink-0" />
                  ) : (
                    <ExTile
                      key={c}
                      letter={ch}
                      state="answer"
                      size="h-5 w-5 text-[10px]"
                      ring={r === 1 && c === 2 ? "ring-2 ring-primary" : undefined}
                    />
                  )
                )}
              </div>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground">
            <span className="text-foreground font-medium">CHAIR</span> runs across,
            <span className="text-foreground font-medium"> RAIN</span> runs down, and the pink square
            is in both.
          </p>
        </div>

        <div className="space-y-2.5">
          {CROSS_CASES.map((cse) => (
            <div key={cse.letter} className="flex items-start gap-2.5">
              <ExTile letter={cse.letter} state={cse.state} />
              <div className="min-w-0 space-y-1">
                <MiniWord word="CHAIR" marks={cse.across} state={cse.state} marker="→" />
                <MiniWord word="RAIN" marks={cse.down} state={cse.state} marker="↓" />
                <p className="text-[11px] text-muted-foreground">{cse.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>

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
