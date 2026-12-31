import type { PlatformViewTab } from "./types";

type ViewId = PlatformViewTab;

/**
 * Warm the chunk for a view before the click lands.
 *
 * The bundle is split per view, so switching pages otherwise costs a round trip on the click itself.
 * Prefetching on pointer/focus intent moves that cost into the time the user spends reaching for the
 * button, which is the difference between a page that opens and a page that feels instant.
 */
const VIEW_LOADERS: Partial<Record<ViewId, () => Promise<unknown>>> = {
  home: () => import("./components/HomeDashboardView"),
  signals: () => import("./components/SignalsCentreView"),
  scalping: () => import("./components/ScalpingModeView"),
  strategies: () => import("./components/StrategyDeskView"),
  journal: () => import("./components/PaperJournalView"),
  backtest: () => import("./components/BacktestView"),
  academy: () => import("./components/AcademyView"),
  community: () => import("./components/CommunityView"),
  challenges: () => import("./components/ChallengesView"),
  membership: () => import("./components/MembershipView"),
  profile: () => import("./components/ProfileSettingsView"),
  stream: () => import("./components/StreamView"),
  dpx_ai: () => import("./components/StudentAiView"),
  market_intel: () => import("./components/MarketIntelligenceView"),
  team_dm: () => import("./components/TeamAndMessagesView"),
  admin: () => import("./components/AdminView"),
};

const started = new Set<ViewId>();

function connectionAllowsPrefetch(): boolean {
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  if (!connection) return true;
  if (connection.saveData) return false;
  return !connection.effectiveType || /3g|4g/.test(connection.effectiveType);
}

export function prefetchView(id: ViewId | string): void {
  const key = id as ViewId;
  if (started.has(key) || !connectionAllowsPrefetch()) return;
  const load = VIEW_LOADERS[key];
  if (!load) return;
  started.add(key);
  // A failed prefetch is not an error: the click will load the chunk for real.
  void load().catch(() => started.delete(key));
}

/** Handlers that make a nav button warm its view as soon as the user shows intent. */
export function prefetchHandlers(id: ViewId | string) {
  return {
    onPointerEnter: () => prefetchView(id),
    onPointerDown: () => prefetchView(id),
    onFocus: () => prefetchView(id),
  };
}
