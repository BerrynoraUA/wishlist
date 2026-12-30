import { useAppReady } from "@/components/splash/animated-splash";
import { syncLayoutDirection } from "@/lib/rtl";
import {
  markShowcaseRequestReady,
  readShowcaseRequest,
  requestShowcaseOverlay,
  SHOWCASE_ENABLED,
} from "@/lib/showcase/showcase-control";
import { retryShowcaseOperation } from "@/lib/showcase/showcase-retry";
import { useAuth } from "@/providers/auth-provider";
import { supabase } from "@wishlist/backend/supabase/native";
import {
  showcasePageIsSignedOut,
  showcaseSceneMatchesPathname,
  showcaseSceneOverlay,
  showcaseSceneRoute,
  type ShowcasePage,
  type ShowcaseRequest,
} from "@wishlist/backend/supabase/showcase/constants";
import {
  getShowcaseLocale,
  normalizeShowcaseLocale,
  setShowcaseLocale,
} from "@wishlist/backend/supabase/showcase/localization";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "expo-router";
import { useLocale, useSetLocale } from "gt-react-native";
import * as React from "react";
import { DevSettings, Keyboard, View } from "react-native";

const SCENE_POLL_INTERVAL_MS = 250;
const SETTLE_DELAY_MS = 600;

/**
 * Drives app-store capture without adding any screenshot-only UI: it navigates the
 * production routes to the scene the runner asked for and reports readiness once that
 * route has stopped fetching. The account it photographs comes from the showcase
 * Supabase stand-in, so it is signed in from the first frame; it signs out only for the
 * auth pages, which redirect any signed-in visitor. Renders nothing outside showcase
 * builds.
 */
export function ShowcaseCaptureCoordinator() {
  if (!SHOWCASE_ENABLED) return null;

  return <ActiveShowcaseCaptureCoordinator />;
}

function ActiveShowcaseCaptureCoordinator() {
  const router = useRouter();
  const locale = useLocale();
  const setLocale = useSetLocale();
  const pathname = usePathname();
  const { session, signOut } = useAuth();
  const appReady = useAppReady();
  const queryClient = useQueryClient();
  const fetchingCount = useIsFetching();
  const [request, setRequest] = React.useState<ShowcaseRequest | null>(null);
  const [readyScene, setReadyScene] = React.useState<ShowcasePage | null>(null);
  const [dataLocale, setDataLocale] = React.useState(() => getShowcaseLocale());

  React.useEffect(() => {
    let cancelled = false;

    const poll = async () => {
      const next = await readShowcaseRequest().catch(() => null);
      // Polls overlap, so a slow response can carry an older request. Ids only grow.
      if (!cancelled && next)
        setRequest((current) => (current && current.id >= next.id ? current : next));
    };

    void poll();
    const interval = setInterval(() => void poll(), SCENE_POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  const requestedLocale = request?.locale;
  const targetDataLocale = requestedLocale ? normalizeShowcaseLocale(requestedLocale) : "en";
  const localeMatches =
    (requestedLocale === undefined || requestedLocale === locale) &&
    dataLocale === targetDataLocale;

  React.useEffect(() => {
    if (!requestedLocale) return;
    if (syncLayoutDirection(requestedLocale)) {
      DevSettings.reload();
      return;
    }
    if (requestedLocale !== locale) setLocale(requestedLocale);
  }, [requestedLocale, locale, setLocale]);

  React.useEffect(() => {
    if (dataLocale === targetDataLocale) return;
    setShowcaseLocale(targetDataLocale);
    setDataLocale(targetDataLocale);
    void queryClient.invalidateQueries();
  }, [dataLocale, queryClient, targetDataLocale]);

  const requestedScene = request?.scene ?? null;
  const onRequestedRoute = requestedScene
    ? showcaseSceneMatchesPathname(requestedScene, pathname)
    : false;

  const wantsSignedOut = requestedScene ? showcasePageIsSignedOut(requestedScene) : false;
  const sessionMatches = Boolean(session) !== wantsSignedOut;

  React.useEffect(() => {
    if (!requestedScene || sessionMatches) return;
    if (wantsSignedOut) void signOut();
    else void supabase.auth.signInWithPassword({ email: "showcase", password: "showcase" });
  }, [requestedScene, sessionMatches, signOut, wantsSignedOut]);

  // Keyed on the pathname too: signing back in fires the app's own redirect to the tabs,
  // which can land after this navigation and must be overridden again.
  React.useEffect(() => {
    if (!sessionMatches || !requestedScene || onRequestedRoute) return;
    router.replace(showcaseSceneRoute(requestedScene) as never);
  }, [onRequestedRoute, pathname, requestedScene, router, sessionMatches]);

  const overlay = requestedScene ? showcaseSceneOverlay(requestedScene) : null;

  // Opened only once the route underneath is in place, and withdrawn as soon as the
  // runner moves on, so a sheet never lingers into the next scene's capture.
  React.useEffect(() => {
    requestShowcaseOverlay(onRequestedRoute ? overlay : null);
  }, [onRequestedRoute, overlay]);

  const settled =
    localeMatches && sessionMatches && appReady && onRequestedRoute && fetchingCount === 0;

  React.useEffect(() => {
    if (!request || !settled) {
      setReadyScene(null);
      return;
    }
    // Nothing in a capture should show a keyboard, and Android restores one when a
    // search field on a previous scene held focus.
    Keyboard.dismiss();

    let cancelled = false;
    let renderFrame: number | null = null;
    let readyFrame: number | null = null;
    const settleTimer = setTimeout(() => {
      renderFrame = requestAnimationFrame(() => {
        readyFrame = requestAnimationFrame(() => {
          void retryShowcaseOperation(() => markShowcaseRequestReady(request), {
            isCancelled: () => cancelled,
          });
          if (!cancelled) setReadyScene(request.scene);
        });
      });
    }, SETTLE_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimeout(settleTimer);
      if (renderFrame !== null) cancelAnimationFrame(renderFrame);
      if (readyFrame !== null) cancelAnimationFrame(readyFrame);
    };
  }, [request, settled]);

  if (!readyScene) return null;

  // Kept for on-device debugging of a stuck capture; invisible in the screenshot.
  return (
    <View
      pointerEvents="none"
      testID={`showcase-ready-${readyScene}`}
      style={{ position: "absolute", width: 1, height: 1, opacity: 0.01 }}
    />
  );
}
