import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { fetchChatMessages, sendChatMessage, sendEmojiReaction, type ChatMessage } from "../services/chat";
import { supabase } from "../lib/supabase";

interface GameChatProps {
  gameId: string;
}

const emojis = ["🔥", "👏", "😅", "🤯"];

export function GameChat({ gameId }: GameChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");

  const load = useCallback(async () => {
    try {
      setMessages(await fetchChatMessages(gameId));
    } catch {
      setMessages([]);
    }
  }, [gameId]);

  useEffect(() => {
    load();
    const channel = supabase
      .channel(`mobile-chat-${gameId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "game_messages",
          filter: `game_id=eq.${gameId}`,
        },
        () => load(),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [gameId, load]);

  const send = async () => {
    if (!draft.trim()) return;
    await sendChatMessage(gameId, draft);
    setDraft("");
    load();
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>Chat</Text>
      <FlatList
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <Text style={styles.message}>{item.message}</Text>
        )}
        scrollEnabled={false}
      />
      <View style={styles.emojiRow}>
        {emojis.map((emoji) => (
          <Pressable key={emoji} onPress={() => sendEmojiReaction(gameId, emoji)} style={styles.emojiButton}>
            <Text style={styles.emoji}>{emoji}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.inputRow}>
        <TextInput
          onChangeText={setDraft}
          placeholder="Message"
          placeholderTextColor="#6B7280"
          style={styles.input}
          value={draft}
        />
        <Pressable onPress={send} style={styles.sendButton}>
          <Text style={styles.sendText}>Send</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    width: "100%",
    maxWidth: 390,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#374151",
    backgroundColor: "#172033",
    padding: 12,
    gap: 10,
  },
  title: {
    color: "#F9FAFB",
    fontSize: 16,
    fontWeight: "800",
  },
  message: {
    color: "#CBD5E1",
    paddingVertical: 3,
  },
  emojiRow: {
    flexDirection: "row",
    gap: 8,
  },
  emojiButton: {
    minHeight: 36,
    minWidth: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    backgroundColor: "#374151",
  },
  emoji: {
    fontSize: 19,
  },
  inputRow: {
    flexDirection: "row",
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 42,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#374151",
    color: "#F9FAFB",
    paddingHorizontal: 10,
  },
  sendButton: {
    minWidth: 68,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    backgroundColor: "#2563EB",
  },
  sendText: {
    color: "#F9FAFB",
    fontWeight: "800",
  },
});
