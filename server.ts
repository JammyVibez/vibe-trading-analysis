import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import compression from "compression";
import express, { NextFunction, Request, Response } from "express";

import { attachFinalErrorHandler, createApiApp } from "./src/app.js";
import { earlyHints, readShellPreloads, servePrecompressed } from "./src/server/staticAssets.js";
import { runDueAutonomousScans } from "./src/server/aiAlertEngine.js";
import { runDueIntelligenceAutoScan } from "./src/server/intelligenceScanner.js";
import { startSignalLifecycleMonitor } from "./src/server/platformStore.js";
import { startMarketIntelligenceScheduler } from "./src/server/marketIntelligence.js";
import { checkAllUsersOpenJournalSetups } from "./src/server/outcomeTracker.js";
import { startScalpingMonitorScheduler } from "./src/server/scalpingService.js";
import { startStrategyScheduler } from "./src/server/strategies/strategyScheduler.js";
import { runDueAdminSniperAutoScan } from "./src/server/sniperScanner.js";
import { runScheduledPositionMonitorSweep } from "./src/server/tradePositionMonitor.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// When the server is bundled into dist-server/, the shell lives one level up.
const DIST_DIR = process.env.DPX_DIST_DIR ? path.resolve(process.env.DPX_DIST_DIR) : path.resolve(__dirname, "dist");

const PORT = Number(process.env.PORT) || 3000;
/** Populated in production so the boot log can report what the shell will preload. */
let shellPreloadsForLog = "no shell assets";
const HOST = "0.0.0.0";

async function startServer() {
  const app = await createApiApp({ attachErrorHandler: false });

  // Gzip-compress all text responses (JS, CSS, HTML, JSON, SVG) for weak/mobile networks
  app.use(
    compression({
      threshold: 1024,
      level: 6,
    })
  );

  app.use("/api", (_req: Request, res: Response) => {
    res.status(404).json({ detail: "API endpoint not found" });
  });

  // --- Vite Middleware (Dev) or Built SPA Static (Prod) ---
  if (process.env.NODE_ENV !== "production") {
    let viteMiddleware: ((req: Request, res: Response, next: NextFunction) => void) | null = null;
    const viteReadyPromise = import("vite")
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true },
          appType: "spa",
        })
      )
      .then((vite) => {
        viteMiddleware = vite.middlewares;
      });

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      if (!viteMiddleware) {
        await viteReadyPromise;
      }
      if (viteMiddleware) {
        viteMiddleware(req, res, next);
      } else {
        next();
      }
    });
  } else {
    const shellPreloads = readShellPreloads(DIST_DIR);
    shellPreloadsForLog = shellPreloads.length > 0 ? `${shellPreloads.length} shell assets` : "no shell assets";
    app.use(earlyHints(shellPreloads));
    app.use(servePrecompressed(DIST_DIR));
    app.use(
      express.static(DIST_DIR, {
        etag: true,
        lastModified: true,
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, "/");
          if (normalized.endsWith("/index.html") || normalized.endsWith("/sw.js") || normalized.endsWith(".webmanifest")) {
            res.setHeader("Cache-Control", "no-cache, must-revalidate");
          } else if (normalized.includes("/assets/") && /-[A-Za-z0-9_-]{8}\.(js|css|jpg|jpeg|png|svg|woff2?)$/i.test(normalized)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          } else if (/\.(jpg|jpeg|png|svg|webp|ico|woff2?)$/i.test(normalized)) {
            res.setHeader("Cache-Control", "public, max-age=604800");
          }
        },
      })
    );
    app.get("*", (_req: Request, res: Response) => {
      res.setHeader("Cache-Control", "no-cache, must-revalidate");
      res.sendFile(path.join(DIST_DIR, "index.html"));
    });
  }

  attachFinalErrorHandler(app);

  app.listen(PORT, HOST, () => {
    console.log(`DPX Trading Signals Server listening on http://${HOST}:${PORT}`);
    if (process.env.NODE_ENV === "production") {
      console.log(`[Static] ${shellPreloadsForLog} preloaded ahead of the shell`);
    }
  });

  // Periodic background check across ALL user workspaces for OPEN paper journal setups (every 60 seconds)
  let outcomeCheckRunning = false;
  setInterval(() => {
    if (outcomeCheckRunning) return;
    outcomeCheckRunning = true;
    void checkAllUsersOpenJournalSetups()
      .then((res) => {
        if (res.updatedCount > 0) {
          console.log(
            `[OutcomeTracker] Auto-graded ${res.updatedCount} open setup(s) across ${res.usersChecked} workspace(s).`
          );
        }
      })
      .catch((err) => {
        console.warn("[OutcomeTracker] Periodic check warning:", err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        outcomeCheckRunning = false;
      });
  }, 60_000);

  // Autonomous AI Market Radar & Intelligence Desk schedulers (checks every 60s)
  let radarTickRunning = false;
  const triggerDueScans = () => {
    if (radarTickRunning) return;
    radarTickRunning = true;
    void Promise.allSettled([runDueAutonomousScans(), runDueIntelligenceAutoScan()])
      .then((results) => {
        const radarRes = results[0];
        if (radarRes.status === "fulfilled" && radarRes.value.alertsCreated > 0) {
          console.log(
            `[AI Market Radar] Scanned ${radarRes.value.scannedUsers} workspace(s) -> pushed ${radarRes.value.alertsCreated} live signal notification(s).`
          );
        }
        const intelRes = results[1];
        if (intelRes.status === "fulfilled" && intelRes.value.ran) {
          console.log(
            `[IntelligenceDesk] Auto-scan ${intelRes.value.scanId} completed (${intelRes.value.qualifiedCount ?? 0} qualified).`
          );
        }
      })
      .finally(() => {
        radarTickRunning = false;
      });
  };
  setTimeout(triggerDueScans, 25_000);
  setInterval(triggerDueScans, 60_000);

  // Market Intelligence background news/calendar sync & major release monitor
  startMarketIntelligenceScheduler();

  // AI Scalping Mode background monitor (live WS tracking & periodic multi-TF scans)
  startScalpingMonitorScheduler();

  // Strategy review loop: re-measures every strategy, flags the 100-trade review milestone, and
  // keeps the $5 demo book in step with live pairs signals.
  startStrategyScheduler();

  // Evidence-based signal lifecycle & entry-timing monitor (fills, misses, TP/SL)
  startSignalLifecycleMonitor();

  // Active Placed-Trade Deviation Monitor (checks open Admin signals & journal positions every 90s)
  const triggerPositionGuard = () => {
    void runScheduledPositionMonitorSweep()
      .then((res) => {
        if (res && res.alertsCreated > 0) {
          console.log(
            `[PositionGuard] Flagged ${res.closeCount} deviating position(s) -> sent ${res.alertsCreated} Admin close-position alert(s).`
          );
        }
      })
      .catch((err) => {
        console.warn("[PositionGuard] Periodic check warning:", err instanceof Error ? err.message : String(err));
      });
  };
  setTimeout(triggerPositionGuard, 35_000);
  setInterval(triggerPositionGuard, 90_000);

  // Admin-only Multi-Source Sniper Scanner Auto-Scan toggle scheduler (checks every 30s for 3-5m intervals)
  const triggerSniperAutoScan = () => {
    void runDueAdminSniperAutoScan()
      .then((res) => {
        if (res.ran) {
          console.log(
            `[SniperScanner Auto] Run ${res.scanId} completed -> dispatched ${res.alertsDispatched ?? 0} admin-only alert(s).`
          );
        }
      })
      .catch((err) => {
        console.warn("[SniperScanner Auto] Scheduler warning:", err instanceof Error ? err.message : String(err));
      });
  };
  setTimeout(triggerSniperAutoScan, 20_000);
  setInterval(triggerSniperAutoScan, 30_000);
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
