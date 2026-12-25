import { useRef as useSheetScrollRef } from "react";
import type { ScrollView as SheetScrollViewType } from "react-native";
import { BottomSheet, BottomSheetHeader, type BottomSheetRef } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { AvatarStack } from "@/components/discover/avatar-stack";
import {
  BUBBLE_CLOSE_MS,
  BUBBLE_OPEN_MS,
  FlipCalendar,
  monthIndexToUtcDate,
  toMonthIndex,
} from "@/components/discover/flip-calendar";
import { AnimatedPressable } from "@/components/ui/animated-pressable";
import { MORPH_EASING, MorphText } from "@/components/ui/morph-text";
import { formatRelativeDay } from "@/lib/discover";
import { motionDuration } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useProGate } from "@/hooks/use-pro-gate";
import { shareCalendarEvents } from "@/lib/calendar-export";
import type { FriendUpcomingWishlist } from "@wishlist/backend/types/discover";
import { useRouter } from "expo-router";
import { CalendarDays, Download, Lock } from "lucide-react-native";
import { useGT, useLocale } from "gt-react-native";
import * as React from "react";
import { ActivityIndicator, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { getDateTimeFormat } from "@/lib/intl";

export function EventsCalendarSheet({
  events,
  onClose,
}: {
  events: FriendUpcomingWishlist[];
  onClose: () => void;
}) {
  const t = useGT();
  const locale = useLocale();
  const router = useRouter();
  const hasLargeText = useWindowDimensions().fontScale > 1.5;
  const { isGated, openPaywall } = useProGate();
  const sheetRef = React.useRef<BottomSheetRef>(null);
  const sheetScrollRef = useSheetScrollRef<SheetScrollViewType>(null);
  const sortedEvents = React.useMemo(
    () =>
      [...events].sort(
        (left, right) => new Date(left.event_date).getTime() - new Date(right.event_date).getTime(),
      ),
    [events],
  );
  const [month, setMonth] = React.useState(() =>
    toMonthIndex(parseDateKey(toDateKey(sortedEvents[0]?.event_date)) ?? new Date()),
  );
  const [openDateKey, setOpenDateKey] = React.useState<string | null>(null);
  const [isExporting, setIsExporting] = React.useState(false);
  const [exportError, setExportError] = React.useState<string | null>(null);

  const eventsByDate = React.useMemo(() => {
    const result = new Map<string, FriendUpcomingWishlist[]>();
    for (const event of sortedEvents) {
      const dateKey = toDateKey(event.event_date);
      if (!dateKey) continue;
      result.set(dateKey, [...(result.get(dateKey) ?? []), event]);
    }
    return result;
  }, [sortedEvents]);

  const monthPrefix = monthIndexToUtcDate(month).toISOString().slice(0, 7);
  const monthDays = [...eventsByDate].filter(([dateKey]) => dateKey.startsWith(monthPrefix));
  const eventCount = monthDays.reduce((count, [, dayEvents]) => count + dayEvents.length, 0);
  const monthLabel = getDateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(monthIndexToUtcDate(month));

  const thisMonthLabel = new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(
    0,
    "month",
  );

  function changeMonth(nextMonth: number) {
    setOpenDateKey(null);
    setMonth(nextMonth);
  }

  function openDay(dateKey: string) {
    sheetScrollRef.current?.scrollTo({ y: 0 });
    setOpenDateKey(dateKey);
  }

  async function handleExport() {
    if (isExporting || sortedEvents.length === 0) return;
    if (isGated) {
      openPaywall();
      return;
    }

    setIsExporting(true);
    setExportError(null);
    try {
      const baseUrl = (process.env.EXPO_PUBLIC_WEB_URL ?? "https://wishlane.net").replace(
        /\/$/,
        "",
      );
      await shareCalendarEvents(
        sortedEvents.map((event) => ({
          id: `${event.wishlist_id}-${event.event_date}`,
          title: `${event.friend_name}: ${event.wishlist_title}`,
          date: event.event_date,
          url: `${baseUrl}/wishlist/${event.wishlist_id}`,
        })),
        t("Export events"),
      );
    } catch (error) {
      setExportError(error instanceof Error ? error.message : t("Could not export events."));
    } finally {
      setIsExporting(false);
    }
  }

  function openWishlist(wishlistId: string) {
    void sheetRef.current?.dismiss();
    router.push(`/friends/wishlist/${wishlistId}` as never);
  }

  return (
    <BottomSheet
      ref={sheetRef}
      scrollableRef={sheetScrollRef}
      detents={[0.9, 1]}
      onDidDismiss={onClose}
      scrollableOptions={{ scrollingExpandsSheet: false }}
      header={
        <View>
          <BottomSheetHeader
            title={t("Events calendar")}
            action={
              <Button
                variant="outline"
                size="sm"
                disabled={isExporting}
                onPress={() => void handleExport()}
                className="rounded-full"
              >
                {isExporting ? (
                  <ActivityIndicator colorClassName="accent-brand" size="small" />
                ) : (
                  <Icon as={isGated ? Lock : Download} className="size-4 text-brand" />
                )}
                <Text maxFontSizeMultiplier={1.2} className="text-brand">
                  {t("Export")}
                </Text>
              </Button>
            }
          />
          {openDateKey ? (
            <Animated.View
              className="absolute inset-0"
              entering={FadeIn.duration(BUBBLE_OPEN_MS).easing(MORPH_EASING)}
              exiting={FadeOut.duration(BUBBLE_CLOSE_MS).easing(MORPH_EASING)}
            >
              <Pressable
                accessible={false}
                className="flex-1 bg-black/15 dark:bg-black/50"
                onPress={() => setOpenDateKey(null)}
              />
            </Animated.View>
          ) : null}
        </View>
      }
    >
      <ScrollView
        ref={sheetScrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-7 px-4 pb-6"
      >
        <View className="items-center gap-1 pt-2">
          <MorphText
            text={eventCount === 1 ? t("1 event") : t("{count} events", { count: eventCount })}
            className="text-4xl font-extrabold text-text"
            containerClassName="self-stretch"
            wordGap={9}
            maxFontSizeMultiplier={1.3}
          />
          <Text maxFontSizeMultiplier={1.3} className="text-sm font-medium text-text-muted">
            {month === toMonthIndex(new Date()) ? thisMonthLabel : monthLabel}
          </Text>
        </View>

        <FlipCalendar
          month={month}
          onMonthChange={changeMonth}
          eventsByDate={eventsByDate}
          openDateKey={openDateKey}
          onOpenDateChange={setOpenDateKey}
          onOpenWishlist={openWishlist}
        />

        <View className="w-full max-w-[480px] gap-1 self-center">
          <Text className="px-1 pb-1 text-base font-extrabold text-text">
            {t("Upcoming events")}
          </Text>

          <Animated.View key={month} entering={FadeIn.duration(motionDuration.normal)}>
            {monthDays.length > 0 ? (
              monthDays.map(([dateKey, dayEvents]) => {
                const [firstEvent] = dayEvents;
                const isShared = dayEvents.length > 1;
                const friendNames = [...new Set(dayEvents.map((event) => event.friend_name))];

                return (
                  <AnimatedPressable
                    key={dateKey}
                    accessibilityRole="button"
                    onPress={() =>
                      isShared ? openDay(dateKey) : openWishlist(firstEvent.wishlist_id)
                    }
                    className="h-auto flex-row items-center justify-start gap-3 rounded-xl border-0 bg-transparent px-1 py-2.5"
                    pressedScale={0.98}
                  >
                    <View className="w-11 items-center">
                      <AvatarStack events={dayEvents} size={isShared ? 30 : 44} />
                    </View>
                    <View
                      className={cn(
                        "min-w-0 flex-1",
                        hasLargeText ? "gap-0.5" : "flex-row items-center gap-3",
                      )}
                    >
                      <View className={cn("min-w-0 gap-0.5", !hasLargeText && "flex-1")}>
                        <Text
                          numberOfLines={hasLargeText ? undefined : 1}
                          className="font-extrabold text-text"
                        >
                          {isShared
                            ? t("{count} events", { count: dayEvents.length })
                            : firstEvent.wishlist_title}
                        </Text>
                        <Text
                          numberOfLines={hasLargeText ? undefined : 1}
                          className="text-sm text-text-muted"
                        >
                          {formatShortDate(dateKey, locale)} · {friendNames.join(", ")}
                        </Text>
                      </View>
                      <Text className="shrink-0 text-sm font-extrabold text-text">
                        {formatRelativeDay(dateKey, locale)}
                      </Text>
                    </View>
                  </AnimatedPressable>
                );
              })
            ) : (
              <View className="items-center gap-2 px-4 py-8">
                <Icon as={CalendarDays} className="size-5 text-text-muted" />
                <Text className="text-center text-sm font-semibold text-text-muted">
                  {t("No friends' events this month.")}
                </Text>
              </View>
            )}
          </Animated.View>
        </View>

        {exportError ? (
          <Text className="text-sm font-semibold text-destructive">{exportError}</Text>
        ) : null}
      </ScrollView>
    </BottomSheet>
  );
}

function toDateKey(value?: string | Date) {
  if (!value) return null;
  if (typeof value === "string") {
    const dateKey = value.match(/^(\d{4})-(\d{2})-(\d{2})/)?.[0];
    if (dateKey) return dateKey;
  }

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatShortDate(dateKey: string, locale: string) {
  return getDateTimeFormat(locale, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${dateKey}T12:00:00Z`));
}

function parseDateKey(dateKey: string | null) {
  if (!dateKey) return null;
  const [year, month, day] = dateKey.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day, 12);
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}
