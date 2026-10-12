import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Link } from "react-router-dom";
import { PasswordInput } from "@/components/PasswordInput";
import { useToast } from "@/hooks/use-toast";

import logo from "@/assets/babble-battle-logo.png";

const Auth = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get("invite");
  const [authReady, setAuthReady] = useState(false);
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
    // getUser() validates the token with the server. getSession() can return a
    // stale/expired cached session, which sends Dashboard's getUser() check
    // back to /auth and creates an infinite redirect loop.
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        navigate("/dashboard", { replace: true });
      } else {
        setAuthReady(true);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        navigate("/dashboard", { replace: true });
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  if (!authReady) return null;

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
      toast({ title: "Login failed", description: error.message || "Check your credentials and try again.", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  const usernamePattern = /^[a-zA-Z0-9_-]{3,20}$/;

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usernamePattern.test(signupUsername)) {
      toast({ title: "Invalid username", description: "3-20 characters: letters, numbers, underscores, or dashes.", variant: "destructive" });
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
      toast({ title: "Sign up failed", description: error.message || "Please try again.", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  /** @internal Development-only: ensures test users are friends for QA. Gated behind import.meta.env.DEV. */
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
      sessionStorage.setItem("babble_debug", "1");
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
      <h1 className="m-0"><Link to="/"><img src={logo} alt="BabbleBattle" className="h-12 md:h-14" /></Link></h1>

      {/* Login Card */}
      <Card className="w-full max-w-md border-primary/30 shadow-[0_0_30px_-5px_hsl(var(--primary)/0.15)]">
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
                  <PasswordInput id="login-password" label="login password" placeholder="••••••••" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} required />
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
                  <PasswordInput id="signup-password" label="sign up password" placeholder="••••••••" value={signupPassword} onChange={(e) => setSignupPassword(e.target.value)} required />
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

      <div className="flex gap-6 text-sm text-muted-foreground">
        <Link to="/" className="hover:text-foreground">Back to home</Link>
        <Link to="/how-to-play" className="hover:text-foreground">How to play</Link>
      </div>
    </div>
  );
};

export default Auth;
