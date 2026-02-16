import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { User } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GamesList } from "@/components/dashboard/GamesList";
import { GameInvites } from "@/components/dashboard/GameInvites";
import { FriendsList } from "@/components/dashboard/FriendsList";
import { LogOut, Plus } from "lucide-react";
import { toast } from "sonner";

const Dashboard = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const checkUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        navigate("/auth");
        return;
      }

      setUser(user);

      const { data: profileData } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();

      setProfile(profileData);

      // Process any pending invite token
      await processInviteToken(user.id);

      setLoading(false);
    };

    checkUser();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        navigate("/auth");
      } else {
        setUser(session.user);
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  const processInviteToken = async (currentUserId: string) => {
    const token = localStorage.getItem("babble_invite_token");
    if (!token) return;

    try {
      const { data, error } = await supabase.rpc("claim_invite_token", { p_token: token });

      if (error) {
        console.error("Error claiming invite:", error);
        return;
      }

      const result = data as { status?: string; error?: string } | null;

      if (result?.error) {
        // Invite invalid/expired/self - silently ignore
        return;
      }

      if (result?.status === "friend_request_created") {
        toast.success("You have a new friend request! Check your Friends tab.");
      }
    } catch (error) {
      console.error("Error processing invite:", error);
    } finally {
      localStorage.removeItem("babble_invite_token");
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    toast.success("Logged out successfully");
    navigate("/");
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-primary/5 to-accent/5">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="mt-4 text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-primary/5 to-accent/5">
      <div className="container mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
              Babble-Scramble
            </h1>
            <p className="text-muted-foreground">Welcome back, {profile?.display_name}!</p>
          </div>
          <Button variant="outline" onClick={handleLogout}>
            <LogOut className="mr-2 h-4 w-4" />
            Logout
          </Button>
        </div>

        {/* Main Content */}
        <Tabs defaultValue="games" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="games">My Games</TabsTrigger>
            <TabsTrigger value="friends">Friends</TabsTrigger>
          </TabsList>

          <TabsContent value="games" className="space-y-4">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Your Games</CardTitle>
                    <CardDescription>Active and completed games</CardDescription>
                  </div>
                  <Button onClick={() => navigate("/new-game")}>
                    <Plus className="mr-2 h-4 w-4" />
                    New Game
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <GameInvites userId={user?.id || ""} />
                <GamesList userId={user?.id || ""} />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="friends" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Friends</CardTitle>
                <CardDescription>Manage your game friends</CardDescription>
              </CardHeader>
              <CardContent>
                <FriendsList userId={user?.id || ""} />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

export default Dashboard;
