import { supabase } from "../lib/supabase";

export interface ChatMessage {
  id: string;
  game_id: string;
  user_id: string;
  message: string;
  created_at: string;
}

export async function fetchChatMessages(gameId: string): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from("game_messages" as any)
    .select("*")
    .eq("game_id", gameId)
    .order("created_at", { ascending: true })
    .limit(100);

  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as ChatMessage[];
}

export async function sendChatMessage(gameId: string, message: string) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("You need to sign in first.");

  const { error } = await supabase.from("game_messages" as any).insert({
    game_id: gameId,
    user_id: user.id,
    message: message.trim(),
  });

  if (error) throw new Error(error.message);
}

export async function sendEmojiReaction(gameId: string, emoji: string) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("You need to sign in first.");

  const { error } = await supabase.from("emoji_reactions").insert({
    game_id: gameId,
    sender_id: user.id,
    emoji,
    seen: false,
  });

  if (error) throw new Error(error.message);
}
