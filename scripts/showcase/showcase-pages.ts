#!/usr/bin/env node

/**
 * Photographs every page in SHOWCASE_PAGES on a device that is already running the
 * showcase app, for layout reviews of a new form factor. Store captures stay with
 * `pnpm screenshots`; this writes plain device-resolution PNGs and validates nothing.
 *
 *     pnpm screenshots --device pixel --keep-running   # build, install, leave it up
 *     pnpm screenshots:pages --platform android --out artifacts/pages/fold
 *     pnpm screenshots:pages --platform ios --device <udid> --out artifacts/pages/duo profile
 */

import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeProcess from "node:process";

import {
  SHOWCASE_CONTROL_PORT,
  SHOWCASE_PAGES,
  type ShowcasePage,
} from "../../packages/backend/supabase/showcase/constants.ts";
import { startShowcaseControlServer } from "./showcase-control-server.ts";
import { pngFromScreencap } from "./showcase-images.ts";

const SETTLE_MS = 1_500;

function parseArgs(args: readonly string[]) {
  let platform: "ios" | "android" | null = null;
  let device: string | null = null;
  let out: string | null = null;
  const pages: ShowcasePage[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--platform") {
      const value = args[++index];
      if (value !== "ios" && value !== "android") throw new Error("--platform is ios or android.");
      platform = value;
    } else if (argument === "--device") device = args[++index] ?? null;
    else if (argument === "--out") out = args[++index] ?? null;
    else if (SHOWCASE_PAGES.some((page) => page === argument)) pages.push(argument as ShowcasePage);
    else throw new Error(`Unknown argument '${argument}'. Pages: ${SHOWCASE_PAGES.join(", ")}.`);
  }
  if (!platform || !out)
    throw new Error("Usage: --platform ios|android --out <dir> [--device <id>] [page...]");
  // Always in list order, whatever the command line says: the create sheet must come last
  // because a presented sheet can survive into the next capture.
  const selected = SHOWCASE_PAGES.filter((page) => !pages.length || pages.includes(page));
  return { platform, device, out, pages: selected };
}

function screenshot(platform: "ios" | "android", device: string | null, file: string): void {
  if (platform === "ios") {
    NodeChildProcess.execFileSync("xcrun", [
      "simctl",
      "io",
      device ?? "booted",
      "screenshot",
      file,
    ]);
    return;
  }
  const serial = device ? ["-s", device] : [];
  const output = NodeChildProcess.execFileSync("adb", [...serial, "exec-out", "screencap", "-p"], {
    maxBuffer: 64 * 1024 * 1024,
  });
  NodeFS.writeFileSync(file, pngFromScreencap(output));
}

async function main(): Promise<void> {
  const { platform, device, out, pages } = parseArgs(NodeProcess.argv.slice(2));
  NodeFS.mkdirSync(out, { recursive: true });
  if (platform === "android") {
    const serial = device ? ["-s", device] : [];
    const port = `tcp:${SHOWCASE_CONTROL_PORT}`;
    NodeChildProcess.execFileSync("adb", [...serial, "reverse", port, port]);
    // `pnpm screenshots --keep-running` leaves the store's phone viewport applied, which
    // would photograph a foldable as a phone. Layout reviews want the real display.
    NodeChildProcess.execFileSync("adb", [...serial, "shell", "wm", "size", "reset"]);
    NodeChildProcess.execFileSync("adb", [...serial, "shell", "wm", "density", "reset"]);
  }

  const control = await startShowcaseControlServer();
  const unsettled: ShowcasePage[] = [];
  try {
    for (const page of pages) {
      control.requestScene(page);
      // A page that never settles is still photographed: a crash screen is evidence.
      await control.waitForScene(page, 60_000).catch(() => unsettled.push(page));
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
      const stem = `${String(SHOWCASE_PAGES.indexOf(page) + 1).padStart(2, "0")}-${page}`;
      screenshot(platform, device, NodePath.join(out, `${stem}.png`));
      NodeProcess.stdout.write(
        `Captured ${stem}${unsettled.includes(page) ? " (never settled)" : ""}\n`,
      );
    }
  } finally {
    await control.close();
  }
  if (unsettled.length) throw new Error(`Pages that never settled: ${unsettled.join(", ")}.`);
}

if (import.meta.main) {
  void main().catch((error: unknown) => {
    NodeProcess.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    NodeProcess.exit(1);
  });
}
