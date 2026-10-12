import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Loader2, Users, Sparkles, BookOpen, User, Swords, UserPlus, Share2, Check, Skull } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import babbleBattleLogo from "@/assets/babble-battle-logo.png";
import { useActiveThemes } from "@/hooks/useActiveThemes";

interface Friend {
  id: string;
  friend_id: string;
  friend_profile: {
    display_name: string;
    username: string;
  };
}

const NewGame = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const inviteFriendId = searchParams.get("invite");

  const [friends, setFriends] = useState<Friend[]>([]);
  const [selectedFriends, setSelectedFriends] = useState<string[]>([]);
  const [playerCount, setPlayerCount] = useState<number>(2);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [userId, setUserId] = useState<string>("");
  const [dictionary, setDictionary] = useState<string>("international");
  const [evilMode, setEvilMode] = useState(false);
  const { themes: activeThemes } = useActiveThemes();
  const [themeId, setThemeId] = useState<string>(searchParams.get("theme") || "");
  const [myUsedThemes, setMyUsedThemes] = useState<string[]>([]);
  const [usedFriendIds, setUsedFriendIds] = useState<string[]>([]);
  const [gameMode, setGameMode] = useState<"solo" | "multiplayer">(inviteFriendId ? "multiplayer" : "multiplayer");
  const [inviteUsername, setInviteUsername] = useState("");
  const [sharingInvite, setSharingInvite] = useState(false);

  const handleSendFriendRequest = async () => {
    if (!inviteUsername.trim()) return;
    try {
      const { data: foundUserId, error: lookupError } = await (supabase.rpc as any)(
        "lookup_user_by_username",
        { p_username: inviteUsername.trim() }
      );
      if (lookupError || !foundUserId) {
        toast({ title: "User not found", description: "No user with that username exists.", variant: "destructive" });
        return;
      }
      if (foundUserId === userId) {
        toast({ title: "That's you!", description: "You can't add yourself as a friend.", variant: "destructive" });
        return;
      }
      const { error } = await supabase.from("friendships").insert({
        user_id: userId,
        friend_id: foundUserId,
        status: "pending",
      });
      if (error) {
        if (error.code === "23505") {
          toast({ title: "Already sent", description: "A friend request already exists." });
        } else {
          throw error;
        }
      } else {
        toast({ title: "Request sent!", description: `Friend request sent to ${inviteUsername}.` });
        setInviteUsername("");
      }
    } catch (error: any) {
      console.error("Friend request error:", error);
      toast({ title: "Error", description: "Failed to send friend request.", variant: "destructive" });
    }
  };

  const handleShareInviteLink = async () => {
    setSharingInvite(true);
    try {
      const token = crypto.randomUUID();
      const { data, error } = await supabase
        .from("invite_links")
        .insert({ user_id: userId, token })
        .select("token")
        .single();
      if (error) throw error;
      const inviteUrl = `${window.location.origin}/?invite=${data.token}`;
      if (navigator.share) {
        await navigator.share({
          title: "Join me on BabbleBattle!",
          text: `I want to play BabbleBattle with you! Click the link to join and become friends.\n\n${inviteUrl}`,
        });
      } else {
        await navigator.clipboard.writeText(inviteUrl);
        toast({ title: "Link copied!", description: "Invite link copied to clipboard." });
      }
    } catch (error: any) {
      if (error.name !== "AbortError") {
        console.error("Share error:", error);
      }
    } finally {
      setSharingInvite(false);
    }
  };

  useEffect(() => {
    const fetchFriends = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        navigate("/auth");
        return;
      }
      setUserId(user.id);

      const { data, error } = await supabase
        .from("friendships")
        .select("*, friend_profile:profiles!friendships_friend_id_fkey(display_name, username)")
        .or(`user_id.eq.${user.id},friend_id.eq.${user.id}`)
        .eq("status", "accepted");

      if (error) {
        console.error("Error fetching friends:", error);
      } else {
        // Normalize friends: resolve the actual friend's profile and id
        const normalized = await Promise.all(
          (data || []).map(async (f: any) => {
            const isCurrentUserOwner = f.user_id === user.id;
            const actualFriendId = isCurrentUserOwner ? f.friend_id : f.user_id;

            if (isCurrentUserOwner && f.friend_profile) {
              return { ...f, friend_id: actualFriendId };
            }

            // If current user is friend_id, we need to fetch the other user's profile
            const { data: profile } = await supabase
              .from("profiles")
              .select("display_name, username")
              .eq("id", actualFriendId)
              .single();

            return {
              ...f,
              friend_id: actualFriendId,
              friend_profile: profile || { display_name: "Unknown", username: "unknown" },
            };
          })
        );
        setFriends(normalized);

        // Pre-select friend from query param
        if (inviteFriendId) {
          const found = normalized.some((f) => f.friend_id === inviteFriendId);
          if (found) {
            setSelectedFriends([inviteFriendId]);
          }
        }
      }
      setLoading(false);
    };

    fetchFriends();
  }, [navigate, inviteFriendId]);

  // Themes can be played once per player (finished or ongoing game).
  useEffect(() => {
    if (!userId || activeThemes.length === 0) return;
    Promise.all(activeThemes.map(async (t) => {
      const { data } = await (supabase.rpc as any)("theme_players_used", { p_theme_id: t.id, p_user_ids: [userId] });
      return (data as string[] | null)?.length ? t.id : null;
    })).then((ids) => {
      const used = ids.filter((x): x is string => !!x);
      setMyUsedThemes(used);
      setThemeId((cur) => (used.includes(cur) ? "" : cur));
    });
  }, [userId, activeThemes]);

  useEffect(() => {
    if (!themeId || friends.length === 0) { setUsedFriendIds([]); return; }
    (supabase.rpc as any)("theme_players_used", {
      p_theme_id: themeId, p_user_ids: friends.map((f) => f.friend_id),
    }).then(({ data }: { data: string[] | null }) => {
      const used = data || [];
      setUsedFriendIds(used);
      setSelectedFriends((cur) => cur.filter((id) => !used.includes(id)));
    });
  }, [themeId, friends]);

  const handleCreateGame = async () => {
    const isMultiplayer = gameMode === "multiplayer" && selectedFriends.length > 0;
    setCreating(true);
    try {
      // Create game
      const { data: gameData, error: gameError } = await supabase
        .from("games")
        .insert({
          status: isMultiplayer ? "waiting" : "active",
          board_seed: crypto.randomUUID(),
          current_turn_user_id: isMultiplayer ? null : userId,
          created_by: userId,
          dictionary,
          max_players: isMultiplayer ? selectedFriends.length + 1 : 1,
          evil_mode: evilMode,
          theme_id: themeId || null,
        } as any)
        .select()
        .single();

      if (gameError) throw gameError;

      // Add current user as participant (accepted)
      const participants: { game_id: string; user_id: string; status: string }[] = [
        { game_id: gameData.id, user_id: userId, status: "accepted" },
      ];

      // Add selected friends as pending participants
      if (isMultiplayer) {
        selectedFriends.forEach((friendId) => {
          participants.push({ game_id: gameData.id, user_id: friendId, status: "pending" });
        });
      }

      const { error: participantsError } = await supabase
        .from("game_participants")
        .insert(participants);

      if (participantsError) throw participantsError;

      if (isMultiplayer) {
        toast({
          title: "Game created!",
          description: selectedFriends.length > 1
            ? "Invites sent — the game starts once everyone accepts."
            : "Invite sent — waiting for your opponent to accept.",
        });
        navigate("/dashboard");
      } else {
        navigate(`/game/${gameData.id}`);
      }
    } catch (error) {
      console.error("Error creating game:", error);
    } finally {
      setCreating(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // If coming from friends list invite, skip the friend picker
  const showFriendPicker = !inviteFriendId;
  const selectedFriendProfile = selectedFriends.length === 1
    ? friends.find((f) => f.friend_id === selectedFriends[0])?.friend_profile
    : null;

  const friendsNeeded = playerCount - 1;
  const toggleFriend = (friendId: string) => {
    setSelectedFriends((prev) => {
      if (prev.includes(friendId)) return prev.filter((id) => id !== friendId);
      if (prev.length >= friendsNeeded) return [...prev.slice(1), friendId];
      return [...prev, friendId];
    });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-primary/5 to-accent/5">
      <div className="container mx-auto p-4 space-y-6">
        <div className="flex items-center gap-3 mb-6">
          <img src={babbleBattleLogo} alt="BabbleBattle" className="h-12 w-auto" />
          <div className="ml-auto">
            <Button
              variant="ghost"
              onClick={() => navigate("/dashboard")}
            >
              ← Back
            </Button>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-6 w-6 text-primary" />
              Start New Game
            </CardTitle>
            <CardDescription>
              {inviteFriendId && selectedFriendProfile
                ? `Challenge ${selectedFriendProfile.display_name || selectedFriendProfile.username} to a game`
                : "Choose your game mode and start playing"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Game Mode Selector */}
            {showFriendPicker && (
              <div>
                <div className="flex items-center gap-2 mb-4">
                  <Swords className="h-5 w-5 text-muted-foreground" />
                  <h3 className="font-semibold">Game Mode</h3>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setGameMode("multiplayer")}
                    aria-pressed={gameMode === "multiplayer"}
                    className={`flex flex-col items-center gap-2 p-4 rounded-lg border-2 transition-colors ${
                      gameMode === "multiplayer"
                        ? "border-primary bg-primary/10"
                        : "border-border bg-muted hover:border-muted-foreground/50"
                    }`}
                  >
                    <Users className={`h-8 w-8 ${gameMode === "multiplayer" ? "text-primary" : "text-muted-foreground"}`} />
                    <span className={`font-semibold ${gameMode === "multiplayer" ? "text-primary" : "text-foreground"}`}>Multiplayer</span>
                    <span className="text-xs text-muted-foreground text-center">Challenge a friend</span>
                  </button>
                  <button
                    onClick={() => { setGameMode("solo"); setSelectedFriends([]); }}
                    aria-pressed={gameMode === "solo"}
                    className={`flex flex-col items-center gap-2 p-4 rounded-lg border-2 transition-colors ${
                      gameMode === "solo"
                        ? "border-primary bg-primary/10"
                        : "border-border bg-muted hover:border-muted-foreground/50"
                    }`}
                  >
                    <User className={`h-8 w-8 ${gameMode === "solo" ? "text-primary" : "text-muted-foreground"}`} />
                    <span className={`font-semibold ${gameMode === "solo" ? "text-primary" : "text-foreground"}`}>Solo</span>
                    <span className="text-xs text-muted-foreground text-center">Play at your own pace</span>
                  </button>
                </div>
              </div>
            )}

            {activeThemes.length > 0 && (
              <div>
                <div className="flex items-center gap-2 mb-4">
                  <Sparkles className="h-5 w-5 text-muted-foreground" />
                  <h3 className="font-semibold">Theme</h3>
                </div>
                <div className="space-y-3">
                  <button
                    onClick={() => setThemeId("")}
                    aria-pressed={!themeId}
                    className={`w-full text-left p-3 rounded-lg border-2 transition-colors ${
                      themeId === "" ? "border-primary bg-primary/10" : "border-border bg-muted"
                    }`}
                  >
                    <p className="font-medium">No theme</p>
                    <p className="text-sm text-muted-foreground">Standard words from the dictionary</p>
                  </button>
                  {activeThemes.map((t) => (
                    <button
                      key={t.id}
                      disabled={myUsedThemes.includes(t.id)}
                      onClick={() => setThemeId(t.id)}
                      aria-pressed={themeId === t.id}
                      className={`w-full text-left p-3 rounded-lg border-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                        themeId === t.id ? "border-primary bg-primary/10" : "border-border bg-muted"
                      }`}
                    >
                      <p className="font-medium">{t.title}</p>
                      <p className="text-sm text-muted-foreground">
                        {myUsedThemes.includes(t.id)
                          ? "You've already played this theme"
                          : t.description || `Every word fits the ${t.title} theme`}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center gap-2 mb-4">
                <BookOpen className="h-5 w-5 text-muted-foreground" />
                <h3 className="font-semibold">Dictionary</h3>
              </div>

              <RadioGroup value={dictionary} onValueChange={setDictionary} className="space-y-3">
                <div className="flex items-center space-x-3 p-3 rounded-lg border bg-muted hover:bg-accent/5 transition-colors">
                  <RadioGroupItem value="international" id="dict-international" />
                  <Label htmlFor="dict-international" className="flex-1 cursor-pointer">
                    <p className="font-medium">International English</p>
                    <p className="text-sm text-muted-foreground">~267k words — broader vocabulary</p>
                  </Label>
                </div>
                <div className="flex items-center space-x-3 p-3 rounded-lg border bg-muted hover:bg-accent/5 transition-colors">
                  <RadioGroupItem value="us" id="dict-us" />
                  <Label htmlFor="dict-us" className="flex-1 cursor-pointer">
                    <p className="font-medium">US English</p>
                    <p className="text-sm text-muted-foreground">~178k words — American English only</p>
                  </Label>
                </div>
              </RadioGroup>
            </div>

            {/* Number of players */}
            {gameMode === "multiplayer" && showFriendPicker && (
              <div>
                <div className="flex items-center gap-2 mb-4">
                  <Users className="h-5 w-5 text-muted-foreground" />
                  <h3 className="font-semibold">Players</h3>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {[2, 3, 4].map((count) => (
                    <button
                      key={count}
                      onClick={() => {
                        setPlayerCount(count);
                        setSelectedFriends((prev) => prev.slice(0, count - 1));
                      }}
                      aria-pressed={playerCount === count}
                      aria-label={`${count} players`}
                      className={`p-3 rounded-lg border-2 transition-colors font-semibold ${
                        playerCount === count
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-muted text-foreground hover:border-muted-foreground/50"
                      }`}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Evil mode */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <Skull className="h-5 w-5 text-muted-foreground" />
                <h3 className="font-semibold">Evil Mode</h3>
              </div>
              <div
                className={`flex items-center gap-3 p-3 rounded-lg border-2 transition-colors ${
                  evilMode ? "border-primary bg-primary/10" : "border-border bg-muted"
                }`}
              >
                <Label htmlFor="evil-mode" className="flex-1 cursor-pointer">
                  <p className="font-medium">Wrong letters cost you points</p>
                  <p className="text-sm text-muted-foreground">
                    Every grey letter subtracts its value.
                  </p>
                </Label>
                <Switch id="evil-mode" checked={evilMode} onCheckedChange={setEvilMode} />
              </div>
            </div>

            {/* Friend Picker - only for multiplayer mode */}
            {gameMode === "multiplayer" && showFriendPicker && friends.length > 0 && (
              <div>
                <div className="flex items-center gap-2 mb-4">
                  <Users className="h-5 w-5 text-muted-foreground" />
                  <h3 className="font-semibold">
                    {friendsNeeded > 1 ? `Choose ${friendsNeeded} Opponents` : "Choose Opponent"}
                  </h3>
                  <span className="ml-auto text-xs text-muted-foreground">
                    {selectedFriends.length}/{friendsNeeded} selected
                  </span>
                </div>
                <div className="space-y-3">
                  {friends.map((friend) => {
                    const checked = selectedFriends.includes(friend.friend_id);
                    const themeUsed = usedFriendIds.includes(friend.friend_id);
                    return (
                      <button
                        key={friend.id}
                        disabled={themeUsed}
                        onClick={() => toggleFriend(friend.friend_id)}
                        className={`w-full flex items-center gap-3 p-3 rounded-lg border text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                          checked ? "border-primary bg-primary/10" : "bg-muted hover:bg-accent/5"
                        }`}
                      >
                        <span
                          className={`h-5 w-5 rounded-md border-2 flex items-center justify-center flex-shrink-0 ${
                            checked ? "border-primary bg-primary" : "border-muted-foreground/50"
                          }`}
                        >
                          {checked && <Check className="h-3.5 w-3.5 text-primary-foreground" />}
                        </span>
                        <span className="flex-1 min-w-0">
                          <p className="font-medium truncate">{friend.friend_profile.display_name}</p>
                          <p className="text-sm text-muted-foreground truncate">
                            {themeUsed ? "Already played this theme" : `@${friend.friend_profile.username}`}
                          </p>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {gameMode === "multiplayer" && showFriendPicker && friends.length === 0 && (
              <p className="text-muted-foreground text-center py-4">
                No friends yet. Add friends below to invite them to games!
              </p>
            )}

            <Button
              onClick={handleCreateGame}
              disabled={creating || (gameMode === "multiplayer" && showFriendPicker && selectedFriends.length !== friendsNeeded)}
              className="w-full"
              size="lg"
            >
              {creating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {gameMode === "multiplayer" ? "Sending..." : "Starting..."}
                </>
              ) : gameMode === "multiplayer" ? (
                "Send Invite"
              ) : (
                "Start Game"
              )}
            </Button>

            {/* Invite Friends Box - only for multiplayer */}
            {gameMode === "multiplayer" && showFriendPicker && (
              <div>
                <div className="flex items-center gap-2 mb-4">
                  <UserPlus className="h-5 w-5 text-muted-foreground" />
                  <h3 className="font-semibold">Invite Friends</h3>
                </div>
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <Input
                      placeholder="Look up by username..."
                      value={inviteUsername}
                      onChange={(e) => setInviteUsername(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleSendFriendRequest()}
                    />
                    <Button onClick={handleSendFriendRequest} disabled={!inviteUsername.trim()}>
                      <UserPlus className="h-4 w-4" />
                    </Button>
                  </div>
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={handleShareInviteLink}
                    disabled={sharingInvite}
                  >
                    <Share2 className="h-4 w-4 mr-2" />
                    {sharingInvite ? "Sharing..." : "Share Invite Link"}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default NewGame;
