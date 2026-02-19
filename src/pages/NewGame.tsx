import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Loader2, Users, Sparkles, BookOpen } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import babbleBattleLogo from "@/assets/babble-battle-logo.png";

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
  const [friends, setFriends] = useState<Friend[]>([]);
  const [selectedFriend, setSelectedFriend] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [userId, setUserId] = useState<string>("");
  const [dictionary, setDictionary] = useState<string>("international");

  // If navigating from friends list with ?invite=friendId, pre-select that friend
  const inviteFriendId = searchParams.get("invite");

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
            setSelectedFriend(inviteFriendId);
          }
        }
      }
      setLoading(false);
    };

    fetchFriends();
  }, [navigate, inviteFriendId]);

  const handleCreateGame = async () => {
    setCreating(true);
    try {
      // Create game
      const { data: gameData, error: gameError } = await supabase
        .from("games")
        .insert({
          status: selectedFriend ? "waiting" : "active",
          board_seed: crypto.randomUUID(),
          current_turn_user_id: selectedFriend ? null : userId,
          created_by: userId,
          dictionary,
        } as any)
        .select()
        .single();

      if (gameError) throw gameError;

      // Add current user as participant (accepted)
      const participants: { game_id: string; user_id: string; status: string }[] = [
        { game_id: gameData.id, user_id: userId, status: "accepted" },
      ];

      // Add selected friend as pending participant
      if (selectedFriend) {
        participants.push({ game_id: gameData.id, user_id: selectedFriend, status: "pending" });
      }

      const { error: participantsError } = await supabase
        .from("game_participants")
        .insert(participants);

      if (participantsError) throw participantsError;

      if (selectedFriend) {
        toast({ title: "Game created!", description: "Invite sent — waiting for your opponent to accept." });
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
  const selectedFriendProfile = selectedFriend
    ? friends.find((f) => f.friend_id === selectedFriend)?.friend_profile
    : null;

  return (
    <div className="min-h-screen bg-background py-8 px-4">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <Button
            variant="ghost"
            onClick={() => navigate("/dashboard")}
            className="mr-auto"
          >
            ← Back
          </Button>
          <img src={babbleBattleLogo} alt="BabbleBattle" className="h-8 w-8 rounded-lg" />
          <span className="text-lg font-bold text-foreground">BabbleBattle</span>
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
                : "Create a new BabbleBattle game and invite a friend to play"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div>
              <div className="flex items-center gap-2 mb-4">
                <BookOpen className="h-5 w-5 text-muted-foreground" />
                <h3 className="font-semibold">Dictionary</h3>
              </div>
              <RadioGroup value={dictionary} onValueChange={setDictionary} className="space-y-3">
                <div className="flex items-center space-x-3 p-3 rounded-lg border hover:bg-accent/5 transition-colors">
                  <RadioGroupItem value="international" id="dict-international" />
                  <Label htmlFor="dict-international" className="flex-1 cursor-pointer">
                    <p className="font-medium">International English</p>
                    <p className="text-sm text-muted-foreground">~267k words — broader vocabulary</p>
                  </Label>
                </div>
                <div className="flex items-center space-x-3 p-3 rounded-lg border hover:bg-accent/5 transition-colors">
                  <RadioGroupItem value="us" id="dict-us" />
                  <Label htmlFor="dict-us" className="flex-1 cursor-pointer">
                    <p className="font-medium">US English</p>
                    <p className="text-sm text-muted-foreground">~178k words — American English only</p>
                  </Label>
                </div>
              </RadioGroup>
            </div>

            {showFriendPicker && friends.length > 0 && (
              <div>
                <div className="flex items-center gap-2 mb-4">
                  <Users className="h-5 w-5 text-muted-foreground" />
                  <h3 className="font-semibold">Invite a Friend (Optional)</h3>
                </div>
                <RadioGroup
                  value={selectedFriend || ""}
                  onValueChange={(value) => setSelectedFriend(value || null)}
                  className="space-y-3"
                >
                  {friends.map((friend) => (
                    <div
                      key={friend.id}
                      className="flex items-center space-x-3 p-3 rounded-lg border hover:bg-accent/5 transition-colors"
                    >
                      <RadioGroupItem value={friend.friend_id} id={`friend-${friend.id}`} />
                      <Label
                        htmlFor={`friend-${friend.id}`}
                        className="flex-1 cursor-pointer"
                      >
                        <p className="font-medium">{friend.friend_profile.display_name}</p>
                        <p className="text-sm text-muted-foreground">
                          @{friend.friend_profile.username}
                        </p>
                      </Label>
                    </div>
                  ))}
                </RadioGroup>
                {selectedFriend && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-2 text-muted-foreground"
                    onClick={() => setSelectedFriend(null)}
                  >
                    Clear selection (solo game)
                  </Button>
                )}
              </div>
            )}

            {showFriendPicker && friends.length === 0 && (
              <p className="text-muted-foreground text-center py-4">
                No friends yet. Add friends to invite them to games!
              </p>
            )}

            <Button
              onClick={handleCreateGame}
              disabled={creating}
              className="w-full"
              size="lg"
            >
              {creating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Creating...
                </>
              ) : (
                selectedFriend ? "Send Challenge" : "Create Solo Game"
              )}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default NewGame;
