import Constants from "expo-constants";

// app.config.ts stamps the build variant into `extra`. Anything that is not
// explicitly production (dev clients, staging TestFlight builds) counts as internal.
export const isProductionBuild = Constants.expoConfig?.extra?.appVariant === "production";
