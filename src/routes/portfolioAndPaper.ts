import crypto from "node:crypto";
import { Router, Request, Response } from "express";
import {
  getCurrentUserProfile,
  getWalletSummary,
  listJournalEntries,
  updateUserProfile,
} from "../server/journalStore.js";
import { paperAccountsStore } from "../store.js";

export const portfolioAndPaperRouter = Router();

function buildLivePortfolioSnapshot() {
  const wallet = getWalletSummary();
  const profile = getCurrentUserProfile();
  const openSetups = listJournalEntries().filter((e) => e.outcome === "OPEN" && e.action !== "Wait");

  const allocatedRisk = openSetups.reduce((s, e) => s + (e.riskUsd || 0), 0);
  const positions = openSetups.map((e) => ({
    symbol: e.symbol,
    name: `${e.symbol} (${e.timeframe} ${e.action})`,
    market: e.symbol.includes("USDT") ? "crypto" : "multi_asset",
    qty: 1,
    price: Number(e.entryZone.match(/\d+(?:\.\d+)?/)?.[0] || 0),
    market_value: Number((e.riskUsd || 0).toFixed(2)),
    weight: wallet.balance > 0 ? Number(((e.riskUsd || 0) / wallet.balance).toFixed(4)) : 0,
    unrealized_pnl: 0,
  }));

  return {
    snapshot_id: wallet.walletId,
    generated_at: wallet.updatedAt || new Date().toISOString(),
    display_currency: profile?.accountCurrency || "USD",
    total_equity: wallet.balance,
    total_cash: Number(Math.max(0, wallet.balance - allocatedRisk).toFixed(2)),
    positions,
  };
}

portfolioAndPaperRouter.get("/api/portfolio", (_req: Request, res: Response) => {
  res.json({ status: "ok", snapshot: buildLivePortfolioSnapshot() });
});

portfolioAndPaperRouter.post("/api/portfolio/refresh", (_req: Request, res: Response) => {
  res.json({ status: "ok", snapshot: buildLivePortfolioSnapshot() });
});

portfolioAndPaperRouter.get("/api/portfolio/refresh-status", (_req: Request, res: Response) => {
  res.json({ status: "ok", refresh: { running: false, current: null, sources: {}, brokers: {} } });
});

portfolioAndPaperRouter.get("/api/portfolio/settings", (_req: Request, res: Response) => {
  const profile = getCurrentUserProfile();
  const sources = [
    {
      connection_id: "dpx_supabase_wallet",
      source_kind: "paper",
      label: "DPX Personal Signal Wallet",
      enabled: true,
      order: 0,
      include_cash: true,
    },
  ];
  res.json({
    status: "ok",
    settings: {
      display_currency: profile?.accountCurrency || "USD",
      sources,
    },
    catalog: sources,
  });
});

portfolioAndPaperRouter.put("/api/portfolio/settings", (req: Request, res: Response) => {
  const { display_currency } = req.body || {};
  const profile = getCurrentUserProfile();
  if (profile && typeof display_currency === "string" && /^[A-Z]{3}$/.test(display_currency)) {
    updateUserProfile(profile.id, { accountCurrency: display_currency });
  }
  const updated = getCurrentUserProfile();
  res.json({
    status: "ok",
    settings: {
      display_currency: updated?.accountCurrency || "USD",
      sources: [],
    },
    catalog: [],
  });
});

portfolioAndPaperRouter.post("/api/portfolio/rebalance", (req: Request, res: Response) => {
  const { snapshot_id, target_weights } = req.body || {};
  if (!target_weights || typeof target_weights !== "object") {
    res.status(400).json({ detail: "target_weights is required" });
    return;
  }
  const snap = buildLivePortfolioSnapshot();
  const equity = snap.total_equity;
  const currentBySymbol = new Map(snap.positions.map((p) => [p.symbol, p]));
  const orders = Object.entries(target_weights as Record<string, number>).map(([symbol, targetWeight]) => {
    const current = currentBySymbol.get(symbol);
    const currentWeight = current ? current.weight : 0;
    const deltaWeight = Number(targetWeight) - currentWeight;
    const deltaValue = Number((deltaWeight * equity).toFixed(2));
    return {
      symbol,
      current_weight: Number(currentWeight.toFixed(4)),
      target_weight: Number(Number(targetWeight).toFixed(4)),
      delta_weight: Number(deltaWeight.toFixed(4)),
      delta_value: deltaValue,
      action: deltaValue > 1 ? "BUY" : deltaValue < -1 ? "SELL" : "HOLD",
    };
  });

  res.json({
    status: "ok",
    proposal: {
      snapshot_id: snapshot_id || snap.snapshot_id,
      display_currency: snap.display_currency,
      total_equity: equity,
      orders,
    },
  });
});

portfolioAndPaperRouter.get("/api/portfolio/history", (req: Request, res: Response) => {
  const limitRaw = Number(req.query.limit ?? 180);
  const limit = Math.min(Math.max(1, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 180), 2000);
  const wallet = getWalletSummary();
  const history = wallet.transactions
    .slice()
    .reverse()
    .slice(-limit)
    .map((tx) => ({
      snapshot_id: tx.id,
      date: tx.createdAt.slice(0, 10),
      total_equity: tx.balanceAfter,
      total_cash: tx.balanceAfter,
    }));
  res.json({ status: "ok", history });
});

portfolioAndPaperRouter.get("/api/portfolio/export.csv", (_req: Request, res: Response) => {
  const snap = buildLivePortfolioSnapshot();
  const header = "symbol,name,market,qty,price,market_value,weight,unrealized_pnl";
  const rows = snap.positions.map(
    (p) => `${p.symbol},"${p.name}",${p.market},${p.qty},${p.price},${p.market_value},${p.weight},${p.unrealized_pnl}`
  );
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", "attachment; filename=dpx-portfolio.csv");
  res.send([header, ...rows].join("\n"));
});

portfolioAndPaperRouter.get("/api/portfolio/analysis-context", (_req: Request, res: Response) => {
  res.json({ status: "ok", context: buildLivePortfolioSnapshot() });
});

// Paper accounts
portfolioAndPaperRouter.get("/api/paper-accounts", (_req: Request, res: Response) => {
  res.json(Array.from(paperAccountsStore.values()));
});

portfolioAndPaperRouter.post("/api/paper-accounts", (req: Request, res: Response) => {
  const { label, market, account_state, start = "today" } = req.body || {};
  if (!label || !market || !account_state) {
    res.status(422).json({ detail: "label, market, and account_state are required" });
    return;
  }
  const accountId = `pa_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
  const cash = Number(account_state.cash ?? 100000);
  const asOf = start === "today" ? new Date().toISOString().slice(0, 10) : String(start);
  const account = {
    account_id: accountId,
    label: String(label),
    market: String(market),
    revision: 0,
    as_of: asOf,
    cash,
    equity: cash,
    positions: {},
    history: [{ date: asOf, equity: cash, cash, trades: 0 }],
  };
  paperAccountsStore.set(accountId, account);
  res.json(account);
});

portfolioAndPaperRouter.get("/api/paper-accounts/:account_id", (req: Request, res: Response) => {
  const account = paperAccountsStore.get(String(req.params.account_id));
  if (!account) {
    res.status(404).json({ detail: "Paper account not found" });
    return;
  }
  res.json(account);
});

portfolioAndPaperRouter.get("/api/paper-accounts/:account_id/history", (req: Request, res: Response) => {
  const account = paperAccountsStore.get(String(req.params.account_id));
  if (!account) {
    res.status(404).json({ detail: "Paper account not found" });
    return;
  }
  res.json(account.history);
});

portfolioAndPaperRouter.post("/api/paper-accounts/:account_id/advance", (req: Request, res: Response) => {
  const account = paperAccountsStore.get(String(req.params.account_id));
  if (!account) {
    res.status(404).json({ detail: "Paper account not found" });
    return;
  }
  const { expected_revision, to_date, orders } = req.body || {};
  if (typeof expected_revision !== "number" || expected_revision !== account.revision) {
    res.status(409).json({ detail: `Revision conflict: expected ${account.revision}` });
    return;
  }
  if (!to_date) {
    res.status(422).json({ detail: "to_date is required" });
    return;
  }

  let tradeCount = 0;
  if (Array.isArray(orders)) {
    for (const order of orders) {
      const symbol = String(order.symbol || "");
      const qty = Number(order.qty || 0);
      const price = Number(order.price || 100);
      if (!symbol || !Number.isFinite(qty) || qty === 0) continue;
      tradeCount++;
      account.cash -= qty * price;
      const prev = account.positions[symbol] || { qty: 0, avg_cost: price, market_value: 0 };
      const nextQty = prev.qty + qty;
      account.positions[symbol] = {
        qty: nextQty,
        avg_cost: price,
        market_value: nextQty * price,
      };
    }
  }
  const posValue = Object.values(account.positions).reduce((sum, p) => sum + p.market_value, 0);
  account.equity = Number((account.cash + posValue).toFixed(2));
  account.as_of = String(to_date);
  account.revision += 1;
  account.history.push({ date: account.as_of, equity: account.equity, cash: account.cash, trades: tradeCount });
  res.json(account);
});

portfolioAndPaperRouter.post("/api/paper-trade/step", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});
