import { useEffect, useState } from "react";
import { router } from "expo-router";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { PrimaryButton } from "../components/PrimaryButton";
import { Screen } from "../components/Screen";
import { supabase } from "../lib/supabase";

export function ProfileScreen() {
  const [userId, setUserId] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) {
        router.replace("/auth");
        return;
      }
      setUserId(data.user.id);
      const { data: profile } = await supabase
        .from("profiles")
        .select("username, display_name")
        .eq("id", data.user.id)
        .single();
      setUsername(profile?.username ?? "");
      setDisplayName(profile?.display_name ?? "");
    });
  }, []);

  const save = async () => {
    if (!userId) return;
    setBusy(true);
    setMessage("");
    const { error } = await supabase
      .from("profiles")
      .update({
        username: username.trim(),
        display_name: displayName.trim(),
      })
      .eq("id", userId);

    setBusy(false);
    setMessage(error ? error.message : "Profile saved.");
  };

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={styles.title}>Profile</Text>
        <Text style={styles.subtitle}>Update your player name.</Text>
      </View>
      <TextInput
        autoCapitalize="none"
        onChangeText={setUsername}
        placeholder="Username"
        placeholderTextColor="#6B7280"
        style={styles.input}
        value={username}
      />
      <TextInput
        onChangeText={setDisplayName}
        placeholder="Display name"
        placeholderTextColor="#6B7280"
        style={styles.input}
        value={displayName}
      />
      <PrimaryButton disabled={busy} onPress={save} title={busy ? "Saving..." : "Save"} />
      <PrimaryButton onPress={() => router.back()} title="Back" variant="secondary" />
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: 6,
    marginBottom: 18,
  },
  title: {
    color: "#F9FAFB",
    fontSize: 30,
    fontWeight: "900",
  },
  subtitle: {
    color: "#9CA3AF",
  },
  input: {
    minHeight: 50,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#374151",
    color: "#F9FAFB",
    backgroundColor: "#172033",
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  message: {
    color: "#CBD5E1",
    marginTop: 12,
  },
});
