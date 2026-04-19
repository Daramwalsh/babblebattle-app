import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Swords } from "lucide-react";

type StatBlock = {
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  totalPoints: number;
  bestScore: number;
  correctGuesses: number;
};

interface Props {
  myStats: StatBlock;
  theirStats: StatBlock;
  theirName: string;
  headToHead: { wins: number; losses: number; draws: number; played: number } | null;
}

const avg = (total: number, n: number) => (n > 0 ? Math.round(total / n) : 0);

// Win rate uses multiplayer-finished games only (wins+losses+draws are only tallied in multiplayer outcomes)
const winRate = (s: StatBlock) => {
  const denom = s.wins + s.losses + s.draws;
  return denom > 0 ? Math.round((s.wins / denom) * 100) : 0;
};

const Row = ({
  label,
  mine,
  theirs,
}: {
  label: string;
  mine: number | string;
  theirs: number | string;
}) => {
  const mineNum = typeof mine === "number" ? mine : Number(mine);
  const theirsNum = typeof theirs === "number" ? theirs : Number(theirs);
  const mineWin = mineNum > theirsNum;
  const theirsWin = theirsNum > mineNum;
  return (
    <div className="grid grid-cols-3 items-center gap-2 py-2 border-b border-border last:border-b-0">
      <p
        className={`text-lg font-bold text-right ${
          mineWin ? "text-primary" : "text-muted-foreground"
        }`}
      >
        {mine}
      </p>
      <p className="text-[11px] uppercase tracking-wide text-center text-muted-foreground font-medium">
        {label}
      </p>
      <p
        className={`text-lg font-bold text-left ${
          theirsWin ? "text-primary" : "text-muted-foreground"
        }`}
      >
        {theirs}
      </p>
    </div>
  );
};

const ComparisonStats = ({ myStats, theirStats, theirName, headToHead }: Props) => {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Head to Head</CardTitle>
      </CardHeader>
      <CardContent>
        {headToHead && headToHead.played > 0 && (
          <div className="mb-4 rounded-xl bg-muted p-4">
            <div className="flex items-center justify-center gap-2 mb-3 text-muted-foreground text-xs uppercase tracking-wide font-medium">
              <Swords className="h-3.5 w-3.5" />
              <span>vs {theirName} · {headToHead.played} game{headToHead.played === 1 ? "" : "s"}</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <p className="text-2xl font-black text-primary">{headToHead.wins}</p>
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Wins</p>
              </div>
              <div>
                <p className="text-2xl font-black text-foreground">{headToHead.draws}</p>
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Draws</p>
              </div>
              <div>
                <p className="text-2xl font-black text-muted-foreground">{headToHead.losses}</p>
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Losses</p>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-3 items-center gap-2 pb-2 border-b border-border">
          <p className="text-xs font-semibold text-right text-foreground">You</p>
          <p className="text-[10px] uppercase text-center text-muted-foreground tracking-wide">Stat</p>
          <p className="text-xs font-semibold text-left text-foreground truncate">{theirName}</p>
        </div>

        <Row label="Games Played" mine={myStats.gamesPlayed} theirs={theirStats.gamesPlayed} />
        <Row label="Wins" mine={myStats.wins} theirs={theirStats.wins} />
        <Row
          label="Win Rate"
          mine={`${winRate(myStats)}%`}
          theirs={`${winRate(theirStats)}%`}
        />
        <Row label="Best Score" mine={myStats.bestScore} theirs={theirStats.bestScore} />
        <Row
          label="Avg Words / Game"
          mine={avg(myStats.correctGuesses, myStats.gamesPlayed)}
          theirs={avg(theirStats.correctGuesses, theirStats.gamesPlayed)}
        />
        <Row
          label="Avg Score / Game"
          mine={avg(myStats.totalPoints, myStats.gamesPlayed)}
          theirs={avg(theirStats.totalPoints, theirStats.gamesPlayed)}
        />
      </CardContent>
    </Card>
  );
};

export default ComparisonStats;
