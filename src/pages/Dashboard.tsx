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
import { LogOut, Plus, User as UserIcon, Bell } from "lucide-react";
import { usePushNotifications } from "@/hooks/usePushNotifications";

import babbleBattleLogo from "@/assets/babble-battle-logo.png";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const Dashboard = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const { isSupported, permission, isSubscribed, status, subscribe } = usePushNotifications(user?.id ?? null);
  const [notifDismissed, setNotifDismissed] = useState(false);

  // Show banner when: supported + not subscribed + not dismissed + not denied
  const showNotifBanner = isSupported && !isSubscribed && !notifDismissed && !loading && status !== "permission_denied" && status !== "loading" && status !== "unsupported";
  const bannerIsRepair = permission === "granted" && !isSubscribed;

  useEffect(() => {
    const checkUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { navigate("/auth"); return; }
      setUser(user);

      const { data: profileData } = await supabase
        .from("profiles").select("*").eq("id", user.id).single();
      setProfile(profileData);

      await processInviteToken(user.id);
      setLoading(false);
    };

    checkUser();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) navigate("/auth");
      else setUser(session.user);
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  const processInviteToken = async (currentUserId: string) => {
    const token = localStorage.getItem("babble_invite_token");
    if (!token) return;

    try {
      const { data, error } = await (supabase.rpc as any)("claim_invite_token", { p_token: token });
      if (error) { console.error("Error claiming invite:", error); return; }

      const result = data as { status?: string; error?: string } | null;
      if (result?.error) return;
      if (result?.status === "friend_request_created") {
        console.log("Friend request created via invite token");
      }
    } catch (error) {
      console.error("Error processing invite:", error);
    } finally {
      localStorage.removeItem("babble_invite_token");
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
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
        <div className="flex items-center justify-between">
          <div className="flex flex-col items-start gap-1">
            <img src={babbleBattleLogo} alt="BabbleBattle" className="h-12 w-auto" />
            <p className="text-sm text-muted-foreground">Welcome back, <span className="font-bold text-accent">{profile?.display_name}</span>!</p>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="rounded-full focus:outline-none focus:ring-2 focus:ring-ring ring-2 ring-primary">
                <Avatar className="h-10 w-10">
                  <AvatarImage src={profile?.avatar_url} />
                  <AvatarFallback className="bg-primary text-primary-foreground">
                    {(profile?.display_name || profile?.username || "?").charAt(0).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => navigate("/profile")}>
                <UserIcon className="mr-2 h-4 w-4" />View Profile
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleLogout}>
                <LogOut className="mr-2 h-4 w-4" />Logout
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {showNotifBanner && (
          <div className="flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/10 p-3">
            <Bell className="h-5 w-5 shrink-0 text-primary" />
            <p className="flex-1 text-sm text-foreground">
              {bannerIsRepair
                ? "Notifications need repair — tap to fix!"
                : "Enable notifications to know when it's your turn!"}
            </p>
            <Button size="sm" onClick={() => subscribe()}>
              {bannerIsRepair ? "Repair" : "Enable"}
            </Button>
            <button
              onClick={() => setNotifDismissed(true)}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Later
            </button>
          </div>
        )}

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
                    <Plus className="mr-2 h-4 w-4" />New Game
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
