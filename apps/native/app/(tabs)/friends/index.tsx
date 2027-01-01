import { FriendCard } from "@/components/friends/friend-card";
import { FriendGroupCard } from "@/components/friends/friend-group-card";
import { BlockedUserCard } from "@/components/friends/blocked-user-card";
import { FriendsTabs, type FriendsTab } from "@/components/friends/friends-tabs";
import { OutgoingRequestCard } from "@/components/friends/outgoing-request-card";
import { RequestCard } from "@/components/friends/request-card";
import { FriendGroupDetailsSheet } from "@/components/friends/sheets/friend-group-details-sheet";
import { FriendGroupSheet } from "@/components/friends/sheets/friend-group-sheet";
import { FriendInviteSheet } from "@/components/friends/sheets/friend-invite-sheet";
import { InlineState } from "@/components/shared/inline-state";
import { BottomSheet, BottomSheetHeader, type BottomSheetRef } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { ExpandingSearchHeader } from "@/components/ui/expanding-search-header";
import { PinnedListHeader, usePinnedListHeaderPadding } from "@/components/ui/pinned-list-header";
import { StyledFlashList } from "@/components/ui/styled-flash-list";
import { Text } from "@/components/ui/text";
import { useUserGuideTargetRegistration } from "@/components/user-guide/user-guide-provider";
import {
  useAcceptFriendRequest,
  useBlockUser,
  useBlockedUsers,
  useCancelFriendRequest,
  useDeleteFriendGroup,
  useInfiniteFriendGroups,
  useInfiniteFriends,
  useInfiniteIncomingFriendRequests,
  useInfiniteOutgoingFriendRequests,
  useRejectFriendRequest,
  useRemoveFriend,
  useReportUser,
  useUnblockUser,
  useUpdateFriendGroup,
} from "@/hooks/use-friends";
import { useInfiniteListData } from "@/hooks/use-infinite-page";
import { FRIENDS_PAGE_SIZE } from "@/lib/friend-query-keys";
import { chunkRows, useContentLayout, useTabBarContentPadding } from "@/lib/layout";
import { AnimatedListCard, useListCardRemoval } from "@/lib/card-motion";
import type {
  BlockedUser,
  FriendGroup,
  FriendRequestWithDetails,
  FriendWithDetails,
} from "@wishlist/backend/types/friends";
import type { FlashListRef } from "@shopify/flash-list";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useGT } from "gt-react-native";
import * as React from "react";
import { ActivityIndicator, View } from "react-native";
import { ListRowsSkeleton } from "@/components/ui/list-skeletons";

type SheetState =
  | { type: "groupDetails"; group: FriendGroup }
  | { type: "group"; group: FriendGroup }
  | { type: "removeFriend"; friendId: string }
  | { type: "blockUser"; userId: string }
  | { type: "declineRequest"; requestId: string; senderId: string }
  | { type: "deleteGroup"; group: FriendGroup }
  | null;

type FriendsRow =
  | { kind: "friends"; key: string; items: FriendWithDetails[] }
  | { kind: "groups"; key: string; items: FriendGroup[] }
  | { kind: "requests"; key: string; items: FriendRequestWithDetails[] }
  | { kind: "sent"; key: string; items: FriendRequestWithDetails[] }
  | { kind: "blocked"; key: string; items: BlockedUser[] };

const EMPTY_ROWS: FriendsRow[] = [];

function getFriendsRowKey(row: FriendsRow) {
  return row.key;
}

function getFriendsRowType(row: FriendsRow) {
  return row.kind;
}

function RowSeparator() {
  return <View className="h-4" />;
}

export default function FriendsScreen() {
  const t = useGT();
  const router = useRouter();
  const [tab, setTab] = React.useState<FriendsTab>("friends");
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [sheet, setSheet] = React.useState<SheetState>(null);
  // A friend invite link lands here as `?friendInvite=<userId>` (see +native-intent). Take it
  // into state and clear the param, so going back to the tab never reopens the sheet.
  const { friendInvite } = useLocalSearchParams<{ friendInvite?: string }>();
  const [inviteUserId, setInviteUserId] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!friendInvite) return;
    setInviteUserId(friendInvite);
    router.setParams({ friendInvite: undefined } as never);
  }, [friendInvite, router]);
  const { activeTargetId, requestMeasure } = useUserGuideTargetRegistration();
  const { paddingTop, onHeaderLayout } = usePinnedListHeaderPadding();
  const paddingBottom = useTabBarContentPadding();

  React.useEffect(() => {
    const timeout = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(timeout);
  }, [search]);

  const handleSearchChange = React.useCallback((value: string) => {
    setSearch(value);
    if (value.length === 0) setDebouncedSearch("");
  }, []);

  const handleTabChange = React.useCallback((value: FriendsTab) => {
    setTab(value);
    setSearch("");
    setDebouncedSearch("");
  }, []);

  const friendsParams = React.useMemo(
    () => ({ search: tab === "friends" ? debouncedSearch : undefined }),
    [debouncedSearch, tab],
  );
  const groupsParams = React.useMemo(
    () => ({ search: tab === "groups" ? debouncedSearch : undefined }),
    [debouncedSearch, tab],
  );
  const friendsQuery = useInfiniteFriends(friendsParams, FRIENDS_PAGE_SIZE);
  const groupsQuery = useInfiniteFriendGroups(groupsParams, FRIENDS_PAGE_SIZE);
  const requestsQuery = useInfiniteIncomingFriendRequests(FRIENDS_PAGE_SIZE);
  const outgoingQuery = useInfiniteOutgoingFriendRequests(FRIENDS_PAGE_SIZE);
  const acceptRequest = useAcceptFriendRequest();
  const rejectRequest = useRejectFriendRequest();
  const cancelRequest = useCancelFriendRequest();
  const removeFriend = useRemoveFriend();
  const blockUser = useBlockUser();
  const reportUser = useReportUser();
  const unblockUser = useUnblockUser();
  const updateGroup = useUpdateFriendGroup();
  const deleteGroup = useDeleteFriendGroup();

  const { contentWidth, contentStyle, gridGap, columns, cardWidth } = useContentLayout({
    maxWidth: 900,
    minCardWidth: 320,
    maxColumns: 2,
  });
  const { items: friends, loadMore: loadMoreFriends } = useInfiniteListData(friendsQuery);
  const { items: groups, loadMore: loadMoreGroups } = useInfiniteListData(groupsQuery);
  const { items: requests, loadMore: loadMoreRequests } = useInfiniteListData(requestsQuery);
  const { items: outgoing, loadMore: loadMoreOutgoing } = useInfiniteListData(outgoingQuery);
  const blockedQuery = useBlockedUsers({ search: tab === "blocked" ? debouncedSearch : undefined });
  const blocked = React.useMemo(() => blockedQuery.data ?? [], [blockedQuery.data]);

  const activeItemsCount =
    tab === "groups"
      ? groups.length
      : tab === "requests"
        ? requests.length
        : tab === "sent"
          ? outgoing.length
          : tab === "blocked"
            ? blocked.length
            : friends.length;

  const listRef = React.useRef<FlashListRef<FriendsRow>>(null);
  const prepareForLayoutAnimationRender = React.useCallback(
    () => listRef.current?.prepareForLayoutAnimationRender(),
    [],
  );
  const requestVisibleIds = React.useMemo(
    () => (tab === "requests" ? requests.map((entry) => entry.id) : []),
    [requests, tab],
  );
  const blockedVisibleIds = React.useMemo(
    () => (tab === "blocked" ? blocked.map((entry) => entry.id) : []),
    [blocked, tab],
  );
  const requestRemoval = useListCardRemoval(
    "request",
    prepareForLayoutAnimationRender,
    requestVisibleIds,
  );
  const blockedRemoval = useListCardRemoval(
    "blocked",
    prepareForLayoutAnimationRender,
    blockedVisibleIds,
  );

  const rows = React.useMemo<FriendsRow[]>(() => {
    const isVisible = (entry: { id: string }) =>
      !requestRemoval.removedIds.has(entry.id) && !blockedRemoval.removedIds.has(entry.id);
    const buildKey = (kind: FriendsTab, chunk: { id: string }[]) =>
      `${kind}:${chunk.map((entry) => entry.id).join(":")}`;

    if (tab === "groups") {
      return chunkRows(groups.filter(isVisible), columns).map((items) => ({
        kind: "groups",
        key: buildKey("groups", items),
        items,
      }));
    }
    if (tab === "requests") {
      return chunkRows(requests.filter(isVisible), columns).map((items) => ({
        kind: "requests",
        key: buildKey("requests", items),
        items,
      }));
    }
    if (tab === "sent") {
      return chunkRows(outgoing.filter(isVisible), columns).map((items) => ({
        kind: "sent",
        key: buildKey("sent", items),
        items,
      }));
    }
    if (tab === "blocked") {
      return chunkRows(blocked.filter(isVisible), columns).map((items) => ({
        kind: "blocked",
        key: buildKey("blocked", items),
        items,
      }));
    }
    return chunkRows(friends.filter(isVisible), columns).map((items) => ({
      kind: "friends",
      key: buildKey("friends", items),
      items,
    }));
  }, [
    tab,
    groups,
    requests,
    outgoing,
    blocked,
    friends,
    columns,
    requestRemoval.removedIds,
    blockedRemoval.removedIds,
  ]);
  const contentContainerStyle = React.useMemo(
    () => ({ paddingTop, paddingBottom }),
    [paddingTop, paddingBottom],
  );
  const rowStyle = React.useMemo(() => [contentStyle, { gap: gridGap }], [contentStyle, gridGap]);
  const cardSlotStyle = React.useMemo(() => ({ width: cardWidth }), [cardWidth]);
  const listExtraData = React.useMemo(
    () => ({
      cardSlotStyle,
      rowStyle,
      acceptPending: acceptRequest.isPending,
      rejectPending: rejectRequest.isPending,
      cancelPending: cancelRequest.isPending,
      unblockPending: unblockUser.isPending,
      acceptedIds: requestRemoval.acceptedIds,
      requestExitingIds: requestRemoval.exitingIds,
      blockedExitingIds: blockedRemoval.exitingIds,
    }),
    [
      cardSlotStyle,
      rowStyle,
      acceptRequest.isPending,
      rejectRequest.isPending,
      cancelRequest.isPending,
      unblockUser.isPending,
      requestRemoval.acceptedIds,
      requestRemoval.exitingIds,
      blockedRemoval.exitingIds,
    ],
  );
  const isLoading =
    tab === "groups"
      ? groupsQuery.isLoading
      : tab === "requests"
        ? requestsQuery.isLoading
        : tab === "sent"
          ? outgoingQuery.isLoading
          : tab === "blocked"
            ? blockedQuery.isLoading
            : friendsQuery.isLoading;
  const isError =
    tab === "groups"
      ? groupsQuery.isError
      : tab === "requests"
        ? requestsQuery.isError
        : tab === "sent"
          ? outgoingQuery.isError
          : tab === "blocked"
            ? blockedQuery.isError
            : friendsQuery.isError;
  const activeQuery =
    tab === "groups"
      ? groupsQuery
      : tab === "requests"
        ? requestsQuery
        : tab === "sent"
          ? outgoingQuery
          : friendsQuery;
  const loadMore =
    tab === "groups"
      ? loadMoreGroups
      : tab === "requests"
        ? loadMoreRequests
        : tab === "sent"
          ? loadMoreOutgoing
          : loadMoreFriends;

  function handleSubmitGroup(payload: Parameters<typeof updateGroup.mutateAsync>[0]["payload"]) {
    if (sheet?.type !== "group") return Promise.resolve();

    return updateGroup.mutateAsync({ groupId: sheet.group.id, payload }).then(() => undefined);
  }

  const handleOpenGroup = React.useCallback((group: FriendGroup) => {
    setSheet({ type: "groupDetails", group });
  }, []);
  const handleEditGroup = React.useCallback((group: FriendGroup) => {
    setSheet({ type: "group", group });
  }, []);
  const handleDeleteGroup = React.useCallback((group: FriendGroup) => {
    setSheet({ type: "deleteGroup", group });
  }, []);
  const handleAcceptRequest = React.useCallback(
    (requestId: string) => acceptRequest.mutate(requestId),
    [acceptRequest.mutate],
  );
  const handleRejectRequest = React.useCallback((request: FriendRequestWithDetails) => {
    setSheet({
      type: "declineRequest",
      requestId: request.id,
      senderId: request.sender_id,
    });
  }, []);
  const handleUnblockUser = React.useCallback(
    (userId: string) => unblockUser.mutate(userId),
    [unblockUser.mutate],
  );
  const handleCancelRequest = React.useCallback(
    (requestId: string) => cancelRequest.mutate(requestId),
    [cancelRequest.mutate],
  );
  const handleRemoveFriend = React.useCallback((friendId: string) => {
    setSheet({ type: "removeFriend", friendId });
  }, []);
  const handleRefresh = React.useCallback(
    () => (tab === "blocked" ? blockedQuery : activeQuery).refetch(),
    [activeQuery, blockedQuery, tab],
  );

  const renderRow = React.useCallback(
    ({ item }: { item: FriendsRow }) => {
      switch (item.kind) {
        case "groups":
          return (
            <View className="flex-row" style={rowStyle}>
              {item.items.map((entry) => (
                <View key={entry.id} style={cardSlotStyle}>
                  <FriendGroupCard
                    group={entry}
                    onOpen={handleOpenGroup}
                    onEdit={handleEditGroup}
                    onDelete={handleDeleteGroup}
                  />
                </View>
              ))}
            </View>
          );
        case "requests":
          return (
            <View className="flex-row" style={rowStyle}>
              {item.items.map((entry) => (
                <AnimatedListCard
                  kind="request"
                  id={entry.id}
                  key={entry.id}
                  exiting={requestRemoval.exitingIds.has(entry.id)}
                  style={cardSlotStyle}
                >
                  <RequestCard
                    request={entry}
                    accepting={acceptRequest.isPending}
                    rejecting={rejectRequest.isPending}
                    accepted={requestRemoval.acceptedIds.has(entry.id)}
                    onAccept={handleAcceptRequest}
                    onReject={handleRejectRequest}
                  />
                </AnimatedListCard>
              ))}
            </View>
          );
        case "blocked":
          return (
            <View className="flex-row" style={rowStyle}>
              {item.items.map((entry) => (
                <AnimatedListCard
                  kind="blocked"
                  id={entry.id}
                  key={entry.id}
                  exiting={blockedRemoval.exitingIds.has(entry.id)}
                  style={cardSlotStyle}
                >
                  <BlockedUserCard
                    user={entry}
                    isPending={unblockUser.isPending}
                    onUnblock={handleUnblockUser}
                  />
                </AnimatedListCard>
              ))}
            </View>
          );
        case "sent":
          return (
            <View className="flex-row" style={rowStyle}>
              {item.items.map((entry) => (
                <View key={entry.id} style={cardSlotStyle}>
                  <OutgoingRequestCard
                    request={entry}
                    cancelling={cancelRequest.isPending}
                    onCancel={handleCancelRequest}
                  />
                </View>
              ))}
            </View>
          );
        case "friends":
          return (
            <View className="flex-row" style={rowStyle}>
              {item.items.map((entry) => (
                <View key={entry.id} style={cardSlotStyle}>
                  <FriendCard
                    friend={entry}
                    href={{
                      pathname: "/friends/[id]",
                      params: { id: entry.friend_id },
                    }}
                    onRemove={handleRemoveFriend}
                  />
                </View>
              ))}
            </View>
          );
      }
    },
    [
      rowStyle,
      cardSlotStyle,
      handleOpenGroup,
      handleEditGroup,
      handleDeleteGroup,
      handleAcceptRequest,
      handleRejectRequest,
      handleUnblockUser,
      handleCancelRequest,
      handleRemoveFriend,
      acceptRequest.isPending,
      rejectRequest.isPending,
      unblockUser.isPending,
      cancelRequest.isPending,
      requestRemoval.acceptedIds,
      requestRemoval.exitingIds,
      blockedRemoval.exitingIds,
    ],
  );

  return (
    <>
      <Stack.Screen options={{ title: t("Friends") }} />
      <View className="flex-1 bg-bg">
        <PinnedListHeader contentWidth={contentWidth} onLayout={onHeaderLayout}>
          {/* One header for every tab, so switching between searchable and non-searchable
              tabs animates the search button away instead of rebuilding the tabs. */}
          <ExpandingSearchHeader
            search={search}
            onChangeSearch={handleSearchChange}
            placeholder={tab === "groups" ? t("Search groups") : t("Search friends")}
            contentWidth={contentWidth}
            searchEnabled={tab === "friends" || tab === "groups"}
          >
            {(opacity) => (
              <FriendsTabs
                opacity={opacity}
                value={tab}
                friendsCount={friends.length}
                groupsCount={groups.length}
                requestsCount={requests.length}
                sentCount={outgoing.length}
                blockedCount={blocked.length}
                onChange={handleTabChange}
              />
            )}
          </ExpandingSearchHeader>
        </PinnedListHeader>
        <StyledFlashList
          onRefresh={handleRefresh}
          progressViewOffset={paddingTop}
          listRef={listRef}
          data={isLoading || isError ? EMPTY_ROWS : rows}
          renderItem={renderRow}
          keyExtractor={getFriendsRowKey}
          getItemType={getFriendsRowType}
          className="flex-1"
          contentContainerStyle={contentContainerStyle}
          onScroll={
            activeTargetId && !activeTargetId.startsWith("nav-") ? requestMeasure : undefined
          }
          scrollEventThrottle={
            activeTargetId && !activeTargetId.startsWith("nav-") ? 16 : undefined
          }
          ItemSeparatorComponent={RowSeparator}
          onEndReached={loadMore}
          isLoadingMore={activeQuery.isFetchingNextPage}
          ListFooterComponent={
            <View className="gap-4" style={contentStyle}>
              {isLoading ? <ListRowsSkeleton /> : null}
              {isError ? <InlineState message={t("Failed to load friends.")} /> : null}
              {!isLoading && !isError && activeItemsCount === 0 ? (
                <InlineState
                  mascot={debouncedSearch ? "magnifying-glass" : "sad-alone"}
                  message={
                    debouncedSearch
                      ? tab === "groups"
                        ? t("No groups match your search.")
                        : t("No friends match your search.")
                      : tab === "groups"
                        ? t("No groups yet.")
                        : tab === "requests"
                          ? t("No incoming requests.")
                          : tab === "sent"
                            ? t("No sent requests.")
                            : t("No friends yet.")
                  }
                  pointToCreateButton={!debouncedSearch && (tab === "friends" || tab === "groups")}
                />
              ) : null}
            </View>
          }
          extraData={listExtraData}
        />

        {inviteUserId ? (
          <FriendInviteSheet
            key={inviteUserId}
            userId={inviteUserId}
            onClose={() => setInviteUserId(null)}
          />
        ) : null}
        {sheet?.type === "groupDetails" ? (
          <FriendGroupDetailsSheet
            group={sheet.group}
            onClose={() => setSheet(null)}
            onEdit={(group) => setSheet({ type: "group", group })}
            onOpenMember={(userId) =>
              router.push({ pathname: "/friends/[id]", params: { id: userId } } as never)
            }
          />
        ) : null}
        {sheet?.type === "group" ? (
          <FriendGroupSheet
            open
            group={sheet.group}
            isSaving={updateGroup.isPending}
            onOpenChange={(open) => {
              if (!open) {
                setSheet(null);
              }
            }}
            onSubmit={handleSubmitGroup}
          />
        ) : null}
        {sheet?.type === "removeFriend" ? (
          <ConfirmActionSheet
            open
            title={t("Remove Friend")}
            description={t(
              "Are you sure you want to remove this friend? You will need to send a new friend request to reconnect.",
            )}
            confirmLabel={t("Remove Friend")}
            isPending={removeFriend.isPending}
            error={removeFriend.error?.message}
            secondaryLabel={t("Remove and block")}
            onSecondary={() => setSheet({ type: "blockUser", userId: sheet.friendId })}
            onOpenChange={(open) => {
              if (!open) setSheet(null);
            }}
            onConfirm={() => {
              removeFriend.mutate(sheet.friendId, {
                onSuccess: () => setSheet(null),
              });
            }}
          />
        ) : null}
        {sheet?.type === "declineRequest" ? (
          <ConfirmActionSheet
            open
            title={t("Decline Request")}
            description={t("They will not be told. You can accept a new request from them later.")}
            confirmLabel={t("Decline")}
            isPending={rejectRequest.isPending}
            error={rejectRequest.error?.message}
            secondaryLabel={t("Decline and block")}
            onSecondary={() => setSheet({ type: "blockUser", userId: sheet.senderId })}
            onOpenChange={(open) => {
              if (!open) setSheet(null);
            }}
            onConfirm={() => {
              rejectRequest.mutate(sheet.requestId, { onSuccess: () => setSheet(null) });
            }}
          />
        ) : null}
        {sheet?.type === "blockUser" ? (
          <ConfirmActionSheet
            open
            title={t("Block this person?")}
            description={t(
              "They will not be able to send you friend requests, and your wishlists stop being visible to them. You can undo this from the Blocked tab.",
            )}
            confirmLabel={t("Block")}
            isPending={blockUser.isPending || reportUser.isPending}
            error={blockUser.error?.message ?? reportUser.error?.message}
            secondaryLabel={t("Report and block")}
            onSecondary={() => {
              reportUser.mutate(sheet.userId, { onSuccess: () => setSheet(null) });
            }}
            onOpenChange={(open) => {
              if (!open) setSheet(null);
            }}
            onConfirm={() => {
              blockUser.mutate(sheet.userId, { onSuccess: () => setSheet(null) });
            }}
          />
        ) : null}
        {sheet?.type === "deleteGroup" ? (
          <ConfirmActionSheet
            open
            title={t("Delete group")}
            description={t("Are you sure you want to delete this group?")}
            confirmLabel={t("Delete")}
            isPending={deleteGroup.isPending}
            error={deleteGroup.error?.message}
            onOpenChange={(open) => {
              if (!open) setSheet(null);
            }}
            onConfirm={() => {
              deleteGroup.mutate(sheet.group.id, {
                onSuccess: () => setSheet(null),
              });
            }}
          />
        ) : null}
      </View>
    </>
  );
}

function ConfirmActionSheet({
  open,
  title,
  description,
  confirmLabel,
  isPending,
  error,
  secondaryLabel,
  onSecondary,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  isPending: boolean;
  error?: string;
  /** Optional escalation, e.g. removing a friend and blocking them. */
  secondaryLabel?: string;
  onSecondary?: () => void;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const t = useGT();
  const sheetRef = React.useRef<BottomSheetRef>(null);

  if (!open) return null;

  const hasEscalation = Boolean(secondaryLabel && onSecondary);

  // With an escalation present it takes the slot beside the confirm button, so the two
  // destructive choices sit together and Cancel — the way out — gets the full width below
  // them. Without one, Cancel keeps that slot and the sheet looks as it always has.
  const cancelButton = (
    <Button
      className={hasEscalation ? undefined : "flex-1"}
      variant="outline"
      disabled={isPending}
      onPress={() => void sheetRef.current?.dismiss()}
    >
      <Text>{t("Cancel")}</Text>
    </Button>
  );

  return (
    <BottomSheet
      ref={sheetRef}
      detents={["auto"]}
      onDidDismiss={() => onOpenChange(false)}
      header={<BottomSheetHeader title={title} />}
    >
      <View className="gap-4 px-5">
        <Text className="text-sm text-text-muted">{description}</Text>
        {error ? <Text className="text-sm font-semibold text-destructive">{error}</Text> : null}
        <View className="flex-row gap-2">
          {hasEscalation ? (
            <Button
              className="flex-1 rounded-lg border border-destructive/35 bg-danger-bg"
              variant="ghost"
              disabled={isPending}
              onPress={onSecondary}
            >
              <Text className="text-destructive">{secondaryLabel}</Text>
            </Button>
          ) : (
            cancelButton
          )}
          <Button className="flex-1" variant="destructive" disabled={isPending} onPress={onConfirm}>
            {isPending ? <ActivityIndicator colorClassName="accent-white" /> : null}
            <Text>{confirmLabel}</Text>
          </Button>
        </View>
        {hasEscalation ? cancelButton : null}
      </View>
    </BottomSheet>
  );
}
