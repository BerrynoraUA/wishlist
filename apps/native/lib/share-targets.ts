/**
 * Apps the wishlist share sheet offers when they are installed. The OS only answers the
 * installed check for apps declared in app.json (`react-native-share` writes the iOS
 * `LSApplicationQueriesSchemes` and Android `<queries>`), so an undeclared app never shows.
 */
export const APP_SHARE_TARGETS = [
  { key: "whatsapp", url: "whatsapp://send", packageName: "com.whatsapp" },
  { key: "story", url: "instagram-stories://share", packageName: "com.instagram.android" },
  { key: "telegram", url: "tg://msg", packageName: "org.telegram.messenger" },
] as const;
