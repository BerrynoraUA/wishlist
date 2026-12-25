import { deactivateCurrentPushToken } from "@/api/notifications";
import { deleteAccount } from "@/api/settings";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { SignInCancelledError } from "@/lib/auth-errors";
import { removeKnownAccount } from "@/lib/known-accounts";
import { queryCachePersister } from "@/lib/query-persister";
import type { SupabaseUser } from "@wishlist/backend/supabase";
import { readStoredNativeSession } from "@wishlist/backend/supabase/native";
import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { GTProvider, useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";

/** Renders outside the app's providers, which stay unmounted while the user is blocked. */
export function AgeBlockedScreen() {
  return (
    <GTProvider>
      <AgeBlockedContent />
    </GTProvider>
  );
}

function AgeBlockedContent() {
  const t = useGT();
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    void readStoredNativeSession()
      .then((session) => {
        if (!session) return;
        if (active) setUser(session.user);
        // Otherwise this device keeps getting the account's notifications.
        return deactivateCurrentPushToken();
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // Deleting is offered, never automatic: the signed-in account can belong to a parent
  // who shares this device.
  function confirmDelete({ id, email }: SupabaseUser) {
    Alert.alert(
      t("Delete Account"),
      [
        email,
        t(
          "This will permanently delete your profile, wishlists, items, friend connections, notifications, and subscription. This action cannot be undone.",
        ),
        t(
          "Subscriptions renew automatically until canceled. Cancel anytime in your {store} account settings.",
          { store: process.env.EXPO_OS === "ios" ? "App Store" : "Google Play" },
        ),
      ]
        .filter(Boolean)
        .join("\n\n"),
      [
        { text: t("Cancel"), style: "cancel" },
        {
          text: t("Delete My Account"),
          style: "destructive",
          onPress: () => void handleDelete(id),
        },
      ],
    );
  }

  async function handleDelete(userId: string) {
    setDeleting(true);
    try {
      await deleteAccount();
      await queryCachePersister.removeClient();
      await removeKnownAccount(userId);
      setUser(null);
    } catch (error) {
      if (error instanceof SignInCancelledError) return;
      Alert.alert(t("Delete account failed"), error instanceof Error ? error.message : undefined);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <View className="flex-1 items-center justify-center gap-6 bg-[#16111f] px-7">
      <StatusBar style="light" />
      <Image
        accessible={false}
        source={require("@/assets/images/splash-mascot.webp")}
        style={{ width: 160, height: 187 }}
        contentFit="contain"
      />
      <View className="max-w-90 gap-2">
        <Text accessibilityRole="header" className="text-center text-2xl font-bold text-white">
          {t("Wishlane is for people aged 13 and over")}
        </Text>
        <Text className="text-center text-base leading-6 text-white/80">
          {t(
            "The age range shared by this device is under 13, so you can't use Wishlane here. For help, contact support@wishlane.net.",
          )}
        </Text>
      </View>
      {user ? (
        <Button variant="destructive" disabled={deleting} onPress={() => confirmDelete(user)}>
          <Text>{deleting ? t("Deleting...") : t("Delete Account")}</Text>
        </Button>
      ) : null}
    </View>
  );
}
