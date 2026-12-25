import { AvatarStack } from "@/components/discover/avatar-stack";
import { DayBubble } from "@/components/discover/day-bubble";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { MORPH_EASING } from "@/components/ui/morph-text";
import { Text } from "@/components/ui/text";
import { hapticImpact, hapticSelection } from "@/lib/haptics";
import { getDateTimeFormat } from "@/lib/intl";
import { useReducedMotion } from "@/lib/motion";
import { curlBand, getPageCurl, PAGE_BACK_HEIGHT } from "@/lib/page-curl";
import { cn } from "@/lib/utils";
import type { FriendUpcomingWishlist } from "@wishlist/backend/types/discover";
import { useGT, useLocale } from "gt-react-native";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import * as React from "react";
import { Pressable, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  makeMutable,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

const HEADER_HEIGHT = 58;
const WEEKDAYS_HEIGHT = 26;
const WEEK_HEIGHT = 46;
/** Always six weeks, so every page is the same size and turning one never moves the list. */
const WEEKS = 6;
const PAGE_HEIGHT = HEADER_HEIGHT + WEEKDAYS_HEIGHT + WEEKS * WEEK_HEIGHT + 10;
/** Room around a page's clip for the fold to slant without cutting the page's sides. */
const CLIP_BLEED = 40;
const CAST_SHADOW_HEIGHT = 56;
const FOLD_SHADE_HEIGHT = 40;
const RING_COUNT = 12;
/** The page's border and side padding, which the day columns sit inside. */
const PAGE_SIDE = 9;
export const BUBBLE_OPEN_MS = 380;
export const BUBBLE_CLOSE_MS = 260;
const TURN_TIMING = { duration: 850, easing: Easing.bezier(0.45, 0.05, 0.35, 1) };

/** Months counted from year 0, so stepping and comparing them is plain arithmetic. */
export type MonthIndex = number;

export function toMonthIndex(date: Date): MonthIndex {
  return date.getFullYear() * 12 + date.getMonth();
}

export function monthIndexToUtcDate(month: MonthIndex) {
  return new Date(Date.UTC(Math.floor(month / 12), month % 12, 1, 12));
}

/** Going forward the current page lifts away; going back the earlier one drops onto it. */
type Turn = { from: MonthIndex; to: MonthIndex; progress: SharedValue<number> };

type FlipCalendarProps = {
  month: MonthIndex;
  /** Called once the turned page has landed. */
  onMonthChange: (month: MonthIndex) => void;
  eventsByDate: Map<string, FriendUpcomingWishlist[]>;
  /** The day whose events are shown in a bubble. It must fall in `month`. */
  openDateKey: string | null;
  onOpenDateChange: (dateKey: string | null) => void;
  onOpenWishlist: (wishlistId: string) => void;
};

export function FlipCalendar({
  month,
  onMonthChange,
  eventsByDate,
  openDateKey,
  onOpenDateChange,
  onOpenWishlist,
}: FlipCalendarProps) {
  const reduceMotion = useReducedMotion();
  const [pageWidth, setPageWidth] = React.useState(0);
  const bubbleProgress = useSharedValue(0);
  // Outlives `openDateKey` by the time the bubble takes to shrink back into its day.
  const [bubbleDateKey, setBubbleDateKey] = React.useState(openDateKey);
  if (openDateKey && openDateKey !== bubbleDateKey) setBubbleDateKey(openDateKey);
  const [turn, setTurn] = React.useState<Turn | null>(null);

  function changeMonth(offset: number) {
    // Tapping again mid-turn carries on from the month that was already on its way.
    const from = turn?.to ?? month;
    const to = from + offset;
    hapticImpact();
    if (reduceMotion) {
      setTurn(null);
      onMonthChange(to);
      return;
    }
    if (turn) onMonthChange(from);
    setTurn({ from, to, progress: makeMutable(to > from ? 0 : 1) });
  }

  const land = React.useEffectEvent((landed: Turn) => {
    if (landed !== turn) return;
    setTurn(null);
    onMonthChange(landed.to);
  });

  React.useEffect(() => {
    if (!turn) return;
    const { progress } = turn;
    const onLand = () => land(turn);
    progress.set(
      withTiming(turn.to > turn.from ? 1 : 0, TURN_TIMING, (finished) => {
        if (finished) runOnJS(onLand)();
      }),
    );
    return () => cancelAnimation(progress);
  }, [turn]);

  React.useEffect(() => {
    const unmountBubble = () => setBubbleDateKey(null);
    const duration = openDateKey ? BUBBLE_OPEN_MS : BUBBLE_CLOSE_MS;
    bubbleProgress.set(
      withTiming(
        openDateKey ? 1 : 0,
        { duration: reduceMotion ? 0 : duration, easing: MORPH_EASING },
        (finished) => {
          if (finished && !openDateKey) runOnJS(unmountBubble)();
        },
      ),
    );
  }, [bubbleProgress, openDateKey, reduceMotion]);

  const bubbleEvents = bubbleDateKey ? eventsByDate.get(bubbleDateKey) : undefined;
  const bubbleDayIndex = bubbleDateKey
    ? buildWeeks(month)
        .flat()
        .findIndex((day) => day.dateKey === bubbleDateKey)
    : -1;
  const columnWidth = (pageWidth - PAGE_SIDE * 2) / 7;

  // The earlier month is always the page in motion, and the later one lies under it.
  const restingMonth = turn ? Math.max(turn.from, turn.to) : month;
  const turningMonth = turn ? Math.min(turn.from, turn.to) : null;
  const pageProps = {
    eventsByDate,
    openDateKey,
    onOpenDate: onOpenDateChange,
    onChangeMonth: changeMonth,
  };

  return (
    // Above its siblings: the turning page rises past the calendar's top edge.
    <View className="z-10 w-full max-w-[480px] self-center pt-2">
      {/* The pad under the page. It carries the shadow, which a page's clip would cut off. */}
      <View className="absolute inset-x-3 -bottom-1.5 h-20 rounded-3xl border border-border-subtle bg-card-bg dark:bg-bg-subtle shadow-lg" />
      <View
        style={{ height: PAGE_HEIGHT }}
        onLayout={(event) => setPageWidth(event.nativeEvent.layout.width)}
      >
        {/* Keyed by month, so the page that lands is the one that flew, avatars loaded. */}
        <CalendarPage key={restingMonth} month={restingMonth} {...pageProps} />
        {turn ? <CastShadow progress={turn.progress} /> : null}
        {turn && turningMonth !== null ? (
          <CalendarPage
            key={turningMonth}
            month={turningMonth}
            progress={turn.progress}
            {...pageProps}
          />
        ) : null}
        <BindingRings />
        {turn ? <PageBack progress={turn.progress} /> : null}
        {bubbleDateKey && bubbleEvents && bubbleDayIndex >= 0 ? (
          <DayBubble
            dateKey={bubbleDateKey}
            events={bubbleEvents}
            centerX={PAGE_SIDE + columnWidth * ((bubbleDayIndex % 7) + 0.5)}
            centerY={
              HEADER_HEIGHT + WEEKDAYS_HEIGHT + WEEK_HEIGHT * (Math.floor(bubbleDayIndex / 7) + 0.5)
            }
            pageWidth={pageWidth}
            progress={bubbleProgress}
            onOpenWishlist={onOpenWishlist}
            onClose={() => onOpenDateChange(null)}
          />
        ) : null}
      </View>
    </View>
  );
}

function CalendarPage({
  month,
  progress,
  eventsByDate,
  openDateKey,
  onOpenDate,
  onChangeMonth,
}: {
  month: MonthIndex;
  /** Set only while this page is being turned. */
  progress?: SharedValue<number>;
  eventsByDate: Map<string, FriendUpcomingWishlist[]>;
  openDateKey: string | null;
  onOpenDate: (dateKey: string) => void;
  onChangeMonth: (offset: number) => void;
}) {
  const t = useGT();
  const locale = useLocale();
  const weekdayLabels = [t("Mo"), t("Tu"), t("We"), t("Th"), t("Fr"), t("Sa"), t("Su")];
  const weeks = React.useMemo(() => buildWeeks(month), [month]);
  const todayKey = toLocalDateKey(new Date());
  const titleParts = getDateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).formatToParts(monthIndexToUtcDate(month));

  // The clip's bottom edge is the slanted fold. Its content is moved back by the inverse
  // transform about the same point, so the page itself holds still while it is cut away.
  const clipStyle = useAnimatedStyle(() => {
    const { edge, tilt } = getPageCurl(progress?.get() ?? 0, PAGE_HEIGHT);
    return {
      // Once the fold reaches the binding, only a squashed sliver of the front is left.
      opacity: edge > 1 ? 1 : 0,
      transform: [{ translateY: edge - PAGE_HEIGHT }, { rotate: `${-tilt}deg` }],
    };
  });
  const contentStyle = useAnimatedStyle(() => {
    const { edge, tilt } = getPageCurl(progress?.get() ?? 0, PAGE_HEIGHT);
    return { transform: [{ rotate: `${tilt}deg` }, { translateY: PAGE_HEIGHT - edge }] };
  });

  return (
    <Animated.View
      className="absolute overflow-hidden"
      pointerEvents={progress ? "none" : "auto"}
      accessibilityElementsHidden={progress !== undefined}
      importantForAccessibility={progress ? "no-hide-descendants" : "auto"}
      style={[
        {
          top: -CLIP_BLEED,
          left: -CLIP_BLEED,
          right: -CLIP_BLEED,
          height: PAGE_HEIGHT + CLIP_BLEED,
          transformOrigin: "50% 100%",
        },
        clipStyle,
      ]}
    >
      <Animated.View
        style={[
          {
            paddingTop: CLIP_BLEED,
            paddingHorizontal: CLIP_BLEED,
            height: PAGE_HEIGHT + CLIP_BLEED,
            transformOrigin: "50% 100%",
          },
          contentStyle,
        ]}
      >
        <View className="flex-1 rounded-3xl border border-border-subtle bg-card-bg dark:bg-bg-subtle px-2">
          <PageBand top={0} height={HEADER_HEIGHT} progress={progress}>
            <View className="flex-1 flex-row items-center ps-2 pt-3">
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.3}
                className="min-w-0 flex-1 text-lg font-extrabold text-text"
              >
                {titleParts.map((part, index) => (
                  <Text
                    key={index}
                    maxFontSizeMultiplier={1.3}
                    className={cn(
                      "text-lg font-extrabold capitalize text-text",
                      part.type !== "month" && "font-medium normal-case text-text-muted",
                    )}
                  >
                    {part.value}
                  </Text>
                ))}
              </Text>
              <Button
                variant="ghost"
                size="icon"
                accessibilityLabel={t("Previous month")}
                onPress={() => onChangeMonth(-1)}
                className="rounded-full"
              >
                <Icon as={ChevronLeft} className="size-5 text-text-muted" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                accessibilityLabel={t("Next month")}
                onPress={() => onChangeMonth(1)}
                className="rounded-full"
              >
                <Icon as={ChevronRight} className="size-5 text-text-muted" />
              </Button>
            </View>
          </PageBand>

          <PageBand top={HEADER_HEIGHT} height={WEEKDAYS_HEIGHT} progress={progress}>
            <View className="flex-1 flex-row items-center">
              {weekdayLabels.map((weekday, index) => (
                <Text
                  key={index}
                  maxFontSizeMultiplier={1.3}
                  className="flex-1 text-center text-xs font-semibold text-text-muted"
                >
                  {weekday}
                </Text>
              ))}
            </View>
          </PageBand>

          {weeks.map((week, weekIndex) => (
            <PageBand
              key={weekIndex}
              top={HEADER_HEIGHT + WEEKDAYS_HEIGHT + weekIndex * WEEK_HEIGHT}
              height={WEEK_HEIGHT}
              progress={progress}
            >
              <View className="flex-1 flex-row">
                {week.map((day) => (
                  <DayCell
                    key={day.dateKey}
                    day={day}
                    events={day.inMonth ? eventsByDate.get(day.dateKey) : undefined}
                    isToday={day.inMonth && day.dateKey === todayKey}
                    isOpen={day.inMonth && day.dateKey === openDateKey}
                    onOpen={onOpenDate}
                  />
                ))}
              </View>
            </PageBand>
          ))}
        </View>
      </Animated.View>
      {progress ? <FoldShade progress={progress} /> : null}
    </Animated.View>
  );
}

/** Darkens the front of the page as it bends away, only where there is still page to darken. */
function FoldShade({ progress }: { progress: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const { edge } = getPageCurl(progress.get(), PAGE_HEIGHT);
    return {
      opacity: Math.min(1, edge / FOLD_SHADE_HEIGHT - 1, (PAGE_HEIGHT - edge) / 20),
    };
  });

  return (
    <Animated.View
      className="absolute bottom-0 bg-linear-to-t from-black/15 to-black/0"
      style={[{ left: CLIP_BLEED, right: CLIP_BLEED, height: FOLD_SHADE_HEIGHT }, style]}
    />
  );
}

/** One horizontal strip of the page's front, which bends as the fold passes under it. */
function PageBand({
  top,
  height,
  progress,
  children,
}: {
  top: number;
  height: number;
  progress?: SharedValue<number>;
  children: React.ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const { curlStart } = getPageCurl(progress?.get() ?? 0, PAGE_HEIGHT);
    const { translateY, scaleY } = curlBand(top, height, curlStart);
    return { transform: [{ translateY }, { scaleY }] };
  });

  return (
    <Animated.View style={[{ height, transformOrigin: "top" }, style]}>{children}</Animated.View>
  );
}

/** The blank reverse of the turning page, rising from the fold and over the binding. */
function PageBack({ progress }: { progress: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const { edge, backHeight, tilt } = getPageCurl(progress.get(), PAGE_HEIGHT);
    const lift = backHeight / PAGE_BACK_HEIGHT;
    return {
      opacity: backHeight > 0.5 ? 1 : 0,
      transform: [
        { translateY: edge - PAGE_BACK_HEIGHT },
        { rotate: `${-tilt}deg` },
        // Closer to the viewer the higher it stands.
        { scaleX: 1 + 0.05 * lift },
        { scaleY: lift },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      className="absolute inset-x-0 top-0 overflow-hidden rounded-t-2xl rounded-b-md border border-border-subtle bg-card-bg dark:bg-bg-muted shadow-md"
      style={[{ height: PAGE_BACK_HEIGHT, transformOrigin: "50% 100%" }, style]}
    >
      <View className="absolute inset-0 bg-linear-to-t from-black/20 via-black/5 to-black/0" />
    </Animated.View>
  );
}

/** What the lifted page darkens on the month beneath it, kept inside that page's outline. */
function CastShadow({ progress }: { progress: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const { edge, backHeight, tilt } = getPageCurl(progress.get(), PAGE_HEIGHT);
    return {
      opacity: Math.min(1, (PAGE_HEIGHT - edge) / 40) * Math.min(1, backHeight / 20 + 0.4),
      transform: [{ translateY: edge }, { rotate: `${-tilt}deg` }],
    };
  });
  const fadeStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, (1 - progress.get()) * 6),
  }));

  return (
    <Animated.View
      pointerEvents="none"
      className="absolute inset-0 overflow-hidden rounded-3xl"
      style={fadeStyle}
    >
      <Animated.View
        className="absolute -inset-x-10 bg-linear-to-b from-black/15 to-black/0"
        style={[{ top: 0, height: CAST_SHADOW_HEIGHT, transformOrigin: "50% 0%" }, style]}
      />
    </Animated.View>
  );
}

function BindingRings() {
  return (
    <View
      pointerEvents="none"
      className="absolute inset-x-8 -top-2.5 flex-row justify-between"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {Array.from({ length: RING_COUNT }, (_, index) => (
        <View key={index} className="h-6 w-2.5 items-center justify-end">
          <View className="size-2.5 rounded-full bg-black/10 dark:bg-black/50" />
          <View className="absolute bottom-1 top-0 w-1.5 rounded-full bg-linear-to-r from-zinc-400 via-zinc-100 to-zinc-500" />
        </View>
      ))}
    </View>
  );
}

type CalendarDay = { day: number; dateKey: string; inMonth: boolean };

function DayCell({
  day,
  events,
  isToday,
  isOpen,
  onOpen,
}: {
  day: CalendarDay;
  events?: FriendUpcomingWishlist[];
  isToday: boolean;
  /** Hidden while open: the bubble draws the day itself. */
  isOpen: boolean;
  onOpen: (dateKey: string) => void;
}) {
  const t = useGT();

  if (!events) {
    return (
      <View className="flex-1 items-center justify-center">
        <View
          className={cn("size-8 items-center justify-center rounded-full", isToday && "bg-brand")}
        >
          <Text
            maxFontSizeMultiplier={1.3}
            className={cn(
              "text-sm font-semibold text-text",
              !day.inMonth && "text-text-muted opacity-40",
              isToday && "font-extrabold text-primary-foreground",
            )}
          >
            {day.day}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: isOpen }}
      accessibilityLabel={
        events.length === 1
          ? t("{date}, 1 event", { date: day.dateKey })
          : t("{date}, {count} events", { date: day.dateKey, count: events.length })
      }
      onPress={() => {
        hapticSelection();
        onOpen(day.dateKey);
      }}
      className="flex-1 items-center justify-center active:opacity-75"
    >
      <View className={cn(isOpen && "opacity-0")}>
        <AvatarStack events={events} size={events.length > 1 ? 28 : 32} />
        <View
          className={cn(
            "absolute -bottom-0.5 -end-1 min-w-[18px] items-center rounded-full bg-card-bg px-0.5 dark:bg-bg-subtle",
            isToday && "bg-brand",
          )}
        >
          <Text
            maxFontSizeMultiplier={1.2}
            className={cn(
              "text-[10px] font-extrabold leading-4 text-text",
              isToday && "text-primary-foreground",
            )}
          >
            {day.day}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

/** Six Monday-first weeks covering `month`, padded with the days either side of it. */
function buildWeeks(month: MonthIndex): CalendarDay[][] {
  const year = Math.floor(month / 12);
  const monthOfYear = month % 12;
  const leadingDays = (new Date(year, monthOfYear, 1).getDay() + 6) % 7;

  return Array.from({ length: WEEKS }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const date = new Date(year, monthOfYear, 1 - leadingDays + week * 7 + weekday);
      return {
        day: date.getDate(),
        dateKey: toLocalDateKey(date),
        inMonth: date.getMonth() === monthOfYear,
      };
    }),
  );
}

function toLocalDateKey(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
