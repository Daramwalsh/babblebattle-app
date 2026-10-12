import { Crosshair, CircleDot, Star, Trophy, Keyboard, Wrench, History, ZoomIn, Info, BookOpen, Skull, CircleFadingPlus } from "lucide-react";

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

    <div className="rounded-lg border bg-card p-4 space-y-2.5">
      <p className="font-medium text-foreground flex items-center gap-1.5">
        <CircleDot className="h-4 w-4 text-primary shrink-0" /> Colour Codes
      </p>
      <div className="space-y-1.5 text-xs">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded font-bold bg-green-600 text-white shrink-0">A</span>
          <span><span className="text-green-400 font-medium">Green</span> — correct letter, correct spot</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded font-bold bg-orange-500 text-white shrink-0">B</span>
          <span><span className="text-orange-400 font-medium">Orange</span> — correct letter, wrong spot in this word</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded font-bold bg-muted text-muted-foreground shrink-0">C</span>
          <span><span className="text-muted-foreground font-medium">Grey</span> — letter not in the word</span>
        </div>
      </div>

      <div className="mt-2 pt-2 border-t border-border/40 space-y-1.5">
        <h3 className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Crossover squares</h3>
        <div className="flex items-start gap-2 text-xs">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded font-bold bg-orange-500 text-white shrink-0">B</span>
          <span><span className="text-orange-400 font-medium">Orange</span> — letter belongs in both crossing words (just not at this square)</span>
        </div>
        <div className="flex items-start gap-2 text-xs">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded font-bold bg-purple-500 text-white shrink-0">D</span>
          <span><span className="text-purple-400 font-medium">Purple</span> — letter belongs in only one of the two crossing words</span>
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
