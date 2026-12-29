# App-store screenshot showcase

The showcase harness photographs the **real Wishlane app** running against checked-in
sample data. No screenshot-only screen recreates application UI.
`EXPO_PUBLIC_SHOWCASE=1` does two things: it swaps the Supabase client for a
fixture-backed stand-in that answers the app's normal queries from
[`packages/backend/supabase/showcase/`](../packages/backend/supabase/showcase/), and it
enables a non-rendering coordinator that navigates the production routes and reports
when a route has finished fetching. There is no database, no local stack and no Docker
anywhere in the loop.

## Capture the default matrix

From the repository root:

    pnpm screenshots

The command:

1. Starts an isolated Metro server on port 8199 and a control server on port 8299. The
   control server hands scenes to the app, reads readiness back, and serves the fixture
   imagery the sample rows point at. A device the runner has finished with stays booted
   and keeps polling for scenes, so readiness counts only from the app launch the
   current capture started: every launch identifies itself, and the channel is claimed
   by the first identifier the server has not seen before.
2. Builds the selected native apps with a clean Expo prebuild and boots each device.
3. Asks the app for each scene in turn, waits for it to report ready, and captures.
4. Sets the requested system appearance, normalises status bars, converts captures to
   24-bit RGB PNGs without alpha, and validates dimensions, aspect ratio, file size and
   screenshot count before succeeding.
5. Writes upload-ready folders under `apps/native/artifacts/screenshots/` and captioned
   marketing versions under `apps/native/artifacts/framed/`.

Metro and any device the runner started are cleaned up afterwards. Pass
`--keep-running` to leave them up.

## The matrix

| Output folder                     | Capture target       | Upload dimensions | Store slot                            |
| --------------------------------- | -------------------- | ----------------- | ------------------------------------- |
| `apple/iphone-6.9/{light,dark}/`  | iPhone 17 Pro Max    | 1320×2868         | App Store Connect iPhone 6.9-inch     |
| `apple/iphone-6.5/{light,dark}/`  | iPhone 14 Plus       | 1284×2778         | App Store Connect iPhone 6.5-inch     |
| `google-play/phone/{light,dark}/` | Pixel AVD at 420 dpi | 1080×1920         | Google Play phone, portrait 9:16      |
| `apple/iphone-duo/{light,dark}/`  | iPhone Duo, unfolded | 2853×2007         | App Store Connect iPhone Duo (opt-in) |

Phones only: the app has no tablet layouts yet, so `ios.supportsTablet` is `false` in
`apps/native/app.json` and there is no iPad slot to fill.

The Google Play target captures six scenes and each iPhone target five, well inside
Apple's 3–10 limit and Google's phone requirement of 2–8. Fewer, stronger images beat a
full gallery: each one has a single job.

Files are named `NN-scene.png`, where `NN` is the scene's position in that device's
gallery:

    Google Play  01-item-link  02-share  03-discover  04-wishlists  05-wishlist
                 06-secret-santa-event
    iPhone       01-item-link  02-discover  03-wishlists  04-wishlist
                 05-secret-santa-event

App Store Connect and Play Console both take screenshots in file order, and a listing is
skimmed before it is read — Apple shows roughly the first two or three, Google three or
four, so the opening slots carry the pitch: a wishlist you fill from any shop link, that
works from any app through the share sheet, and that stops friends buying the same gift.
Secret Santa is a secondary feature and gets one image, last. The order comes from
`SHOWCASE_SCENES` in [constants.ts](../packages/backend/supabase/showcase/constants.ts),
so reordering that array is the only edit needed — the prefixes follow, a device that
skips a scene numbers its gallery without a gap, and a test asserts the names still sort
into the declared order. Numbers are zero-padded so a tenth scene cannot sort between
the first and the second.

`item-link` is the only scene that is not a route: it is the production
create-from-link sheet, which the coordinator asks the app to open via
`requestShowcaseOverlay` once the wishlist underneath has settled. `CreateMenuHost` owns
that sheet in production and opens it here too, so the capture is the real sheet. The
scrape behind it is answered from `SHOWCASE_SCRAPED_PRODUCT` rather than the network,
which is what lets the run stay offline. It is also exactly the screen a share from
another app lands on, since `CreateMenuHost` opens the same sheet for a share intent.
On iOS a presented sheet outlives the overlay being withdrawn, so the runner relaunches
the app before the scene that follows `item-link`.

`share` is not in the app at all. The runner opens a product page — served by the control
server at `/shop` and rendered from `SHOWCASE_SCRAPED_PRODUCT`, so it is the same product
the `item-link` scene fills in — in Chrome on the emulator, scrolls once so Chrome
collapses its toolbar (which would show the loopback address), and taps the page, which
calls `navigator.share`. What gets photographed is the real Android share sheet with the
real Wishlane target that `expo-share-intent` registers. Android ranks targets by use,
so on a fresh AVD Wishlane is listed last; the runner pins it once through the sheet's
long-press menu, and the pin persists on the AVD. It needs a Google APIs or Play Store
system image, since those ship Chrome, and an English system language, since it finds
the targets by their labels. On Chrome's first-run screens it only ever chooses to stay
signed out — it never adds an account.

iOS has no `simctl` command that can open Safari's share sheet, so the App Store
galleries go without `share` rather than show a sheet that is not the real one.

## iPhone Duo

App Store Connect has a separate screenshot set for the foldable iPhone Duo. The
`iphone-duo` target fills it from the unfolded inner panel. That panel runs the app in
landscape even though `app.json` locks phones to portrait, so the set is 2853×2007.
The target is opt-in, so a plain `pnpm screenshots` never boots it:

    pnpm screenshots --device iphone-duo

It needs a Mac with an iOS 27.1 or later simulator runtime, which is the first to ship
the Duo, and an Xcode with foldable simulator support. `simctl` has no fold command.
Before the app launches, the runner compiles
[`fold-helper/Fold.m`](../scripts/showcase/fold-helper/Fold.m), vendored from
`agent-device`. The helper runs inside the simulator, sends the hinge event that
unfolds the device, and waits until the hinge reads 180°. The Duo has two panels, so every capture names the inner one
(`primary-1`). Output lands in `apple/iphone-duo/{light,dark}/`. The framed treatment
lays out a portrait phone, so the Duo set is left unframed. Add headlines and a device
frame in the store tooling instead.

## When tablets ship

The two Google Play tablet slots are already defined in
[showcase.config.ts](../scripts/showcase/showcase.config.ts) and are skipped only by a
flag. Both reuse the phone AVD and change nothing but the reported viewport, so no
extra emulator image is needed. Capture them with:

    WISHLANE_SHOWCASE_TABLETS=1 pnpm screenshots --platform android

Set `CAPTURE_TABLETS` to default `true` in that file to make them part of every run.
They add `google-play/tablet-7/` (1080×1920 at 288 dpi) and `google-play/tablet-10/`
(1440×2560 at 288 dpi), each with a Google Play slot minimum of 4.

The generated tree is aligned with the store upload fields:

    apps/native/artifacts/
    ├── screenshots/            # bare captures, upload these
    │   ├── apple/iphone-{6.9,6.5}/{light,dark}/{01-item-link,02-discover,…}.png
    │   └── google-play/{phone,tablet-7,tablet-10}/{light,dark}/…
    ├── framed/                 # same names, gradient background + caption
    │   ├── apple/…
    │   └── google-play/…
    └── ios-derived-data/       # simulator build the iOS captures run against

`apps/native/artifacts/` holds everything the harness generates and nothing that
belongs in git. It is ignored by both `.gitignore` and `.easignore`, so a capture never
shows up as pending changes and never rides along in an EAS build archive.

## The framed treatment

Framed images keep the exact store dimensions, so they can be uploaded directly when a
captioned listing is wanted instead of bare screenshots. Each frame is a heavy two-line
headline with a highlighter swash under its last line and the whole phone below it,
sized to whatever room the headline leaves. The frame draws each device's own camera
cutout — the Dynamic Island on the 6.9-inch slot, the notch on the 6.5-inch iPhone 14
Plus, a punch-hole on Android — because simulator captures do not include the hardware.

Headlines are declared per scene under `frames.scenes` in
[showcase.config.ts](../scripts/showcase/showcase.config.ts), alongside the background,
accent and font settings. Three rules are worth keeping when editing them:

- **Headlines are broken by hand**, because the swash marks the last line — where the
  break falls decides what gets emphasised. They name the outcome, not the feature.
- **One message per image.** Two images that make the same promise waste a slot.
- **Nothing but the headline.** Galleries are browsed at thumbnail size, where a 30 px
  annotation on a 1080 px canvas shrinks to about 5 px; only the headline survives, so
  anything worth saying goes there and the real screen is the proof.

Reframing needs nothing but the PNGs already on disk, so iterate on the styling without
booting anything:

    pnpm screenshots --platform android --frames-only

## App Store header video

On iOS 27+ the product page header can be a looping video: 3840×1646, 30 or 60 fps,
5–30 seconds. This one is a prototype, drawn like the Play feature graphic and needing no
device:

    pnpm screenshots:header

It writes `apps/native/artifacts/framed/apple/header/header.mp4` and `header.png`, its
first frame. The wordmark and tagline stay still inside Apple's art safe area (the middle
1646×661, the only part every crop keeps). Six saved-gift cards float on either side. Each
card moves on a sine over the whole 10 seconds, neighbours in opposite directions, so the
loop has no seam. The clip is 60 fps, and each frame is composed in Node with the cards
shifted by fractions of a pixel: the float is slow, and at 30 fps or whole-pixel steps
the cards visibly stop and start. ffmpeg encodes it (H.264 High, yuv420p, BT.709, silent
AAC), and ffprobe checks the size, frame rate and length before the run succeeds.
Install ffmpeg first.

Wow Keywords only takes a still header, so `header.png` goes there. Upload `header.mp4`
in App Store Connect by hand.

## Fast iteration

Capture one scene or device:

    pnpm screenshots --device pixel --scene wishlist
    pnpm screenshots --platform android --scene share

Override the configured appearance:

    pnpm screenshots --appearance dark
    pnpm screenshots --appearance both

Reuse the native build and leave the device up afterwards:

    pnpm screenshots --device pixel --skip-build --keep-running

Skip the framed set, reframe existing captures, list the matrix, or validate existing
files without touching any device:

    pnpm screenshots --no-frames
    pnpm screenshots --frames-only
    pnpm screenshots --list
    pnpm screenshots --validate-only

Capture fails when a PNG is the wrong size, has alpha, is not 8-bit RGB, exceeds the
configured file-size limit, violates Google Play's 9:16 shape, or leaves a full output
set below its store minimum. The harness is the source of truth for upload
dimensions — do not resize its output. If store rules change, update the target's
`storeAsset` specification.

## Every page, for layout reviews

`SHOWCASE_PAGES` in [constants.ts](../packages/backend/supabase/showcase/constants.ts)
lists every screen, of which the store scenes are a subset. To photograph all of them on
a new form factor (a foldable, say), leave a showcase build running and point the pages
script at it:

    WISHLANE_SHOWCASE_AVD=<foldable AVD> pnpm screenshots --device pixel --keep-running
    pnpm screenshots:pages --platform android --out apps/native/artifacts/pages/fold
    pnpm screenshots:pages --platform ios --device <udid> --out apps/native/artifacts/pages/duo

It writes plain device-resolution PNGs and validates nothing against store rules. On
Android it first resets the phone viewport the store run applies, so a foldable is
photographed at its own size. Pages are always captured in list order. The
coordinator signs out for the two auth pages, which redirect any signed-in visitor, and
signs back in for the rest. The create sheet is captured last because a presented sheet
survives the overlay being withdrawn.

## Windows and iOS

`xcodebuild` and `simctl` exist only on macOS, so iOS capture does too:

    pnpm screenshots:android      # the Google Play set, anywhere
    pnpm screenshots:ios          # macOS only

On Windows or Linux the iOS run fails with a clear message before it builds anything,
and there is no CI job standing in for it — the App Store set has to be captured on a
Mac with this repository checked out. Nothing in that run needs credentials, a database
or a Docker daemon, so a Mac with Xcode and the repo is the whole requirement.

## Customising the sample data

- People, wishlists, items, prices, friendships and the Secret Santa event:
  [data.ts](../packages/backend/supabase/showcase/data.ts)
- The gifts on the Birthday lists, in the Secret Santa suggestions and behind the pasted
  link: [item-sets.ts](../packages/backend/supabase/showcase/item-sets.ts). Build with
  `EXPO_PUBLIC_SHOWCASE_ITEM_SET=kitchen`, `pets` or `office` for a themed set. The default
  is `mixed`. Start the control server with the same value, so its shop page matches.
- Which queries the stand-in answers:
  [client.ts](../packages/backend/supabase/showcase/client.ts)
- Scenes, ids and the control/asset origin shared with the runner:
  [constants.ts](../packages/backend/supabase/showcase/constants.ts)
- Device matrix, scenes, headlines and frame styling:
  [showcase.config.ts](../scripts/showcase/showcase.config.ts)
- Simulator/emulator orchestration:
  [showcase.ts](../scripts/showcase/showcase.ts)

Fixture timestamps are generated relative to app launch, so every route shows stable
relative labels ("in 3 weeks") without any stored dates going stale. Wishlist covers
and item images are checked-in Unsplash photographs, cropped tightly around the kind of
subject a shopper would actually save; the control server serves them over the same
loopback tunnel the scene channel uses, so runs stay offline-safe and the files never
ship in a production build. Avatars are gradient initials rendered on demand rather
than synthetic faces.

The floating back button stays visible, so detail screens match the app. Three
app-side details keep captures clean: the fixture profiles have
`userGuideStep = 15`, which is `USER_GUIDE_COMPLETE_STEP`, so the onboarding coach
marks never appear; `NotificationPushBootstrap` skips permission registration and
the permission sheet entirely while `EXPO_PUBLIC_SHOWCASE=1`, so no OS dialog lands on
a screenshot; and the dev menu is silenced on both platforms — on Android through the
shared-preferences file the runner writes with `run-as`, on iOS through the three
`EXDevMenu*` keys [app.config.ts](../apps/native/app.config.ts) adds to the showcase
build's Info.plist. Without those a newly installed dev client opens its menu over the
app as soon as the first screen appears, which is exactly when a capture begins. Themes are driven purely by the device appearance — the fixture settings
use `theme = 'system'`.

## Local prerequisites

- Android: `ANDROID_HOME`, `adb`, `emulator`, and an AVD. Set `WISHLANE_SHOWCASE_AVD`
  if yours is not named `Pixel_10_Pro_XL`, and `WISHLANE_SHOWCASE_ANDROID_ABI` if
  it is not `x86_64`.
- iOS (macOS only): Xcode command-line tools, the configured simulator runtimes, and
  CocoaPods.

Unit tests for the pure parts of the harness — CLI parsing, capture planning, store
validation, frame layout and scene routing — run with `pnpm test:scripts`.
