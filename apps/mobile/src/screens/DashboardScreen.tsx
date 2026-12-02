import { useCallback, useEffect, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { PrimaryButton } from "../components/PrimaryButton";
import { Screen } from "../components/Screen";
import { usePushNotifications } from "../hooks/usePushNotifications";
import { supabase } from "../lib/supabase";

interface GameRow {
  game_id: string;
  games: {
    id: string;
    status: string;
    updated_at: string;
    current_turn_user_id: string | null;
  };
}

export function DashboardScreen() {
  const [games, setGames] = useState<GameRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const push = usePushNotifications(userId);

  const load = useCallback(async () => {
    setLoading(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.replace("/auth");
      return;
    }

    setUserId(user.id);
    const { data } = await supabase
      .from("game_participants")
      .select("game_id, games(id, status, updated_at, current_turn_user_id)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    setGames((data ?? []) as unknown as GameRow[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const signOut = async () => {
    await supabase.auth.signOut();
    router.replace("/auth");
  };

  return (
    <Screen>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>BabbleBattle</Text>
          <Text style={styles.subtitle}>
            {loading ? "Loading games..." : `${games.length} games`}
          </Text>
        </View>
        <Pressable onPress={signOut}>
          <Text style={styles.signOut}>Sign out</Text>
        </Pressable>
      </View>

      <PrimaryButton
        onPress={() => router.push("/new-game")}
        title="New Game"
      />
      <View style={styles.actionRow}>
        <PrimaryButton
          disabled={!push.isSupported || push.isSubscribed}
          onPress={() => push.subscribe()}
          title={push.isSubscribed ? "Notifications On" : "Enable Notifications"}
          variant="secondary"
        />
        <PrimaryButton
          onPress={() => router.push("/profile")}
          title="Profile"
          variant="secondary"
        />
      </View>

      <FlatList
        contentContainerStyle={styles.list}
        data={games}
        keyExtractor={(item) => item.game_id}
        ListEmptyComponent={
          <Text style={styles.empty}>No games yet. Start a solo game.</Text>
        }
        renderItem={({ item }) => {
          const game = item.games;
          const isMyTurn = game.current_turn_user_id === userId;
          return (
            <Pressable
              onPress={() => router.push(`/game/${game.id}`)}
              style={styles.card}
            >
              <Text style={styles.cardTitle}>
                {isMyTurn ? "Your turn" : "Game"}
              </Text>
              <Text style={styles.cardMeta}>{game.status}</Text>
              <Text style={styles.cardDate}>
                Updated {new Date(game.updated_at).toLocaleDateString()}
              </Text>
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 18,
  },
  title: {
    color: "#F9FAFB",
    fontSize: 30,
    fontWeight: "900",
  },
  subtitle: {
    color: "#9CA3AF",
    fontSize: 13,
    marginTop: 3,
  },
  signOut: {
    color: "#93C5FD",
    fontWeight: "800",
  },
  list: {
    gap: 10,
    paddingTop: 18,
  },
  actionRow: {
    gap: 10,
    marginTop: 10,
  },
  card: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#374151",
    backgroundColor: "#172033",
    padding: 14,
  },
  cardTitle: {
    color: "#F9FAFB",
    fontSize: 17,
    fontWeight: "800",
  },
  cardMeta: {
    color: "#CBD5E1",
    marginTop: 5,
    textTransform: "capitalize",
  },
  cardDate: {
    color: "#9CA3AF",
    fontSize: 12,
    marginTop: 8,
  },
  empty: {
    color: "#9CA3AF",
    marginTop: 24,
    textAlign: "center",
  },
});
