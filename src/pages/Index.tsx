import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Sparkles, Users, Trophy, Zap } from "lucide-react";

const Index = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-primary/5 to-accent/5">
      <div className="container mx-auto px-4 py-16">
        <div className="text-center space-y-6 mb-16">
          <h1 className="text-5xl md:text-7xl font-bold bg-gradient-to-r from-primary via-accent to-primary bg-clip-text text-transparent animate-in fade-in duration-1000">
            Babble-Scramble
          </h1>
          <p className="text-xl md:text-2xl text-muted-foreground max-w-2xl mx-auto">
            The ultimate word puzzle game combining Scrabble and Wordle
          </p>
          <div className="flex gap-4 justify-center pt-4">
            <Button size="lg" onClick={() => navigate("/auth")} className="bg-gradient-to-r from-primary to-accent hover:opacity-90 transition-opacity">
              Start Playing
            </Button>
            <Button size="lg" variant="outline" onClick={() => navigate("/auth")}>
              Learn More
            </Button>
          </div>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 mb-16">
          <Card className="border-2 hover:border-primary transition-colors hover:shadow-md">
            <CardContent className="pt-6 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-full bg-primary/10 flex items-center justify-center">
                <Sparkles className="h-6 w-6 text-primary" />
              </div>
              <h3 className="font-semibold text-lg">Word Puzzles</h3>
              <p className="text-sm text-muted-foreground">Solve hidden words on a Scrabble board with Wordle-style clues</p>
            </CardContent>
          </Card>
          <Card className="border-2 hover:border-accent transition-colors hover:shadow-md">
            <CardContent className="pt-6 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-full bg-accent/10 flex items-center justify-center">
                <Users className="h-6 w-6 text-accent" />
              </div>
              <h3 className="font-semibold text-lg">Play with Friends</h3>
              <p className="text-sm text-muted-foreground">Challenge friends in turn-based multiplayer games</p>
            </CardContent>
          </Card>
          <Card className="border-2 hover:border-success transition-colors hover:shadow-md">
            <CardContent className="pt-6 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-full bg-success/10 flex items-center justify-center">
                <Trophy className="h-6 w-6 text-success" />
              </div>
              <h3 className="font-semibold text-lg">Score Points</h3>
              <p className="text-sm text-muted-foreground">Earn points with letter and word multipliers</p>
            </CardContent>
          </Card>
          <Card className="border-2 hover:border-warning transition-colors hover:shadow-md">
            <CardContent className="pt-6 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-full bg-warning/10 flex items-center justify-center">
                <Zap className="h-6 w-6 text-warning" />
              </div>
              <h3 className="font-semibold text-lg">Async Gaming</h3>
              <p className="text-sm text-muted-foreground">Play at your own pace, anytime you want</p>
            </CardContent>
          </Card>
        </div>

        <Card className="max-w-3xl mx-auto border-2">
          <CardContent className="pt-6 space-y-4">
            <h2 className="text-2xl font-bold text-center mb-6">How to Play</h2>
            <div className="space-y-4">
              <div className="flex gap-4">
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold">1</div>
                <div>
                  <h4 className="font-semibold mb-1">Join or Create a Game</h4>
                  <p className="text-sm text-muted-foreground">Invite friends or start a new game</p>
                </div>
              </div>
              <div className="flex gap-4">
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-accent text-accent-foreground flex items-center justify-center font-bold">2</div>
                <div>
                  <h4 className="font-semibold mb-1">Guess Hidden Words</h4>
                  <p className="text-sm text-muted-foreground">Green = correct position, orange = wrong position</p>
                </div>
              </div>
              <div className="flex gap-4">
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-success text-success-foreground flex items-center justify-center font-bold">3</div>
                <div>
                  <h4 className="font-semibold mb-1">Score Points</h4>
                  <p className="text-sm text-muted-foreground">Correctly guess a word to claim its points!</p>
                </div>
              </div>
              <div className="flex gap-4">
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-warning text-warning-foreground flex items-center justify-center font-bold">4</div>
                <div>
                  <h4 className="font-semibold mb-1">Win the Game</h4>
                  <p className="text-sm text-muted-foreground">Most points when all words are solved wins!</p>
                </div>
              </div>
            </div>
            <div className="text-center pt-6">
              <Button size="lg" onClick={() => navigate("/auth")}>Get Started Now</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default Index;
