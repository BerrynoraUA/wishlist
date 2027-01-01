#!/usr/bin/env node

import { execFile } from "node:child_process";
import * as http from "node:http";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PERF_SERVER_PORT ?? 41939);
const AGENT_DEVICE = process.env.AGENT_DEVICE_BIN ?? "";
const BUNDLE_ID = process.env.PERF_BUNDLE_ID ?? "com.berrynora.wishlane";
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
  medianMs: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  over120Count: number;
  over60Count: number;
  hitch120MsPerSec: number;
  hitch60MsPerSec: number;
}

interface InteractionResult {
  name: string;
  durationMs: number;
  ui: SeriesStats;
  js: SeriesStats;
  combinedHitch120MsPerSec: number;
  combinedP95Ms: number;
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
      medianMs: 0,
      p95Ms: 0,
      p99Ms: 0,
      maxMs: 0,
      over120Count: 0,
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
  // Allow 1.0 ms jitter tolerance above exact budget (standard Apple hitch threshold).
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
    medianMs: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: sorted[sorted.length - 1] ?? 0,
    over120Count,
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
            // ignore malformed report
          }
        });
        return;
      }

      res.writeHead(404);
      res.end();
    });
  }

  async listen(): Promise<void> {
    await new Promise<void>((resolve) => this.server.listen(PORT, "127.0.0.1", resolve));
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

  async waitForConnection(timeoutMs = 15000): Promise<void> {
    if (this.connected) return;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Timed out waiting for PerfProbe connection")),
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
    // Give the app ~50 ms to arm the frame callbacks before the gesture begins.
    await sleep(50);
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function ad(...args: string[]): Promise<string> {
  if (!AGENT_DEVICE) throw new Error("AGENT_DEVICE_BIN env var is required");
  const { stdout } = await execFileAsync(AGENT_DEVICE, args, { maxBuffer: 10 * 1024 * 1024 });
  return stdout;
}

async function tryPressLabel(label: string, settle = false): Promise<boolean> {
  try {
    const args = ["press", `label="${label}"`];
    if (settle) args.push("--settle");
    await ad(...args);
    return true;
  } catch {
    return false;
  }
}

async function runSuite(
  probe: ProbeController,
  runIndex: number,
  only: ReadonlySet<string> | null,
): Promise<{ results: InteractionResult[]; errors: number }> {
  const results: InteractionResult[] = [];
  let errors = 0;

  async function scenario(name: string, fn: () => Promise<void>) {
    if (only && !only.has(name)) return;
    try {
      const report = await probe.measure(`${name}#${runIndex}`, fn);
      const ui = computeStats(report.uiDts, report.durationMs);
      const js = computeStats(report.jsDts, report.durationMs);
      if (ui.count === 0 || js.count === 0) {
        errors++;
      }
      results.push({
        name,
        durationMs: report.durationMs,
        ui,
        js,
        combinedHitch120MsPerSec: ui.hitch120MsPerSec + js.hitch120MsPerSec,
        combinedP95Ms: Math.max(ui.p95Ms, js.p95Ms),
      });
    } catch (error) {
      errors++;
      console.error(`[ERROR] scenario ${name}:`, error instanceof Error ? error.message : error);
    }
  }

  // Ensure we start on Wishlists tab at top
  await tryPressLabel("Wishlists", true);
  await sleep(300);
  await ad("scroll", "top", "--settle").catch(() => {});
  await sleep(200);

  // 0. Idle control (noise floor & contrast check)
  await scenario("idle-control", async () => {
    await sleep(1200);
  });

  // 1. Wishlists filter panel open & close (SlideOutFilterPanel + SlideOutSpacer)
  await scenario("wishlists-filter-toggle", async () => {
    await ad("press", 'label="Show filters"');
    await sleep(450);
    await ad("press", 'label="Show filters"');
    await sleep(450);
  });

  // 2. Wishlists stats collapse & expand (5 concurrent width/height animations)
  await scenario("wishlists-stats-toggle", async () => {
    await ad("press", 'label="Toggle wishlist stats view"');
    await sleep(450);
    await ad("press", 'label="Toggle wishlist stats view"');
    await sleep(450);
  });

  // 3. Wishlists FlashList scroll down & up (per-card GlassView, entering, hooks)
  await scenario("wishlists-scroll", async () => {
    await ad("scroll", "down", "0.8", "--no-post-gesture-stabilization");
    await sleep(450);
    await ad("scroll", "down", "0.8", "--no-post-gesture-stabilization");
    await sleep(450);
    await ad("scroll", "up", "0.8", "--no-post-gesture-stabilization");
    await sleep(450);
    await ad("scroll", "up", "0.8", "--no-post-gesture-stabilization");
    await sleep(450);
  });
  await ad("scroll", "top", "--settle").catch(() => {});
  await sleep(200);

  // 4. Wishlist detail push + filter toggle + scroll (useScrollChrome + FlashList + SlideOutFilterPanel)
  await ad("press", 'label="Open \\"Birthday\\""', "--settle");
  await ad("wait", 'label="Show item filters"', "3000").catch(async () => {
    await ad("press", 'label="Open \\"Birthday\\""', "--settle");
    await ad("wait", 'label="Show item filters"', "5000");
  });
  await sleep(300);
  await scenario("wishlist-detail-filter", async () => {
    await ad("press", 'label="Show item filters"');
    await sleep(450);
    await ad("press", 'label="Show item filters"');
    await sleep(450);
  });
  await scenario("wishlist-detail-scroll", async () => {
    await ad("scroll", "down", "0.7", "--no-post-gesture-stabilization");
    await sleep(450);
    await ad("scroll", "down", "0.7", "--no-post-gesture-stabilization");
    await sleep(450);
    await ad("scroll", "up", "0.5", "--no-post-gesture-stabilization");
    await sleep(450);
    await ad("scroll", "up", "0.5", "--no-post-gesture-stabilization");
    await sleep(450);
  });
  await tryPressLabel("Back", true);
  await sleep(300);

  // 5. Discover screen vertical + horizontal carousel scroll
  await ad("press", 'label="Discover"', "--settle");
  await sleep(400);
  await scenario("discover-scroll", async () => {
    await ad("scroll", "down", "0.8", "--no-post-gesture-stabilization");
    await sleep(450);
    await ad("scroll", "down", "0.8", "--no-post-gesture-stabilization");
    await sleep(450);
    await ad("scroll", "up", "0.8", "--no-post-gesture-stabilization");
    await sleep(450);
    await ad("scroll", "up", "0.8", "--no-post-gesture-stabilization");
    await sleep(450);
  });

  // 6. Friends tab: ExpandingSearchHeader open/close + ScrollableTabs switching
  await ad("press", 'label="Friends"', "--settle");
  await sleep(400);
  await scenario("friends-tabs-search", async () => {
    const opened = await tryPressLabel("Open search");
    if (opened) {
      await sleep(400);
      await tryPressLabel("Close search");
      await sleep(400);
    }
    await ad("press", 'label="Groups"');
    await sleep(350);
    await ad("press", 'label="Requests"');
    await sleep(350);
    await ad("press", 'label="Sent"');
    await sleep(350);
    await ad("press", 'label="Blocked"');
    await sleep(350);
  });

  // 7. Profile tab: SettingsHero scroll + Accordion toggle
  await ad("press", 'label="Profile"', "--settle");
  await sleep(400);
  await scenario("profile-scroll-accordion", async () => {
    await ad("scroll", "down", "0.7", "--no-post-gesture-stabilization");
    await sleep(450);
    await ad("scroll", "up", "0.7", "--no-post-gesture-stabilization");
    await sleep(450);
    await ad("scroll", "down", "0.7", "--no-post-gesture-stabilization");
    await sleep(450);
    await ad("scroll", "up", "0.7", "--no-post-gesture-stabilization");
    await sleep(450);
  });

  return { results, errors };
}

async function main() {
  const args = process.argv.slice(2);
  let runs = 3;
  let only: Set<string> | null = null;
  let relaunch = true;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--runs") runs = Number(args[++i] ?? "3");
    else if (args[i] === "--only") only = new Set((args[++i] ?? "").split(",").filter(Boolean));
    else if (args[i] === "--no-relaunch") relaunch = false;
  }

  const probe = new ProbeController();
  await probe.listen();

  try {
    const allRuns: InteractionResult[][] = [];
    let totalErrors = 0;
    let totalUiFrames = 0;
    let totalJsFrames = 0;

    for (let r = 1; r <= runs; r++) {
      if (relaunch || r > 1) {
        probe.resetForRelaunch();
        await ad("open", BUNDLE_ID, "--relaunch");
        await sleep(1200);
      }
      await probe.waitForConnection(20000);
      await sleep(500);
      const { results, errors } = await runSuite(probe, r, only);
      allRuns.push(results);
      totalErrors += errors;
      for (const item of results) {
        totalUiFrames += item.ui.count;
        totalJsFrames += item.js.count;
      }
    }

    const scenarioNames = allRuns[0]?.map((r) => r.name) ?? [];
    const summary: Record<
      string,
      {
        uiMedianDtMs: number;
        uiP95Ms: number;
        uiMaxMs: number;
        uiHitch120MsPerSec: number;
        uiHitch60MsPerSec: number;
        jsP95Ms: number;
        jsMaxMs: number;
        jsHitch120MsPerSec: number;
        jsHitch60MsPerSec: number;
        combinedHitch120MsPerSec: number;
      }
    > = {};

    let totalCombinedHitch120 = 0;
    let totalJsHitch120 = 0;
    let totalUiHitch120 = 0;
    let totalUiHitch60 = 0;
    let totalJsHitch60 = 0;

    console.log("\n=== Interaction Frame-Time Benchmark (median across " + runs + " runs) ===");
    console.log(
      "Scenario".padEnd(26) +
        "UI med".padStart(8) +
        "UI p95".padStart(8) +
        "UI max".padStart(8) +
        "UI h120".padStart(9) +
        "JS p95".padStart(8) +
        "JS max".padStart(8) +
        "JS h120".padStart(9) +
        "JS h60".padStart(8),
    );

    for (const name of scenarioNames) {
      const samples = allRuns
        .map((run) => run.find((item) => item.name === name))
        .filter((x): x is InteractionResult => Boolean(x));

      const row = {
        uiMedianDtMs: median(samples.map((s) => s.ui.medianMs)),
        uiP95Ms: median(samples.map((s) => s.ui.p95Ms)),
        uiMaxMs: median(samples.map((s) => s.ui.maxMs)),
        uiHitch120MsPerSec: median(samples.map((s) => s.ui.hitch120MsPerSec)),
        uiHitch60MsPerSec: median(samples.map((s) => s.ui.hitch60MsPerSec)),
        jsP95Ms: median(samples.map((s) => s.js.p95Ms)),
        jsMaxMs: median(samples.map((s) => s.js.maxMs)),
        jsHitch120MsPerSec: median(samples.map((s) => s.js.hitch120MsPerSec)),
        jsHitch60MsPerSec: median(samples.map((s) => s.js.hitch60MsPerSec)),
        combinedHitch120MsPerSec: median(samples.map((s) => s.combinedHitch120MsPerSec)),
      };
      summary[name] = row;
      totalCombinedHitch120 += row.combinedHitch120MsPerSec;
      totalJsHitch120 += row.jsHitch120MsPerSec;
      totalUiHitch120 += row.uiHitch120MsPerSec;
      totalUiHitch60 += row.uiHitch60MsPerSec;
      totalJsHitch60 += row.jsHitch60MsPerSec;

      console.log(
        name.padEnd(26) +
          `${row.uiMedianDtMs.toFixed(1)}ms`.padStart(8) +
          `${row.uiP95Ms.toFixed(1)}ms`.padStart(8) +
          `${row.uiMaxMs.toFixed(1)}ms`.padStart(8) +
          `${row.uiHitch120MsPerSec.toFixed(1)}`.padStart(9) +
          `${row.jsP95Ms.toFixed(1)}ms`.padStart(8) +
          `${row.jsMaxMs.toFixed(1)}ms`.padStart(8) +
          `${row.jsHitch120MsPerSec.toFixed(1)}`.padStart(9) +
          `${row.jsHitch60MsPerSec.toFixed(1)}`.padStart(8),
      );
    }

    const report = {
      runs,
      errors: totalErrors,
      totalUiFrames,
      totalJsFrames,
      totalUiHitch120MsPerSec: Number(totalUiHitch120.toFixed(2)),
      totalJsHitch120MsPerSec: Number(totalJsHitch120.toFixed(2)),
      totalCombinedHitch120MsPerSec: Number(totalCombinedHitch120.toFixed(2)),
      totalUiHitch60MsPerSec: Number(totalUiHitch60.toFixed(2)),
      totalJsHitch60MsPerSec: Number(totalJsHitch60.toFixed(2)),
      scenarios: summary,
    };

    console.log("\nJSON_SUMMARY:" + JSON.stringify(report));
    if (totalErrors > 0) {
      process.exitCode = 1;
    }
  } finally {
    await probe.close();
  }
}

void main();
