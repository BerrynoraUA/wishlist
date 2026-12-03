import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { placeGuideCard, placeGuideTooltip, type VerticalSpan } from "./guide-layout";
import { GuideHint, GuideHintBody, guideEntering, type GuideHintContent } from "./guide-hint";
import {
  useGuideTargetMeasurement,
  type RegisteredGuideTarget,
} from "./use-guide-target-measurement";
import { GuidePulseBorder } from "@/components/user-guide/guide-pulse-border";
import { useProfile, useUpdateUserGuideStep } from "@/hooks/use-settings";
import { PREFERENCE_KEYS, preferencesStorage } from "@/lib/storage";
import { physicalLeft } from "@/lib/rtl";
import { useAuth } from "@/providers/auth-provider";
import { Portal } from "@rn-primitives/portal";
import { router, usePathname } from "expo-router";
import { useGT } from "gt-react-native";
import { X } from "lucide-react-native";
import * as React from "react";
import {
  AccessibilityInfo,
  BackHandler,
  Keyboard,
  ScrollView,
  View,
  type LayoutChangeEvent,
  type LayoutRectangle,
  useWindowDimensions,
} from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  USER_GUIDE_COMPLETE_STEP,
  USER_GUIDE_STEP_IDS,
  getUserGuideSegmentForStep,
  getUserGuideSegments,
  getNextUserGuideStep,
  getUserGuideSteps,
  matchesUserGuideRoute,
  type UserGuideSegment,
  type UserGuideStep,
} from "./user-guide-config";

type UserGuideContextValue = {
  active: boolean;
  /** True until the profile says whether the guide runs. */
  loading: boolean;
  completedStep: number;
  currentStep: UserGuideStep | null;
  currentSegment: UserGuideSegment | null;
  completeStep: (step: number) => void;
  completeCurrentStep: () => void;
  handleTabPress: (name: string) => void;
  setGuideSurface: (surface: GuideSurface | null) => void;
};

type GuideSurface = {
  stepId: number;
  targetId: string | null;
  mode: "menu" | "sheet" | "hidden";
};

type ActiveGuideTarget = {
  ref: RegisteredGuideTarget["ref"];
  key: string;
  hint: GuideHintContent;
  placement: NonNullable<ReturnType<typeof placeGuideTooltip>> | null;
  onHintLayout: (event: LayoutChangeEvent) => void;
  left: number;
};

type UserGuideTargetRegistrationValue = {
  activeTargetId: string | null;
  registerTarget: (id: string, target: RegisteredGuideTarget) => () => void;
  requestMeasure: () => void;
  requestLayoutMeasure: () => void;
};

const UserGuideContext = React.createContext<UserGuideContextValue>({
  active: false,
  loading: false,
  completedStep: 0,
  currentStep: null,
  currentSegment: null,
  completeStep: () => {},
  completeCurrentStep: () => {},
  handleTabPress: () => {},
  setGuideSurface: () => {},
});

const UserGuideTargetRegistrationContext = React.createContext<UserGuideTargetRegistrationValue>({
  activeTargetId: null,
  registerTarget: () => () => {},
  requestMeasure: () => {},
  requestLayoutMeasure: () => {},
});
const UserGuideActiveTargetContext = React.createContext<ActiveGuideTarget | null>(null);

function normalizeCompletedStep(step: number | null | undefined): number {
  if (!Number.isFinite(step)) return 0;
  return Math.max(0, Math.min(USER_GUIDE_COMPLETE_STEP, Number(step)));
}

/**
 * Skips the guide machinery outright for users who already finished it — no profile
 * query, no translated step config, no measuring, no overlay. Both contexts default to
 * inert values, so everything downstream keeps working without a provider.
 *
 * The decision is latched at mount and deliberately never re-read. Flipping it later
 * would swap the element type rendered here and remount the entire app below it, which
 * costs far more than the guide ever does. Mounting inside the per-account subtree in
 * `app/_layout.tsx` means each account gets a fresh, correct decision.
 */
export function UserGuideProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const [skip] = React.useState(
    () =>
      Boolean(userId) &&
      preferencesStorage.getBoolean(PREFERENCE_KEYS.userGuideCompleted(userId!)) === true,
  );

  if (skip) return <>{children}</>;

  return <ActiveUserGuideProvider>{children}</ActiveUserGuideProvider>;
}

function ActiveUserGuideProvider({ children }: { children: React.ReactNode }) {
  const t = useGT();
  const pathname = usePathname();
  const { user } = useAuth();
  const profileQuery = useProfile();
  const updateGuideStep = useUpdateUserGuideStep();
  const insets = useSafeAreaInsets();
  const { top: insetTop, bottom: insetBottom, left: insetLeft, right: insetRight } = insets;
  const { width, height, fontScale } = useWindowDimensions();
  const [confirmCloseOpen, setConfirmCloseOpen] = React.useState(false);
  const [hintLayout, setHintLayout] = React.useState<{ key: string; height: number } | null>(null);
  const [sequence, setSequence] = React.useState({ stepId: 0, index: 0 });
  const [guideSurface, setGuideSurfaceState] = React.useState<GuideSurface | null>(null);
  const setGuideSurface = React.useCallback((surface: GuideSurface | null) => {
    setGuideSurfaceState((current) =>
      current?.stepId === surface?.stepId &&
      current?.targetId === surface?.targetId &&
      current?.mode === surface?.mode
        ? current
        : surface,
    );
  }, []);
  const guideSteps = React.useMemo(() => getUserGuideSteps(t), [t]);
  const guideSegments = React.useMemo(() => getUserGuideSegments(t), [t]);

  const completedStep = normalizeCompletedStep(profileQuery.data?.userGuideStep);
  const active = Boolean(user?.id && profileQuery.data) && completedStep < USER_GUIDE_COMPLETE_STEP;
  const loading = Boolean(user?.id) && profileQuery.isPending;
  const currentStep = active ? (getNextUserGuideStep(guideSteps, completedStep) ?? null) : null;
  const currentSegment = currentStep
    ? (getUserGuideSegmentForStep(guideSegments, currentStep.id) ?? null)
    : null;
  const routeMatchesCurrentSegment = Boolean(
    currentSegment && matchesUserGuideRoute(pathname, currentSegment.route),
  );
  const sequenceIndex = sequence.stepId === currentStep?.id ? sequence.index : 0;
  const activeSequenceTarget = currentStep?.sequenceTargets?.[sequenceIndex] ?? null;
  const currentSurface = guideSurface?.stepId === currentStep?.id ? guideSurface : null;
  const activeTargetId =
    currentSurface?.mode === "hidden"
      ? null
      : (currentSurface?.targetId ??
        activeSequenceTarget?.targetId ??
        currentStep?.targetId ??
        null);
  const hasSequence =
    Boolean(currentStep?.sequenceTargets) && !activeSequenceTarget?.actionRequired;
  const shouldRenderGuide = Boolean(
    active && currentStep && currentSegment && routeMatchesCurrentSegment,
  );
  const overlayShown =
    shouldRenderGuide && currentSurface?.mode !== "menu" && currentSurface?.mode !== "hidden";
  const presentationKey = `${pathname}:${currentStep?.id}:${sequenceIndex}:${activeTargetId}`;
  const bounds = React.useMemo(
    () => ({
      left: insetLeft + 12,
      right: width - insetRight - 12,
      top: insetTop + 8,
      bottom: height - insetBottom - 8,
    }),
    [height, insetBottom, insetLeft, insetRight, insetTop, width],
  );
  // The identity changes on a new step, route, or viewport, even if a target id repeats.
  // UIKit chooses the tab bar posture and item positions. Its triggers expose no view refs.
  const nativeTab = process.env.EXPO_OS === "ios" && activeTargetId?.startsWith("nav-");
  const scope = React.useMemo(
    () =>
      overlayShown && activeTargetId && !nativeTab ? { targetId: activeTargetId, bounds } : null,
    [activeTargetId, bounds, overlayShown, presentationKey, fontScale, nativeTab],
  );
  const {
    measurement,
    awaitingMeasurement,
    getTarget,
    registerTarget,
    requestMeasure,
    requestLayoutMeasure,
  } = useGuideTargetMeasurement(scope);

  React.useEffect(() => {
    if (currentSurface?.mode !== "sheet") return;
    const show = Keyboard.addListener("keyboardDidShow", requestLayoutMeasure);
    const hide = Keyboard.addListener("keyboardDidHide", requestLayoutMeasure);
    return () => {
      show.remove();
      hide.remove();
    };
  }, [currentSurface?.mode, requestLayoutMeasure]);

  // Mirror completion on-device so the next launch can skip this provider entirely.
  const userId = user?.id;
  React.useEffect(() => {
    if (!userId || !profileQuery.data) return;
    if (completedStep < USER_GUIDE_COMPLETE_STEP) return;
    preferencesStorage.set(PREFERENCE_KEYS.userGuideCompleted(userId), true);
  }, [completedStep, profileQuery.data, userId]);

  const progress = React.useMemo(() => {
    if (!currentSegment || !currentStep) return { label: "", percent: 0 };
    if (currentSegment.id === "discover" && currentStep.sequenceTargets?.length) {
      const localStep = sequenceIndex + 1;
      const total = currentStep.sequenceTargets.length;
      return {
        label: t("Step {current} of {total}", { current: localStep, total }),
        percent: Math.max(0, Math.min(100, (localStep / total) * 100)),
      };
    }

    const currentIndex = currentSegment.stepIds.indexOf(currentStep.id);
    const localStep = currentIndex === -1 ? 1 : currentIndex + 1;
    const total = currentSegment.stepIds.length;
    return {
      label: t("Step {current} of {total}", { current: localStep, total }),
      percent: Math.max(0, Math.min(100, (localStep / total) * 100)),
    };
  }, [currentSegment, currentStep, sequenceIndex, t]);

  const completeStep = React.useCallback(
    (step: number) => {
      if (
        !active ||
        step !== currentStep?.id ||
        step <= completedStep ||
        step > USER_GUIDE_COMPLETE_STEP
      ) {
        return;
      }
      updateGuideStep.mutate(step);
    },
    // `mutate` is stable; depending on the whole mutation object would rebuild this
    // callback on every render, and it reaches list `renderItem`s through the context.
    [active, completedStep, currentStep?.id, updateGuideStep.mutate],
  );

  const completeCurrentStep = React.useCallback(() => {
    if (!currentStep || currentStep.actionRequired || currentStep.sequenceTargets) return;
    completeStep(currentStep.id);
  }, [completeStep, currentStep]);

  const skipCurrentStep = React.useCallback(() => {
    if (!currentStep) return;
    completeStep(currentStep.id);
  }, [completeStep, currentStep]);

  const advanceSequence = React.useCallback(() => {
    if (!currentStep?.sequenceTargets?.length) return;

    if (sequenceIndex >= currentStep.sequenceTargets.length - 1) {
      if (currentStep.sequenceTargets[sequenceIndex]?.actionRequired) return;
      completeStep(currentStep.id);
      return;
    }

    const nextIndex = Math.min(sequenceIndex + 1, currentStep.sequenceTargets.length - 1);
    const nextSequenceTarget = currentStep.sequenceTargets[nextIndex];

    if (nextSequenceTarget?.activateOnNext) {
      getTarget(nextSequenceTarget.targetId)?.activate?.();
    }

    setSequence({ stepId: currentStep.id, index: nextIndex });
  }, [completeStep, currentStep, getTarget, sequenceIndex]);

  const handleTabPress = React.useCallback(
    (name: string) => {
      if (!currentStep) return;
      if (name === "friends" && currentStep.targetId === "nav-friends") {
        completeStep(currentStep.id);
      } else if (
        name === "wishlists" &&
        currentStep.id === USER_GUIDE_STEP_IDS.reviewFriendRequests &&
        activeSequenceTarget?.targetId === "nav-wishlists"
      ) {
        completeStep(currentStep.id);
      }
    },
    [activeSequenceTarget?.targetId, completeStep, currentStep],
  );

  const handleFinishGuide = React.useCallback(() => {
    updateGuideStep.mutate(USER_GUIDE_COMPLETE_STEP, {
      onSuccess: () => setConfirmCloseOpen(false),
    });
  }, [updateGuideStep.mutate]);

  React.useEffect(() => {
    if (active && progress.label) {
      AccessibilityInfo.announceForAccessibility(progress.label);
    }
  }, [active, progress.label]);

  const contextValue = React.useMemo<UserGuideContextValue>(
    () => ({
      active,
      loading,
      completedStep,
      currentStep,
      currentSegment,
      completeStep,
      completeCurrentStep,
      handleTabPress,
      setGuideSurface,
    }),
    [
      active,
      loading,
      completedStep,
      completeCurrentStep,
      completeStep,
      currentSegment,
      currentStep,
      handleTabPress,
      setGuideSurface,
    ],
  );

  // Android Back on a tab root would leave the app mid-guide. While the overlay shows,
  // Back steps back through a sequence, then asks to finish the guide. Screens that can
  // go back still do, and sheets, menus and dialogs handle Back before this runs.
  const handleHardwareBack = React.useEffectEvent(() => {
    const previous = currentStep?.sequenceTargets?.[sequenceIndex - 1];
    if (currentStep && previous) {
      if (previous.activateOnNext) getTarget(previous.targetId)?.activate?.();
      setSequence({ stepId: currentStep.id, index: sequenceIndex - 1 });
      return true;
    }
    if (router.canGoBack()) return false;
    setConfirmCloseOpen(true);
    return true;
  });
  React.useEffect(() => {
    if (process.env.EXPO_OS !== "android" || !overlayShown) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () =>
      handleHardwareBack(),
    );
    return () => subscription.remove();
  }, [overlayShown]);
  const visibleBox = measurement?.rect;
  const target = measurement?.target;
  const placement =
    visibleBox && target
      ? placeGuideTooltip({
          target: visibleBox,
          bounds,
          footer: target.footer,
          preferredSide: target.preferredSide,
          horizontalOffset: target.horizontalOffset,
          verticalOffset: target.verticalOffset,
          minHeight: hasSequence ? 72 : 32,
        })
      : null;
  const tooltipText =
    !currentSurface && currentStep?.id === USER_GUIDE_STEP_IDS.createWishlist
      ? t("Tap + and choose New Wishlist.")
      : !currentSurface && currentStep?.id === USER_GUIDE_STEP_IDS.createItem
        ? t("Tap + and choose New Wish.")
        : (activeSequenceTarget?.tooltip ?? currentStep?.tooltip ?? "");
  const hint: GuideHintContent = {
    text: tooltipText,
    next: hasSequence
      ? {
          onPress: advanceSequence,
          pending: updateGuideStep.isPending,
          last: sequenceIndex >= (currentStep?.sequenceTargets?.length ?? 0) - 1,
        }
      : null,
  };
  const hintKey = `${presentationKey}:${fontScale}:${placement?.width}:${tooltipText}`;
  const handleHintLayout = React.useCallback(
    (event: LayoutChangeEvent) => {
      const height = Math.round(event.nativeEvent.layout.height);
      setHintLayout((current) =>
        current?.key === hintKey && current.height === height ? current : { key: hintKey, height },
      );
    },
    [hintKey],
  );
  const activeGuideTarget: ActiveGuideTarget | null =
    target && visibleBox
      ? {
          ref: target.ref,
          key: presentationKey,
          hint,
          placement: target.attachedTooltip ? placement : null,
          onHintLayout: handleHintLayout,
          left: placement ? placement.left - visibleBox.x : 0,
        }
      : null;
  const hintHeight = Math.min(
    placement?.maxHeight ?? 0,
    hintLayout?.key === hintKey ? hintLayout.height : hasSequence ? 78 : 44,
  );
  const cardAvoid: VerticalSpan | null = visibleBox
    ? {
        top: visibleBox.y - (placement?.side === "top" ? placement.gap + hintHeight : 0),
        bottom:
          visibleBox.y +
          visibleBox.height +
          (placement?.side === "bottom" ? placement.gap + hintHeight : 0),
      }
    : null;
  const registrationValue = React.useMemo<UserGuideTargetRegistrationValue>(
    () => ({
      activeTargetId: shouldRenderGuide ? activeTargetId : null,
      registerTarget,
      requestMeasure,
      requestLayoutMeasure,
    }),
    [activeTargetId, registerTarget, requestLayoutMeasure, requestMeasure, shouldRenderGuide],
  );

  return (
    <UserGuideContext.Provider value={contextValue}>
      <UserGuideTargetRegistrationContext.Provider value={registrationValue}>
        <UserGuideActiveTargetContext.Provider value={activeGuideTarget}>
          {children}
        </UserGuideActiveTargetContext.Provider>
        {overlayShown && currentStep && currentSegment && currentSurface?.mode !== "sheet" ? (
          <Portal name="user-guide-overlay">
            <View className="absolute inset-0" pointerEvents="box-none" style={{ zIndex: 9999 }}>
              {visibleBox && target?.portalHighlight ? <GuideHighlight box={visibleBox} /> : null}
              {visibleBox && placement && target?.attachedTooltip === false ? (
                <GuideHint
                  key={presentationKey}
                  hint={hint}
                  style={{
                    ...physicalLeft(placement.left),
                    ...(placement.side === "top"
                      ? { bottom: height - visibleBox.y + placement.gap }
                      : { top: visibleBox.y + visibleBox.height + placement.gap }),
                    width: placement.width,
                    maxHeight: placement.maxHeight,
                    zIndex: 80,
                  }}
                  arrowLeft={placement.arrowLeft}
                  side={placement.side}
                  onLayout={handleHintLayout}
                />
              ) : null}
              <GuideCard
                avoid={cardAvoid}
                bottomRight={
                  !activeTargetId?.startsWith("nav-") &&
                  (pathname === "/friends" || pathname.startsWith("/wishlists/"))
                }
                lowerCenter={
                  pathname === "/wishlists" || Boolean(activeTargetId?.startsWith("nav-"))
                }
                segmentTitle={currentSegment.title}
                stepTitle={currentStep.title}
                progressLabel={progress.label}
                progressPercent={progress.percent}
                presentationKey={presentationKey}
                fallbackHint={placement || awaitingMeasurement ? null : hint}
                pending={updateGuideStep.isPending}
                onClose={() => setConfirmCloseOpen(true)}
                onSkip={skipCurrentStep}
              />
            </View>
          </Portal>
        ) : null}
        <AlertDialog open={confirmCloseOpen} onOpenChange={setConfirmCloseOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("Finish user guide?")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("You can continue using Wishlane without guide steps.")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>
                <Text>{t("Cancel")}</Text>
              </AlertDialogCancel>
              <AlertDialogAction onPress={handleFinishGuide}>
                <Text>{t("Finish guide")}</Text>
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </UserGuideTargetRegistrationContext.Provider>
    </UserGuideContext.Provider>
  );
}

function GuideHighlight({ box }: { box: LayoutRectangle }) {
  return (
    <View
      pointerEvents="none"
      className="absolute"
      style={{
        height: box.height,
        ...physicalLeft(box.x),
        top: box.y,
        width: box.width,
      }}
    >
      <GuidePulseBorder borderRadius={999} />
    </View>
  );
}

function GuideCard({
  avoid,
  bottomRight,
  fallbackHint,
  lowerCenter,
  onClose,
  onSkip,
  pending,
  progressLabel,
  progressPercent,
  presentationKey,
  segmentTitle,
  stepTitle,
}: {
  avoid: VerticalSpan | null;
  bottomRight: boolean;
  fallbackHint: GuideHintContent | null;
  lowerCenter: boolean;
  onClose: () => void;
  onSkip: () => void;
  pending: boolean;
  progressLabel: string;
  progressPercent: number;
  presentationKey: string;
  segmentTitle: string;
  stepTitle: string;
}) {
  const t = useGT();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const safeWidth = width - insets.left - insets.right;
  const [cardHeight, setCardHeight] = React.useState<number | null>(null);
  const cardWidth = Math.max(0, Math.min(safeWidth - 24, bottomRight ? 280 : 300));
  // The lowest the card goes: just above the tab bar.
  const lowestBottom = Math.min(
    Math.max(insets.bottom + 86, 96),
    insets.bottom + (height - insets.top - insets.bottom) / 3,
  );
  const minTop = insets.top + 8;
  const maxBottom = height - lowestBottom;
  const defaultBottom = bottomRight
    ? lowestBottom
    : lowerCenter
      ? Math.max(insets.bottom + 180, 190)
      : null;
  const top =
    cardHeight === null
      ? 0
      : placeGuideCard({
          avoid,
          cardHeight,
          defaultTop:
            defaultBottom === null
              ? Math.max(insets.top + 72, height * 0.5 - 88)
              : height - defaultBottom - cardHeight,
          maxBottom,
          minTop,
        });

  return (
    <View
      className="absolute rounded-lg border border-border bg-card-bg shadow-xl"
      pointerEvents={cardHeight === null ? "none" : "auto"}
      accessibilityElementsHidden={cardHeight === null}
      importantForAccessibility={cardHeight === null ? "no-hide-descendants" : "auto"}
      onLayout={(event) => {
        const next = Math.round(event.nativeEvent.layout.height);
        setCardHeight((current) => (current === next ? current : next));
      }}
      style={{
        elevation: 60,
        ...physicalLeft(
          bottomRight || lowerCenter
            ? width - insets.right - 12 - cardWidth
            : insets.left + (safeWidth - cardWidth) / 2,
        ),
        maxHeight: Math.max(0, maxBottom - minTop),
        // Hidden for the first layout pass, until its height is known.
        opacity: cardHeight === null ? 0 : 1,
        top,
        width: cardWidth,
        zIndex: 60,
      }}
    >
      <ScrollView
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerClassName="gap-3 p-3"
      >
        <View className="flex-row items-start justify-between gap-3">
          <View className="min-w-0 flex-1 gap-1">
            <Text className="text-xs font-extrabold text-text">{segmentTitle}</Text>
            <Text
              accessibilityLiveRegion="polite"
              className="text-xs font-semibold text-text-muted"
            >
              {progressLabel}
            </Text>
          </View>
          <Button
            variant="outline"
            size="icon"
            accessibilityLabel={t("Close user guide")}
            onPress={onClose}
            hitSlop={8}
            className="size-8 rounded-md"
          >
            <Icon as={X} className="size-4 text-text" />
          </Button>
        </View>
        <View className="h-1 overflow-hidden rounded-full bg-border-light">
          <View className="h-full rounded-full bg-brand" style={{ width: `${progressPercent}%` }} />
        </View>
        <View className="flex-row items-center justify-between gap-3">
          <Animated.View key={presentationKey} entering={guideEntering} className="min-w-0 flex-1">
            <Text className="text-sm font-bold text-text">{stepTitle}</Text>
          </Animated.View>
          <Button variant="secondary" size="sm" disabled={pending} onPress={onSkip}>
            <Text>{t("Skip")}</Text>
          </Button>
        </View>
        {fallbackHint ? (
          <Animated.View key={`hint:${presentationKey}`} entering={guideEntering} className="gap-2">
            <GuideHintBody {...fallbackHint} />
          </Animated.View>
        ) : null}
      </ScrollView>
    </View>
  );
}

export function useUserGuide() {
  return React.useContext(UserGuideContext);
}

export function useUserGuideStepCompletion(step: number) {
  const { completeStep } = useUserGuide();
  return React.useCallback(() => completeStep(step), [completeStep, step]);
}

export function useUserGuideTargetRegistration() {
  return React.useContext(UserGuideTargetRegistrationContext);
}

export function useUserGuideActiveTarget() {
  return React.useContext(UserGuideActiveTargetContext);
}
