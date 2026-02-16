import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { User } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import { ArrowLeft, Camera, Shield, Lock, UserX, Loader2 } from "lucide-react";
import { toast } from "sonner";
import babbleBattleLogo from "@/assets/babble-battle-logo.png";

const Profile = () => {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // Editable fields
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");

  // Password change
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);

  // Blocked users
  const [blockedUsers, setBlockedUsers] = useState<any[]>([]);
  const [blockUsername, setBlockUsername] = useState("");

  // Stats
  const [stats, setStats] = useState({ gamesPlayed: 0, gamesWon: 0, totalScore: 0 });

  useEffect(() => {
    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { navigate("/auth"); return; }
      setUser(user);

      const { data: profileData } = await supabase
        .from("profiles").select("*").eq("id", user.id).single();
      
      if (profileData) {
        setProfile(profileData);
        setUsername(profileData.username || "");
        setDisplayName(profileData.display_name || "");
      }

      // Fetch stats
      const { data: participants } = await supabase
        .from("game_participants")
        .select("score, game_id, games(status)")
        .eq("user_id", user.id);

      if (participants) {
        const completed = participants.filter((p: any) => p.games?.status === "completed");
        const totalScore = participants.reduce((sum: number, p: any) => sum + (p.score || 0), 0);
        // "Won" = highest score in completed games (simplified: score > 0 in completed)
        const gamesWon = completed.filter((p: any) => p.score > 0).length;
        setStats({ gamesPlayed: participants.length, gamesWon, totalScore });
      }

      // Fetch blocked users
      await fetchBlockedUsers(user.id);
      setLoading(false);
    };
    init();
  }, [navigate]);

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
      toast.success("Avatar updated!");
    } catch (err: any) {
      toast.error(err.message || "Failed to upload avatar");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleUpdateProfile = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ username: username.trim(), display_name: displayName.trim() })
        .eq("id", user.id);

      if (error) throw error;
      toast.success("Profile updated!");
    } catch (err: any) {
      toast.error(err.message || "Failed to update profile");
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async () => {
    if (newPassword.length < 6) { toast.error("Password must be at least 6 characters"); return; }
    if (newPassword !== confirmPassword) { toast.error("Passwords don't match"); return; }

    setChangingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      toast.success("Password changed!");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err: any) {
      toast.error(err.message || "Failed to change password");
    } finally {
      setChangingPassword(false);
    }
  };

  const handleBlockUser = async () => {
    if (!blockUsername.trim() || !user) return;
    try {
      const { data: foundUserId, error: lookupError } = await (supabase.rpc as any)(
        "lookup_user_by_username",
        { p_username: blockUsername.trim() }
      );
      if (lookupError || !foundUserId) { toast.error("User not found"); return; }
      if (foundUserId === user.id) { toast.error("You cannot block yourself"); return; }

      const { error } = await supabase.from("blocked_users").insert({
        user_id: user.id,
        blocked_user_id: foundUserId,
      });

      if (error) {
        if (error.code === "23505") toast.error("User already blocked");
        else throw error;
      } else {
        toast.success("User blocked");
        setBlockUsername("");
        fetchBlockedUsers(user.id);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to block user");
    }
  };

  const handleUnblock = async (blockId: string) => {
    const { error } = await supabase.from("blocked_users").delete().eq("id", blockId);
    if (error) toast.error("Failed to unblock");
    else {
      toast.success("User unblocked");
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
          <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <img src={babbleBattleLogo} alt="BabbleBattle" className="h-10 w-auto" />
          <h1 className="text-xl font-bold">Profile</h1>
        </div>

        {/* Avatar & Display */}
        <Card>
          <CardContent className="pt-6 flex flex-col items-center gap-4">
            <div className="relative">
              <Avatar className="h-24 w-24">
                <AvatarImage src={profile?.avatar_url} />
                <AvatarFallback className="text-2xl bg-primary text-primary-foreground">{initials}</AvatarFallback>
              </Avatar>
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingAvatar}
                className="absolute bottom-0 right-0 p-1.5 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 transition"
              >
                {uploadingAvatar ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
              </button>
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
            </div>
            <div className="text-center">
              <p className="text-lg font-semibold">{profile?.display_name}</p>
              <p className="text-sm text-muted-foreground">@{profile?.username}</p>
            </div>
          </CardContent>
        </Card>

        {/* Stats */}
        <Card>
          <CardHeader><CardTitle className="text-base">Stats</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-2xl font-bold text-primary">{stats.gamesPlayed}</p>
                <p className="text-xs text-muted-foreground">Games Played</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-primary">{stats.gamesWon}</p>
                <p className="text-xs text-muted-foreground">Games Won</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-primary">{stats.totalScore}</p>
                <p className="text-xs text-muted-foreground">Total Score</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Edit Profile */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Edit Profile</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm text-muted-foreground">Username</label>
              <Input value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div className="space-y-2">
              <label className="text-sm text-muted-foreground">Display Name</label>
              <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </div>
            <Button onClick={handleUpdateProfile} disabled={saving} className="w-full">
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Save Changes
            </Button>
          </CardContent>
        </Card>

        {/* Change Password */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><Lock className="h-4 w-4" />Change Password</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Input type="password" placeholder="New password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            <Input type="password" placeholder="Confirm password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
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
            <div className="flex gap-2">
              <Input placeholder="Username to block..." value={blockUsername} onChange={(e) => setBlockUsername(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleBlockUser()} />
              <Button variant="destructive" onClick={handleBlockUser}>
                <UserX className="h-4 w-4" />
              </Button>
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
      </div>
    </div>
  );
};

export default Profile;
