/**
 * Constants shared by the in-app showcase fixtures, the capture coordinator and the
 * host-side runner in `scripts/showcase/`. Deliberately free of imports so the runner
 * can load this file directly under Node's type stripping.
 */

/**
 * Every screen the coordinator can put on display, in tab order. The store scenes below
 * are a subset; the rest exist so a layout review (a new form factor, say) can photograph
 * the whole app against the same fixtures. The signed-out pages sit near the end, so a
 * full run signs out once rather than once per page. The create sheet is last of all:
 * withdrawing the overlay does not dismiss a presented sheet, so it would linger over
 * every page captured after it, sign-out included.
 */
export const SHOWCASE_PAGES = [
  "wishlists",
  "wishlist",
  "discover",
  "friends",
  "friend",
  "friend-wishlist",
  "secret-santa",
  "secret-santa-event",
  "secret-santa-join",
  "profile",
  "profile-ideas",
  "profile-bugs",
  "subscription",
  "sign-in",
  "email-auth",
  "item-link",
] as const;

export type ShowcasePage = (typeof SHOWCASE_PAGES)[number];

/**
 * Declaration order is the store gallery order, and the capture filenames are numbered
 * from it — App Store Connect and Play Console both take screenshots in file order, so
 * this array is the single place that decides what a browsing user sees first. The
 * opening three carry the pitch: what it is (a wishlist you fill from any shop link),
 * where it works (from any app, via the share sheet), and what it does for the people
 * you buy for. Reorder here and the numbering follows.
 */
export const SHOWCASE_SCENES = [
  "item-link",
  "share",
  "discover",
  "wishlists",
  "wishlist",
  "secret-santa-event",
] as const satisfies readonly (ShowcasePage | "share")[];

export type ShowcaseScene = (typeof SHOWCASE_SCENES)[number];

/**
 * `share` is photographed in the browser's share sheet, outside the app, so the app never
 * navigates to it. Every other scene is one of the app's own screens.
 */
export type ShowcaseAppScene = Exclude<ShowcaseScene, "share">;

/**
 * Capture filename stem, prefixed with its position in the gallery it belongs to. A
 * device that skips a scene numbers its own gallery without a gap. Zero-padded so a
 * lexicographic listing — which is what both consoles and every file picker give you —
 * still matches the numeric order once there are ten or more.
 */
export function showcaseSceneFileStem(
  scene: ShowcaseScene,
  gallery: readonly ShowcaseScene[] = SHOWCASE_SCENES,
): string {
  const position = gallery.indexOf(scene) + 1;
  return `${String(position).padStart(2, "0")}-${scene}`;
}

export function isShowcaseAppScene(value: unknown): value is ShowcaseAppScene {
  return value !== "share" && SHOWCASE_SCENES.some((scene) => scene === value);
}

export function isShowcasePage(value: unknown): value is ShowcasePage {
  return SHOWCASE_PAGES.some((page) => page === value);
}

/**
 * One request from the capture runner. The id grows with every request, also across
 * runner restarts, so asking again for the page already on screen still gets a fresh
 * readiness report and a late response for an older request can be ignored.
 */
export type ShowcaseRequest = { scene: ShowcasePage; id: number };

export function parseShowcaseRequest(value: unknown): ShowcaseRequest | null {
  if (typeof value !== "object" || value === null) return null;
  const { scene, id } = value as { scene?: unknown; id?: unknown };
  return isShowcasePage(scene) && typeof id === "number" ? { scene, id } : null;
}

/**
 * The runner reverses this port onto both the simulator and the emulator, so the app
 * always reaches the control channel at 127.0.0.1 regardless of platform.
 */
export const SHOWCASE_CONTROL_PORT = 8299;
export const SHOWCASE_CONTROL_ORIGIN = `http://127.0.0.1:${SHOWCASE_CONTROL_PORT}`;

/**
 * The control server also serves `scripts/showcase/assets/`, so fixture rows can carry
 * ordinary image URLs without a storage bucket behind them.
 */
export function showcaseAssetUrl(path: string): string {
  return `${SHOWCASE_CONTROL_ORIGIN}/assets/${path}`;
}

/** Seeded vector portraits are rendered on demand, so no avatar files are checked in. */
export function showcaseAvatarUrl(initials: string, from: string, to: string): string {
  const query = new URLSearchParams({ from, to }).toString();
  return `${SHOWCASE_CONTROL_ORIGIN}/avatars/${encodeURIComponent(initials)}.png?${query}`;
}

/** Fixed ids let the runner, the fixtures and the app agree on the detail scenes. */
export const SHOWCASE_OWNER_ID = "5b0f9c40-0000-4000-8000-000000000001";
export const SHOWCASE_WISHLIST_ID = "5b0f9c40-0000-4000-8000-000000000101";
export const SHOWCASE_EVENT_ID = "5b0f9c40-0000-4000-8000-000000000201";

export const SHOWCASE_FRIEND_IDS = [
  "5b0f9c40-0000-4000-8000-000000000002",
  "5b0f9c40-0000-4000-8000-000000000003",
  "5b0f9c40-0000-4000-8000-000000000004",
  "5b0f9c40-0000-4000-8000-000000000005",
  "5b0f9c40-0000-4000-8000-000000000006",
] as const;

/** Sends the friend request that the Friends scene shows as an incoming badge. */
export const SHOWCASE_REQUESTER_ID = "5b0f9c40-0000-4000-8000-000000000007";

/**
 * The product link the create-from-link scene opens with. Nothing fetches it — the
 * showcase build answers the scrape locally — but it has to look like a link a shopper
 * would actually paste.
 */
// Short enough that the field shows the whole link rather than scrolling to its tail,
// which is what a reader needs to see to understand the screen.
export const SHOWCASE_ITEM_LINK_URL = "https://amazon.com/dp/B0BVZ7M9Q8";

/** What the showcase build returns instead of calling the scraper. */
export const SHOWCASE_SCRAPED_PRODUCT = {
  title: "Fujifilm Instax Mini 12 Camera",
  description: "Mint green, plus film if you're feeling generous",
  image: showcaseAssetUrl("content/items/fujifilm-instax-mini-12.jpg"),
  price: "79.99",
  discount_price: null,
  has_discount: false,
  discount_end_date: null,
  currency: "USD",
};

/**
 * The product page the `share` scene opens in the browser and shares from. The control
 * server renders it from the scraped product above, so the page, the link in the share
 * sheet and the item the next screenshot fills in are one product.
 */
export const SHOWCASE_SHOP_PAGE_PATH = "/shop";

/**
 * Scenes that are an overlay over a route rather than a route of their own. The
 * capture coordinator navigates to the scene's route and then asks the app to open
 * this, so the capture is the production sheet rather than a rebuilt one.
 */
export type ShowcaseOverlay = "item-link";

export function showcaseSceneOverlay(page: ShowcasePage): ShowcaseOverlay | null {
  return page === "item-link" ? "item-link" : null;
}

const SHOWCASE_PAGE_ROUTES: Readonly<Record<ShowcasePage, string>> = {
  "sign-in": "/(auth)/sign-in",
  "email-auth": "/(auth)/email-auth",
  wishlists: "/(tabs)/wishlists",
  wishlist: `/(tabs)/wishlists/${SHOWCASE_WISHLIST_ID}`,
  // The create sheet defaults to the wishlist the user is looking at, so the link scene
  // opens over the same detail route.
  "item-link": `/(tabs)/wishlists/${SHOWCASE_WISHLIST_ID}`,
  discover: "/(tabs)/wishlists/discover",
  friends: "/(tabs)/friends",
  friend: `/(tabs)/friends/${SHOWCASE_FRIEND_IDS[0]}`,
  // The friend route renders the same detail screen; the fixtures have no wishlist owned
  // by a friend, so it opens the owner's one.
  "friend-wishlist": `/(tabs)/friends/wishlist/${SHOWCASE_WISHLIST_ID}`,
  "secret-santa": "/(tabs)/secret-santa",
  "secret-santa-event": `/(tabs)/secret-santa/${SHOWCASE_EVENT_ID}`,
  "secret-santa-join": "/(tabs)/secret-santa/join",
  profile: "/(tabs)/profile",
  "profile-ideas": "/(tabs)/profile/ideas",
  "profile-bugs": "/(tabs)/profile/bugs",
  subscription: "/subscription",
};

/** The auth screens redirect a signed-in visitor, so the coordinator signs out for them. */
export function showcasePageIsSignedOut(page: ShowcasePage): boolean {
  return page === "sign-in" || page === "email-auth";
}

export function showcaseSceneRoute(page: ShowcasePage): string {
  return SHOWCASE_PAGE_ROUTES[page];
}

/**
 * Matches the pathname expo-router reports once `showcaseSceneRoute` has settled.
 * Groups such as `(tabs)` are not part of the resolved pathname.
 */
export function showcaseSceneMatchesPathname(page: ShowcasePage, pathname: string): boolean {
  const path = (pathname.split(/[?#]/u, 1)[0] ?? pathname).replace(/\/$/u, "") || "/";
  return path === SHOWCASE_PAGE_ROUTES[page].replace(/\/\([^)]+\)/gu, "");
}
