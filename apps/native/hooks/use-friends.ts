import { useQueuedWrite } from "@/hooks/use-queued-write";
import { findLocalRecord } from "@/lib/local-write-cache";
import { newRecordId } from "@/lib/record-id";
import type { FriendGroup, FriendWithDetails } from "@wishlist/backend/types/friends";
import { hapticError, hapticSuccess } from "@/lib/haptics";
import {
  acceptFriendRequest,
  blockUser,
  cancelFriendRequest,
  getBlockedUsers,
  checkFriendship,
  getFriendGroups,
  getFriendGroupMembers,
  getFriendGroupsWithoutWishlistAccess,
  getFriendProfile,
  getFriends,
  getFriendsWithoutWishlistAccess,
  getIncomingFriendRequests,
  getOutgoingFriendRequests,
  getProfilesByIds,
  getWishlistAccessList,
  rejectFriendRequest,
  removeFriend,
  reportUser,
  searchProfilesByNickname,
  sendFriendRequest,
  unblockUser,
} from "@/api/friends";
import { animateCardRemoval } from "@/lib/card-motion";
import { skipTakeInfiniteQueryOptions, useSkipTakeInfiniteQuery } from "@/hooks/use-infinite-page";
import {
  friendKeys,
  type FriendPaginationParams as PaginationParams,
} from "@/lib/friend-query-keys";
import { wishlistKeys } from "@/lib/wishlist-query-keys";
import { normalizeSearchQuery } from "@/lib/wishlists";
import { useAuth } from "@/providers/auth-provider";
import type {
  FriendGroupPayload,
  GetFriendsWithoutWishlistAccessParams,
} from "@wishlist/backend/types/friends";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import * as React from "react";

/** Lets a caller keep a query idle while the UI that needs it is not on screen. */
type QueryGate = { enabled?: boolean };
type WishlistAccessQueryParams = Pick<
  GetFriendsWithoutWishlistAccessParams,
  "wishlistId" | "search"
>;

export function useInfiniteIncomingFriendRequests(pageSize: number) {
  const { user } = useAuth();

  return useSkipTakeInfiniteQuery({
    queryKey: friendKeys.incoming(user?.id, { take: pageSize }),
    fetchPage: ({ skip, take }) =>
      getIncomingFriendRequests({
        skip,
        take,
      }),
    pageSize,
    enabled: Boolean(user?.id),
  });
}

export function useInfiniteOutgoingFriendRequests(pageSize: number) {
  const { user } = useAuth();

  return useSkipTakeInfiniteQuery({
    queryKey: friendKeys.outgoing(user?.id, { take: pageSize }),
    fetchPage: ({ skip, take }) =>
      getOutgoingFriendRequests({
        skip,
        take,
      }),
    pageSize,
    enabled: Boolean(user?.id),
  });
}

export function useCheckFriendship(userId: string) {
  const { user } = useAuth();

  return useQuery({
    queryKey: friendKeys.check(user?.id, userId),
    queryFn: () => checkFriendship(userId),
    enabled: Boolean(user?.id && userId),
  });
}

export function useProfilesByIds(userIds: string[]) {
  const { user } = useAuth();
  const idsKey = userIds.length ? [...userIds].sort().join("|") : "";

  return useQuery({
    queryKey: friendKeys.profilesByIds(user?.id, idsKey),
    queryFn: () => getProfilesByIds(userIds),
    enabled: Boolean(user?.id) && userIds.length > 0,
    staleTime: 5 * 60 * 1000,
  });
}

export function useFriendProfile(friendId: string) {
  const { user } = useAuth();

  return useQuery({
    queryKey: friendKeys.profile(user?.id, friendId),
    queryFn: () => getFriendProfile(friendId),
    enabled: Boolean(user?.id && friendId),
  });
}

export function useSearchProfilesByNickname(query: string, params?: PaginationParams) {
  const { user } = useAuth();
  const normalizedQuery = normalizeSearchQuery(query);
  const stableParams = React.useMemo(
    () => (params ? { skip: params.skip, take: params.take } : undefined),
    [params?.skip, params?.take],
  );

  return useQuery({
    queryKey: friendKeys.search(user?.id, normalizedQuery, stableParams),
    queryFn: () =>
      searchProfilesByNickname({
        query: normalizedQuery,
        skip: stableParams?.skip,
        take: stableParams?.take,
      }),
    enabled: Boolean(user?.id) && normalizedQuery.length >= 3,
    staleTime: 30_000,
  });
}

export function friendsQueryOptions(
  authUserId: string | undefined,
  params: PaginationParams,
  pageSize: number,
) {
  const normalizedParams = {
    search: normalizeSearchQuery(params.search) || undefined,
  };

  return skipTakeInfiniteQueryOptions({
    queryKey: friendKeys.list(authUserId, { ...normalizedParams, take: pageSize }),
    fetchPage: ({ skip, take }) =>
      getFriends({
        ...normalizedParams,
        skip,
        take,
      }),
    pageSize,
  });
}

export function useInfiniteFriends(
  params: PaginationParams,
  pageSize: number,
  { enabled = true }: QueryGate = {},
) {
  const { user } = useAuth();
  const client = useQueryClient();

  return useInfiniteQuery({
    ...friendsQueryOptions(user?.id, params, pageSize),
    enabled: enabled && Boolean(user?.id),
    placeholderData: () => {
      const rows = client
        .getQueriesData<InfiniteData<FriendWithDetails[]>>({
          queryKey: friendKeys.list(user?.id).slice(0, 3),
        })
        .flatMap(([, data]) => data?.pages.flat() ?? []);
      if (!rows.length) return undefined;
      const unique = [...new Map(rows.map((row) => [row.friend_id, row])).values()];
      const search = normalizeSearchQuery(params.search).toLowerCase();
      return {
        pages: [
          unique.filter((row) =>
            `${row.display_name} ${row.nickname ?? ""}`.toLowerCase().includes(search),
          ),
        ],
        pageParams: [0],
      };
    },
  });
}

export function useInfiniteFriendGroups(
  params: PaginationParams,
  pageSize: number,
  { enabled = true }: QueryGate = {},
) {
  const { user } = useAuth();
  return useInfiniteQuery({
    ...friendGroupsQueryOptions(user?.id, params, pageSize),
    enabled: enabled && Boolean(user?.id),
  });
}

export function friendGroupsQueryOptions(
  userId: string | undefined,
  params: PaginationParams,
  pageSize: number,
) {
  const search = normalizeSearchQuery(params.search) || undefined;
  return skipTakeInfiniteQueryOptions({
    queryKey: friendKeys.groupList(userId, { search, take: pageSize }),
    fetchPage: ({ skip, take }) => getFriendGroups({ search, skip, take }),
    pageSize,
  });
}

export function useFriendGroupMembers(groupId?: string) {
  const { user } = useAuth();

  return useQuery({
    queryKey: friendKeys.groupMembers(user?.id, groupId),
    queryFn: () => getFriendGroupMembers(groupId!),
    enabled: Boolean(user?.id && groupId),
  });
}

export function useSendFriendRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (receiverId: string) => sendFriendRequest(receiverId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: friendKeys.all });
    },
  });
}

export function useAcceptFriendRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (requestId: string) => acceptFriendRequest(requestId),
    onSuccess: async (_, requestId) => {
      hapticSuccess();
      await animateCardRemoval("request", requestId, true);
      await queryClient.invalidateQueries({ queryKey: friendKeys.requests() });
      void queryClient.invalidateQueries({ queryKey: friendKeys.profiles() });
      await queryClient.invalidateQueries({ queryKey: friendKeys.lists() });
    },
    onError: hapticError,
  });
}

export function useRejectFriendRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (requestId: string) => rejectFriendRequest(requestId),
    onSuccess: async (_, requestId) => {
      hapticSuccess();
      await animateCardRemoval("request", requestId);
      await queryClient.invalidateQueries({ queryKey: friendKeys.requests() });
    },
    onError: hapticError,
  });
}

export function useCancelFriendRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (requestId: string) => cancelFriendRequest(requestId),
    onSuccess: async () => {
      hapticSuccess();
      await queryClient.invalidateQueries({ queryKey: friendKeys.requests() });
    },
    onError: hapticError,
  });
}

export function useRemoveFriend() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (friendId: string) => removeFriend(friendId),
    onSuccess: async () => {
      hapticSuccess();
      // Not awaited: refetching every wishlist feed would keep the mutation (and the
      // confirm sheet's loader) pending long after the friend is gone.
      void queryClient.invalidateQueries({ queryKey: wishlistKeys.all });
      void queryClient.invalidateQueries({ queryKey: friendKeys.profiles() });
      await queryClient.invalidateQueries({ queryKey: friendKeys.lists() });
    },
    onError: hapticError,
  });
}

export function useBlockedUsers(params?: PaginationParams) {
  const { user } = useAuth();
  const normalized = params
    ? { ...params, search: normalizeSearchQuery(params.search) || undefined }
    : undefined;

  return useQuery({
    queryKey: friendKeys.blocked(user?.id, normalized),
    queryFn: () => getBlockedUsers(normalized),
    enabled: Boolean(user?.id),
  });
}

export function useBlockUser() {
  return useBlockingMutation(blockUser);
}

export function useReportUser() {
  return useBlockingMutation(reportUser);
}

/** Reporting blocks too, so both drop the friendship and need the same refresh. */
function useBlockingMutation(mutationFn: (userId: string) => Promise<unknown>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: async () => {
      hapticSuccess();
      // The block drops the friendship and any pending request, so every
      // friends list can be stale afterwards.
      void queryClient.invalidateQueries({ queryKey: wishlistKeys.all });
      await queryClient.invalidateQueries({ queryKey: friendKeys.all });
    },
    onError: hapticError,
  });
}

export function useUnblockUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (userId: string) => unblockUser(userId),
    onSuccess: async (_, userId) => {
      hapticSuccess();
      await animateCardRemoval("blocked", userId);
      await queryClient.invalidateQueries({ queryKey: friendKeys.all });
      await queryClient.invalidateQueries({ queryKey: wishlistKeys.all });
    },
    onError: hapticError,
  });
}

export function useCreateFriendGroup() {
  return useQueuedWrite((payload: FriendGroupPayload, userId) => {
    const id = newRecordId();
    const local: FriendGroup = {
      id,
      ...payload,
      description: payload.description ?? null,
      member_count: payload.memberIds.length,
      created_at: new Date().toISOString(),
    };
    return { entity: "group", action: "create", id, userId, payload, local };
  });
}

export function useUpdateFriendGroup() {
  return useQueuedWrite(
    (
      { groupId: id, payload }: { groupId: string; payload: FriendGroupPayload },
      userId,
      client,
    ) => {
      const previous = findLocalRecord<FriendGroup>(client, "group", id);
      const local: FriendGroup = {
        ...previous,
        id,
        ...payload,
        description: payload.description ?? null,
        member_count: payload.memberIds.length,
      };
      return { entity: "group", action: "update", id, userId, payload, local };
    },
  );
}

export function useDeleteFriendGroup() {
  return useQueuedWrite((id: string, userId) => ({
    entity: "group",
    action: "delete",
    id,
    userId,
    payload: {},
    local: undefined,
  }));
}

export function useInfiniteFriendsWithoutWishlistAccess(
  params: WishlistAccessQueryParams,
  pageSize: number,
  { enabled = true }: QueryGate = {},
) {
  const { user } = useAuth();
  const { wishlistId, search } = params;
  const normalizedSearch = normalizeSearchQuery(search) || undefined;

  return useSkipTakeInfiniteQuery({
    queryKey: friendKeys.friendsWithoutWishlistAccess(user?.id, wishlistId, {
      search: normalizedSearch,
      take: pageSize,
    }),
    fetchPage: ({ skip, take }) =>
      getFriendsWithoutWishlistAccess({
        wishlistId,
        search: normalizedSearch,
        skip,
        take,
      }),
    pageSize,
    enabled: enabled && Boolean(user?.id && wishlistId),
  });
}

export function useInfiniteFriendGroupsWithoutWishlistAccess(
  params: WishlistAccessQueryParams,
  pageSize: number,
  { enabled = true }: QueryGate = {},
) {
  const { user } = useAuth();
  const { wishlistId, search } = params;
  const normalizedSearch = normalizeSearchQuery(search) || undefined;

  return useSkipTakeInfiniteQuery({
    queryKey: friendKeys.groupsWithoutWishlistAccess(user?.id, wishlistId, {
      search: normalizedSearch,
      take: pageSize,
    }),
    fetchPage: ({ skip, take }) =>
      getFriendGroupsWithoutWishlistAccess({
        wishlistId,
        search: normalizedSearch,
        skip,
        take,
      }),
    pageSize,
    enabled: enabled && Boolean(user?.id && wishlistId),
  });
}

export function useWishlistAccessList(wishlistId?: string, { enabled = true }: QueryGate = {}) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["wishlist-access-list", user?.id ?? "anonymous", wishlistId],
    queryFn: () => getWishlistAccessList(wishlistId!),
    enabled: enabled && Boolean(user?.id && wishlistId),
  });
}

export function useGrantWishlistGroupAccess() {
  return useQueuedWrite(
    ({ wishlistId: id, groupId: targetId }: { wishlistId: string; groupId: string }, userId) => ({
      entity: "access",
      action: "update",
      id,
      userId,
      payload: { targetId, group: true },
      local: undefined,
    }),
  );
}

export function useRevokeWishlistGroupAccess() {
  return useQueuedWrite(
    ({ wishlistId: id, groupId: targetId }: { wishlistId: string; groupId: string }, userId) => ({
      entity: "access",
      action: "delete",
      id,
      userId,
      payload: { targetId, group: true },
      local: undefined,
    }),
  );
}
