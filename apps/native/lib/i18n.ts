import { initializeGT } from "gt-react-native";
import gtConfig from "../gt.config.json";
import { loadTranslations } from "../loadTranslations";

// Initialize after the Intl polyfills and before Expo Router loads any routes.
initializeGT({
  ...gtConfig,
  // EXPO_PUBLIC_* values are inlined into the bundle; keep the dev key out of release builds.
  devApiKey: __DEV__ ? process.env.EXPO_PUBLIC_GT_DEV_API_KEY : undefined,
  projectId: process.env.EXPO_PUBLIC_GT_PROJECT_ID,
  loadTranslations,
});
