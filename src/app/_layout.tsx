import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useColorScheme } from "react-native";
import { useEffect } from "react";

import { AnimatedSplashOverlay } from "@/components/animated-icon";
import { useWorkerSession, WorkerSessionProvider } from "@/features/worker/WorkerSessionProvider";
import { initializeWorkerSQLite } from "@/features/worker/worker-sqlite-bootstrap";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  useEffect(() => {
    void initializeWorkerSQLite();
  }, []);

  return (
    <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
      <AnimatedSplashOverlay />
      <WorkerSessionProvider>
        <WorkerStack />
      </WorkerSessionProvider>
    </ThemeProvider>
  );
}

function WorkerStack() {
  const { session } = useWorkerSession();

  return (
    <Stack screenOptions={{ headerTintColor: "#20223d" }}>
      <Stack.Protected guard={session !== null} redirectTo="/login">
        <Stack.Screen name="index" options={{ title: "My tasks" }} />
        <Stack.Screen
          name="tasks/[taskId]/index"
          options={{ title: "Task details" }}
        />
        <Stack.Screen
          name="tasks/[taskId]/capture"
          options={{ title: "Complete task" }}
        />
        <Stack.Screen name="explore" />
      </Stack.Protected>
      <Stack.Protected guard={session === null} redirectTo="/">
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}
