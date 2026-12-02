import { useEffect, useState } from "react";
import { router } from "expo-router";
import { FlatList, Pressable, Share, StyleSheet, Text, TextInput, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { PrimaryButton } from "../components/PrimaryButton";
import { Screen } from "../components/Screen";
import { createSoloGame } from "../services/games";
import {
  createMultiplayerGame,
  createInviteLink,
  fetchFriends,
  sendFriendRequest,
  type Friend,
} from "../services/social";
import { supabase } from "../lib/supabase";

export function NewGameScreen() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [userId, setUserId] = useState("");
  const [friends, setFriends] = useState<Friend[]>([]);
  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(null);
  const [inviteUsername, setInviteUsername] = useState("");

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) {
        router.replace("/auth");
        return;
      }
      setUserId(data.user.id);
      setFriends(await fetchFriends(data.user.id));
    });
  }, []);

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const gameId = await createSoloGame();
      router.replace(`/game/${gameId}`);
    } catch (createError: any) {
      setError(createError.message ?? "Failed to create game.");
    } finally {
      setBusy(false);
    }
  };

  const createMultiplayer = async () => {
    if (!selectedFriendId) return;
    setBusy(true);
    setError("");
    try {
      await createMultiplayerGame(selectedFriendId);
      router.replace("/dashboard");
    } catch (createError: any) {
      setError(createError.message ?? "Failed to create multiplayer game.");
    } finally {
      setBusy(false);
    }
  };

  const sendInvite = async () => {
    if (!inviteUsername.trim() || !userId) return;
    setBusy(true);
    setError("");
    try {
      await sendFriendRequest(inviteUsername, userId);
      setInviteUsername("");
      setError("Friend request sent.");
    } catch (inviteError: any) {
      setError(inviteError.message ?? "Failed to send request.");
    } finally {
      setBusy(false);
    }
  };

  const shareInviteLink = async () => {
    setBusy(true);
    setError("");
    try {
      const link = await createInviteLink();
      await Clipboard.setStringAsync(link);
      await Share.share({
        message: `Join me on BabbleBattle: ${link}`,
      });
      setError("Invite link copied.");
    } catch (shareError: any) {
      setError(shareError.message ?? "Failed to create invite link.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={styles.title}>New Game</Text>
        <Text style={styles.subtitle}>
          Start a solo game or challenge an accepted friend.
        </Text>
      </View>
      <PrimaryButton
        disabled={busy}
        onPress={create}
        title={busy ? "Creating..." : "Create Solo Game"}
      />
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Friends</Text>
        <FlatList
          data={friends}
          keyExtractor={(item) => item.friendId}
          ListEmptyComponent={<Text style={styles.muted}>No accepted friends yet.</Text>}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => setSelectedFriendId(item.friendId)}
              style={[
                styles.friendRow,
                selectedFriendId === item.friendId && styles.friendRowSelected,
              ]}
            >
              <Text style={styles.friendName}>{item.displayName}</Text>
              <Text style={styles.friendUsername}>@{item.username}</Text>
            </Pressable>
          )}
          scrollEnabled={false}
        />
        <PrimaryButton
          disabled={busy || !selectedFriendId}
          onPress={createMultiplayer}
          title="Challenge Friend"
          variant="secondary"
        />
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Add Friend</Text>
        <TextInput
          autoCapitalize="none"
          onChangeText={setInviteUsername}
          placeholder="Username"
          placeholderTextColor="#6B7280"
          style={styles.input}
          value={inviteUsername}
        />
        <PrimaryButton
          disabled={busy || !inviteUsername.trim()}
          onPress={sendInvite}
          title="Send Friend Request"
          variant="secondary"
        />
        <PrimaryButton
          disabled={busy}
          onPress={shareInviteLink}
          title="Copy Share Link"
          variant="secondary"
        />
      </View>
      <PrimaryButton
        onPress={() => router.back()}
        title="Back"
        variant="secondary"
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    marginBottom: 18,
    gap: 8,
  },
  title: {
    color: "#F9FAFB",
    fontSize: 30,
    fontWeight: "900",
  },
  subtitle: {
    color: "#9CA3AF",
    fontSize: 15,
    lineHeight: 21,
  },
  error: {
    color: "#FCA5A5",
    marginTop: 14,
  },
  section: {
    gap: 10,
    marginTop: 18,
  },
  sectionTitle: {
    color: "#F9FAFB",
    fontSize: 17,
    fontWeight: "800",
  },
  muted: {
    color: "#9CA3AF",
  },
  friendRow: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#374151",
    backgroundColor: "#172033",
    padding: 12,
    marginBottom: 8,
  },
  friendRowSelected: {
    borderColor: "#93C5FD",
    backgroundColor: "#1D4ED8",
  },
  friendName: {
    color: "#F9FAFB",
    fontWeight: "800",
  },
  friendUsername: {
    color: "#CBD5E1",
    marginTop: 3,
  },
  input: {
    minHeight: 48,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#374151",
    color: "#F9FAFB",
    backgroundColor: "#172033",
    paddingHorizontal: 12,
  },
});
