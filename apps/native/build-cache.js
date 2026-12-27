const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

/**
 * Reuses iOS simulator builds across worktrees. `expo run:ios` asks for a build whose native
 * fingerprint matches before it runs Xcode. The fingerprint does not cover JavaScript, so a
 * reused Release app gets a fresh bundle, config and update manifest first.
 *
 * Skip it with `--no-build-cache`, for example after you edit the generated `ios` folder by
 * hand. Clear it by deleting ROOT.
 */
const ROOT = path.join(os.homedir(), "Library/Caches/wishlane-ios-builds");
const KEEP = 4;

const run = (command, args, cwd) => execFileSync(command, args, { cwd, stdio: "inherit" });

/** Copy-on-write on APFS, so copies are instant and take no space until they change. */
const clone = (from, to) => run("cp", ["-Rc", from, to]);

function entryFor({ fingerprintHash, runOptions }) {
  const { configuration = "Debug", scheme } = runOptions;
  const xcode = execFileSync("xcodebuild", ["-version"], { encoding: "utf8" });
  const key = createHash("sha256")
    .update(JSON.stringify([fingerprintHash, configuration, scheme, xcode, process.arch]))
    .digest("hex");
  return { directory: path.join(ROOT, key), isRelease: configuration === "Release" };
}

const appIn = (directory) => {
  const name =
    fs.existsSync(directory) && fs.readdirSync(directory).find((it) => it.endsWith(".app"));
  return name ? path.join(directory, name) : null;
};

// These scripts are what Xcode's build phases run, but the packages do not export them.
const inPackage = (name, file) =>
  path.join(path.dirname(require.resolve(`${name}/package.json`)), file);

function refreshJavaScript(app, projectRoot) {
  const node = (script, ...args) => run(process.execPath, [script, ...args], projectRoot);
  // Assets from the old bundle would otherwise pile up in the app.
  fs.rmSync(path.join(app, "assets"), { recursive: true, force: true });
  node(
    require.resolve("expo/bin/cli"),
    "export:embed",
    "--eager",
    "--platform=ios",
    "--dev=false",
    "--bytecode=true",
    `--bundle-output=${path.join(app, "main.jsbundle")}`,
    `--assets-dest=${app}`,
  );
  node(
    inPackage("expo-constants", "scripts/getAppConfig.js"),
    projectRoot,
    path.join(app, "EXConstants.bundle"),
  );
  // expo-updates keys its stored bundle by this manifest, so a stale one would run old code.
  node(
    inPackage("expo-updates", "utils/build/createUpdatesResources.js"),
    "ios",
    projectRoot,
    path.join(app, "EXUpdates.bundle"),
    "all",
  );
}

module.exports = {
  async resolveBuildCache(props) {
    if (props.platform !== "ios") return null;
    const { directory, isRelease } = entryFor(props);
    const cached = appIn(directory);
    if (!cached) return null;
    fs.utimesSync(directory, new Date(), new Date());
    const app = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), "wishlane-ios-build-")),
      path.basename(cached),
    );
    clone(cached, app);
    if (isRelease) refreshJavaScript(app, props.projectRoot);
    return app;
  },

  async uploadBuildCache(props) {
    if (props.platform !== "ios") return null;
    const { directory } = entryFor(props);
    if (appIn(directory)) return null;
    // Rename last, so another worktree never sees a half-copied app.
    fs.mkdirSync(ROOT, { recursive: true });
    const partial = fs.mkdtempSync(path.join(ROOT, ".partial-"));
    clone(props.buildPath, path.join(partial, path.basename(props.buildPath)));
    fs.renameSync(partial, directory);

    const entries = fs
      .readdirSync(ROOT)
      .filter((name) => !name.startsWith("."))
      .map((name) => path.join(ROOT, name))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    for (const old of entries.slice(KEEP)) fs.rmSync(old, { recursive: true, force: true });
    return directory;
  },
};
