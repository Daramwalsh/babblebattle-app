import { Crosshair, CircleDot, Star, Trophy } from "lucide-react";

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
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded font-bold bg-green-600 text-white shrink-0">A</span>
          <span><span className="text-green-400 font-medium">Green</span> — right spot</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded font-bold bg-orange-500 text-white shrink-0">B</span>
          <span><span className="text-orange-400 font-medium">Orange</span> — wrong spot in this word</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded font-bold bg-purple-500 text-white shrink-0">C</span>
          <span><span className="text-purple-400 font-medium">Purple</span> — only at a crossover square; appears in just one of the two crossing words</span>
        </div>
        <div className="col-span-2 mt-1 text-[11px] leading-snug text-muted-foreground/90">
          On <span className="text-orange-400 font-medium">crossover squares</span>, an <span className="text-orange-400 font-medium">orange</span> letter belongs in both crossing words (just not at this square). A <span className="text-purple-400 font-medium">purple</span> letter only belongs in one of them.
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded font-bold bg-muted text-muted-foreground shrink-0">D</span>
          <span><span className="text-muted-foreground font-medium">Grey</span> — not in word</span>
        </div>
      </div>
    </div>

    <div className="rounded-lg border bg-card p-4 space-y-1">
      <p className="font-medium text-foreground flex items-center gap-1.5">
        <Star className="h-4 w-4 text-yellow-500 shrink-0" /> Scoring
      </p>
      <p>Guess a word correctly to win its points. Letter values plus <span className="text-blue-400 font-medium">2L/3L</span> and <span className="text-primary font-medium">2W/3W</span> board multipliers.</p>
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
