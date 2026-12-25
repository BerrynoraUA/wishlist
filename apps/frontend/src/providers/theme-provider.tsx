"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "gt-next";
import { useSetLocale } from "gt-next/client";
import { getCurrentUser } from "@/api/user";
import { upsertKnownAccount } from "@/lib/known-accounts";
import {
  buildAccentCookie,
  buildResolvedThemeCookie,
  buildThemeCookie,
  getAccentInlineStyles,
  resolveThemePreference,
  type ResolvedTheme,
} from "@/lib/theme";
import { useSettings, useUpdateSettings } from "@/hooks/use-settings";
import type { ThemePreference } from "@/types/settings";
import type { WishlistAccent } from "@/types/wishlist";

function applyAccentTokens(accent: WishlistAccent, resolvedTheme: ResolvedTheme) {
  for (const [name, value] of Object.entries(getAccentInlineStyles(accent, resolvedTheme))) {
    document.documentElement.style.setProperty(name, value);
  }
}

type AppThemeContextValue = {
  persistedTheme: ThemePreference;
  activeTheme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setTemporaryTheme: (theme: ResolvedTheme) => void;
  setPersistedTheme: (theme: ThemePreference) => void;
};

const AppThemeContext = createContext<AppThemeContextValue | null>(null);

export function useAppTheme() {
  const context = useContext(AppThemeContext);
  if (!context) throw new Error("useAppTheme must be used within Providers");
  return context;
}

export function ThemeProvider({
  children,
  initialTheme,
  initialResolvedTheme,
  initialAccent,
}: {
  children: React.ReactNode;
  initialTheme: ThemePreference;
  initialResolvedTheme: ResolvedTheme;
  initialAccent: number;
}) {
  const { data: settings } = useSettings();
  const { mutate: mutateSettings } = useUpdateSettings();
  const locale = useLocale();
  const setLocale = useSetLocale();
  const localeSyncedRef = useRef(false);
  const [pendingPersistedTheme, setPendingPersistedTheme] = useState<ThemePreference | null>(null);
  const [temporaryTheme, setTemporaryTheme] = useState<ResolvedTheme | null>(null);
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(initialResolvedTheme);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemTheme(mq.matches ? "dark" : "light");
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const persistedTheme = pendingPersistedTheme ?? settings?.theme ?? initialTheme;
  const activeTheme = temporaryTheme ?? persistedTheme;
  const resolvedTheme = resolveThemePreference(activeTheme, systemTheme);
  const accent = settings?.default_accent ?? (initialAccent as WishlistAccent);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", resolvedTheme);
    document.documentElement.style.colorScheme = resolvedTheme;
    document.cookie = buildThemeCookie(persistedTheme);
    document.cookie = buildResolvedThemeCookie(resolvedTheme);
  }, [persistedTheme, resolvedTheme]);

  useEffect(() => {
    applyAccentTokens(accent, resolvedTheme);
    document.cookie = buildAccentCookie(accent);
  }, [accent, resolvedTheme]);

  useEffect(() => {
    if (settings?.default_accent === undefined || settings?.default_accent === null) return;
    getCurrentUser()
      .then((user) => {
        if (!user?.id) return;
        upsertKnownAccount({
          userId: user.id,
          defaultAccent: settings.default_accent,
          themePreference: settings.theme,
          preferredLocale: settings.preferred_locale,
        });
      })
      .catch(() => {});
  }, [settings?.default_accent, settings?.theme, settings?.preferred_locale]);

  // Sync the UI language to the account's preferred_locale once per page load — mirrors
  // theme/accent, but only on the first mismatch so it doesn't fight a manual switch made
  // later in the same session (that switch already updates settings.preferred_locale itself).
  useEffect(() => {
    if (localeSyncedRef.current) return;
    if (!settings?.preferred_locale) return;
    localeSyncedRef.current = true;
    if (settings.preferred_locale === locale) return;
    setLocale(settings.preferred_locale);
  }, [settings?.preferred_locale, locale, setLocale]);

  const value = useMemo<AppThemeContextValue>(
    () => ({
      persistedTheme,
      activeTheme,
      resolvedTheme,
      setTemporaryTheme,
      setPersistedTheme: (theme) => {
        setPendingPersistedTheme(theme);
        setTemporaryTheme(null);
        mutateSettings(
          { theme },
          {
            onSettled: () => {
              setPendingPersistedTheme(null);
            },
          },
        );
      },
    }),
    [activeTheme, mutateSettings, persistedTheme, resolvedTheme],
  );

  return <AppThemeContext.Provider value={value}>{children}</AppThemeContext.Provider>;
}
