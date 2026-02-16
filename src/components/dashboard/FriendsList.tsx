import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { UserPlus, Check, X, Gamepad2, Share2 } from "lucide-react";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";

interface Friend {
  id: string;
  user_id: string;
  friend_id: string;
  status: string;
  sender_profile: { display_name: string; username: string };
  friend_profile: { display_name: string; username: string };
}

export const FriendsList = ({ userId }: { userId: string }) => {
  const navigate = useNavigate();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [searchUsername, setSearchUsername] = useState("");
  const [loading, setLoading] = useState(true);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    fetchFriends();

    const channel = supabase
      .channel("friendships-changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "friendships" },
        () => fetchFriends()
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [userId]);

  const fetchFriends = async () => {
    const { data, error } = await supabase
      .from("friendships")
      .select(`
        *,
        sender_profile:profiles!friendships_user_id_fkey(display_name, username),
        friend_profile:profiles!friendships_friend_id_fkey(display_name, username)
      `)
      .or(`user_id.eq.${userId},friend_id.eq.${userId}`);

    if (error) {
      console.error("Error fetching friends:", error);
    } else {
      setFriends(data || []);
    }
    setLoading(false);
  };

  const sendFriendRequest = async () => {
    if (!searchUsername.trim()) return;
    try {
      const { data: foundUserId, error: lookupError } = await (supabase.rpc as any)(
        "lookup_user_by_username",
        { p_username: searchUsername.trim() }
      );

      if (lookupError || !foundUserId) {
        toast.error("User not found");
        return;
      }

      const profileId = foundUserId as string;

      if (profileId === userId) {
        toast.error("You cannot add yourself as a friend");
        return;
      }

      const { error } = await supabase.from("friendships").insert({
        user_id: userId,
        friend_id: profileId,
        status: "pending",
      });

      if (error) {
        if (error.code === "23505") {
          toast.error("Friend request already sent");
        } else {
          throw error;
        }
      } else {
        toast.success("Friend request sent!");
        setSearchUsername("");
        fetchFriends();
      }
    } catch (error: any) {
      toast.error(error.message || "Failed to send friend request");
    }
  };

  const acceptFriendRequest = async (friendshipId: string) => {
    const { error } = await supabase
      .from("friendships")
      .update({ status: "accepted" })
      .eq("id", friendshipId);

    if (error) {
      toast.error("Failed to accept request");
    } else {
      toast.success("Friend request accepted!");
      fetchFriends();
    }
  };

  const rejectFriendRequest = async (friendshipId: string) => {
    const { error } = await supabase.from("friendships").delete().eq("id", friendshipId);
    if (error) {
      toast.error("Failed to reject request");
    } else {
      toast.success("Friend request rejected");
      fetchFriends();
    }
  };

  const inviteToGame = (friendId: string) => {
    navigate(`/new-game?invite=${friendId}`);
  };

  const handleShareInvite = async () => {
    setSharing(true);
    try {
      // Create an invite link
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
          text: `I want to play BabbleBattle with you! Click the link to join and become friends in the game.\n\n${inviteUrl}`,
        });
        toast.success("Invite shared!");
      } else {
        await navigator.clipboard.writeText(inviteUrl);
        toast.success("Invite link copied to clipboard!");
      }
    } catch (error: any) {
      if (error.name !== "AbortError") {
        toast.error("Failed to share invite");
        console.error("Share error:", error);
      }
    } finally {
      setSharing(false);
    }
  };

  if (loading) {
    return <div className="text-center py-8 text-muted-foreground">Loading friends...</div>;
  }

  const pendingRequests = friends.filter((f) => f.friend_id === userId && f.status === "pending");
  const acceptedFriends = friends.filter((f) => f.status === "accepted");

  return (
    <div className="space-y-6">
      {/* Add Friend */}
      <div className="flex gap-2">
        <Input
          placeholder="Enter username..."
          value={searchUsername}
          onChange={(e) => setSearchUsername(e.target.value)}
          onKeyPress={(e) => e.key === "Enter" && sendFriendRequest()}
        />
        <Button onClick={sendFriendRequest}>
          <UserPlus className="h-4 w-4" />
        </Button>
      </div>

      {/* Share Invite Link */}
      <Button
        variant="outline"
        className="w-full"
        onClick={handleShareInvite}
        disabled={sharing}
      >
        <Share2 className="h-4 w-4 mr-2" />
        {sharing ? "Sharing..." : "Invite a Friend to BabbleBattle"}
      </Button>

      {/* Pending Requests */}
      {pendingRequests.length > 0 && (
        <div>
          <h3 className="font-semibold mb-3">Pending Requests</h3>
          <div className="space-y-2">
            {pendingRequests.map((friend) => (
              <div
                key={friend.id}
                className="flex items-center justify-between p-3 border rounded-lg"
              >
                <span className="font-medium">{friend.sender_profile.display_name}</span>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => acceptFriendRequest(friend.id)}>
                    <Check className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => rejectFriendRequest(friend.id)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Friends List */}
      <div>
        <h3 className="font-semibold mb-3">Friends ({acceptedFriends.length})</h3>
        {acceptedFriends.length === 0 ? (
          <p className="text-center py-8 text-muted-foreground">
            No friends yet. Add some to start playing!
          </p>
        ) : (
          <div className="space-y-2">
            {acceptedFriends.map((friend) => {
              const friendProfile =
                friend.user_id === userId
                  ? friend.friend_profile
                  : friend.sender_profile;
              const friendId = friend.user_id === userId ? friend.friend_id : friend.user_id;

              return (
                <div
                  key={friend.id}
                  className="flex items-center justify-between p-3 border rounded-lg"
                >
                  <span className="font-medium">{friendProfile.display_name}</span>
                  <Button size="sm" variant="outline" onClick={() => inviteToGame(friendId)}>
                    <Gamepad2 className="h-4 w-4 mr-2" />
                    Invite to Game
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
