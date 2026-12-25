import { AccountSettings } from "@/components/settings/account-settings";
import { AppearanceSettings } from "@/components/settings/appearance-settings";
import { FeatureIdeasSettings } from "@/components/settings/feature-ideas-settings";
import { LegalSettings } from "@/components/settings/legal-settings";
import { NotificationSettings } from "@/components/settings/notification-settings";
import { PersonalDetailsSettings } from "@/components/settings/personal-details-settings";
import { PreferencesSettings } from "@/components/settings/preferences-settings";
import {
  SettingsHero,
  SettingsHeroTapArea,
  useSettingsHero,
} from "@/components/settings/settings-hero";
import { SettingsSectionProvider } from "@/components/settings/settings-section";
import { ProfileEditSheet } from "@/components/settings/sheets/profile-edit-sheet";
import { SubscriptionSettings } from "@/components/settings/subscription-settings";
import { useAuth } from "@/providers/auth-provider";
import { useKeyboardReveal } from "@/hooks/use-keyboard-reveal";
import { useKnownAccounts } from "@/hooks/use-known-accounts";
import { useSettings, useProfile, useUpdateSettings } from "@/hooks/use-settings";
import { WishlistAccent } from "@wishlist/backend/types/wishlist";
import { toKnownAccountProvider } from "@wishlist/backend/types/known-accounts";
import type { ThemePreference } from "@wishlist/backend/types/settings";
import { SettingsSkeleton } from "@/components/ui/list-skeletons";
import { Stack, useRouter } from "expo-router";
import { useGT } from "gt-react-native";
import * as React from "react";
import { useWindowDimensions, View } from "react-native";
import { GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  NAV_TAB_BAR_BACKDROP_OFFSET,
  NAV_TAB_BAR_HEIGHT,
  useHorizontalSafeArea,
  useTabBarContentPadding,
} from "@/lib/layout";

const SETTINGS_SECTIONS = [
  "account",
  "personal-details",
  "subscription",
  "appearance",
  "preferences",
  "notifications",
  "feature-ideas",
  "legal",
] as const;

type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

// Internal feature flag: when true, only one settings section can be open at a
// time (opening one collapses the others). When false, sections open/close
// independently.
const SINGLE_OPEN_SETTINGS_SECTION = true;

// Section that starts expanded.
const DEFAULT_OPEN_SECTION: SettingsSection = "personal-details";

const MIN_BOTTOM_INSET = 8;
const SETTINGS_BOTTOM_SPACING = 24;

export default function ProfileScreen() {
  const t = useGT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const horizontal = useHorizontalSafeArea();
  const { session, signOut, user } = useAuth();
  const { rememberAccount } = useKnownAccounts();
  const { data: settings, isLoading: settingsLoading } = useSettings();
  const { data: profile, isLoading: profileLoading } = useProfile();
  const updateSettings = useUpdateSettings();
  const isLoading = settingsLoading || profileLoading;
  const [isEditingProfile, setIsEditingProfile] = React.useState(false);
  const hero = useSettingsHero({ hasPhoto: Boolean(profile?.avatar_url) });
  const keyboardReveal = useKeyboardReveal(hero);
  const androidTabBarInset =
    process.env.EXPO_OS === "android"
      ? NAV_TAB_BAR_HEIGHT / 2 -
        NAV_TAB_BAR_BACKDROP_OFFSET +
        Math.max(insets.bottom, MIN_BOTTOM_INSET)
      : 0;
  const iosContentBottomPadding = useTabBarContentPadding(SETTINGS_BOTTOM_SPACING);
  const contentBottomPadding =
    process.env.EXPO_OS === "android"
      ? NAV_TAB_BAR_HEIGHT / 2 + NAV_TAB_BAR_BACKDROP_OFFSET + SETTINGS_BOTTOM_SPACING
      : iosContentBottomPadding;

  function setThemePreference(value: ThemePreference) {
    updateSettings.mutate({ theme: value });
  }

  React.useEffect(() => {
    if (!session?.user.id || !session.user.email) return;

    const supportedProvider = toKnownAccountProvider(
      String(session.user.app_metadata?.provider ?? "email"),
    );
    const profileForSession = profile?.id === session.user.id ? profile : null;
    const settingsForSession = settings?.user_id === session.user.id ? settings : null;

    void rememberAccount({
      userId: session.user.id,
      email: session.user.email,
      displayName: profileForSession?.display_name ?? profileForSession?.nickname ?? null,
      avatarUrl: profileForSession?.avatar_url ?? null,
      provider: supportedProvider,
      providers: [supportedProvider],
      refreshToken: session.refresh_token,
      expiresAt: session.expires_at ?? null,
      defaultAccent: settingsForSession?.default_accent ?? null,
      themePreference: settingsForSession?.theme ?? null,
      lastUsedAt: Date.now(),
    });
  }, [
    profile?.avatar_url,
    profile?.display_name,
    profile?.nickname,
    rememberAccount,
    session?.access_token,
    session?.expires_at,
    session?.refresh_token,
    session?.user.email,
    session?.user.id,
    settings?.default_accent,
    settings?.theme,
  ]);

  async function handleSignOut() {
    if (!(await signOut())) return;
    router.replace("/(auth)/sign-in" as never);
  }

  function renderSection(item: SettingsSection) {
    switch (item) {
      case "account":
        return (
          <AccountSettings
            email={user?.email ?? ""}
            userId={user?.id ?? ""}
            signOut={handleSignOut}
          />
        );
      case "personal-details":
        return profile ? (
          <View {...keyboardReveal.sectionProps}>
            <PersonalDetailsSettings key={profile.id} profile={profile} />
          </View>
        ) : null;
      case "subscription":
        return <SubscriptionSettings />;
      case "notifications":
        return <NotificationSettings settings={settings} />;
      case "preferences":
        return <PreferencesSettings />;
      case "appearance":
        return (
          <AppearanceSettings
            selectedTheme={settings?.theme ?? "system"}
            selectedAccent={settings?.default_accent ?? WishlistAccent.Pink}
            selectedWishlistColor={settings?.default_wishlist_color ?? 0}
            setThemePreference={setThemePreference}
          />
        );
      case "feature-ideas":
        return <FeatureIdeasSettings />;
      case "legal":
        return <LegalSettings />;
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: t("Settings") }} />
      <View className="flex-1 bg-bg" style={{ paddingBottom: androidTabBarInset }}>
        <SettingsSectionProvider
          enabled={SINGLE_OPEN_SETTINGS_SECTION}
          defaultOpenSection={DEFAULT_OPEN_SECTION}
        >
          {/*
            A plain ScrollView, not a virtualized list: there are eight fixed
            sections, so virtualization buys nothing, and the accordions animate
            their own height via Reanimated layout transitions. FlashList caches
            item sizes and is not told about those animated height changes, so
            expanding a section left the cards overlapping each other.
          */}
          <GestureHandlerRootView style={{ flex: 1 }}>
            <GestureDetector gesture={hero.pullGesture}>
              <Animated.ScrollView
                ref={keyboardReveal.scrollRef}
                className="flex-1"
                automaticallyAdjustKeyboardInsets
                keyboardShouldPersistTaps="handled"
                {...hero.scrollProps}
              >
                {profile ? (
                  <SettingsHeroTapArea hero={hero} onPress={() => setIsEditingProfile(true)} />
                ) : null}
                <Animated.View
                  ref={keyboardReveal.contentRef}
                  pointerEvents="box-none"
                  style={[
                    {
                      paddingLeft: horizontal.left + 16,
                      paddingRight: horizontal.right + 16,
                      minHeight: windowHeight + hero.layout.dockDistance,
                      paddingTop: hero.layout.height,
                      paddingBottom: contentBottomPadding,
                    },
                    hero.contentStyle,
                  ]}
                >
                  {isLoading ? (
                    <SettingsSkeleton sections={SETTINGS_SECTIONS.length} />
                  ) : (
                    <View className="gap-4">
                      {SETTINGS_SECTIONS.map((section) => (
                        <View key={section}>{renderSection(section)}</View>
                      ))}
                    </View>
                  )}
                </Animated.View>
              </Animated.ScrollView>
            </GestureDetector>
          </GestureHandlerRootView>
        </SettingsSectionProvider>
        {isLoading ? null : (
          <SettingsHero
            hero={hero}
            avatarUrl={profile?.avatar_url ?? null}
            name={profile?.display_name ?? t("Your profile")}
            nickname={profile?.nickname ?? null}
          />
        )}
        {isEditingProfile && profile ? (
          <ProfileEditSheet profile={profile} onClose={() => setIsEditingProfile(false)} />
        ) : null}
      </View>
    </>
  );
}
