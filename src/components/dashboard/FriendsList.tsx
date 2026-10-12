/**
 * Friends list component — manages friend requests, accepted friends,
 * invite sharing, and friend removal/blocking.
 * @module components/dashboard/FriendsList
 */
import { useEffect, useState, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { UserPlus, Check, X, Send, Share2, UserMinus, Ban } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
import { useToast } from "@/hooks/use-toast";
import { useNavigate } from "react-router-dom";

interface Friend {
  id: string;
  user_id: string;
  friend_id: string;
  status: string;
  sender_profile: { display_name: string; username: string; avatar_url: string | null };
  friend_profile: { display_name: string; username: string; avatar_url: string | null };
}

const SwipeableFriendCard = ({
  friend,
  userId,
  onInvite,
  onRemove,
  onBlock,
  onProfileClick,
}: {
  friend: Friend;
  userId: string;
  onInvite: (friendId: string) => void;
  onRemove: (friend: Friend) => void;
  onBlock: (friend: Friend) => void;
  onProfileClick: (friendId: string) => void;
}) => {
  const startXRef = useRef(0);
  const currentXRef = useRef(0);
  const swipingRef = useRef(false);
  const [offset, setOffset] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const THRESHOLD = 120;

  const friendProfile = friend.user_id === userId ? friend.friend_profile : friend.sender_profile;
  const friendId = friend.user_id === userId ? friend.friend_id : friend.user_id;

  const handleTouchStart = (e: React.TouchEvent) => {
    startXRef.current = e.touches[0].clientX;
    currentXRef.current = 0;
    swipingRef.current = false;
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    const diff = startXRef.current - e.touches[0].clientX;
    currentXRef.current = diff;
    if (diff > 10) swipingRef.current = true;
    if (revealed) {
      setOffset(diff < 0 ? Math.max(0, THRESHOLD + diff) : THRESHOLD);
    } else {
      setOffset(Math.max(0, Math.min(diff, THRESHOLD)));
    }
  };
  const handleTouchEnd = () => {
    if (offset > THRESHOLD / 2) { setOffset(THRESHOLD); setRevealed(true); }
    else { setOffset(0); setRevealed(false); }
  };
  const handleClick = () => {
    if (swipingRef.current) return;
    if (revealed) { setOffset(0); setRevealed(false); }
  };

  return (
    <div className="relative overflow-hidden rounded-lg">
      {/* Swipe actions */}
      <div className="absolute inset-y-0 right-0 flex" style={{ width: THRESHOLD }}>
        <div
          className="flex flex-col items-center justify-center flex-1 bg-orange-500 text-white cursor-pointer"
          role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }}
          onClick={(e) => { e.stopPropagation(); onRemove(friend); setOffset(0); setRevealed(false); }}
        >
          <UserMinus className="h-5 w-5" />
          <span className="text-[10px] font-semibold mt-0.5">Remove</span>
        </div>
        <div
          className="flex flex-col items-center justify-center flex-1 bg-destructive text-destructive-foreground cursor-pointer"
          role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }}
          onClick={(e) => { e.stopPropagation(); onBlock(friend); setOffset(0); setRevealed(false); }}
        >
          <Ban className="h-5 w-5" />
          <span className="text-[10px] font-semibold mt-0.5">Block</span>
        </div>
      </div>

      {/* Card content */}
      <div
        className="relative flex items-center justify-between p-3 border border-border rounded-lg bg-card transition-transform"
        style={{ transform: `translateX(-${offset}px)`, transition: swipingRef.current ? "none" : "transform 0.2s ease-out" }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onClick={handleClick}
      >
        <div className="flex items-center gap-2.5 cursor-pointer" role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }} onClick={(e) => { if (swipingRef.current) return; e.stopPropagation(); onProfileClick(friendId); }}>
          <Avatar className="h-8 w-8 ring-2 ring-primary">
            <AvatarImage src={friendProfile.avatar_url || undefined} />
            <AvatarFallback>{friendProfile.username?.[0]?.toUpperCase()}</AvatarFallback>
          </Avatar>
          <span className="font-medium">{friendProfile.username}</span>
        </div>
        <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); onInvite(friendId); }}>
          <Send className="h-4 w-4 mr-2" />
          Invite
        </Button>
      </div>
    </div>
  );
};

export const FriendsList = ({ userId }: { userId: string }) => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [searchUsername, setSearchUsername] = useState("");
  const [loading, setLoading] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{ type: "remove" | "block"; friend: Friend } | null>(null);
  const [suggestions, setSuggestions] = useState<Array<{ id: string; username: string; avatar_url: string | null }>>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  useEffect(() => {
    fetchFriends();
    let isActive = true;
    let reconnectTimeout: ReturnType<typeof setTimeout>;
    let currentChannel: ReturnType<typeof supabase.channel> | null = null;
    let backoff = 3000;

    const createChannel = () => {
      if (!isActive) return;
      if (currentChannel) supabase.removeChannel(currentChannel);

      const channel = supabase
        .channel(`friendships-${userId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "friendships" },
          () => fetchFriends()
        )
        .subscribe((status, err) => {
          if (status === "SUBSCRIBED") {
            backoff = 3000;
            fetchFriends();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            console.warn(`Friendships channel ${status}, reconnecting in ${backoff / 1000}s...`, err || "");
            if (isActive) {
              reconnectTimeout = setTimeout(createChannel, backoff);
              backoff = Math.min(backoff * 2, 30000);
            }
          }
        });

      currentChannel = channel;
    };

    createChannel();

    return () => {
      isActive = false;
      clearTimeout(reconnectTimeout);
      if (currentChannel) supabase.removeChannel(currentChannel);
    };
  }, [userId]);

  const fetchFriends = async () => {
    const { data, error } = await supabase
      .from("friendships")
      .select(`
        *,
        sender_profile:profiles!friendships_user_id_fkey(display_name, username, avatar_url),
        friend_profile:profiles!friendships_friend_id_fkey(display_name, username, avatar_url)
      `)
      .or(`user_id.eq.${userId},friend_id.eq.${userId}`);

    if (error) {
      console.error("Error fetching friends:", error);
    } else {
      setFriends(data || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    const q = searchUsername.trim();
    if (q.length < 2) { setSuggestions([]); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      const { data, error } = await (supabase.rpc as any)("search_users_by_username", { p_query: q });
      if (!cancelled && !error) setSuggestions((data as any[]) || []);
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [searchUsername]);

  const sendFriendRequest = async (usernameOverride?: string) => {
    const target = (usernameOverride ?? searchUsername).trim();
    if (!target) return;
    try {
      const { data: foundUserId, error: lookupError } = await (supabase.rpc as any)(
        "lookup_user_by_username",
        { p_username: target }
      );

      if (lookupError || !foundUserId) {
        toast({ title: "User not found", description: "No user with that username exists.", variant: "destructive" });
        return;
      }

      const profileId = foundUserId as string;

      if (profileId === userId) {
        toast({ title: "Can't add yourself", description: "You cannot send a friend request to yourself.", variant: "destructive" });
        return;
      }

      // Check if a friendship already exists in either direction
      const { data: existing } = await supabase
        .from("friendships")
        .select("id, status")
        .or(
          `and(user_id.eq.${userId},friend_id.eq.${profileId}),and(user_id.eq.${profileId},friend_id.eq.${userId})`
        )
        .limit(1);

      if (existing && existing.length > 0) {
        const f = existing[0];
        if (f.status === "pending") {
          await supabase.from("friendships").update({ status: "accepted" }).eq("id", f.id);
          toast({ title: "Friend added!", description: "You are now friends." });
          setSearchUsername("");
          fetchFriends();
        } else {
          toast({ title: "Already friends", description: "You are already friends with this user." });
        }
        return;
      }

      const { error } = await supabase.from("friendships").insert({
        user_id: userId,
        friend_id: profileId,
        status: "pending",
      });

      if (error) {
        if (error.code === "23505") {
          toast({ title: "Request already sent", description: "You already sent a friend request to this user." });
        } else {
          throw error;
        }
      } else {
        toast({ title: "Request sent!", description: "Friend request sent successfully." });
        setSearchUsername("");
        fetchFriends();
      }
    } catch (error: any) {
      toast({ title: "Error", description: error.message || "Failed to send friend request", variant: "destructive" });
    }
  };

  const acceptFriendRequest = async (friendshipId: string, senderUserId: string) => {
    const { error } = await supabase
      .from("friendships")
      .update({ status: "accepted" })
      .eq("id", friendshipId);

    if (error) {
      console.error("Failed to accept request");
    } else {
      fetchFriends();
      // Navigate to new game with the accepted friend pre-selected
      navigate(`/new-game?invite=${senderUserId}`);
    }
  };

  const rejectFriendRequest = async (friendshipId: string) => {
    const { error } = await supabase.from("friendships").delete().eq("id", friendshipId);
    if (error) {
      console.error("Failed to reject request");
    } else {
      fetchFriends();
    }
  };

  const inviteToGame = (friendId: string) => {
    navigate(`/new-game?invite=${friendId}`);
  };

  const handleShareInvite = async () => {
    setSharing(true);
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
          text: `I want to play BabbleBattle with you! Click the link to join and become friends in the game.\n\n${inviteUrl}`,
        });
      } else {
        await navigator.clipboard.writeText(inviteUrl);
      }
    } catch (error: any) {
      if (error.name !== "AbortError") {
        console.error("Share error:", error);
      }
    } finally {
      setSharing(false);
    }
  };

  const handleRemoveFriend = async (friend: Friend) => {
    const { error } = await supabase.from("friendships").delete().eq("id", friend.id);
    if (error) {
      console.error("Failed to remove friend:", error);
    } else {
      fetchFriends();
    }
  };

  const handleBlockUser = async (friend: Friend) => {
    const blockedUserId = friend.user_id === userId ? friend.friend_id : friend.user_id;
    
    // Remove friendship first, then block
    const { error: deleteError } = await supabase.from("friendships").delete().eq("id", friend.id);
    if (deleteError) {
      console.error("Failed to remove friendship:", deleteError);
      return;
    }

    const { error: blockError } = await supabase.from("blocked_users").insert({
      user_id: userId,
      blocked_user_id: blockedUserId,
    });
    if (blockError) {
      console.error("Failed to block user:", blockError);
    }
    fetchFriends();
  };

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    if (confirmAction.type === "remove") {
      await handleRemoveFriend(confirmAction.friend);
    } else {
      await handleBlockUser(confirmAction.friend);
    }
    setConfirmAction(null);
  };

  if (loading) {
    return <div className="text-center py-8 text-muted-foreground">Loading friends...</div>;
  }

  const pendingRequests = friends.filter((f) => f.friend_id === userId && f.status === "pending");
  const acceptedFriends = friends.filter((f) => f.status === "accepted");

  const confirmFriendName = confirmAction
    ? (confirmAction.friend.user_id === userId
        ? confirmAction.friend.friend_profile.username
        : confirmAction.friend.sender_profile.username)
    : "";

  return (
    <div className="space-y-6">
      {/* Add Friend */}
      <div className="relative">
        <div className="flex gap-2">
          <Input
            placeholder="Enter username..."
            value={searchUsername}
            onChange={(e) => { setSearchUsername(e.target.value); setShowSuggestions(true); }}
            onFocus={() => setShowSuggestions(true)}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
            onKeyDown={(e) => { if (e.key === "Enter") { setShowSuggestions(false); sendFriendRequest(); } else if (e.key === "Escape") setShowSuggestions(false); }}
            autoComplete="off"
            role="combobox"
            aria-expanded={showSuggestions && suggestions.length > 0}
          />
          <Button aria-label="Send friend request" onClick={() => sendFriendRequest()}>
            <UserPlus className="h-4 w-4" />
          </Button>
        </div>
        {showSuggestions && suggestions.length > 0 && (
          <ul role="listbox" className="absolute left-0 right-12 top-full mt-1 z-50 rounded-lg border border-border bg-popover shadow-lg overflow-hidden">
            {suggestions.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-muted focus:bg-muted focus:outline-none"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => { setSearchUsername(s.username); setShowSuggestions(false); sendFriendRequest(s.username); }}
                >
                  <Avatar className="h-7 w-7 ring-2 ring-primary">
                    <AvatarImage src={s.avatar_url || undefined} />
                    <AvatarFallback>{s.username?.[0]?.toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span className="font-medium flex-1 truncate">{s.username}</span>
                  <UserPlus className="h-4 w-4 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        )}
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
                className="flex items-center justify-between p-3 border border-border rounded-lg bg-card"
              >
                <div className="flex items-center gap-2.5 cursor-pointer" role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }} onClick={() => navigate(`/profile/${friend.user_id}`)}>
                  <Avatar className="h-8 w-8 ring-2 ring-primary">
                    <AvatarImage src={friend.sender_profile.avatar_url || undefined} />
                    <AvatarFallback>{(friend.sender_profile.username)?.[0]?.toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span className="font-medium">{friend.sender_profile.username}</span>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" aria-label="Accept friend request" onClick={() => acceptFriendRequest(friend.id, friend.user_id)}>
                    <Check className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => rejectFriendRequest(friend.id)}
                    aria-label="Reject friend request"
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
            {acceptedFriends.map((friend) => (
              <SwipeableFriendCard
                key={friend.id}
                friend={friend}
                userId={userId}
                onInvite={inviteToGame}
                onRemove={(f) => setConfirmAction({ type: "remove", friend: f })}
                onBlock={(f) => setConfirmAction({ type: "block", friend: f })}
                onProfileClick={(friendId) => navigate(`/profile/${friendId}`)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Confirmation Dialog */}
      <AlertDialog open={!!confirmAction} onOpenChange={(open) => !open && setConfirmAction(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction?.type === "block" ? "Block User?" : "Remove Friend?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction?.type === "block"
                ? `Blocking ${confirmFriendName} will remove them from your friends and prevent them from contacting you. This can be undone from your profile settings.`
                : `Are you sure you want to remove ${confirmFriendName} from your friends list?`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleConfirmAction}
            >
              {confirmAction?.type === "block" ? "Block" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
