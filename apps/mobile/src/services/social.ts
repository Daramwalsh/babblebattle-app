import { supabase } from "../lib/supabase";

export interface Friend {
  id: string;
  friendId: string;
  displayName: string;
  username: string;
}

export async function fetchFriends(userId: string): Promise<Friend[]> {
  const { data, error } = await supabase
    .from("friendships")
    .select("*, friend_profile:profiles!friendships_friend_id_fkey(display_name, username)")
    .or(`user_id.eq.${userId},friend_id.eq.${userId}`)
    .eq("status", "accepted");

  if (error) throw new Error(error.message);

  const rows = data ?? [];
  return Promise.all(
    rows.map(async (row: any) => {
      const friendId = row.user_id === userId ? row.friend_id : row.user_id;
      let profile = row.friend_profile;

      if (row.friend_id === userId || !profile) {
        const { data: fetchedProfile } = await supabase
          .from("profiles")
          .select("display_name, username")
          .eq("id", friendId)
          .single();
        profile = fetchedProfile;
      }

      return {
        id: row.id,
        friendId,
        displayName: profile?.display_name ?? profile?.username ?? "Player",
        username: profile?.username ?? "player",
      };
    }),
  );
}

export async function sendFriendRequest(username: string, userId: string) {
  const { data: foundUserId, error: lookupError } = await supabase.rpc(
    "lookup_user_by_username" as any,
    { p_username: username.trim() },
  );

  if (lookupError || !foundUserId) {
    throw new Error("No user with that username exists.");
  }
  if (foundUserId === userId) {
    throw new Error("You cannot add yourself.");
  }

  const { error } = await supabase.from("friendships").insert({
    user_id: userId,
    friend_id: foundUserId,
    status: "pending",
  });

  if (error && error.code !== "23505") {
    throw new Error(error.message);
  }
}

export async function createMultiplayerGame(friendId: string): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error("You need to sign in first.");

  const { data: game, error: gameError } = await supabase
    .from("games")
    .insert({
      status: "waiting",
      board_seed: `${Date.now()}-${Math.random()}`,
      current_turn_user_id: null,
      created_by: user.id,
      dictionary: "international",
    } as any)
    .select()
    .single();

  if (gameError || !game) {
    throw new Error(gameError?.message ?? "Failed to create game.");
  }

  const { error: participantsError } = await supabase
    .from("game_participants")
    .insert([
      { game_id: game.id, user_id: user.id, status: "accepted" },
      { game_id: game.id, user_id: friendId, status: "pending" },
    ]);

  if (participantsError) {
    throw new Error(participantsError.message);
  }

  return game.id;
}

export async function createInviteLink(): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error("You need to sign in first.");

  const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const { data, error } = await supabase
    .from("invite_links")
    .insert({ user_id: user.id, token })
    .select("token")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "Failed to create invite link.");
  }

  return `babblebattle://?invite=${data.token}`;
}

export async function claimInviteToken(token: string) {
  const { data, error } = await supabase.rpc("claim_invite_token" as any, {
    p_token: token,
  });

  if (error) throw new Error(error.message);
  return data;
}
