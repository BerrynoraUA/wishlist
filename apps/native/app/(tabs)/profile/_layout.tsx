import { Stack } from "expo-router";

// Deep links into this tab still mount its root underneath, so Back and re-tapping the tab
// return to it. The Stack prop alone doesn't apply to deep-linked state.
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
