import { useEffect, useState, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { User } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import { ArrowLeft, Camera, Shield, Lock, UserX, Loader2, EyeOff } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { PasswordInput } from "@/components/PasswordInput";
import { useToast } from "@/hooks/use-toast";

import babbleBattleLogo from "@/assets/babble-battle-logo.png";
import ComparisonStats from "@/components/profile/ComparisonStats";

const Profile = () => {
  const navigate = useNavigate();
  const { profileId } = useParams<{ profileId?: string }>();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<import('@/types/game').ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // Editable fields
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [hideFromSearch, setHideFromSearch] = useState(false);

  // Password change
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);

  // Blocked users
  const [blockedUsers, setBlockedUsers] = useState<Array<{ id: string; blocked_user_id: string; profiles?: { display_name: string | null; username: string } | null }>>([]);
  const [blockUsername, setBlockUsername] = useState("");
  const [blockSuggestions, setBlockSuggestions] = useState<Array<{ id: string; username: string; avatar_url: string | null }>>([]);
  const [showBlockSuggestions, setShowBlockSuggestions] = useState(false);

  // Stats
  type StatBlock = {
    gamesPlayed: number;
    wins: number;
    losses: number;
    draws: number;
    totalPoints: number;
    bestScore: number;
    correctGuesses: number;
  };
  const emptyStats: StatBlock = { gamesPlayed: 0, wins: 0, losses: 0, draws: 0, totalPoints: 0, bestScore: 0, correctGuesses: 0 };
  const [myStats, setMyStats] = useState<StatBlock>(emptyStats);
  const [theirStats, setTheirStats] = useState<StatBlock>(emptyStats);
  const [headToHead, setHeadToHead] = useState<{ wins: number; losses: number; draws: number; played: number; mine: StatBlock; theirs: StatBlock } | null>(null);

  // Determine if viewing own profile
  const isOwnProfile = !profileId || (user && profileId === user.id);

  useEffect(() => {
    const init = async () => {
      const { data: { user: currentUser } } = await supabase.auth.getUser();
      if (!currentUser) { navigate("/auth"); return; }
      setUser(currentUser);

      const targetId = profileId || currentUser.id;
      const viewingOther = targetId !== currentUser.id;

      const { data: profileData } = await supabase
        .from("profiles").select("*").eq("id", targetId).single();

      if (profileData) {
        setProfile(profileData);
        setUsername(profileData.username || "");
        setDisplayName(profileData.display_name || "");
        setHideFromSearch(!!(profileData as any).hide_from_search);
      }

      // Fetch stats for the target user (and current user if comparing)
      const userIds = viewingOther ? [currentUser.id, targetId] : [targetId];
      const { data: statsRows } = await supabase
        .from("player_stats")
        .select("user_id, games_played, wins, losses, draws, total_points, best_score, correct_guesses")
        .in("user_id", userIds);

      const toBlock = (row: any): StatBlock => ({
        gamesPlayed: row?.games_played ?? 0,
        wins: row?.wins ?? 0,
        losses: row?.losses ?? 0,
        draws: row?.draws ?? 0,
        totalPoints: row?.total_points ?? 0,
        bestScore: row?.best_score ?? 0,
        correctGuesses: row?.correct_guesses ?? 0,
      });

      const targetRow = statsRows?.find(r => r.user_id === targetId);
      setTheirStats(toBlock(targetRow));
      if (viewingOther) {
        const myRow = statsRows?.find(r => r.user_id === currentUser.id);
        setMyStats(toBlock(myRow));

        // Head-to-head: finished games where both users participated
        const [{ data: myGames }, { data: theirGames }] = await Promise.all([
          supabase
            .from("game_participants")
            .select("game_id, score, games:game_id(status)")
            .eq("user_id", currentUser.id)
            .eq("status", "accepted"),
          supabase
            .from("game_participants")
            .select("game_id, score")
            .eq("user_id", targetId)
            .eq("status", "accepted"),
        ]);

        const theirByGame = new Map<string, number>();
        (theirGames || []).forEach((r: any) => theirByGame.set(r.game_id, r.score));

        const sharedIds = (myGames || [])
          .filter((row: any) => {
            const g = row.games;
            return g && (g.status === "completed" || g.status === "resigned") && theirByGame.has(row.game_id);
          })
          .map((row: any) => row.game_id as string);

        // Keep only games played between just these two players
        let soloIds = new Set<string>();
        const wordsBy: Record<string, number> = { [currentUser.id]: 0, [targetId]: 0 };
        if (sharedIds.length > 0) {
          const [{ data: allParts }, { data: solvedWords }] = await Promise.all([
            supabase.from("game_participants").select("game_id").in("game_id", sharedIds).eq("status", "accepted"),
            supabase
              .from("game_words")
              .select("game_id, solved_by_user_id")
              .in("game_id", sharedIds)
              .in("solved_by_user_id", [currentUser.id, targetId]),
          ]);
          const counts = new Map<string, number>();
          (allParts || []).forEach((p: any) => counts.set(p.game_id, (counts.get(p.game_id) ?? 0) + 1));
          soloIds = new Set(sharedIds.filter((id) => counts.get(id) === 2));
          (solvedWords || []).forEach((w: any) => {
            if (soloIds.has(w.game_id) && w.solved_by_user_id) wordsBy[w.solved_by_user_id] += 1;
          });
        }

        let h2hWins = 0, h2hLosses = 0, h2hDraws = 0, h2hPlayed = 0;
        const mine: StatBlock = { ...emptyStats };
        const theirs: StatBlock = { ...emptyStats };
        (myGames || []).forEach((row: any) => {
          if (!soloIds.has(row.game_id)) return;
          h2hPlayed += 1;
          const theirScore = theirByGame.get(row.game_id)!;
          const myScore = row.score ?? 0;
          if (myScore > theirScore) h2hWins += 1;
          else if (myScore < theirScore) h2hLosses += 1;
          else h2hDraws += 1;
          mine.totalPoints += myScore;
          theirs.totalPoints += theirScore;
          mine.bestScore = Math.max(mine.bestScore, myScore);
          theirs.bestScore = Math.max(theirs.bestScore, theirScore);
        });
        mine.gamesPlayed = theirs.gamesPlayed = h2hPlayed;
        mine.wins = h2hWins; mine.losses = h2hLosses; mine.draws = h2hDraws;
        theirs.wins = h2hLosses; theirs.losses = h2hWins; theirs.draws = h2hDraws;
        mine.correctGuesses = wordsBy[currentUser.id];
        theirs.correctGuesses = wordsBy[targetId];

        setHeadToHead({ wins: h2hWins, losses: h2hLosses, draws: h2hDraws, played: h2hPlayed, mine, theirs });
      }

      // Fetch blocked users only for own profile
      if (!profileId || profileId === currentUser.id) {
        await fetchBlockedUsers(currentUser.id);
      }
      setLoading(false);
    };
    init();
  }, [navigate, profileId]);

  // Autocomplete suggestions for the block-user search (same source as friend search)
  useEffect(() => {
    const q = blockUsername.trim();
    if (q.length < 2) { setBlockSuggestions([]); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      const { data, error } = await (supabase.rpc as any)("search_users_by_username", { p_query: q });
      if (!cancelled && !error) setBlockSuggestions((data as any[]) || []);
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [blockUsername]);

  const fetchBlockedUsers = async (uid: string) => {
    const { data } = await supabase
      .from("blocked_users")
      .select("id, blocked_user_id, profiles!blocked_users_blocked_user_id_fkey(display_name, username)")
      .eq("user_id", uid) as any;
    setBlockedUsers(data || []);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    setUploadingAvatar(true);
    try {
      const ext = file.name.split(".").pop();
      const filePath = `${user.id}/avatar.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(filePath, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage.from("avatars").getPublicUrl(filePath);

      const { error: updateError } = await supabase
        .from("profiles")
        .update({ avatar_url: publicUrl })
        .eq("id", user.id);

      if (updateError) throw updateError;

      setProfile((p: any) => ({ ...p, avatar_url: publicUrl }));
    } catch (err: any) {
      toast({ title: "Upload failed", description: err.message || "Failed to upload avatar", variant: "destructive" });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleToggleHideFromSearch = async (checked: boolean) => {
    if (!user) return;
    setHideFromSearch(checked);
    const { error } = await supabase
      .from("profiles")
      .update({ hide_from_search: checked } as any)
      .eq("id", user.id);
    if (error) {
      setHideFromSearch(!checked);
      toast({ title: "Update failed", description: error.message, variant: "destructive" });
    }
  };

  const handleUpdateProfile = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ username: username.trim() })
        .eq("id", user.id);

      if (error) throw error;
      toast({ title: "Profile updated" });
    } catch (err: any) {
      toast({ title: "Update failed", description: err.message || "Failed to update profile", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async () => {
    if (!currentPassword) { toast({ title: "Current password required", variant: "destructive" }); return; }
    if (newPassword.length < 6) { toast({ title: "Password too short", description: "Must be at least 6 characters.", variant: "destructive" }); return; }
    if (newPassword !== confirmPassword) { toast({ title: "Passwords don't match", variant: "destructive" }); return; }
    if (!user?.email) { return; }

    setChangingPassword(true);
    try {
      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      });
      if (verifyError) {
        toast({ title: "Current password incorrect", variant: "destructive" });
        return;
      }

      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      toast({ title: "Password updated", description: "Your password has been changed." });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err: any) {
      toast({ title: "Failed to change password", description: err.message || "An error occurred", variant: "destructive" });
    } finally {
      setChangingPassword(false);
    }
  };

  const handleBlockUser = async (usernameOverride?: string) => {
    const target = (usernameOverride ?? blockUsername).trim();
    if (!target || !user) return;
    try {
      const { data: foundUserId, error: lookupError } = await (supabase.rpc as any)(
        "lookup_user_by_username",
        { p_username: target }
      );
      if (lookupError || !foundUserId) { toast({ title: "User not found", variant: "destructive" }); return; }
      if (foundUserId === user.id) { toast({ title: "Can't block yourself", variant: "destructive" }); return; }

      const { error } = await supabase.from("blocked_users").insert({
        user_id: user.id,
        blocked_user_id: foundUserId,
      });

      if (error) {
        if (error.code === "23505") console.error("User already blocked");
        else throw error;
      } else {
        setBlockUsername("");
        fetchBlockedUsers(user.id);
      }
    } catch (err: any) {
      console.error(err.message || "Failed to block user");
    }
  };

  const handleUnblock = async (blockId: string) => {
    const { error } = await supabase.from("blocked_users").delete().eq("id", blockId);
    if (error) console.error("Failed to unblock");
    else {
      if (user) fetchBlockedUsers(user.id);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-primary/5 to-accent/5">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  const initials = (profile?.display_name || profile?.username || "?")
    .split(" ").map((w: string) => w[0]).join("").toUpperCase().slice(0, 2);

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-primary/5 to-accent/5">
      <div className="container mx-auto p-4 space-y-6 max-w-2xl">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" aria-label="Go back" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <img src={babbleBattleLogo} alt="BabbleBattle" className="h-10 w-auto" />
          <h1 className="text-xl font-bold">{isOwnProfile ? "Profile" : "Player Profile"}</h1>
        </div>

        {/* Avatar & Display */}
        <Card>
          <CardContent className="pt-6 flex flex-col items-center gap-4">
            <div className="relative">
              <Avatar className="h-24 w-24">
                <AvatarImage src={profile?.avatar_url} />
                <AvatarFallback className="text-2xl bg-primary text-primary-foreground">{initials}</AvatarFallback>
              </Avatar>
              {isOwnProfile && (
                <button
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Change profile photo"
                  disabled={uploadingAvatar}
                  className="absolute bottom-0 right-0 p-1.5 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 transition"
                >
                  {uploadingAvatar ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                </button>
              )}
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
            </div>
            <div className="text-center">
              <p className="text-lg font-semibold">@{profile?.username}</p>
              {!isOwnProfile && profile?.display_name && (
                <p className="text-sm text-muted-foreground">{profile.display_name}</p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Stats */}
        {isOwnProfile ? (
          <Card>
            <CardHeader><CardTitle className="text-base">Stats</CardTitle></CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-4 text-center">
                <div>
                  <p className="text-2xl font-bold text-primary">{theirStats.gamesPlayed}</p>
                  <p className="text-xs text-muted-foreground">Games Played</p>
                </div>
                <div>
                  <p className="text-2xl font-bold text-primary">{theirStats.wins}</p>
                  <p className="text-xs text-muted-foreground">Games Won</p>
                </div>
                <div>
                  <p className="text-2xl font-bold text-primary">
                    {(() => {
                      const d = theirStats.wins + theirStats.losses + theirStats.draws;
                      return d > 0 ? Math.round((theirStats.wins / d) * 100) : 0;
                    })()}%
                  </p>
                  <p className="text-xs text-muted-foreground">Win Rate</p>
                </div>
                <div>
                  <p className="text-2xl font-bold text-primary">{theirStats.bestScore}</p>
                  <p className="text-xs text-muted-foreground">Best Score</p>
                </div>
                <div>
                  <p className="text-2xl font-bold text-primary">
                    {theirStats.gamesPlayed > 0 ? Math.round(theirStats.correctGuesses / theirStats.gamesPlayed) : 0}
                  </p>
                  <p className="text-xs text-muted-foreground">Avg Words / Game</p>
                </div>
                <div>
                  <p className="text-2xl font-bold text-primary">
                    {theirStats.gamesPlayed > 0 ? Math.round(theirStats.totalPoints / theirStats.gamesPlayed) : 0}
                  </p>
                  <p className="text-xs text-muted-foreground">Avg Score</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ) : (
          <ComparisonStats
            myStats={myStats}
            theirStats={theirStats}
            theirName={profile?.display_name || profile?.username || "Opponent"}
            headToHead={headToHead}
          />
        )}

        {/* Own-profile-only sections */}
        {isOwnProfile && (
          <>
            {/* Edit Profile */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Edit Profile</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <label className="text-sm text-muted-foreground">Username</label>
                  <Input aria-label="Username" value={username} onChange={(e) => setUsername(e.target.value)} />
                </div>
                <Button onClick={handleUpdateProfile} disabled={saving} className="w-full">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Save Changes
                </Button>
              </CardContent>
            </Card>

            {/* Privacy */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2"><EyeOff className="h-4 w-4" />Privacy</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium">Hide me from search</p>
                    <p className="text-xs text-muted-foreground">Others won't see you in username suggestions. They can still add you by typing your exact username.</p>
                  </div>
                  <Switch checked={hideFromSearch} onCheckedChange={handleToggleHideFromSearch} aria-label="Hide me from search" />
                </div>
              </CardContent>
            </Card>

            {/* Change Password */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2"><Lock className="h-4 w-4" />Change Password</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <PasswordInput aria-label="Current password" label="current password" placeholder="Current password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
                <PasswordInput aria-label="New password" label="new password" placeholder="New password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                <PasswordInput aria-label="Confirm password" label="confirm password" placeholder="Confirm password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
                <Button onClick={handleChangePassword} disabled={changingPassword} variant="secondary" className="w-full">
                  {changingPassword ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Update Password
                </Button>
              </CardContent>
            </Card>

            {/* Blocked Users */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2"><Shield className="h-4 w-4" />Blocked Users</CardTitle>
                <CardDescription>Block users to prevent them from interacting with you</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="relative">
                  <div className="flex gap-2">
                    <Input
                      placeholder="Username to block..."
                      aria-label="Username to block"
                      aria-autocomplete="list"
                      value={blockUsername}
                      onChange={(e) => { setBlockUsername(e.target.value); setShowBlockSuggestions(true); }}
                      onFocus={() => setShowBlockSuggestions(true)}
                      onBlur={() => setTimeout(() => setShowBlockSuggestions(false), 150)}
                      onKeyDown={(e) => { if (e.key === "Enter") { setShowBlockSuggestions(false); handleBlockUser(); } else if (e.key === "Escape") setShowBlockSuggestions(false); }}
                      autoComplete="off"
                      role="combobox"
                      aria-expanded={showBlockSuggestions && blockSuggestions.length > 0}
                    />
                    <Button variant="destructive" aria-label="Block user" onClick={() => handleBlockUser()}>
                      <UserX className="h-4 w-4" />
                    </Button>
                  </div>
                  {showBlockSuggestions && blockSuggestions.length > 0 && (
                    <ul role="listbox" className="absolute left-0 right-16 top-full mt-1 z-50 rounded-lg border border-border bg-popover shadow-lg overflow-hidden">
                      {blockSuggestions.map((s) => (
                        <li key={s.id}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={false}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-muted focus:bg-muted focus:outline-none"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => { setBlockUsername(s.username); setShowBlockSuggestions(false); handleBlockUser(s.username); }}
                          >
                            <Avatar className="h-7 w-7 ring-2 ring-primary">
                              <AvatarImage src={s.avatar_url || undefined} />
                              <AvatarFallback>{s.username?.[0]?.toUpperCase()}</AvatarFallback>
                            </Avatar>
                            <span className="font-medium flex-1 truncate">{s.username}</span>
                            <UserX className="h-4 w-4 text-muted-foreground" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {blockedUsers.length > 0 ? (
                  <div className="space-y-2">
                    {blockedUsers.map((b: any) => (
                      <div key={b.id} className="flex items-center justify-between p-3 border rounded-lg">
                        <span className="text-sm">{b.profiles?.display_name || b.profiles?.username || "Unknown"}</span>
                        <Button size="sm" variant="outline" onClick={() => handleUnblock(b.id)}>Unblock</Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-2">No blocked users</p>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
};

export default Profile;
