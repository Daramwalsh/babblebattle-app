import { signOut as mobileSignOut } from "@/mobile/push";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { User } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GamesList, Game, SwipeableGameCard } from "@/components/dashboard/GamesList";
import { GameInvites } from "@/components/dashboard/GameInvites";
import { FriendsList } from "@/components/dashboard/FriendsList";
import { LogOut, Plus, User as UserIcon, Bell, ChevronDown, UserPlus, Check, X, Flag, Shield, Sparkles, Play } from "lucide-react";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useActiveThemes } from "@/hooks/useActiveThemes";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

import babbleBattleLogo from "@/assets/babble-battle-logo.png";
import WhatsNewOverlay, { useWhatsNewOverlay } from "@/components/game/WhatsNewOverlay";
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
  const [profile, setProfile] = useState<import('@/types/game').ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const { isSupported, permission, isSubscribed, status, subscribe } = usePushNotifications(user?.id ?? null);
  const { isAdmin } = useIsAdmin();
  const { themes: activeThemes } = useActiveThemes(user?.id ?? null);
  const [notifDismissed, setNotifDismissed] = useState(false);
  const [finishedGames, setFinishedGames] = useState<Game[]>([]);
  const [unreadByGame, setUnreadByGame] = useState<Record<string, number>>({});
  const [finishedOpen, setFinishedOpen] = useState(false);
  const [confirmDeleteGame, setConfirmDeleteGame] = useState<Game | null>(null);
  const [pendingFriendRequests, setPendingFriendRequests] = useState<Array<{ id: string; user_id: string; friend_id: string; status: string; sender_profile?: { display_name: string | null; username: string; avatar_url: string | null } | null }>>([]);
  const [gameOverDismissedAt, setGameOverDismissedAt] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem("babble_game_over_dismissed") || "{}"); } catch { return {}; }
  });

  // Finished games that ended within the last 24h and haven't been viewed yet
  const gameOverBanners = finishedGames.filter((g) => {
    if (g.status !== "completed" && g.status !== "resigned") return false;
    const endedAt = new Date(g.updated_at).getTime();
    if (Date.now() - endedAt > 24 * 60 * 60 * 1000) return false;
    const dismissed = gameOverDismissedAt[g.id];
    return !dismissed || dismissed < endedAt;
  });

  const handleViewGameOver = (game: Game) => {
    const next = { ...gameOverDismissedAt, [game.id]: Date.now() };
    setGameOverDismissedAt(next);
    localStorage.setItem("babble_game_over_dismissed", JSON.stringify(next));
    navigate(`/game/${game.id}`);
  };

  const handleDeleteFinishedGame = async (game: Game) => {
    try {
      await supabase.from("game_guesses").delete().eq("game_id", game.id);
      await supabase.from("game_words").delete().eq("game_id", game.id);
      await supabase.from("game_participants").delete().eq("game_id", game.id);
      await supabase.from("games").delete().eq("id", game.id);
      setFinishedGames(prev => prev.filter(g => g.id !== game.id));
    } catch (error) {
      console.error("Error deleting game:", error);
    }
  };

  // Show banner only for first-time enable (permission === "default"), never for repair
  const showNotifBanner = isSupported && !isSubscribed && !notifDismissed && !loading && status === "permission_default";

  useEffect(() => {
    const checkUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { navigate("/auth", { replace: true }); return; }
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

  // Fetch pending friend requests for dashboard display
  const fetchPendingFriendRequests = async (uid: string) => {
    const { data } = await supabase
      .from("friendships")
      .select(`
        *,
        sender_profile:profiles!friendships_user_id_fkey(display_name, username, avatar_url)
      `)
      .eq("friend_id", uid)
      .eq("status", "pending");
    setPendingFriendRequests(data || []);
  };

  useEffect(() => {
    if (!user) return;
    fetchPendingFriendRequests(user.id);

    const channel = supabase
      .channel("dashboard-friend-requests")
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships" }, () => {
        fetchPendingFriendRequests(user.id);
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [user?.id]);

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

  const { showWhatsNew, dismissWhatsNew } = useWhatsNewOverlay();

  const handleLogout = async () => {
    await mobileSignOut();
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
      {showWhatsNew && <WhatsNewOverlay onDismiss={dismissWhatsNew} />}
      <div className="container mx-auto p-4 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex flex-col items-start gap-1">
            <img src={babbleBattleLogo} alt="BabbleBattle" className="h-12 w-auto" />
            <p className="text-sm text-muted-foreground">Welcome back, <span className="font-bold text-accent">{profile?.display_name}</span>!</p>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button aria-label="Account menu" className="rounded-full focus:outline-none focus:ring-2 focus:ring-ring ring-2 ring-primary">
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
              {isAdmin && (
                <DropdownMenuItem onClick={() => navigate("/admin")}>
                  <Shield className="mr-2 h-4 w-4" />Admin Panel
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={handleLogout}>
                <LogOut className="mr-2 h-4 w-4" />Logout
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {activeThemes.map((t) => (
          <div
            key={t.id}
            role="button"
            tabIndex={0}
            onClick={() => navigate(`/new-game?theme=${t.id}`)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                navigate(`/new-game?theme=${t.id}`);
              }
            }}
            className={`group relative w-full overflow-hidden rounded-lg border-2 border-primary/50 text-left cursor-pointer transition-colors ${t.banner_image_url ? "min-h-32" : "flex items-center gap-3 bg-gradient-to-r from-primary/20 to-accent/10 p-3 hover:from-primary/30"}`}
          >
            {t.banner_image_url && (
              <>
                <img src={t.banner_image_url} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
                <div className="absolute inset-0 bg-gradient-to-r from-background/85 via-background/50 to-background/10" />
                <div className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-background/75 via-background/45 to-transparent" />
              </>
            )}
            {t.badge_label && t.banner_image_url && (
              <span className="absolute top-2 left-2 z-20 text-[10px] font-bold uppercase tracking-wide text-primary border border-primary/50 rounded-full px-2 py-0.5 bg-background/80">
                {t.badge_label}
              </span>
            )}
            <div className={`z-10 flex min-w-0 flex-col justify-start gap-1 ${t.banner_image_url ? "absolute inset-x-0 bottom-0 px-4 pb-2.5 pt-4" : "relative flex-1"}`}>
              {t.banner_image_url ? (
                <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3">
                  <Sparkles className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                  <p className="min-w-0 text-sm font-bold text-foreground leading-snug break-words">
                    {t.banner_headline || `Play the ${t.title} theme`}
                  </p>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/new-game?theme=${t.id}`);
                    }}
                    aria-label="Play now"
                    className="row-span-2 flex shrink-0 items-center gap-1.5 self-end whitespace-nowrap rounded-full bg-primary text-primary-foreground font-bold text-sm px-4 py-2 shadow-lg shadow-primary/40 hover:bg-primary/90 active:scale-95 transition-all"
                  >
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    Play Now
                  </button>
                  {(t.banner_subtext || t.description) && (
                    <p className="col-start-2 min-w-0 text-xs text-muted-foreground leading-snug break-words">{t.banner_subtext || t.description}</p>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex min-w-0 items-center gap-3">
                    <Sparkles className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                    <p className="min-w-0 flex-1 text-sm font-bold text-foreground leading-snug break-words">
                      {t.banner_headline || `Play the ${t.title} theme`}
                    </p>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/new-game?theme=${t.id}`);
                      }}
                      aria-label="Play now"
                      className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-primary text-primary-foreground font-bold text-sm px-4 py-2 shadow-lg shadow-primary/40 hover:bg-primary/90 active:scale-95 transition-all"
                    >
                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                      Play Now
                    </button>
                  </div>
                  <div className="flex min-w-0 items-center gap-3 pl-8">
                    {(t.banner_subtext || t.description) && (
                      <p className="min-w-0 flex-1 text-xs text-muted-foreground leading-snug break-words">{t.banner_subtext || t.description}</p>
                    )}
                    {t.badge_label && (
                      <span className="text-[10px] font-bold uppercase tracking-wide text-primary border border-primary/50 rounded-full px-2 py-0.5 shrink-0 bg-background/80">
                        {t.badge_label}
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        ))}


        {showNotifBanner && (
          <div className="flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/10 p-3">
            <Bell className="h-5 w-5 shrink-0 text-primary" />
            <p className="flex-1 text-sm text-foreground">
              Enable notifications to know when it's your turn!
            </p>
            <Button size="sm" onClick={() => subscribe()}>
              Enable
            </Button>
            <button
              onClick={() => setNotifDismissed(true)}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Later
            </button>
          </div>
        )}

        {gameOverBanners.map((g) => {
          const players = g.participants.filter(p => p.status === "accepted");
          const names = players.map(p => p.profiles.display_name).join(" v ") || "Game";
          return (
            <button
              key={g.id}
              onClick={() => handleViewGameOver(g)}
              className="w-full flex items-center gap-3 rounded-lg border-2 border-destructive/60 bg-destructive/20 p-3 text-left hover:bg-destructive/30 transition-colors"
            >
              <Flag className="h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
              <p className="flex-1 text-sm font-medium text-foreground">
                <span className="font-bold">Game Over:</span> {names}
              </p>
              <span className="text-sm font-bold text-foreground underline decoration-destructive decoration-2 underline-offset-2">
                View Game
              </span>
            </button>
          );
        })}

        <Tabs defaultValue="games" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="games">My Games</TabsTrigger>
            <TabsTrigger value="friends">Friends</TabsTrigger>
          </TabsList>

          <TabsContent value="games" className="space-y-4">
            {/* Pending Friend Requests on Dashboard */}
            {pendingFriendRequests.length > 0 && (
              <Card className="border-primary/30 bg-primary/5">
                <CardHeader className="pb-2 pt-3 px-4">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <UserPlus className="h-4 w-4 text-primary" />
                    Friend Requests ({pendingFriendRequests.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-4 pb-3 space-y-2">
                  {pendingFriendRequests.map((req) => (
                    <div key={req.id} className="flex items-center justify-between p-2 rounded-lg border border-border bg-card">
                      <div className="flex items-center gap-2 cursor-pointer" onClick={() => navigate(`/profile/${req.user_id}`)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }}>
                        <Avatar className="h-7 w-7 ring-2 ring-primary">
                          <AvatarImage src={req.sender_profile?.avatar_url || undefined} />
                          <AvatarFallback>{req.sender_profile?.username?.[0]?.toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <span className="text-sm font-medium">{req.sender_profile?.username}</span>
                      </div>
                      <div className="flex gap-1.5">
                        <Button size="sm" aria-label="Accept friend request" className="h-7 px-2" onClick={async () => {
                          await supabase.from("friendships").update({ status: "accepted" }).eq("id", req.id);
                          fetchPendingFriendRequests(user!.id);
                          navigate(`/new-game?invite=${req.user_id}`);
                        }}>
                          <Check className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="outline" aria-label="Reject friend request" className="h-7 px-2" onClick={async () => {
                          await supabase.from("friendships").delete().eq("id", req.id);
                          fetchPendingFriendRequests(user!.id);
                        }}>
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Your Games</CardTitle>
                    <CardDescription>Active and pending games</CardDescription>
                  </div>
                  <Button onClick={() => navigate("/new-game")}>
                    <Plus className="mr-2 h-4 w-4" />New Game
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <GameInvites userId={user?.id || ""} />
                <GamesList userId={user?.id || ""} onFinishedGames={setFinishedGames} onUnreadCounts={setUnreadByGame} />
              </CardContent>
            </Card>

            {finishedGames.length > 0 && (
              <div className="space-y-3">
                <div className="px-4 py-3 rounded-t-lg border border-b-0 bg-card">
                  <span className="text-sm font-semibold text-muted-foreground">Finished Games <span className="font-normal text-xs">({finishedGames.length})</span></span>
                </div>
                <div className="space-y-3 -mt-3">
                  {finishedGames.slice(0, 3).map((game) => (
                    <SwipeableGameCard key={game.id} game={game} userId={user?.id || ""} canSwipe={true} unreadCount={unreadByGame[game.id] || 0}
                      onNavigate={() => navigate(`/game/${game.id}`)} onDelete={() => setConfirmDeleteGame(game)} />
                  ))}
                </div>
                {finishedGames.length > 3 && (
                  <Collapsible open={finishedOpen} onOpenChange={setFinishedOpen}>
                    <CollapsibleContent className="space-y-3">
                      {finishedGames.slice(3).map((game) => (
                        <SwipeableGameCard key={game.id} game={game} userId={user?.id || ""} canSwipe={true} unreadCount={unreadByGame[game.id] || 0}
                          onNavigate={() => navigate(`/game/${game.id}`)} onDelete={() => setConfirmDeleteGame(game)} />
                      ))}
                    </CollapsibleContent>
                    <CollapsibleTrigger asChild>
                      <button className="flex items-center justify-center gap-1 w-full py-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
                        <ChevronDown className={`h-4 w-4 transition-transform ${finishedOpen ? 'rotate-180' : ''}`} />
                        {finishedOpen ? 'Show less' : `Show ${finishedGames.length - 3} more`}
                      </button>
                    </CollapsibleTrigger>
                  </Collapsible>
                )}
              </div>
            )}

            <AlertDialog open={!!confirmDeleteGame} onOpenChange={(open) => !open && setConfirmDeleteGame(null)}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete Game?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will permanently delete this game and all its data. This action cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    onClick={() => { if (confirmDeleteGame) handleDeleteFinishedGame(confirmDeleteGame); setConfirmDeleteGame(null); }}>
                    Delete
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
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
