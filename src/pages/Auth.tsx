import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";

const Auth = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get("invite");
  const [isLoading, setIsLoading] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupUsername, setSignupUsername] = useState("");

  // Persist invite token to localStorage so it survives auth flow
  useEffect(() => {
    if (inviteToken) {
      localStorage.setItem("babble_invite_token", inviteToken);
    }
  }, [inviteToken]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: loginPassword,
      });

      if (error) throw error;

      toast.success("Welcome back!");
      navigate("/dashboard");
    } catch (error: any) {
      toast.error(error.message || "Failed to login");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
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

      toast.success("Account created! Welcome to Babble-Scramble!");
      navigate("/dashboard");
    } catch (error: any) {
      toast.error(error.message || "Failed to sign up");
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
          toast.error("Account created but email confirmation may be required.");
          setLoginEmail(email);
          setLoginPassword(password);
          return;
        }
      }

      // Auto-create friendship between test players
      await ensureFriendshipAfterLogin();

      toast.success(`Logged in as ${displayName}!`);
      navigate("/dashboard");
    } catch (error: any) {
      toast.error(error.message || "Failed to login as test user");
    } finally {
      setIsLoading(false);
    }
  };

  const handleTestLogin = () => loginAsTestUser("testuser@babble-scramble.dev", "testpass123!", "DaveTest", "Dave Test");
  const handleTestLogin2 = () => loginAsTestUser("testuser2@babble-scramble.dev", "testpass123!", "PeterTest", "Peter Test");

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-primary/5 to-accent/5 p-4">
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader className="text-center space-y-2">
          <CardTitle className="text-3xl font-bold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
            Babble-Scramble
          </CardTitle>
          <CardDescription>
            Join the word puzzle adventure!
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="login" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="login">Login</TabsTrigger>
              <TabsTrigger value="signup">Sign Up</TabsTrigger>
            </TabsList>

            <TabsContent value="login">
              <form onSubmit={handleLogin} className="space-y-4 mt-4">
                <div className="space-y-2">
                  <Label htmlFor="login-email">Email</Label>
                  <Input
                    id="login-email"
                    type="email"
                    placeholder="you@example.com"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="login-password">Password</Label>
                  <Input
                    id="login-password"
                    type="password"
                    placeholder="••••••••"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={isLoading}>
                  {isLoading ? "Logging in..." : "Login"}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="signup">
              <form onSubmit={handleSignup} className="space-y-4 mt-4">
                <div className="space-y-2">
                  <Label htmlFor="signup-username">Username</Label>
                  <Input
                    id="signup-username"
                    type="text"
                    placeholder="wordmaster"
                    value={signupUsername}
                    onChange={(e) => setSignupUsername(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="signup-email">Email</Label>
                  <Input
                    id="signup-email"
                    type="email"
                    placeholder="you@example.com"
                    value={signupEmail}
                    onChange={(e) => setSignupEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="signup-password">Password</Label>
                  <Input
                    id="signup-password"
                    type="password"
                    placeholder="••••••••"
                    value={signupPassword}
                    onChange={(e) => setSignupPassword(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={isLoading}>
                  {isLoading ? "Creating account..." : "Sign Up"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>

          <div className="mt-6 pt-4 border-t border-dashed border-muted-foreground/30">
            <p className="text-xs text-muted-foreground text-center mb-2">Development Only</p>
            <div className="space-y-2">
              <Button
                variant="outline"
                className="w-full border-dashed border-orange-500/50 text-orange-500 hover:bg-orange-500/10"
                onClick={handleTestLogin}
                disabled={isLoading}
              >
               {isLoading ? "Logging in..." : "🧪 Login as Dave Test"}
              </Button>
              <Button
                variant="outline"
                className="w-full border-dashed border-purple-500/50 text-purple-500 hover:bg-purple-500/10"
                onClick={handleTestLogin2}
                disabled={isLoading}
              >
                {isLoading ? "Logging in..." : "🧪 Login as Peter Test"}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default Auth;
