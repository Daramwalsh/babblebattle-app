import { SwipeableGameCard, type Game } from "@/components/dashboard/GamesList";

const mkGame = (overrides: Partial<Game> = {}): Game => ({
  id: "g1",
  status: "active",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  created_by: "me",
  current_turn_user_id: "me",
  stats_recorded: false,
  evil_mode: false,
  theme_id: null,
  participants: [
    { user_id: "me", score: 12, status: "accepted", profiles: { display_name: "Dara" } },
    { user_id: "p2", score: 9, status: "accepted", profiles: { display_name: "Maximillian Bartholomew Kensington-Wellington" } },
  ],
  guesses: [
    { guess: "HELLO", user_id: "me", created_at: new Date().toISOString() },
  ],
  ...overrides,
});

const me = "me";

export default function ScaleTest() {
  return (
    <div className="min-h-screen bg-background p-4 space-y-6 text-foreground">
      <h1 className="text-lg font-bold">Scale test</h1>
      <div>
        <p className="text-xs mb-2">Long opponent name, active:</p>
        <SwipeableGameCard game={mkGame()} userId={me} canSwipe={false} onNavigate={() => {}} onDelete={() => {}} />
      </div>
      <div>
        <p className="text-xs mb-2">Short names, active:</p>
        <SwipeableGameCard game={mkGame({ id: "g2", participants: [
          { user_id: "me", score: 12, status: "accepted", profiles: { display_name: "Dara" } },
          { user_id: "p2", score: 9, status: "accepted", profiles: { display_name: "Amy" } },
        ] })} userId={me} canSwipe={false} onNavigate={() => {}} onDelete={() => {}} />
      </div>
      <div>
        <p className="text-xs mb-2">Long name, finished:</p>
        <SwipeableGameCard game={mkGame({ id: "g3", status: "finished", participants: [
          { user_id: "me", score: 30, status: "accepted", profiles: { display_name: "Dara" } },
          { user_id: "p2", score: 9, status: "accepted", profiles: { display_name: "Maximillian Bartholomew Kensington-Wellington" } },
        ] })} userId={me} canSwipe={false} onNavigate={() => {}} onDelete={() => {}} />
      </div>
      <div>
        <p className="text-xs mb-2">Pending, 3 players:</p>
        <SwipeableGameCard game={mkGame({ id: "g4", status: "waiting", participants: [
          { user_id: "me", score: 0, status: "accepted", profiles: { display_name: "Dara" } },
          { user_id: "p2", score: 0, status: "pending", profiles: { display_name: "Maximillian Bartholomew" } },
          { user_id: "p3", score: 0, status: "pending", profiles: { display_name: "Amy" } },
        ] })} userId={me} canSwipe={false} onNavigate={() => {}} onDelete={() => {}} />
      </div>
    </div>
  );
}
