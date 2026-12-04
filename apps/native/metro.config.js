const { getDefaultConfig } = require("expo/metro-config");
const { withUniwindConfig } = require("uniwind/metro");

const config = getDefaultConfig(__dirname);

// The `gt-react-native` Babel plugin injects `@formatjs/<pkg>/locale-data/<locale>`
// for every locale in `gt.config.json` x every FormatJS package, but
// `@formatjs/intl-pluralrules` only ships language-level data — there is no
// `zh-Hant` file — so the generated import fails to resolve. Chinese has a single
// "other" plural category regardless of script, so `zh` is the correct data.
const LOCALE_DATA_ALIASES = {
  "@formatjs/intl-pluralrules/locale-data/zh-Hant": "@formatjs/intl-pluralrules/locale-data/zh",
};

// `artifacts/` is showcase capture output plus, on macOS, the whole Xcode
// derived-data tree — written inside the project root while Metro is running. Left
// unblocked, Metro crawls and watches tens of thousands of build files. Expo's own
// default blockList already excludes `android/app/build` and `ios/Pods` this way.
//
// In development Expo loads env files through `require.context` matching every `.env*` file
// in the project root, but only parses `.env`, `.env.local` and the development/production
// variants. Any other `.env.<name>.local`, such as the App Store review values in
// `.env.store.local`, would be compiled as JavaScript and break the bundle. Those files are
// read by Node tooling (`store.config.js`), never by the app.
config.resolver.blockList = [
  ...config.resolver.blockList,
  /^artifacts[\\/]/,
  /[\\/]apps[\\/]native[\\/]artifacts[\\/]/,
  /[\\/]apps[\\/]native[\\/]\.env\.(?!(?:development|production)\.local$)[^\\/]+\.local$/,
];

const baseResolveRequest = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = baseResolveRequest ?? context.resolveRequest;
  return resolve(context, LOCALE_DATA_ALIASES[moduleName] ?? moduleName, platform);
};

module.exports = withUniwindConfig(config, {
  // relative path to your global.css file (from previous step)
  cssEntryFile: "./global.css",
  // (optional) path where we gonna auto-generate typings
  // defaults to project's root
  dtsFile: "./uniwind-types.d.ts",
  extraThemes: [
    "blue-light",
    "blue-dark",
    "peach-light",
    "peach-dark",
    "mint-light",
    "mint-dark",
    "lavender-light",
    "lavender-dark",
  ],
});
