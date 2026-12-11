import { useRef, useState, type ComponentRef } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useWorkerSession } from "@/features/worker/WorkerSessionProvider";

export default function WorkerLoginScreen() {
  const { demoEnabled, liveMode, signIn } = useWorkerSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);

  async function submit() {
    if (submitting) return;
    setSubmitting(true);
    setErrorMessage(null);
    const result = await signIn(email, password);
    setSubmitting(false);
    setPassword("");
    if (!result.ok) {
      setErrorMessage(result.error);
      return;
    }
    Keyboard.dismiss();
  }

  return (
    <SafeAreaView style={styles.page}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.brand}>SiteTrace</Text>
          {demoEnabled ? (
            <View style={styles.card}>
              <Text style={styles.badge}>{liveMode ? "Live workspace" : "Demo workspace"}</Text>
              <Text accessibilityRole="header" style={styles.title}>Worker sign-in</Text>
              <View style={styles.field}>
                <Text style={styles.label}>Email</Text>
                <TextInput
                  accessibilityLabel="Email"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="off"
                  inputMode="email"
                  returnKeyType="next"
                  submitBehavior="submit"
                  editable={!submitting}
                  onSubmitEditing={() => passwordInput.current?.focus()}
                  value={email}
                  onChangeText={setEmail}
                  style={styles.input}
                />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Password</Text>
                <TextInput
                  ref={passwordInput}
                  accessibilityLabel="Password"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="off"
                  secureTextEntry
                  returnKeyType="go"
                  editable={!submitting}
                  onSubmitEditing={() => void submit()}
                  value={password}
                  onChangeText={setPassword}
                  style={styles.input}
                />
              </View>
              {errorMessage && <Text accessibilityRole="alert" style={styles.error}>{errorMessage}</Text>}
              <Pressable
                accessibilityRole="button"
                disabled={submitting}
                onPress={() => void submit()}
                style={[styles.button, submitting && styles.disabled]}
              >
                <Text style={styles.buttonText}>{submitting ? "Signing in…" : "Sign in"}</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.label}>Worker sign-in is unavailable in this build.</Text>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#f6f7fb" },
  fill: { flex: 1 },
  content: { flexGrow: 1, justifyContent: "center", width: "100%", maxWidth: 480, alignSelf: "center", padding: 20, gap: 16 },
  brand: { color: "#20223d", fontSize: 25, fontWeight: "800" },
  card: { padding: 20, gap: 16, borderRadius: 16, borderWidth: 1, borderColor: "#e1e5ef", backgroundColor: "#fff" },
  badge: { color: "#4f46e5", fontWeight: "700" },
  title: { color: "#20223d", fontSize: 24, fontWeight: "700" },
  field: { gap: 8 },
  label: { color: "#20223d", fontWeight: "600" },
  input: { minHeight: 48, paddingHorizontal: 14, borderWidth: 1, borderColor: "#dce1ed", borderRadius: 10, color: "#20223d", fontSize: 16 },
  error: { color: "#b42318" },
  button: { minHeight: 48, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "#4f46e5" },
  disabled: { opacity: 0.6 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
