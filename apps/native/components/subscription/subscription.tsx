import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { isProductionBuild } from "@/lib/app-variant";
import { openLegalPage } from "@/lib/legal-links";
import { cn } from "@/lib/utils";
import { useSubscriptionManager } from "@/providers/subscription-provider";
import { hapticSelection } from "@/lib/haptics";
import { useGT } from "gt-react-native";
import { Check, X } from "lucide-react-native";
import React from "react";
import { ActivityIndicator, ImageBackground, Pressable, View } from "react-native";
import { PACKAGE_TYPE, type PurchasesPackage } from "react-native-purchases";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHorizontalSafeArea } from "@/lib/layout";
import type { TranslateFn } from "@/lib/translate-fn";
import { getDateTimeFormat } from "@/lib/intl";

const background = require("@/assets/images/subscription-premium-bg.jpg");

function getPlanName(plan: PurchasesPackage, t: TranslateFn) {
  switch (plan.packageType) {
    case PACKAGE_TYPE.ANNUAL:
      return t("Yearly");
    case PACKAGE_TYPE.MONTHLY:
      return t("Monthly");
    case PACKAGE_TYPE.LIFETIME:
      return t("Lifetime");
    default:
      return plan.product.title;
  }
}

function getPlanDetail(plan: PurchasesPackage, t: TranslateFn) {
  switch (plan.packageType) {
    case PACKAGE_TYPE.ANNUAL:
      return plan.product.pricePerMonthString
        ? t("{price} per month", { price: plan.product.pricePerMonthString })
        : t("Best value");
    case PACKAGE_TYPE.MONTHLY:
      return t("Billed monthly");
    case PACKAGE_TYPE.LIFETIME:
      return t("One-time purchase");
    default:
      return plan.product.description;
  }
}

function getPlanPeriod(plan: PurchasesPackage, t: TranslateFn) {
  switch (plan.packageType) {
    case PACKAGE_TYPE.ANNUAL:
      return t("year");
    case PACKAGE_TYPE.MONTHLY:
      return t("month");
    default:
      return null;
  }
}

function getSavingsBadge(plan: PurchasesPackage, packages: PurchasesPackage[], t: TranslateFn) {
  if (plan.packageType !== PACKAGE_TYPE.ANNUAL) return null;

  const monthly = packages.find((candidate) => candidate.packageType === PACKAGE_TYPE.MONTHLY);
  const monthlyYearlyPrice = monthly?.product.price ? monthly.product.price * 12 : null;

  if (!monthlyYearlyPrice || monthlyYearlyPrice <= plan.product.price) {
    return null;
  }

  const savings = Math.round((1 - plan.product.price / monthlyYearlyPrice) * 100);
  return savings > 0 ? t("SAVE {percent}%", { percent: savings }) : null;
}

function PlanOption({
  plan,
  isSelected,
  isCurrent,
  savingsBadge,
  onPress,
}: {
  plan: PurchasesPackage;
  isSelected: boolean;
  isCurrent: boolean;
  savingsBadge: string | null;
  onPress: () => void;
}) {
  const t = useGT();
  const planPeriod = getPlanPeriod(plan, t);

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: isSelected }}
      onPress={onPress}
    >
      <View
        className={cn(
          "min-h-15.5 flex-row items-center gap-3 rounded-xl border bg-black/35 px-4 py-3",
          isCurrent
            ? "border-success bg-success/15"
            : isSelected
              ? "border-white bg-white/15"
              : "border-white/15",
        )}
      >
        <View
          className={cn(
            "size-5 items-center justify-center rounded-full border-2 border-white/40",
            isSelected && "border-white",
          )}
        >
          {isSelected ? <View className="size-2.5 rounded-full bg-white" /> : null}
        </View>
        <View className="min-w-0 flex-1">
          <View className="flex-row items-center gap-2">
            <Text className="font-semibold text-white">{getPlanName(plan, t)}</Text>
            {savingsBadge ? (
              <View className="rounded-full bg-white px-2 py-0.5">
                <Text className="text-[10px] font-bold text-black">{savingsBadge}</Text>
              </View>
            ) : null}
          </View>
          <Text className="text-xs text-white/60">
            {isCurrent ? t("Current plan") : getPlanDetail(plan, t)}
          </Text>
        </View>
        <Text className="shrink-0 font-semibold text-white">
          {plan.product.priceString}
          {planPeriod ? (
            <Text className="text-xs font-normal text-white/60"> / {planPeriod}</Text>
          ) : null}
        </Text>
      </View>
    </Pressable>
  );
}

export function Subscription({
  onClose,
  onCompleted,
  className,
}: {
  onClose?: () => void;
  onCompleted?: () => void;
  className?: string;
}) {
  const t = useGT();
  const insets = useSafeAreaInsets();
  const horizontal = useHorizontalSafeArea();
  // Every bullet must be a feature that actually ships — advertising an absent one is an
  // App Store 2.3.1 rejection. Cross-check against docs/premium-features.md, which derives
  // the Free/Pro matrix from the code rather than from marketing copy.
  const premiumFeatures = [
    t("Unlimited lists & items"),
    t("Collaborator access"),
    t("Secret Santa exclusions"),
    t("Custom colors & priorities"),
  ];
  const {
    packages,
    selectedPackage,
    selectedPackageId,
    activeProductId,
    isConfigured,
    isLoading,
    isPro,
    expiresAt,
    hasExternalSubscription,
    hasManageableSubscription,
    state,
    error,
    selectPackage,
    purchaseSelectedPackage,
    restorePurchases,
    openManagement,
    refresh,
  } = useSubscriptionManager();

  const isPurchasing = state === "purchasing";
  const isRestoring = state === "restoring";
  const isBusy = isPurchasing || isRestoring;
  const hasMobileSubscription = Boolean(activeProductId);
  const isCurrentSelection =
    Boolean(activeProductId) && activeProductId === selectedPackage?.product.identifier;
  const storeUnavailable = !isLoading && (!isConfigured || packages.length === 0);
  const isPurchaseDisabled =
    !isConfigured || !selectedPackage || isCurrentSelection || hasExternalSubscription || isBusy;
  const renewalLabel = expiresAt
    ? getDateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(new Date(expiresAt))
    : null;

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  async function handlePurchase() {
    const didComplete = await purchaseSelectedPackage();
    if (didComplete) onCompleted?.();
  }

  async function handleRestore() {
    const didComplete = await restorePurchases();
    if (didComplete) onCompleted?.();
  }

  return (
    <View className={cn("flex-1 overflow-hidden bg-black", className)}>
      <ImageBackground className="flex-1" resizeMode="cover" source={background}>
        <View className="absolute inset-0 bg-black/10" />
        <View
          className="flex-1 justify-between"
          style={{
            paddingBottom: Math.max(insets.bottom, 24),
            paddingLeft: horizontal.left,
            paddingRight: horizontal.right,
          }}
        >
          <View
            className="flex-row items-center justify-between px-6"
            style={{ paddingTop: insets.top + 24 }}
          >
            {isConfigured ? (
              <Pressable disabled={isBusy} hitSlop={12} onPress={() => void handleRestore()}>
                <Text className="text-sm font-medium text-white/70">
                  {isRestoring ? t("Restoring purchases...") : t("Restore purchases")}
                </Text>
              </Pressable>
            ) : (
              <View />
            )}
            {onClose ? (
              <Pressable
                accessibilityLabel={t("Close")}
                className="size-10 items-center justify-center rounded-full bg-black/30 active:bg-black/45"
                hitSlop={12}
                onPress={onClose}
              >
                <Icon as={X} className="size-5 text-white" />
              </Pressable>
            ) : (
              <View className="size-10" />
            )}
          </View>

          <View className="gap-5 px-6">
            <View className="gap-2">
              <Text className="text-3xl font-bold text-white">{t("Wishlane Premium")}</Text>
              <Text className="text-base text-white/75">
                {t("More room, smarter lists, and better sharing.")}
              </Text>
            </View>

            <View className="flex-row flex-wrap gap-y-2">
              {premiumFeatures.map((feature) => (
                <View className="w-1/2 flex-row items-center gap-2" key={feature}>
                  <Icon as={Check} className="size-4 text-white/80" strokeWidth={3} />
                  <Text className="text-xs font-medium text-white/80">{feature}</Text>
                </View>
              ))}
            </View>

            <View className="gap-3">
              {isLoading ? (
                <ActivityIndicator accessibilityLabel={t("Loading plans")} size="large" />
              ) : null}

              {storeUnavailable ? (
                <View className="gap-2 rounded-xl border border-white/15 bg-black/35 p-4">
                  <Text className="font-semibold text-white">{t("Premium plans unavailable")}</Text>
                  <Text className="text-sm leading-5 text-white/70">
                    {t("Purchases aren't available right now. Please try again later.")}
                  </Text>
                  {/* Store errors are developer text; only internal builds show them. */}
                  {error && !isProductionBuild ? (
                    <Text selectable className="text-xs leading-4 text-red-300">
                      {error}
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {isConfigured &&
                packages.map((plan) => {
                  const isSelected = selectedPackageId === plan.identifier;
                  const isCurrent = activeProductId === plan.product.identifier;

                  return (
                    <PlanOption
                      key={plan.identifier}
                      plan={plan}
                      isSelected={isSelected}
                      isCurrent={isCurrent}
                      savingsBadge={getSavingsBadge(plan, packages, t)}
                      onPress={() => {
                        if (!isSelected) hapticSelection();
                        selectPackage(plan.identifier);
                      }}
                    />
                  );
                })}
            </View>

            {hasExternalSubscription ? (
              <View className="gap-1 rounded-xl border border-white/15 bg-black/35 p-4">
                <Text className="font-semibold text-white">{t("Subscription active")}</Text>
                <Text className="text-sm leading-5 text-white/70">
                  {renewalLabel
                    ? t(
                        "Your subscription is active through {date}. Manage it where you subscribed.",
                        {
                          date: renewalLabel,
                        },
                      )
                    : t("Your subscription is active. Manage it where you subscribed.")}
                </Text>
              </View>
            ) : null}

            {isConfigured && error && !storeUnavailable ? (
              <Text selectable className="text-center text-sm text-red-300">
                {error}
              </Text>
            ) : null}

            <View className="gap-3">
              {!storeUnavailable ? (
                <Button
                  size="lg"
                  className="h-14 rounded-xl bg-white active:bg-white/90"
                  disabled={isPurchaseDisabled}
                  onPress={() => void handlePurchase()}
                >
                  {isBusy ? <ActivityIndicator color="black" /> : null}
                  <Text className="text-black">
                    {isPurchasing
                      ? t("Completing purchase...")
                      : hasExternalSubscription
                        ? t("Subscription active")
                        : isPro
                          ? t("Switch plan")
                          : t("Continue")}
                  </Text>
                </Button>
              ) : null}

              {hasMobileSubscription || (isPro && hasManageableSubscription) ? (
                <Pressable
                  hitSlop={8}
                  className="py-2"
                  disabled={isBusy}
                  onPress={() => void openManagement()}
                >
                  <Text className="text-center text-sm font-medium text-red-300">
                    {t("Manage subscription")}
                  </Text>
                </Pressable>
              ) : null}

              <View className="gap-1.5">
                <Text className="text-center text-xs leading-4 text-white/60">
                  {t(
                    "Subscriptions renew automatically until canceled. Cancel anytime in your {store} account settings.",
                    { store: process.env.EXPO_OS === "ios" ? "App Store" : "Google Play" },
                  )}
                </Text>
                <View className="flex-row items-center justify-center gap-5">
                  <Pressable hitSlop={8} onPress={() => void openLegalPage("terms-of-service")}>
                    <Text className="text-xs font-medium text-white/70 underline">
                      {t("Terms of Use")}
                    </Text>
                  </Pressable>
                  <Pressable hitSlop={8} onPress={() => void openLegalPage("privacy-policy")}>
                    <Text className="text-xs font-medium text-white/70 underline">
                      {t("Privacy Policy")}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </View>
        </View>
      </ImageBackground>
    </View>
  );
}
