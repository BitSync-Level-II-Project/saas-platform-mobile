import { useRef, useState, type ComponentRef } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useWorkerSession } from "@/features/worker/WorkerSessionProvider";

export default function WorkerLoginScreen() {
  const { demoEnabled, signIn } = useWorkerSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [invalid, setInvalid] = useState(false);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);

  function submit() {
    const signedIn = signIn(email, password);
    setPassword("");
    setInvalid(!signedIn);
    if (signedIn) Keyboard.dismiss();
  }

  return (
    <SafeAreaView style={styles.page}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.brand}>SiteTrace</Text>
          {demoEnabled ? (
            <View style={styles.card}>
              <Text style={styles.badge}>Demo workspace</Text>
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
                  onSubmitEditing={submit}
                  value={password}
                  onChangeText={setPassword}
                  style={styles.input}
                />
              </View>
              {invalid && <Text accessibilityRole="alert" style={styles.error}>Email or password is incorrect.</Text>}
              <Pressable accessibilityRole="button" onPress={submit} style={styles.button}>
                <Text style={styles.buttonText}>Sign in</Text>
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
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
