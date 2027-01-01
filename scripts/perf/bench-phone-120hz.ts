#!/usr/bin/env node

import { execFile } from "node:child_process";
import * as http from "node:http";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PERF_SERVER_PORT ?? 41939);
const UDID = process.env.PHONE_UDID ?? "00008150-00165D400C07801C";
const BUNDLE_ID = process.env.PERF_BUNDLE_ID ?? "com.berrynora.wishlane.dev";
const AD_SCRIPT =
  process.env.AGENT_DEVICE_MJS ??
  "/Users/roman/.t3/tools/agent-device/0.22.0/node_modules/agent-device/bin/agent-device.mjs";
const STATE_DIR = process.env.AD_STATE_DIR ?? "/tmp/ad-phone-120hz";
const SESSION = process.env.AD_SESSION ?? "phone-120hz";
const TEAM_ID = process.env.AGENT_DEVICE_IOS_TEAM_ID ?? "N2R2872DTQ";
const BUDGET_120_MS = 1000 / 120; // 8.3333 ms
const BUDGET_60_MS = 1000 / 60; // 16.6667 ms

interface WindowReport {
  windowId: string;
  durationMs: number;
  uiDts: number[];
  jsDts: number[];
}

interface SeriesStats {
  count: number;
  fps: number;
  medianMs: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  over120Count: number;
  over120Pct: number;
  over60Count: number;
  hitch120MsPerSec: number;
  hitch60MsPerSec: number;
}

interface InteractionResult {
  name: string;
  durationMs: number;
  ui: SeriesStats;
  js: SeriesStats;
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx] ?? 0;
}

function computeStats(dts: readonly number[], durationMs: number): SeriesStats {
  if (dts.length === 0) {
    return {
      count: 0,
      fps: 0,
      medianMs: 0,
      p95Ms: 0,
      p99Ms: 0,
      maxMs: 0,
      over120Count: 0,
      over120Pct: 0,
      over60Count: 0,
      hitch120MsPerSec: 0,
      hitch60MsPerSec: 0,
    };
  }
  const sorted = [...dts].sort((a, b) => a - b);
  let over120Count = 0;
  let over60Count = 0;
  let hitch120Ms = 0;
  let hitch60Ms = 0;
  for (const dt of dts) {
    if (dt > BUDGET_120_MS + 1.0) {
      over120Count++;
      hitch120Ms += dt - BUDGET_120_MS;
    }
    if (dt > BUDGET_60_MS + 1.5) {
      over60Count++;
      hitch60Ms += dt - BUDGET_60_MS;
    }
  }
  const secs = Math.max(durationMs / 1000, 0.001);
  return {
    count: dts.length,
    fps: dts.length / secs,
    medianMs: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: sorted[sorted.length - 1] ?? 0,
    over120Count,
    over120Pct: (over120Count / dts.length) * 100,
    over60Count,
    hitch120MsPerSec: hitch120Ms / secs,
    hitch60MsPerSec: hitch60Ms / secs,
  };
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2 : (s[mid] ?? 0);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function ad(...args: string[]): Promise<string> {
  const fullArgs = [
    AD_SCRIPT,
    "--state-dir",
    STATE_DIR,
    "--platform",
    "ios",
    "--udid",
    UDID,
    "--session",
    SESSION,
    ...args,
  ];
  const { stdout } = await execFileAsync(process.execPath, fullArgs, {
    env: { ...process.env, AGENT_DEVICE_IOS_TEAM_ID: TEAM_ID },
    maxBuffer: 10 * 1024 * 1024,
  });
  return stdout;
}

class ProbeController {
  private server: http.Server;
  private seq = 0;
  private pendingCmd: { seq: number; cmd: "start" | "stop"; windowId: string } | null = null;
  private waitingRes: http.ServerResponse | null = null;
  private reportWaiter: ((report: WindowReport) => void) | null = null;
  private connectedWaiter: (() => void) | null = null;
  private connected = false;

  constructor() {
    this.server = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
      if (req.method === "GET" && url.pathname === "/cmd") {
        const clientSeq = Number(url.searchParams.get("seq") ?? "0");
        if (!this.connected) {
          this.connected = true;
          this.connectedWaiter?.();
          this.connectedWaiter = null;
        }
        if (this.pendingCmd && this.pendingCmd.seq > clientSeq) {
          const payload = this.pendingCmd;
          this.pendingCmd = null;
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify(payload));
          return;
        }
        if (this.waitingRes && !this.waitingRes.writableEnded) {
          this.waitingRes.writeHead(200, { "Content-Type": "application/json" });
          this.waitingRes.end(JSON.stringify({ seq: this.seq, cmd: "noop" }));
        }
        this.waitingRes = res;
        return;
      }

      if (req.method === "POST" && url.pathname === "/report") {
        let body = "";
        req.on("data", (chunk: Buffer) => {
          body += chunk.toString("utf8");
        });
        req.on("end", () => {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end('{"ok":true}');
          try {
            const report = JSON.parse(body) as WindowReport;
            this.reportWaiter?.(report);
            this.reportWaiter = null;
          } catch {
            // ignore
          }
        });
        return;
      }

      res.writeHead(404);
      res.end();
    });
  }

  async listen(): Promise<void> {
    await new Promise<void>((resolve) => this.server.listen(PORT, "0.0.0.0", resolve));
  }

  async close(): Promise<void> {
    if (this.waitingRes && !this.waitingRes.writableEnded) {
      this.waitingRes.end();
    }
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  resetForRelaunch(): void {
    this.connected = false;
    this.seq = 0;
    this.pendingCmd = null;
    if (this.waitingRes && !this.waitingRes.writableEnded) {
      this.waitingRes.end();
    }
    this.waitingRes = null;
  }

  async waitForConnection(timeoutMs = 20000): Promise<void> {
    if (this.connected) return;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Timed out waiting for phone PerfProbe connection")),
        timeoutMs,
      );
      this.connectedWaiter = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }

  private dispatch(cmd: "start" | "stop", windowId: string): void {
    this.seq += 1;
    const payload = { seq: this.seq, cmd, windowId };
    if (this.waitingRes && !this.waitingRes.writableEnded) {
      const res = this.waitingRes;
      this.waitingRes = null;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload));
    } else {
      this.pendingCmd = payload;
    }
  }

  async measure(windowId: string, action: () => Promise<void>): Promise<WindowReport> {
    this.dispatch("start", windowId);
    await sleep(60);
    let actionError: unknown = null;
    try {
      await action();
    } catch (error) {
      actionError = error;
    }
    const reportPromise = new Promise<WindowReport>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Timed out waiting for PerfProbe report (${windowId})`)),
        10000,
      );
      this.reportWaiter = (report) => {
        clearTimeout(timer);
        resolve(report);
      };
    });
    this.dispatch("stop", windowId);
    const report = await reportPromise.catch((err) => {
      if (actionError) throw actionError;
      throw err;
    });
    if (actionError) throw actionError;
    return report;
  }
}

async function runSuite(
  probe: ProbeController,
  runIndex: number,
): Promise<{ results: InteractionResult[]; errors: number }> {
  const results: InteractionResult[] = [];
  let errors = 0;

  async function scenario(name: string, fn: () => Promise<void>) {
    try {
      const report = await probe.measure(`${name}#${runIndex}`, fn);
      const ui = computeStats(report.uiDts, report.durationMs);
      const js = computeStats(report.jsDts, report.durationMs);
      if (ui.count === 0 || js.count === 0) errors++;
      results.push({ name, durationMs: report.durationMs, ui, js });
    } catch (error) {
      errors++;
      console.error(`[ERROR] ${name}:`, error instanceof Error ? error.message : error);
    }
  }

  // 0. Idle control (1.2s sitting still on Wishlists)
  await scenario("idle-control", async () => {
    await sleep(1200);
  });

  // 1. Wishlists filter panel open & close
  await scenario("wishlists-filter-toggle", async () => {
    await ad("press", "319", "84");
    await sleep(450);
    await ad("press", "319", "84");
    await sleep(450);
  });

  // 2. Wishlists stats collapse & expand
  await scenario("wishlists-stats-toggle", async () => {
    await ad("press", "201", "180");
    await sleep(450);
    await ad("press", "201", "180");
    await sleep(450);
  });

  // 3. Wishlists FlashList scroll down & up (raw ping-pong swipes)
  await scenario("wishlists-scroll", async () => {
    await ad(
      "swipe",
      "201",
      "680",
      "201",
      "200",
      "--count",
      "4",
      "--pause-ms",
      "280",
      "--pattern",
      "ping-pong",
    );
    await sleep(450);
  });

  // 4. Wishlist detail push + scroll
  await ad("press", "201", "430");
  await sleep(600);
  await scenario("wishlist-detail-scroll", async () => {
    await ad(
      "swipe",
      "201",
      "680",
      "201",
      "240",
      "--count",
      "4",
      "--pause-ms",
      "280",
      "--pattern",
      "ping-pong",
    );
    await sleep(450);
  });
  // Back to Wishlists root (tap Back button or Wishlists tab twice)
  await ad("press", "65", "818");
  await sleep(300);
  await ad("press", "65", "818");
  await sleep(400);

  // 5. Discover screen vertical + horizontal carousel scroll
  await ad("press", "78", "84");
  await sleep(600);
  await scenario("discover-scroll", async () => {
    await ad(
      "swipe",
      "201",
      "680",
      "201",
      "200",
      "--count",
      "4",
      "--pause-ms",
      "280",
      "--pattern",
      "ping-pong",
    );
    await sleep(300);
    // Horizontal carousel swipe
    await ad(
      "swipe",
      "340",
      "460",
      "60",
      "460",
      "--count",
      "2",
      "--pause-ms",
      "280",
      "--pattern",
      "ping-pong",
    );
    await sleep(450);
  });

  // 6. Friends tab: search open/close + tab switches
  await ad("press", "209", "818");
  await sleep(500);
  await scenario("friends-tabs-search", async () => {
    // Open search & close
    await ad("press", "38", "84");
    await sleep(400);
    await ad("press", "364", "84");
    await sleep(400);
    // Switch across Friends -> Groups -> Requests -> Friends pills
    await ad("press", "180", "84");
    await sleep(350);
    await ad("press", "260", "84");
    await sleep(350);
    await ad("press", "105", "84");
    await sleep(350);
  });

  // 7. Profile tab: SettingsHero scroll
  await ad("press", "268", "818");
  await sleep(500);
  await scenario("profile-scroll-hero", async () => {
    await ad(
      "swipe",
      "201",
      "680",
      "201",
      "240",
      "--count",
      "4",
      "--pause-ms",
      "280",
      "--pattern",
      "ping-pong",
    );
    await sleep(450);
  });

  return { results, errors };
}

async function main() {
  const args = process.argv.slice(2);
  let runs = 3;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--runs") runs = Number(args[++i] ?? "3");
  }

  const probe = new ProbeController();
  await probe.listen();

  try {
    const allRuns: InteractionResult[][] = [];
    let totalErrors = 0;
    let totalUiFrames = 0;
    let totalJsFrames = 0;

    for (let r = 1; r <= runs; r++) {
      probe.resetForRelaunch();
      await execFileAsync("xcrun", [
        "devicectl",
        "device",
        "process",
        "launch",
        "--device",
        UDID,
        "--terminate-existing",
        BUNDLE_ID,
      ]);
      await probe.waitForConnection(20000);
      await sleep(1000);

      const { results, errors } = await runSuite(probe, r);
      allRuns.push(results);
      totalErrors += errors;
      for (const item of results) {
        totalUiFrames += item.ui.count;
        totalJsFrames += item.js.count;
      }
    }

    const scenarioNames = allRuns[0]?.map((r) => r.name) ?? [];
    console.log(`\n=== Physical iPhone 17 Pro 120 Hz Benchmark (median across ${runs} runs) ===`);
    console.log(
      "Scenario".padEnd(25) +
        "UI fps".padStart(8) +
        "UI med".padStart(8) +
        "UI p95".padStart(8) +
        "UI p99".padStart(8) +
        "UI max".padStart(8) +
        "UI h120".padStart(9) +
        ">120%".padStart(7) +
        "JS max".padStart(8),
    );

    let totalUiHitch120 = 0;
    let totalUiHitch60 = 0;
    let worstUiMax = 0;
    const summary: Record<string, unknown> = {};

    for (const name of scenarioNames) {
      const samples = allRuns
        .map((run) => run.find((item) => item.name === name))
        .filter((x): x is InteractionResult => Boolean(x));

      const row = {
        uiFps: median(samples.map((s) => s.ui.fps)),
        uiMedMs: median(samples.map((s) => s.ui.medianMs)),
        uiP95Ms: median(samples.map((s) => s.ui.p95Ms)),
        uiP99Ms: median(samples.map((s) => s.ui.p99Ms)),
        uiMaxMs: median(samples.map((s) => s.ui.maxMs)),
        uiOver120Pct: median(samples.map((s) => s.ui.over120Pct)),
        uiHitch120MsPerSec: median(samples.map((s) => s.ui.hitch120MsPerSec)),
        uiHitch60MsPerSec: median(samples.map((s) => s.ui.hitch60MsPerSec)),
        jsMaxMs: median(samples.map((s) => s.js.maxMs)),
      };
      summary[name] = row;
      if (name !== "idle-control") {
        totalUiHitch120 += row.uiHitch120MsPerSec;
        totalUiHitch60 += row.uiHitch60MsPerSec;
        worstUiMax = Math.max(worstUiMax, row.uiMaxMs);
      }

      console.log(
        name.padEnd(25) +
          `${row.uiFps.toFixed(1)}`.padStart(8) +
          `${row.uiMedMs.toFixed(2)}ms`.padStart(8) +
          `${row.uiP95Ms.toFixed(2)}ms`.padStart(8) +
          `${row.uiP99Ms.toFixed(2)}ms`.padStart(8) +
          `${row.uiMaxMs.toFixed(1)}ms`.padStart(8) +
          `${row.uiHitch120MsPerSec.toFixed(1)}`.padStart(9) +
          `${row.uiOver120Pct.toFixed(1)}%`.padStart(7) +
          `${row.jsMaxMs.toFixed(1)}ms`.padStart(8),
      );
    }

    const report = {
      device: "iPhone 17 Pro (physical, ProMotion 120Hz)",
      runs,
      errors: totalErrors,
      totalUiFrames,
      totalJsFrames,
      activeUiHitch120MsPerSec: Number(totalUiHitch120.toFixed(2)),
      activeUiHitch60MsPerSec: Number(totalUiHitch60.toFixed(2)),
      worstActiveUiMaxMs: Number(worstUiMax.toFixed(2)),
      scenarios: summary,
    };
    console.log("\nJSON_SUMMARY:" + JSON.stringify(report));
    if (totalErrors > 0) process.exitCode = 1;
  } finally {
    await probe.close();
  }
}

void main();
