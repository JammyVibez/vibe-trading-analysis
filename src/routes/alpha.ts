import crypto from "node:crypto";
import { Router, Request, Response } from "express";
import { benchmarkAlphasOnLiveMarket } from "../server/liveQuant.js";
import { alphaBenchJobs, alphaCompareJobs, alphasCatalog } from "../store.js";

export const alphaRouter = Router();

const VALID_ZOOS = new Set(["alpha101", "gtja191", "qlib158", "academic", "fundamental"]);
const VALID_THEMES = new Set([
  "momentum",
  "reversal",
  "volume",
  "volatility",
  "quality",
  "value",
  "liquidity",
  "microstructure",
  "sentiment",
  "growth",
  "leverage",
]);
const VALID_UNIVERSES = new Set([
  "equity_us",
  "equity_cn",
  "equity_hk",
  "equity_in",
  "equity_kr",
  "crypto",
  "futures",
]);

const BENCH_UNIVERSES: Record<string, { label: string; metadata_tag: string; single_asset: boolean }> = {
  csi300: { label: "CSI 300", metadata_tag: "equity_cn", single_asset: false },
  sp500: { label: "S&P 500", metadata_tag: "equity_us", single_asset: false },
  nifty100: { label: "NIFTY 100", metadata_tag: "equity_in", single_asset: false },
  "btc-usdt": { label: "BTC-USDT", metadata_tag: "crypto", single_asset: true },
};

alphaRouter.get("/alpha/readiness", (_req: Request, res: Response) => {
  const universes: Record<string, any> = {};
  for (const [key, spec] of Object.entries(BENCH_UNIVERSES)) {
    universes[key] = {
      ready: !spec.single_asset,
      reason: spec.single_asset ? "single_asset" : "in_memory_ready",
      label: spec.label,
      metadata_tag: spec.metadata_tag,
    };
  }
  const zoo_counts: Record<string, number> = {};
  for (const z of Array.from(VALID_ZOOS).sort()) {
    zoo_counts[z] = alphasCatalog.filter((a) => a.zoo === z).length;
  }
  res.json({ universes, zoo_counts });
});

alphaRouter.get("/alpha/list", (req: Request, res: Response) => {
  const zoo = req.query.zoo ? String(req.query.zoo) : undefined;
  const theme = req.query.theme ? String(req.query.theme) : undefined;
  let universe = req.query.universe ? String(req.query.universe) : undefined;
  const limitRaw = Number(req.query.limit ?? 100);
  const limit = Math.min(Math.max(1, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 100), 1000);

  if (zoo && !VALID_ZOOS.has(zoo)) {
    res.status(400).json({ detail: `unknown zoo '${zoo}'` });
    return;
  }
  if (theme && !VALID_THEMES.has(theme)) {
    res.status(400).json({ detail: `unknown theme '${theme}'` });
    return;
  }
  if (universe && BENCH_UNIVERSES[universe]) {
    universe = BENCH_UNIVERSES[universe].metadata_tag;
  }
  if (universe && !VALID_UNIVERSES.has(universe)) {
    res.status(400).json({ detail: `unknown universe '${universe}'` });
    return;
  }

  const filtered = alphasCatalog.filter((a) => {
    if (zoo && a.zoo !== zoo) return false;
    if (theme && !a.theme.includes(theme)) return false;
    if (universe && !a.universe.includes(universe)) return false;
    return true;
  });

  const sliced = filtered.slice(0, limit).map((a) => ({
    id: a.id,
    zoo: a.zoo,
    theme: a.theme,
    universe: a.universe,
    nickname: a.nickname,
    decay_horizon: a.decay_horizon,
    min_warmup_bars: a.min_warmup_bars,
    requires_sector: a.requires_sector,
  }));

  res.json({
    status: "ok",
    alphas: sliced,
    total: filtered.length,
    returned: sliced.length,
    truncated: filtered.length > sliced.length,
  });
});

alphaRouter.get("/alpha/bench/:job_id", (req: Request, res: Response) => {
  const job = alphaBenchJobs.get(String(req.params.job_id));
  if (!job) {
    res.status(404).json({ detail: "Job expired or not found" });
    return;
  }
  res.json(job);
});

alphaRouter.get("/alpha/compare/:job_id", (req: Request, res: Response) => {
  const job = alphaCompareJobs.get(String(req.params.job_id));
  if (!job) {
    res.status(404).json({ detail: "Job expired or not found" });
    return;
  }
  res.json(job);
});

alphaRouter.get("/alpha/:alpha_id", (req: Request, res: Response) => {
  const alphaId = String(req.params.alpha_id);
  const alpha = alphasCatalog.find((a) => a.id === alphaId);
  if (!alpha) {
    res.status(404).json({ detail: { status: "error", error: "alpha_id not found" } });
    return;
  }
  res.json({
    status: "ok",
    alpha: {
      id: alpha.id,
      zoo: alpha.zoo,
      module_path: `src.factors.zoo.${alpha.zoo}.${alpha.id}`,
      meta: {
        id: alpha.id,
        nickname: alpha.nickname,
        theme: alpha.theme,
        formula_latex: alpha.formula_latex,
        columns_required: alpha.columns_required,
        universe: alpha.universe,
        decay_horizon: alpha.decay_horizon,
        min_warmup_bars: alpha.min_warmup_bars,
        requires_sector: alpha.requires_sector,
      },
    },
    source_code: alpha.source_code,
  });
});

const BENCH_UNIVERSE_SYMBOLS: Record<string, string[]> = {
  sp500: ["SPY", "QQQ", "NVDA", "AAPL"],
  csi300: ["FXI", "MCHI"],
  nifty100: ["INDA", "INFY"],
  "btc-usdt": ["BTCUSDT", "ETHUSDT"],
};

alphaRouter.post("/alpha/bench", async (req: Request, res: Response) => {
  const { zoo, universe, period, top = 20, alpha_id } = req.body || {};
  if (!zoo || !VALID_ZOOS.has(zoo)) {
    res.status(400).json({ detail: "unknown or missing zoo" });
    return;
  }
  const uniSpec = BENCH_UNIVERSES[String(universe || "")];
  if (!uniSpec) {
    res.status(400).json({ detail: "unknown universe" });
    return;
  }
  if (uniSpec.single_asset) {
    res.status(400).json({
      detail: `${uniSpec.label} is single-asset; cross-sectional IC needs at least two instruments.`,
    });
    return;
  }

  const matching = alphasCatalog.filter((a) => a.zoo === zoo && (!alpha_id || a.id === alpha_id));
  const jobId = crypto.randomUUID().replace(/-/g, "");
  try {
    const syms = BENCH_UNIVERSE_SYMBOLS[String(universe)] || ["SPY", "QQQ"];
    const bench = await benchmarkAlphasOnLiveMarket({
      alphaIds: matching.map((m) => m.id),
      universeSymbols: syms,
    });
    const scored = bench.rows
      .map((r) => ({
        ...r,
        nickname: matching.find((m) => m.id === r.alpha_id)?.nickname || r.alpha_id,
      }))
      .sort((a, b) => Math.abs(b.ir) - Math.abs(a.ir));

    alphaBenchJobs.set(jobId, {
      job_id: jobId,
      status: "done",
      zoo,
      universe,
      period: period || "live-220d",
      top,
      created_at: new Date().toISOString(),
      progress: { stage: "done", n_done: matching.length, n_total: matching.length, current_alpha_id: null },
      result: {
        alive: scored.filter((s) => s.ir > 0).length,
        reversed: scored.filter((s) => s.ir < -0.2).length,
        dead: scored.filter((s) => Math.abs(s.ir) <= 0.2).length,
        skipped: 0,
        n_alphas_tested: scored.length,
        top5_by_ir: scored.slice(0, 5),
        meta: { universe, data_source: bench.sources.join(" | ") },
      },
      error: null,
    });

    res.status(202).json({ status: "ok", job_id: jobId });
  } catch (err) {
    res.status(502).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

alphaRouter.post("/alpha/compare", async (req: Request, res: Response) => {
  const { alpha_ids, universe, period, sort = "ir" } = req.body || {};
  if (!Array.isArray(alpha_ids) || alpha_ids.length < 2) {
    res.status(400).json({ detail: "need at least 2 distinct alpha_ids to compare" });
    return;
  }
  const uniSpec = BENCH_UNIVERSES[String(universe || "")];
  if (!uniSpec || uniSpec.single_asset) {
    res.status(400).json({ detail: "invalid or single-asset universe" });
    return;
  }

  const jobId = crypto.randomUUID().replace(/-/g, "");
  try {
    const syms = BENCH_UNIVERSE_SYMBOLS[String(universe)] || ["SPY", "QQQ"];
    const bench = await benchmarkAlphasOnLiveMarket({
      alphaIds: alpha_ids.map(String),
      universeSymbols: syms,
    });
    const ranking = [...bench.rows].sort((a, b) =>
      sort === "ic_mean" ? b.ic_mean - a.ic_mean : b.ir - a.ir
    );

    alphaCompareJobs.set(jobId, {
      job_id: jobId,
      status: "done",
      alpha_ids,
      universe,
      period: period || "live-220d",
      sort,
      created_at: new Date().toISOString(),
      progress: { stage: "done", n_done: alpha_ids.length, n_total: alpha_ids.length, current_alpha_id: null },
      result: {
        ranking,
        skipped: [],
        data_source: bench.sources.join(" | "),
      },
      error: null,
    });

    res.status(202).json({ status: "ok", job_id: jobId });
  } catch (err) {
    res.status(502).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

alphaRouter.get("/alpha/bench/:job_id/stream", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});

alphaRouter.get("/alpha/compare/:job_id/stream", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});
