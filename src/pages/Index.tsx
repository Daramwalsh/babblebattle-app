import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Crosshair, CircleDot, Star, Trophy } from "lucide-react";

import logo from "@/assets/babble-battle-logo.png";

const Index = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get("invite");
  const [isLoading, setIsLoading] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupUsername, setSignupUsername] = useState("");

  useEffect(() => {
    if (inviteToken) {
      localStorage.setItem("babble_invite_token", inviteToken);
    }
  }, [inviteToken]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) navigate("/dashboard");
    });
  }, [navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: loginPassword,
      });
      if (error) throw error;
      navigate("/dashboard");
    } catch (error: any) {
      console.error(error.message || "Failed to login");
    } finally {
      setIsLoading(false);
    }
  };

  const usernamePattern = /^[a-zA-Z0-9_-]{3,20}$/;

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usernamePattern.test(signupUsername)) {
      console.error("Username must be 3-20 characters and contain only letters, numbers, underscores, or dashes.");
      return;
    }
    setIsLoading(true);
    try {
      const { error } = await supabase.auth.signUp({
        email: signupEmail,
        password: signupPassword,
        options: {
          data: {
            username: signupUsername,
            display_name: signupUsername,
          },
        },
      });
      if (error) throw error;
      navigate("/dashboard");
    } catch (error: any) {
      console.error(error.message || "Failed to sign up");
    } finally {
      setIsLoading(false);
    }
  };

  const ensureFriendshipAfterLogin = async () => {
    try {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, username")
        .in("username", ["DaveTest", "PeterTest"]);
      if (!profiles || profiles.length < 2) return;
      const user1 = profiles.find(p => p.username === "DaveTest")!;
      const user2 = profiles.find(p => p.username === "PeterTest")!;
      const { data: existing } = await supabase
        .from("friendships")
        .select("id")
        .or(`and(user_id.eq.${user1.id},friend_id.eq.${user2.id}),and(user_id.eq.${user2.id},friend_id.eq.${user1.id})`);
      if (existing && existing.length > 0) return;
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || (user.id !== user1.id && user.id !== user2.id)) return;
      const friendId = user.id === user1.id ? user2.id : user1.id;
      await supabase.from("friendships").insert({
        user_id: user.id,
        friend_id: friendId,
        status: "accepted",
      });
    } catch { /* silently ignore */ }
  };

  const loginAsTestUser = async (email: string, password: string, username: string, displayName: string) => {
    setIsLoading(true);
    try {
      const { error: loginError } = await supabase.auth.signInWithPassword({ email, password });
      if (loginError) {
        const { error: signupError } = await supabase.auth.signUp({
          email, password,
          options: { data: { username, display_name: displayName } },
        });
        if (signupError) throw signupError;
        const { error: retryError } = await supabase.auth.signInWithPassword({ email, password });
        if (retryError) {
          console.error("Account created but email confirmation may be required.");
          setLoginEmail(email);
          setLoginPassword(password);
          return;
        }
      }
      await ensureFriendshipAfterLogin();
      navigate("/dashboard");
    } catch (error: any) {
      console.error(error.message || "Failed to login as test user");
    } finally {
      setIsLoading(false);
    }
  };

  const handleTestLogin = () => loginAsTestUser("testuser1@test.com", "testpass123", "testuser1", "TestUser1");
  const handleTestLogin2 = () => loginAsTestUser("testuser2@test.com", "testpass123", "testuser2", "TestUser2");

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4 gap-8">
      {/* Logo */}
      <img src={logo} alt="BabbleBattle" className="h-12 md:h-14" />

      {/* Login Card */}
      <Card className="w-full max-w-md border-primary/30 shadow-[0_0_30px_-5px_hsl(340_82%_52%/0.15)]">
        <CardContent className="pt-6">
          <Tabs defaultValue={inviteToken ? "signup" : "login"} className="w-full">
            <TabsList className="grid w-full grid-cols-2 bg-muted">
              <TabsTrigger value="login">Login</TabsTrigger>
              <TabsTrigger value="signup">Sign Up</TabsTrigger>
            </TabsList>

            <TabsContent value="login">
              <form onSubmit={handleLogin} className="space-y-4 mt-4">
                <div className="space-y-2">
                  <Label htmlFor="login-email">Email</Label>
                  <Input id="login-email" type="email" placeholder="you@example.com" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="login-password">Password</Label>
                  <Input id="login-password" type="password" placeholder="••••••••" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} required />
                </div>
                <Button type="submit" className="w-full bg-primary hover:bg-primary/90" disabled={isLoading}>
                  {isLoading ? "Logging in..." : "Login"}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="signup">
              <form onSubmit={handleSignup} className="space-y-4 mt-4">
                <div className="space-y-2">
                  <Label htmlFor="signup-username">Username</Label>
                  <Input id="signup-username" type="text" placeholder="wordmaster" value={signupUsername} onChange={(e) => setSignupUsername(e.target.value)} required minLength={3} maxLength={20} pattern="^[a-zA-Z0-9_-]{3,20}$" title="3-20 characters: letters, numbers, underscores, or dashes" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="signup-email">Email</Label>
                  <Input id="signup-email" type="email" placeholder="you@example.com" value={signupEmail} onChange={(e) => setSignupEmail(e.target.value)} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="signup-password">Password</Label>
                  <Input id="signup-password" type="password" placeholder="••••••••" value={signupPassword} onChange={(e) => setSignupPassword(e.target.value)} required />
                </div>
                <Button type="submit" className="w-full bg-primary hover:bg-primary/90" disabled={isLoading}>
                  {isLoading ? "Creating account..." : "Sign Up"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>

          {searchParams.get("debug") === "1" && (
            <div className="mt-6 pt-4 border-t border-dashed border-muted-foreground/30">
              <p className="text-xs text-muted-foreground text-center mb-2">Development Only</p>
              <div className="space-y-2">
                <Button variant="outline" className="w-full border-dashed border-primary/50 text-primary hover:bg-primary/10" onClick={handleTestLogin} disabled={isLoading}>
                  {isLoading ? "Logging in..." : "🧪 Login as Dave Test"}
                </Button>
                <Button variant="outline" className="w-full border-dashed border-primary/50 text-primary hover:bg-primary/10" onClick={handleTestLogin2} disabled={isLoading}>
                  {isLoading ? "Logging in..." : "🧪 Login as Peter Test"}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* How to Play */}
      <div className="w-full max-w-md space-y-4 text-sm text-muted-foreground">
        <h2 className="text-lg font-semibold text-primary text-center">How to Play</h2>

        {/* Game overview */}
        <div className="rounded-lg border bg-card p-4 space-y-2">
          <p className="font-medium text-foreground flex items-center gap-1.5">
            <Crosshair className="h-4 w-4 text-primary shrink-0" /> Find Hidden Words
          </p>
          <p>
            Words are hidden on a Scrabble-style board. Select a word from the list, then type your guess. You get <span className="text-foreground font-medium">5 attempts</span> per word to crack it!
          </p>
        </div>

        {/* Colour coding */}
        <div className="rounded-lg border bg-card p-4 space-y-3">
          <p className="font-medium text-foreground flex items-center gap-1.5">
            <CircleDot className="h-4 w-4 text-primary shrink-0" /> Colour Coding
          </p>
          <p>After each guess, letters light up to guide you:</p>
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded font-bold text-xs bg-green-600 text-white shrink-0">A</span>
              <span><span className="text-green-400 font-medium">Green</span> — correct letter in the correct position</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded font-bold text-xs bg-orange-500 text-white shrink-0">B</span>
              <span><span className="text-orange-400 font-medium">Orange</span> — correct letter but wrong position</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded font-bold text-xs bg-muted text-muted-foreground shrink-0">C</span>
              <span><span className="text-muted-foreground font-medium">Grey</span> — letter is not in the word</span>
            </div>
          </div>
        </div>

        {/* Scoring */}
        <div className="rounded-lg border bg-card p-4 space-y-3">
          <p className="font-medium text-foreground flex items-center gap-1.5">
            <Star className="h-4 w-4 text-yellow-500 shrink-0" /> Scoring
          </p>
          <p>Points are calculated using Scrabble-style letter values with board multipliers:</p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded bg-secondary p-2 text-center">
              <span className="block font-bold text-blue-400">2L / 3L</span>
              <span>Double &amp; Triple <br/>Letter scores</span>
            </div>
            <div className="rounded bg-secondary p-2 text-center">
              <span className="block font-bold text-primary">2W / 3W</span>
              <span>Double &amp; Triple <br/>Word scores</span>
            </div>
          </div>
          <p>Letter multipliers apply first, then word multipliers. Longer and rarer words are worth more!</p>
        </div>

        {/* Winning */}
        <div className="rounded-lg border bg-card p-4 space-y-2">
          <p className="font-medium text-foreground flex items-center gap-1.5">
            <Trophy className="h-4 w-4 text-yellow-500 shrink-0" /> How to Win
          </p>
          <p>
            Players take turns guessing words. The player with the <span className="text-foreground font-medium">most points</span> when all words are solved — or no guesses remain — wins the game!
          </p>
        </div>
      </div>
    </div>
  );
};

export default Index;
