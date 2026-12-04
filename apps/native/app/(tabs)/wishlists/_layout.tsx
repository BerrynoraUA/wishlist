import { detailScreenAnimation } from "@/lib/motion";
import { Stack } from "expo-router";

// Deep links into this tab still mount its root underneath, so Back and re-tapping the tab
// return to it. The Stack prop alone doesn't apply to deep-linked state.
export const unstable_settings = {
  anchor: "index",
};

export default function WishlistsStackLayout() {
  return (
    <Stack
      initialRouteName="index"
      screenOptions={{
        headerShown: false,
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="discover" options={{ animation: detailScreenAnimation }} />
      <Stack.Screen name="[id]" options={{ animation: detailScreenAnimation }} />
    </Stack>
  );
}
