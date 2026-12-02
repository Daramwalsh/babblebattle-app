import { useState } from "react";
import { router } from "expo-router";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { PrimaryButton } from "../components/PrimaryButton";
import { Screen } from "../components/Screen";
import { supabase } from "../lib/supabase";

export function AuthScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const signIn = async () => {
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);

    if (error) {
      setMessage(error.message);
      return;
    }

    router.replace("/dashboard");
  };

  const signUp = async () => {
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    });
    setBusy(false);
    setMessage(error ? error.message : "Account created. Check your email if confirmation is enabled.");
  };

  return (
    <Screen>
      <View style={styles.container}>
        <Text style={styles.title}>BabbleBattle</Text>
        <Text style={styles.subtitle}>Sign in to continue your games.</Text>
        <TextInput
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          onChangeText={setEmail}
          placeholder="Email"
          placeholderTextColor="#6B7280"
          style={styles.input}
          value={email}
        />
        <TextInput
          onChangeText={setPassword}
          placeholder="Password"
          placeholderTextColor="#6B7280"
          secureTextEntry
          style={styles.input}
          value={password}
        />
        <PrimaryButton
          disabled={busy || !email || !password}
          onPress={signIn}
          title={busy ? "Working..." : "Sign In"}
        />
        <PrimaryButton
          disabled={busy || !email || !password}
          onPress={signUp}
          title="Create Account"
          variant="secondary"
        />
        {message ? <Text style={styles.message}>{message}</Text> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    gap: 12,
  },
  title: {
    color: "#F9FAFB",
    fontSize: 34,
    fontWeight: "900",
  },
  subtitle: {
    color: "#9CA3AF",
    fontSize: 16,
    marginBottom: 18,
  },
  input: {
    minHeight: 50,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#374151",
    color: "#F9FAFB",
    backgroundColor: "#172033",
    paddingHorizontal: 14,
  },
  message: {
    color: "#CBD5E1",
    fontSize: 13,
    marginTop: 6,
  },
});
