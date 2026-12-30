/**
 * A Supabase stand-in backed entirely by `./data.ts`, used only when
 * `EXPO_PUBLIC_SHOWCASE=1`. App-store captures need one deterministic account on
 * screen, not a database — this removes Docker, the local stack and the seeding step
 * from the screenshot harness while the app keeps calling its production queries.
 *
 * Reads are answered. Writes succeed without recording anything, so a stray mutation
 * never throws, except new items and read notifications: those are kept in memory until
 * the app relaunches, so a screen recording can show an item added from a link land in
 * its wishlist, or start with the notifications already read.
 */

import type { WishlistSupabaseClient } from "../types";
import { localizeShowcaseData } from "./localization";
import {
  SHOWCASE_BLOCKED_USERS,
  SHOWCASE_DISCOVER_SECTIONS,
  SHOWCASE_EXCHANGE_RATES,
  SHOWCASE_FRIENDS,
  SHOWCASE_GIFT_SUGGESTIONS,
  SHOWCASE_INCOMING_REQUESTS,
  SHOWCASE_ITEMS,
  SHOWCASE_NOTIFICATIONS,
  SHOWCASE_PROFILE,
  SHOWCASE_PUBLIC_PROFILES,
  SHOWCASE_SECRET_SANTA_DETAILS,
  SHOWCASE_SECRET_SANTA_LIST,
  SHOWCASE_SETTINGS,
  SHOWCASE_STATISTICS,
  SHOWCASE_SUBSCRIPTION,
  SHOWCASE_UPCOMING_WISHLISTS,
  SHOWCASE_USER,
  SHOWCASE_WISHLISTS,
  PRIORITY_NAMES,
} from "./data";

/** Fixture rows are ordinary interfaces, so columns are read through a cast. */
type Row = object;
type Params = Record<string, unknown>;

function column(row: Row, name: string): unknown {
  return (row as Record<string, unknown>)[name];
}

const SHOWCASE_SESSION = {
  access_token: "showcase-access-token",
  refresh_token: "showcase-refresh-token",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: {
    id: SHOWCASE_USER.id,
    aud: "authenticated",
    role: "authenticated",
    email: SHOWCASE_USER.email,
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: { full_name: SHOWCASE_USER.displayName },
    created_at: new Date(0).toISOString(),
  },
};

function ok<T>(data: T) {
  return Promise.resolve({ data, error: null });
}

function page<T>(rows: readonly T[], params: Params, skipKey = "p_skip", takeKey = "p_take") {
  const skip = Number(params[skipKey] ?? 0);
  const take = Number(params[takeKey] ?? rows.length);
  return rows.slice(skip, skip + take);
}

const createdItems: Row[] = [];
const readNotificationIds = new Set<unknown>();

function liveNotifications(): Row[] {
  return SHOWCASE_NOTIFICATIONS.map((notification) =>
    readNotificationIds.has(notification.id) ? { ...notification, is_read: true } : notification,
  );
}

/** Newest first, as the default `newest` sort returns them. */
function itemsOfWishlist(wishlistId: unknown): Row[] {
  return [...createdItems, ...SHOWCASE_ITEMS].filter(
    (item) => column(item, "wishlist_id") === wishlistId,
  );
}

function withLiveItemCount(wishlist: Row): Row {
  return { ...wishlist, items_count: itemsOfWishlist(column(wishlist, "id")).length };
}

function recordCreatedItem(payload: Row): Row {
  const priorityId = column(payload, "priority_id");
  const item = {
    ...payload,
    id: `5b0f9c40-0000-4000-9000-${String(createdItems.length + 1).padStart(12, "0")}`,
    priority_name: typeof priorityId === "string" ? (PRIORITY_NAMES[priorityId] ?? null) : null,
    created_at: new Date().toISOString(),
    reserved_by: null,
  };
  createdItems.unshift(item);
  return item;
}

/**
 * Only the RPCs the capture pages reach are answered by name. Anything else
 * resolves empty, which keeps an unrelated screen from erroring mid-run.
 */
const RPC_HANDLERS: Record<string, (params: Params) => unknown> = {
  get_my_wishlists_feed: (params) => page(SHOWCASE_WISHLISTS.map(withLiveItemCount), params),
  get_wishlist_by_id: (params) => {
    const wishlist = SHOWCASE_WISHLISTS.find((entry) => entry.id === params.p_wishlist_id);
    return wishlist ? withLiveItemCount(wishlist) : null;
  },
  get_profile_details: ({ p_user_id: userId }) =>
    userId && userId !== SHOWCASE_PROFILE.id
      ? PROFILE_ROWS.filter((profile) => column(profile, "id") === userId)
      : [showcaseProfile],
  get_wishlist_items: (params) => page(itemsOfWishlist(params.p_wishlist_id), params),
  get_user_stats: () => [
    {
      ...SHOWCASE_STATISTICS,
      total_items_count: SHOWCASE_STATISTICS.total_items_count + createdItems.length,
    },
  ],
  get_friends_wishlists_discover_all: (params) => page(SHOWCASE_DISCOVER_SECTIONS, params),
  get_friends_wishlists_discover: (params) => page(SHOWCASE_DISCOVER_SECTIONS, params),
  get_friends_upcoming_wishlists: () => SHOWCASE_UPCOMING_WISHLISTS,
  // The Discover tabs these back are not captured; answering them keeps a stray tab
  // switch from erroring rather than rendering an empty state.
  get_reserved_items_by_me: () => [],
  get_my_bought_items: () => [],
  // A friend's profile in the layout-review pages. The fixtures own no wishlists for a
  // friend, so it lists the owner's rather than rendering an empty profile.
  get_friend_wishlists: (params) => page(SHOWCASE_WISHLISTS, params),
  get_friends: (params) => page(SHOWCASE_FRIENDS, params),
  get_incoming_friend_requests_with_details: (params) => page(SHOWCASE_INCOMING_REQUESTS, params),
  get_outgoing_friend_requests_with_details: () => [],
  get_friend_groups: () => [],
  get_blocked_users: () => SHOWCASE_BLOCKED_USERS,
  list_secret_santa_events: () => SHOWCASE_SECRET_SANTA_LIST,
  get_secret_santa_details: () => SHOWCASE_SECRET_SANTA_DETAILS,
  get_user_visible_items_by_max_price: () => SHOWCASE_GIFT_SUGGESTIONS,
  get_user_notifications: (params) => page(liveNotifications(), params, "p_offset", "p_limit"),
  get_unread_notifications_count: () =>
    liveNotifications().filter((notification) => !column(notification, "is_read")).length,
};

let showcaseProfile = { ...SHOWCASE_PROFILE };

const PROFILE_ROWS: readonly Row[] = SHOWCASE_PUBLIC_PROFILES.map((profile) =>
  profile.id === SHOWCASE_PROFILE.id
    ? SHOWCASE_PROFILE
    : { ...profile, bio: null, height: 168, shoe_size: 38.5, userGuideStep: 15 },
);

const TABLES: Record<string, readonly Row[]> = {
  profiles: PROFILE_ROWS,
  user_settings: [SHOWCASE_SETTINGS],
  user_subscriptions: [SHOWCASE_SUBSCRIPTION],
  exchange_rates: SHOWCASE_EXCHANGE_RATES,
};

/**
 * A thenable PostgREST-shaped builder. Filters are applied on read; a write resolves
 * with its own payload so `.select().single()` after an insert still returns a row.
 */
function createQueryBuilder(table: string) {
  let rows: readonly Row[] =
    table === "notifications" ? liveNotifications() : (TABLES[table] ?? []);
  let written: Row | Row[] | null = null;

  // Runs when the query resolves, after its filters have narrowed `rows`.
  function commit() {
    if (table === "notifications" && written && column(written, "is_read") === true) {
      for (const row of rows) readNotificationIds.add(column(row, "id"));
    }
    if (table === "profiles" && rows.length === 1 && written && !Array.isArray(written)) {
      showcaseProfile = { ...showcaseProfile, ...written };
    }
    return written;
  }

  const builder = {
    select: () => builder,
    // Ordering and range are irrelevant against a handful of fixed rows.
    order: () => builder,
    limit: () => builder,
    range: () => builder,
    or: () => builder,
    eq(name: string, value: unknown) {
      rows = rows.filter((row) => column(row, name) === value);
      return builder;
    },
    neq(name: string, value: unknown) {
      rows = rows.filter((row) => column(row, name) !== value);
      return builder;
    },
    in(name: string, values: readonly unknown[]) {
      rows = rows.filter((row) => values.includes(column(row, name)));
      return builder;
    },
    insert(payload: Row | Row[]) {
      written = table === "item" && !Array.isArray(payload) ? recordCreatedItem(payload) : payload;
      return builder;
    },
    update(payload: Row) {
      written = payload;
      return builder;
    },
    upsert(payload: Row | Row[]) {
      written = payload;
      return builder;
    },
    delete() {
      written = [];
      return builder;
    },
    single: () => ok(localizeShowcaseData(commit() ?? rows[0] ?? null)),
    maybeSingle: () => ok(localizeShowcaseData(commit() ?? rows[0] ?? null)),
    // Deliberately thenable: PostgREST builders are awaited without a terminal call.
    // oxlint-disable-next-line no-thenable
    then<TResult>(
      onFulfilled: (value: { data: unknown; error: null }) => TResult,
    ): Promise<TResult> {
      return ok(localizeShowcaseData(commit() ?? rows)).then(onFulfilled);
    },
  };

  return builder;
}

type AuthListener = (event: string, session: typeof SHOWCASE_SESSION | null) => void;

export function createShowcaseClient(): WishlistSupabaseClient {
  // Signed in from the first frame. Signing out is real so the sign-in pages can be
  // captured: they redirect any signed-in visitor straight back to the tabs.
  let session: typeof SHOWCASE_SESSION | null = SHOWCASE_SESSION;
  const listeners = new Set<AuthListener>();
  const setSession = (next: typeof SHOWCASE_SESSION | null) => {
    session = next;
    for (const listener of listeners) listener(next ? "SIGNED_IN" : "SIGNED_OUT", next);
  };

  const client = {
    auth: {
      onAuthStateChange(callback: AuthListener) {
        listeners.add(callback);
        // Asynchronous like the real client, so the subscriber is mounted first.
        queueMicrotask(() => callback(session ? "SIGNED_IN" : "SIGNED_OUT", session));
        return { data: { subscription: { unsubscribe: () => listeners.delete(callback) } } };
      },
      getSession: () => ok({ session }),
      getUser: () => ok({ user: session?.user ?? null }),
      refreshSession: () => ok({ session, user: session?.user ?? null }),
      signInWithPassword: () => {
        setSession(SHOWCASE_SESSION);
        return ok({ session: SHOWCASE_SESSION, user: SHOWCASE_SESSION.user });
      },
      updateUser: () => ok({ user: SHOWCASE_SESSION.user }),
      signOut: () => {
        setSession(null);
        return Promise.resolve({ error: null });
      },
      startAutoRefresh: () => Promise.resolve(),
      stopAutoRefresh: () => Promise.resolve(),
    },
    rpc(name: string, params: Params = {}) {
      return ok(localizeShowcaseData(RPC_HANDLERS[name]?.(params) ?? []));
    },
    from: (table: string) => createQueryBuilder(table),
    storage: {
      from: () => ({
        upload: (path: string) => ok({ path }),
        remove: () => ok([]),
        getPublicUrl: (path: string) => ({ data: { publicUrl: path } }),
      }),
    },
  };

  return client as unknown as WishlistSupabaseClient;
}
