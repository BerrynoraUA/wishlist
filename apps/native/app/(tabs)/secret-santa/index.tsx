import { SecretSantaEventCard } from "@/components/secret-santa/secret-santa-event-card";
import { SecretSantaInvitesPanel } from "@/components/secret-santa/secret-santa-invites-panel";
import { SecretSantaCreateEditSheet } from "@/components/secret-santa/sheets/secret-santa-create-edit-sheet";
import { InlineState } from "@/components/shared/inline-state";
import {
  ActionBottomSheetConfirm,
  ActionBottomSheetMessage,
  type ActionBottomSheetMessagePayload,
} from "@/components/ui/action-bottom-sheet";
import { ExpandingSearchHeader } from "@/components/ui/expanding-search-header";
import { PinnedListHeader, usePinnedListHeaderPadding } from "@/components/ui/pinned-list-header";
import { ScrollableTabs, type ScrollableTab } from "@/components/ui/scrollable-tabs";
import { StyledFlashList } from "@/components/ui/styled-flash-list";
import { useInfiniteListData } from "@/hooks/use-infinite-page";
import { useNotifications } from "@/hooks/use-notifications";
import { useDeleteSecretSantaEvent, useInfiniteSecretSantaEvents } from "@/hooks/use-secret-santa";
import { SECRET_SANTA_PAGE_SIZE } from "@/lib/secret-santa";
import { chunkRows, useContentLayout, useTabBarContentPadding } from "@/lib/layout";
import type { SecretSantaDetails, SecretSantaListItem } from "@wishlist/backend/types/secret-santa";
import { Stack } from "expo-router";
import { useGT } from "gt-react-native";
import * as React from "react";
import { View } from "react-native";
import { ListRowsSkeleton } from "@/components/ui/list-skeletons";

type SecretSantaRow = SecretSantaListItem[];
type SecretSantaTab = "events" | "invites";
type SheetState =
  | { type: "edit"; event: SecretSantaListItem }
  | { type: "delete"; event: SecretSantaListItem }
  | null;

function getEventRowKey(row: SecretSantaRow) {
  return row.map((event) => event.id).join(":");
}

const EMPTY_ROWS: SecretSantaRow[] = [];

function RowSeparator() {
  return <View className="h-4" />;
}

export default function SecretSantaScreen() {
  const t = useGT();
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [activeTab, setActiveTab] = React.useState<SecretSantaTab>("events");
  const [sheet, setSheet] = React.useState<SheetState>(null);
  const [message, setMessage] = React.useState<ActionBottomSheetMessagePayload | null>(null);
  const { paddingTop, onHeaderLayout } = usePinnedListHeaderPadding();
  const paddingBottom = useTabBarContentPadding();

  React.useEffect(() => {
    const timeout = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(timeout);
  }, [search]);

  function handleSearchChange(value: string) {
    setSearch(value);
    if (value.length === 0) setDebouncedSearch("");
  }

  const query = useInfiniteSecretSantaEvents(
    {
      search: debouncedSearch,
    },
    SECRET_SANTA_PAGE_SIZE,
  );
  const deleteEvent = useDeleteSecretSantaEvent();
  const notificationsQuery = useNotifications({ limit: 50 });
  const { items: events, loadMore } = useInfiniteListData(query, (page) => page.items);
  const inviteNotifications = React.useMemo(
    () =>
      (notificationsQuery.data ?? []).filter(
        (notification) => notification.type === 0 && notification.entity_id != null,
      ),
    [notificationsQuery.data],
  );
  const { contentWidth, contentStyle, gridGap, columns, cardWidth } = useContentLayout({
    maxWidth: 900,
    minCardWidth: 320,
    maxColumns: 2,
  });
  const rows = React.useMemo<SecretSantaRow[]>(() => chunkRows(events, columns), [columns, events]);
  const listExtraData = React.useMemo(
    () => ({ activeTab, cardWidth, contentStyle, gridGap }),
    [activeTab, cardWidth, contentStyle, gridGap],
  );
  const contentContainerStyle = React.useMemo(
    () => ({ paddingTop, paddingBottom }),
    [paddingTop, paddingBottom],
  );
  const editEvent = React.useMemo<SecretSantaDetails | undefined>(() => {
    if (sheet?.type !== "edit") return undefined;

    return {
      id: sheet.event.id,
      name: sheet.event.name,
      event_date: sheet.event.event_date,
      budget: sheet.event.budget,
      currency: sheet.event.currency,
      image_url: sheet.event.image_url,
      owner_id: sheet.event.owner_id,
      is_started: false,
      participants: [],
      pending_invites: [],
      my_receiver: null,
    };
  }, [sheet]);
  const tabs = React.useMemo<ScrollableTab<SecretSantaTab>[]>(
    () => [
      { value: "events", label: t("Events") },
      {
        value: "invites",
        label: t("Invites"),
        count: inviteNotifications.length || undefined,
      },
    ],
    [inviteNotifications.length, t],
  );
  const handleEditEvent = React.useCallback((event: SecretSantaListItem) => {
    setSheet({ type: "edit", event });
  }, []);
  const handleDeleteEvent = React.useCallback((event: SecretSantaListItem) => {
    setSheet({ type: "delete", event });
  }, []);
  const renderRow = React.useCallback(
    ({ item }: { item: SecretSantaRow }) => (
      <View className="flex-row" style={[contentStyle, { gap: gridGap }]}>
        {item.map((event) => (
          <SecretSantaEventCard
            key={event.id}
            event={event}
            width={cardWidth}
            onEdit={event.is_owner ? handleEditEvent : undefined}
            onDelete={event.is_owner ? handleDeleteEvent : undefined}
            href={{ pathname: "/secret-santa/[id]", params: { id: event.id } }}
          />
        ))}
      </View>
    ),
    [cardWidth, contentStyle, gridGap, handleDeleteEvent, handleEditEvent],
  );

  const loadMoreEvents = React.useCallback(() => {
    if (activeTab === "events") loadMore();
  }, [activeTab, loadMore]);

  function handleDelete() {
    if (sheet?.type !== "delete") return;

    deleteEvent.mutate(sheet.event.id, {
      onSuccess: () => setSheet(null),
      onError: (error) => {
        setMessage({ title: t("Delete failed"), message: error.message });
      },
    });
  }

  return (
    <>
      <Stack.Screen options={{ title: t("Secret Santa") }} />
      <View className="flex-1 bg-bg">
        <PinnedListHeader contentWidth={contentWidth} onLayout={onHeaderLayout}>
          <ExpandingSearchHeader
            search={search}
            onChangeSearch={handleSearchChange}
            placeholder={t("Search events")}
            contentWidth={contentWidth}
            onOpen={() => setActiveTab("events")}
          >
            {(opacity) => (
              <ScrollableTabs
                tabs={tabs}
                value={activeTab}
                onChange={setActiveTab}
                align={process.env.EXPO_OS === "ios" ? "right" : "left"}
                opacity={opacity}
              />
            )}
          </ExpandingSearchHeader>
        </PinnedListHeader>
        <StyledFlashList
          onRefresh={() => Promise.all([query.refetch(), notificationsQuery.refetch()])}
          progressViewOffset={paddingTop}
          data={activeTab === "events" && !query.isLoading && !query.isError ? rows : EMPTY_ROWS}
          renderItem={renderRow}
          keyExtractor={getEventRowKey}
          className="flex-1"
          contentContainerStyle={contentContainerStyle}
          ItemSeparatorComponent={RowSeparator}
          onEndReached={loadMoreEvents}
          isLoadingMore={activeTab === "events" && query.isFetchingNextPage}
          ListFooterComponent={
            <View className="gap-4" style={contentStyle}>
              {activeTab === "invites" && notificationsQuery.isLoading ? (
                <ListRowsSkeleton rows={3} />
              ) : null}
              {activeTab === "invites" && notificationsQuery.isError ? (
                <InlineState message={t("Failed to load invites.")} />
              ) : null}
              {activeTab === "invites" &&
              !notificationsQuery.isLoading &&
              !notificationsQuery.isError &&
              inviteNotifications.length > 0 ? (
                <SecretSantaInvitesPanel notifications={inviteNotifications} />
              ) : null}
              {activeTab === "invites" &&
              !notificationsQuery.isLoading &&
              !notificationsQuery.isError &&
              inviteNotifications.length === 0 ? (
                <InlineState
                  mascot="sleeping-bell"
                  message={t("No Secret Santa invites right now.")}
                />
              ) : null}
              {activeTab === "events" && query.isLoading ? <ListRowsSkeleton /> : null}
              {activeTab === "events" && query.isError ? (
                <InlineState message={t("Failed to load Secret Santa events.")} />
              ) : null}
              {activeTab === "events" &&
              !query.isLoading &&
              !query.isError &&
              events.length === 0 ? (
                <InlineState
                  mascot={debouncedSearch ? "magnifying-glass" : "santa-sack"}
                  message={
                    debouncedSearch
                      ? t("No Secret Santa events match your search.")
                      : t("No Secret Santa events yet. Create one to get started!")
                  }
                  pointToCreateButton={!debouncedSearch}
                />
              ) : null}
            </View>
          }
          extraData={listExtraData}
        />
      </View>
      {editEvent ? (
        <SecretSantaCreateEditSheet
          mode="edit"
          open={sheet?.type === "edit"}
          event={editEvent}
          onOpenChange={(open) => {
            if (!open) setSheet(null);
          }}
        />
      ) : null}
      <ActionBottomSheetConfirm
        open={sheet?.type === "delete"}
        title={t("Delete Event")}
        message={t(
          "Are you sure you want to delete this Secret Santa event? This action cannot be undone.",
        )}
        confirmLabel={t("Delete Event")}
        tone="destructive"
        isPending={deleteEvent.isPending}
        onClose={() => setSheet(null)}
        onConfirm={handleDelete}
      />
      <ActionBottomSheetMessage message={message} onClose={() => setMessage(null)} />
    </>
  );
}
