const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { performance } = require("node:perf_hooks");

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
  const { configuration = "Debug", scheme, device } = runOptions;
  const xcode = execFileSync("xcodebuild", ["-version"], { encoding: "utf8" });
  // Expo can sign a build for a chosen simulator, but never one for `--device generic`.
  const isGeneric = device === "generic";
  const key = createHash("sha256")
    .update(
      JSON.stringify([fingerprintHash, configuration, scheme, isGeneric, xcode, process.arch]),
    )
    .digest("hex");
  return { directory: path.join(ROOT, key), isRelease: configuration === "Release" };
}

const appIn = (directory) => {
  const name =
    fs.existsSync(directory) && fs.readdirSync(directory).find((it) => it.endsWith(".app"));
  return name ? path.join(directory, name) : null;
};

/**
 * Expo builds an existing `ios` folder as it is, even when it predates the current native code.
 * This file records the fingerprint the folder was generated from.
 */
const generatedFrom = (projectRoot) => path.join(projectRoot, "ios/.generated-from");

function recordGeneratedProject({ projectRoot, fingerprintHash }) {
  const { birthtimeMs } = fs.statSync(path.join(projectRoot, "ios"));
  // Created since this process started, so by this very run.
  if (birthtimeMs >= performance.timeOrigin)
    fs.writeFileSync(generatedFrom(projectRoot), fingerprintHash);
}

const isProjectCurrent = ({ projectRoot, fingerprintHash }) =>
  fs.existsSync(generatedFrom(projectRoot)) &&
  fs.readFileSync(generatedFrom(projectRoot), "utf8") === fingerprintHash;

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
    recordGeneratedProject(props);
    const { directory, isRelease } = entryFor(props);
    const cached = appIn(directory);
    if (!cached) {
      // Expo builds `--device generic` for Intel and Apple silicon. Build only for this Mac.
      process.env.XCODE_XCCONFIG_FILE ??= path.join(__dirname, "build-cache.xcconfig");
      return null;
    }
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
    if (!isProjectCurrent(props)) {
      console.warn(
        "Build not shared with other worktrees: the ios folder may be out of date. Delete it and run again to share.",
      );
      return null;
    }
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
