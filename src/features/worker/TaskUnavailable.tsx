import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

export function TaskUnavailable() {
  return (
    <View style={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>Task unavailable</Text>
      <Link href="/" replace asChild>
        <Pressable accessibilityRole="link" style={styles.link}>
          <Text style={styles.linkText}>Back to My tasks</Text>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, padding: 20, gap: 8, backgroundColor: "#f6f7fb" },
  title: { color: "#20223d", fontSize: 24, fontWeight: "700" },
  link: { minHeight: 48, justifyContent: "center", alignSelf: "flex-start" },
  linkText: { color: "#4f46e5", fontWeight: "700" },
});
