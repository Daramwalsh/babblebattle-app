import * as Notifications from "expo-notifications";
import { supabase } from "./supabase";
import type { NativePushSession } from "./nativePush";

export type LastChatReadByGameId = Record<string, string>;

export async function clearNativeBadge() {
  await Notifications.setBadgeCountAsync(0);
}

export async function syncNativeBadgeForUser(
  userId: string,
  session?: NativePushSession,
  lastChatReadByGameId: LastChatReadByGameId = {},
): Promise<number> {
  if (session?.accessToken && session.refreshToken) {
    const { error } = await supabase.auth.setSession({
      access_token: session.accessToken,
      refresh_token: session.refreshToken,
    });

    if (error) {
      console.warn("[Badge] Failed to sync Supabase session", error.message);
      return 0;
    }
  }

  const [turnCount, friendCount, inviteCount, messageCount] = await Promise.all([
    countRows(
      supabase
        .from("games")
        .select("id", { count: "exact", head: true })
        .eq("current_turn_user_id", userId)
        .eq("status", "active"),
    ),
    countRows(
      supabase
        .from("friendships")
        .select("id", { count: "exact", head: true })
        .eq("friend_id", userId)
        .eq("status", "pending"),
    ),
    countRows(
      supabase
        .from("game_participants")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("status", "pending"),
    ),
    countUnreadMessages(userId, lastChatReadByGameId),
  ]);

  const total = turnCount + friendCount + inviteCount + messageCount;
  await Notifications.setBadgeCountAsync(total);
  return total;
}

async function countRows(query: PromiseLike<{ count: number | null; error: { message: string } | null }>) {
  const { count, error } = await query;
  if (error) {
    console.warn("[Badge] Count query failed", error.message);
    return 0;
  }
  return count ?? 0;
}

async function countUnreadMessages(userId: string, lastChatReadByGameId: LastChatReadByGameId) {
  const { data: participants, error } = await supabase
    .from("game_participants")
    .select("game_id")
    .eq("user_id", userId)
    .eq("status", "accepted");

  if (error) {
    console.warn("[Badge] Failed to load participant games", error.message);
    return 0;
  }

  const gameIds = [...new Set((participants ?? []).map((row) => row.game_id).filter(Boolean))];
  const counts = await Promise.all(
    gameIds.map(async (gameId) => {
      let query = supabase
        .from("game_messages" as any)
        .select("id", { count: "exact", head: true })
        .eq("game_id", gameId)
        .neq("user_id", userId);

      const lastRead = lastChatReadByGameId[gameId];
      if (lastRead) {
        query = query.gt("created_at", lastRead);
      }

      return countRows(query);
    }),
  );

  return counts.reduce((sum, count) => sum + count, 0);
}
