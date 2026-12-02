import { Stack } from "expo-router";

// Deep links to /profile/bugs or /profile/ideas still mount the profile root underneath.
export const unstable_settings = {
  anchor: "index",
};

export default function ProfileLayout() {
  return (
    <Stack initialRouteName="index" screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="ideas" />
      <Stack.Screen name="bugs" />
    </Stack>
  );
}
