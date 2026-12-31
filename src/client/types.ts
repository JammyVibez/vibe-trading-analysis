import type { SignalCategory } from "../shared/cryptoSignalFormat";

export type Bias = "Bullish" | "Bearish" | "Neutral";
export type Confidence = "Low" | "Medium" | "High";
export type SuggestedAction = "Buy" | "Sell" | "Wait";
export type JournalOutcome = "OPEN" | "WON" | "LOST" | "BREAKEVEN" | "EXPIRED" | "SAVED_BY_WAIT";
export type StrategyId =
  | "ema_crossover"
  | "rsi_pullback"
  | "atr_breakout"
  | "trend_discount"
  | "ict_fvg_sweep"
  | "ict_ob_ote"
  | "ict_combined";

export type AnalysisDecisionStatus =
  | "ANALYSING"
  | "QUALIFIED"
  | "AWAITING_CONFIRMATION"
  | "REJECTED"
  | "INVALIDATED"
  | "EXPIRED"
  | "DATA_ERROR";

export type PublicationTrack =
  | "private_review"
  | "educational_breakdown"
  | "approved_signal";

export type DealingZoneClassification = "Premium" | "Equilibrium" | "Discount";

export interface ScoringMethodologyDoc {
  version: string;
  disclaimer: string;
  thresholds: {
    minDirectionalConfidence: number;
    minSetupQuality: number;
    minRiskReward: number;
    minBarsRequired: number;
    equilibriumBandPct: number;
  };
  dimensions: {
    directionalConfidence: string;
    setupQuality: string;
  };
}

export interface DataQualityReport {
  status: "OK" | "DEGRADED" | "DATA_ERROR";
  freshness: "live" | "delayed" | "stale" | "unavailable" | "historical_fixture";
  barCount: number;
  htfBarCount: number;
  latestBarTimeIso: string | null;
  ageMinutes: number | null;
  corruptBarCount: number;
  nonMonotonicCount: number;
  incompleteAggregatedBars: number;
  timeframeConsistent: boolean;
  detectedIntervalMinutes: number | null;
  expectedIntervalMinutes: number;
  isTradableData: boolean;
  warnings: string[];
  errors: string[];
}

export interface DealingZoneReport {
  relevantSwingHigh: number;
  relevantSwingLow: number;
  equilibrium: number;
  rangeValid: boolean;
  currentPrice: number;
  currentPriceLocation: DealingZoneClassification;
  proposedEntryLow: number | null;
  proposedEntryHigh: number | null;
  proposedReferencePrice: number | null;
  proposedZoneLocation: DealingZoneClassification | null;
  oteLow: number;
  oteHigh: number;
  oteSweetSpot705: number;
  inOteCurrentPrice: boolean;
  inOteProposedZone: boolean;
  zoneAlignedWithDirection: boolean | null;
  notes: string[];
}

export interface RiskRewardValidationResult {
  validGeometry: boolean;
  direction: "BUY" | "SELL";
  entryPrice: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  invalidationLevel: number | null;
  riskDistance: number | null;
  reward1Distance: number | null;
  riskRewardRatio: number | null;
  meetsMinimumRr: boolean;
  errors: string[];
}

export interface InstitutionalGateResult {
  passed: boolean;
  minDirectionalConfidence: number;
  minSetupQuality: number;
  minRiskReward: number;
  passedCriteria: string[];
  failedCriteria: string[];
  mandatoryFailures: string[];
  confirmationPending: string[];
  scoringNote: string;
}

export interface PublicationEligibility {
  canSavePrivateReview: boolean;
  canPublishEducationalBreakdown: boolean;
  canPublishApprovedSignal: boolean;
  allowedTracks: PublicationTrack[];
  blockedReason: string | null;
  blockedReasons: string[];
}

export interface ScoreFactorContribution {
  id: string;
  label: string;
  points: number;
  maxPoints: number;
  passed: boolean;
  detail: string;
}

export interface ScoreFactorsBreakdown {
  directional: ScoreFactorContribution[];
  setupQuality: ScoreFactorContribution[];
}

export type PublicationWorkflowState =
  | "DRAFT"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "PUBLISHED"
  | "INVALIDATED"
  | "EXPIRED"
  | "ARCHIVED";

export interface SignalFrozenSnapshot {
  frozenAt: string;
  direction: "BUY" | "SELL";
  entryZone: string;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2?: string;
  takeProfit3?: string;
  reason?: string;
}

export interface SignalSnapshotMetadataSummary {
  snapshotId: string;
  timeframe: string;
  provider: string;
  candleStartTimestamp: string | null;
  candleEndTimestamp: string | null;
  latestCompletedCandleTime: string | null;
  analysisTimestamp: string;
}

export interface AnalysisSnapshotMetadata {
  snapshotId: string;
  instrument: string;
  timeframe: string;
  provider: string;
  candleStartTimestamp: string | null;
  candleEndTimestamp: string | null;
  latestCompletedCandleTime: string | null;
  latestBarTime: string | null;
  includesFormingBar: boolean;
  barsCount: number;
  analysisTimestamp: string;
  dataFreshness: string;
}

export type EvidenceLifecycleStage =
  | "newly_detected"
  | "currently_active"
  | "historical"
  | "mitigated";

export interface EvidenceLifecycleEntry {
  id: string;
  category: "structure" | "fvg" | "order_block" | "breaker_block" | "liquidity_sweep";
  label: string;
  direction: "bullish" | "bearish";
  detail: string;
  timestamp: string;
  barsAgo: number;
  status: EvidenceLifecycleStage;
}

export interface EvidenceLifecycleSummary {
  newlyDetected: EvidenceLifecycleEntry[];
  currentlyActive: EvidenceLifecycleEntry[];
  historical: EvidenceLifecycleEntry[];
  mitigatedOrInvalidated: EvidenceLifecycleEntry[];
}

export type SetupCategory = "directional_trend" | "short_term_profit";

export interface ShortTermProfitTargetMetrics {
  tp1DistanceRaw: number;
  tp1DistancePips: number;
  tp1DistancePct: number;
  minTargetPips: number;
  maxIdealPips: number;
  targetBandLabel: string;
  meetsMinShortTermProfit: boolean;
  withinShortTermBand: boolean;
  atrMultipleToTp1: number | null;
  estimatedTimeWindow: string;
  neutralMarketAllowed: boolean;
}

export interface QualificationEvaluation {
  setupCategory?: SetupCategory;
  shortTermProfit?: ShortTermProfitTargetMetrics | null;
  directionalConfidence: number;
  setupQuality: number;
  scoreFactors?: ScoreFactorsBreakdown;
  institutionalGate: InstitutionalGateResult;
  dataQuality: DataQualityReport;
  dealingZone: DealingZoneReport;
  riskReward: RiskRewardValidationResult | null;
  finalStatus: AnalysisDecisionStatus;
  publicationEligibility: PublicationEligibility;
  scoringMethodology: ScoringMethodologyDoc;
}

export interface VisionExtraction {
  isClear: boolean;
  clarityIssues: string;
  detectedSymbol: string;
  detectedTimeframe: string;
  visualBias: Bias;
  visualReason: string;
  visualStructure: string;
  visibleTools: string;
  visibleLevels: string;
}

export interface FVGZone {
  type: "bullish" | "bearish";
  low: number;
  high: number;
  barDate: string;
}

export interface OrderBlockZone {
  type: "bullish" | "bearish";
  low: number;
  high: number;
  barDate: string;
}

export interface ChartSeriesPoint {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  ema20: number;
  ema50: number;
}

export interface ConfluenceReport {
  symbol: string;
  timeframe: string;
  source: string;
  barsCount: number;
  lastDate: string;
  lastPrice: number;
  prevClose: number;
  changePct: number;
  indicators: {
    ema20: number;
    ema50: number;
    sma200: number | null;
    ema20Slope: "rising" | "falling" | "flat";
    rsi14: number;
    macd: { macd: number; signal: number; histogram: number; momentum: "bullish" | "bearish" };
    atr14: number;
    atrPct: number;
    stretchFromEma20Atr: number;
    overextended: boolean;
    bollinger: { upper: number; middle: number; lower: number; widthPct: number; position: string };
    adx14: { adx: number; plusDI: number; minusDI: number; regime: "trending" | "weak_trend" | "ranging" };
    obvTrend: "rising" | "falling" | "flat";
    volumeRatio20: number | null;
    vwap: number | null;
  };
  structure: {
    trend: string;
    lastEvent: string;
    recentSwingHigh: number;
    recentSwingLow: number;
    equilibrium50: number;
    priceZone: string;
    fibLevels: {
      fib382: number;
      fib500: number;
      fib618: number;
      fib786: number;
      ext1272: number;
      ext1618: number;
    };
  };
  institutional: {
    pdh: number | null;
    pdl: number | null;
    pwh: number | null;
    pwl: number | null;
    liquiditySweep: string;
    nearestBullishFvg: FVGZone | null;
    nearestBearishFvg: FVGZone | null;
    nearestBullishOb: OrderBlockZone | null;
    nearestBearishOb: OrderBlockZone | null;
    volumeProfilePoc: number | null;
    highVolumeNodes: number[];
  };
  quantBias: Bias;
  pillarVotes: {
    structure: Bias;
    trendStrength: Bias;
    momentum: Bias;
    volumeFlow: Bias;
    liquidityPosition: string;
  };
  seriesForChart: ChartSeriesPoint[];
}

export interface HybridBrief {
  symbolAndTimeframe: string;
  higherTimeframeContext: string;
  visualBias: { bias: Bias; reason: string };
  quantitativeBias: { bias: Bias; reason: string };
  combinedBias: Bias;
  confidence: Confidence;
  suggestedAction: SuggestedAction;
  structureAndInstitutionalMap: {
    marketStructure: string;
    liquidityAndZones: string;
    volumeAndTrendStrength: string;
  };
  toolsSkillChecklist?: {
    marketStructure: string;
    institutionalSmc: string;
    technicalIndicators: string;
    volumeProfileAndFlow: string;
    fibAndMeasurement: string;
    higherTimeframeAndRisk: string;
  };
  howAnalysisWasDone?: string[];
  whyPriceMayMoveThisWay?: string;
  riskRewardCheck: {
    estimatedRisk: string;
    estimatedReward: string;
    ratio: string;
    acceptable: boolean;
  };
  howToPlaceTrade: {
    orderType: string;
    entryZone: string;
    stopLossOrder: string;
    takeProfitOrder: string;
    takeProfit1?: string;
    takeProfit2?: string;
    takeProfit3?: string;
    positionSizingRule: string;
    recommendedUnits: string;
  };
  platformExecutionGuides?: {
    metaTrader5: {
      symbolFormat: string;
      orderType: string;
      lotSizeTip: string;
      steps: string[];
    };
    bybit: {
      marketAndMode: string;
      orderType: string;
      quantityAndTpSl: string;
      steps: string[];
    };
    exness: {
      instrumentAndAccount: string;
      orderType: string;
      lotSizeTip: string;
      steps: string[];
    };
    otherApps: {
      universalTicket: string;
      steps: string[];
    };
  };
  holdingPeriod: {
    type: "Scalp" | "Intraday" | "Short-Term" | "Long-Term Setup" | "Swing" | "Position" | "None";
    approximateDuration: string;
    isLongTermSetup?: boolean;
    longTermReason?: string;
    reasoningAndExample: string;
  };
  keyLevels: {
    support: string;
    resistance: string;
    invalidation: string;
  };
  exitLogic: {
    takeProfitIdea: string;
    stopInvalidationIdea: string;
    timeBasedExit: string;
  };
  riskNotes: string;
  teachingNote: string;
  summary: string;
  fundamentalContext?: FundamentalContextSnapshot | null;
  qualification?: QualificationEvaluation;
}

export interface FundamentalNewsHeadline {
  title: string;
  sourceName: string;
  category: string;
  publishedAt: string;
  url: string;
  isBreaking: boolean;
  summary: string;
}

export interface FundamentalCalendarHighlight {
  id: string;
  title: string;
  currency: string;
  category: string;
  impact: string;
  status: string;
  scheduledAtUtc: string;
  previousValue?: string;
  forecastValue?: string;
  actualValue?: string;
  actualVerified: boolean;
  surpriseSummary: string;
  minutesFromNow: number | null;
}

export interface FundamentalContextSnapshot {
  symbol: string;
  assetCategory: SignalCategory;
  relatedCurrencies: string[];
  dataFreshness: "live" | "delayed" | "unavailable";
  lastSyncedAt?: string;
  staleOrUnavailableNote?: string;
  highImpactCautionActive: boolean;
  highImpactCautionReason: string | null;
  relevantNews: FundamentalNewsHeadline[];
  upcomingOrRecentEvents: FundamentalCalendarHighlight[];
  verifiedFactsSummary: string[];
  fundamentalInterpretationNote: string;
}

export interface AnnotatedChartResult {
  available: boolean;
  reason?: string;
  symbol: string;
  timeframe: string;
  sourceLabel: string;
  dataFreshness: string;
  svgDataUrl: string | null;
  levelsMarked: Array<{ label: string; price: number; category: string }>;
}

export interface WatchlistScanItem {
  symbol: string;
  timeframe: string;
  source: string;
  lastPrice: number;
  changePct: number;
  quantBias: Bias;
  trend: string;
  lastEvent: string;
  rsi14: number;
  adx14: number;
  priceZone: string;
  stretchAtr: number;
  overextended: boolean;
  pdh: number | null;
  pdl: number | null;
  score: number;
}

export interface GroundedSource {
  title: string;
  uri: string;
}

export type UserRole =
  | "super_admin"
  | "admin"
  | "ceo"
  | "instructor"
  | "investor"
  | "premium_student"
  | "free_student";

export interface UserNotificationSettings {
  signals: boolean;
  community: boolean;
  academy: boolean;
  directMessages: boolean;
  announcements: boolean;
  economicAlerts?: boolean;
  breakingNews?: boolean;
  emailAlerts: boolean;
}

export interface UserPrivacySettings {
  showProfilePublicly: boolean;
  allowDirectMessages: boolean;
  showProgressOnLeaderboard: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  handle: string;
  bio: string;
  avatarColor: string;
  role?: UserRole;
  emailVerified?: boolean;
  onboardingStep?: number;
  learningInterests?: string[];
  learningGoals?: string[];
  riskDisclosureAcceptedAt?: string;
  teamTitle?: string;
  teamAvailability?: "Online" | "Away" | "Offline";
  teamBio?: string;
  membershipTier?: "free" | "premium";
  premiumStartedAt?: string;
  premiumExpiresAt?: string;
  paystackCustomerCode?: string;
  xpPoints?: number;
  streakDays?: number;
  followedUserIds?: string[];
  remindedClassIds?: string[];
  notificationSettings?: UserNotificationSettings;
  privacySettings?: UserPrivacySettings;
  experienceLevel: "Beginner" | "Intermediate" | "Systematic";
  tradingStyle: "Scalp" | "Intraday" | "Swing" | "Position";
  preferredMarkets: string[];
  preferredPlatform: "TradingView" | "MetaTrader" | "Exness" | "Bybit" | "Binance";
  preferredAnalysisMode: "ict_smc" | "ict_only" | "smc_only" | "traditional" | "all_combined";
  defaultRiskPct: number;
  startingCapitalUsd: number;
  accountCurrency: string;
  onboardingCompleted: boolean;
  authProvider?: "password" | "google" | "both";
  hasPassword?: boolean;
  avatarUrl?: string;
  isBanned?: boolean;
  bannedAt?: string;
  banReason?: string;
  isMuted?: boolean;
  mutedUntil?: string;
  muteReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  displayName: string;
  handle: string;
  role: UserRole;
  emailVerified: boolean;
  membershipTier: "free" | "premium";
  premiumExpiresAt?: string;
  teamTitle?: string;
  teamAvailability?: "Online" | "Away" | "Offline";
  xpPoints: number;
  authProvider: "password" | "google" | "both";
  avatarColor: string;
  avatarUrl?: string;
  isBanned?: boolean;
  bannedAt?: string;
  banReason?: string;
  isMuted?: boolean;
  mutedUntil?: string;
  muteReason?: string;
  onboardingCompleted: boolean;
  experienceLevel: UserProfile["experienceLevel"];
  tradingStyle: UserProfile["tradingStyle"];
  preferredPlatform: UserProfile["preferredPlatform"];
  walletBalanceUsd: number;
  startingCapitalUsd: number;
  netPnlUsd: number;
  journalCount: number;
  sessionCount: number;
  notificationCount: number;
  radarEnabled: boolean;
  lastScanAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOverviewData {
  stats: {
    totalUsers: number;
    staffCount: number;
    adminCount: number;
    ceoCount: number;
    instructorCount: number;
    investorCount?: number;
    premiumStudentCount: number;
    freeStudentCount: number;
    verifiedCount: number;
    onboardedCount: number;
    bannedCount?: number;
    mutedCount?: number;
    totalCapitalManagedUsd: number;
    totalJournalTrades: number;
    totalChatSessions: number;
    activeRadars: number;
  };
  users: AdminUserSummary[];
}

export interface AuthResponse {
  user: UserProfile;
  token?: string;
  verification?: {
    emailSent: boolean;
    requiresEmailProviderOrAdminVerify: boolean;
    expiresAt: string;
    detail: string;
  } | null;
  wallet: PaperWalletState;
  liveReadiness: LiveReadinessReport;
}

export interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  hasImage?: boolean;
  previewUrl?: string;
  imageDataUrl?: string;
  brief?: HybridBrief;
  quant?: ConfluenceReport;
  htfQuant?: ConfluenceReport;
  scanResults?: WatchlistScanItem[];
  backtest?: BacktestOutput;
  sources?: GroundedSource[];
  walletUpdate?: WalletUpdateSummary;
  screenshotReport?: ScreenshotAnalysisReport;
  annotatedChart?: AnnotatedChartResult | null;
  ictReport?: IctAnalysisReport | null;
  toolsUsed?: string[];
  providerMeta?: {
    providerId: string;
    providerLabel: string;
    model: string;
    failoverNotes?: string[];
  };
}

export interface AgentSession {
  id: string;
  userId?: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  turns: ChatTurn[];
}

export interface JournalEntry {
  id: string;
  createdAt: string;
  symbol: string;
  timeframe: string;
  action: SuggestedAction;
  confidence: Confidence;
  visualBias: string;
  quantBias: string;
  aligned: boolean;
  entryZone: string;
  stopLoss: string;
  takeProfit: string;
  holdingPeriod: string;
  riskUsd: number;
  outcome: JournalOutcome;
  pnlPct: number;
  notes: string;
}

export interface JournalStats {
  totalLogged: number;
  openTrades: number;
  closedTrades: number;
  winRate: number;
  expectancyPct: number;
  alignedWinRate: number;
  totalWaits: number;
  savedByWait: number;
}

export type BacktestDirection = "both" | "long" | "short";
export type BacktestExitReason = "TAKE_PROFIT" | "STOP_LOSS" | "SIGNAL" | "END_OF_TEST";

export interface BacktestOutput {
  run_id: string;
  symbol: string;
  timeframe: string;
  source: string;
  strategy: StrategyId;
  direction?: BacktestDirection;
  bars_tested: number;
  start_date: string;
  end_date: string;
  config?: {
    fee_bps: number;
    slippage_bps: number;
    stop_loss_atr: number;
    take_profit_rr: number;
  };
  metrics: {
    initial_capital: number;
    final_value: number;
    total_return: number;
    benchmark_return: number;
    annual_return: number;
    max_drawdown: number;
    sharpe: number;
    win_rate: number;
    profit_factor?: number;
    trade_count: number;
    long_trades?: number;
    short_trades?: number;
    avg_win_pct?: number;
    avg_loss_pct?: number;
    avg_rr_achieved?: number;
    setup_frequency_pct?: number;
    false_positives?: number;
    false_positive_rate?: number;
    total_costs_usd?: number;
  };
  backtest_only_notice?: string;
  equity_curve: Array<{ date: string; equity: number; benchmark: number }>;
  trade_log: Array<{
    entry_date: string;
    exit_date: string;
    side: "LONG" | "SHORT";
    entry_price: number;
    exit_price: number;
    stop_loss?: number | null;
    take_profit?: number | null;
    exit_reason?: BacktestExitReason;
    return_pct: number;
    pnl: number;
  }>;
}

export interface StrategyComparisonRow {
  category: "ICT Only" | "Traditional Only" | "Combined (ICT + Traditional)";
  strategy: StrategyId;
  label: string;
  metrics: BacktestOutput["metrics"];
}

export interface StrategyComparisonOutput {
  symbol: string;
  timeframe: string;
  source: string;
  bars_tested: number;
  start_date: string;
  end_date: string;
  backtest_only_notice: string;
  rows: StrategyComparisonRow[];
  bestByReturn: StrategyId;
  bestByProfitFactor: StrategyId;
}

export type MemoryCategory =
  | "mistake_lesson"
  | "winning_pattern"
  | "user_preference"
  | "market_insight";

export interface TradingMemory {
  id: string;
  createdAt: string;
  category: MemoryCategory;
  symbol: string;
  timeframe: string;
  title: string;
  lesson: string;
  mistakeTag?: string;
  sourceType: "journal_review" | "chat_memory" | "manual";
  sourceRefId?: string;
  importance: number;
}

export interface MemoryStorageStatus {
  backend: "supabase" | "convex" | "local-durable-disk";
  supabaseUrlConfigured?: boolean;
  supabaseSynced?: boolean;
  supabaseWalletReady?: boolean;
  supabaseKeySource?: "service_role" | "secret" | "none";
  convexUrlConfigured: boolean;
  convexSynced: boolean;
  convexWalletReady?: boolean;
  schemaPendingDeploy?: boolean;
  dataFile?: string;
  lastSupabaseError?: string | null;
  lastConvexError: string | null;
  sessionCount: number;
  journalCount: number;
  memoryCount: number;
}

export type WalletTxType = "profit" | "loss" | "deposit" | "withdrawal" | "reset" | "adjustment";

export interface PaperWalletTransaction {
  id: string;
  createdAt: string;
  type: WalletTxType;
  amountUsd: number;
  balanceBefore: number;
  balanceAfter: number;
  symbol?: string;
  timeframe?: string;
  journalEntryId?: string;
  externalRef?: string;
  note: string;
  source: "ai_chat" | "journal" | "manual" | "broker_csv" | "broker_api" | "auto_tracker";
}

export interface PaperWalletState {
  walletId: string;
  startingBalance: number;
  balance: number;
  peakBalance: number;
  totalRealizedProfitUsd: number;
  totalRealizedLossUsd: number;
  netPnlUsd: number;
  netReturnPct: number;
  profitFactor: number | null;
  maxDrawdownPct: number;
  currentDrawdownPct: number;
  consecutiveLosses: number;
  tradeCount: number;
  updatedAt: string;
  transactions: PaperWalletTransaction[];
}

export interface LiveReadinessCheck {
  id: string;
  label: string;
  passed: boolean;
  actual: string;
  target: string;
}

export interface LiveReadinessReport {
  verdict: "NOT_READY" | "CAUTION" | "READY_FOR_SMALL_LIVE";
  score: number;
  headline: string;
  recommendedLiveRiskPct: number;
  checks: LiveReadinessCheck[];
  blockers: string[];
  guidance: string;
}

export interface WalletUpdateSummary {
  transaction: PaperWalletTransaction;
  wallet: PaperWalletState;
  liveReadiness: LiveReadinessReport;
}

export type AiProviderId = "gemini" | "openrouter" | "groq" | "openai" | "xai" | "anthropic";

export interface ProviderRateLimitSnapshot {
  limitRequests?: number;
  remainingRequests?: number;
  limitTokens?: number;
  remainingTokens?: number;
  resetAt?: string;
  resetRequestsRaw?: string;
  resetTokensRaw?: string;
  updatedAt: string;
}

export interface ProviderTokenUsageSnapshot {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  requests: number;
  lastUpdatedAt?: string;
}

export interface AiProviderPublicStatus {
  id: AiProviderId;
  label: string;
  envVar: string;
  docsUrl: string;
  defaultModel: string;
  visionModel?: string;
  presetModels: string[];
  capabilities: {
    vision: boolean;
    tools: boolean;
    structuredJson: boolean;
    webSearch: boolean;
  };
  notes: string;
  configured: boolean;
  enabled: boolean;
  priority: number;
  selectedModel: string;
  keyCount?: number;
  healthyKeyCount?: number;
  cooldownUntil?: string | null;
  cooldownRemainingSec?: number;
  cooldownReason?: string | null;
  tokenUsage?: ProviderTokenUsageSnapshot;
  rateLimits?: ProviderRateLimitSnapshot;
}

export interface AiProviderRoutingConfig {
  priorityOrder: AiProviderId[];
  enabledProviders: Record<AiProviderId, boolean>;
  modelOverrides: Partial<Record<AiProviderId, string>>;
  autoFailover: boolean;
  updatedAt: string;
}

export interface AiProviderStatusResponse {
  routing: AiProviderRoutingConfig;
  providers: AiProviderPublicStatus[];
  configuredCount: number;
}

// --- ICT, Multi-Timeframe, Screenshot & Historical Report Types ---

export type IctTradeAction = "BUY" | "SELL" | "NO TRADE";
export type AnalysisMode = "ict_only" | "smc_only" | "ict_smc" | "existing" | "all_combined";
export type DrawingMethodology = "ICT" | "SMC" | "SHARED" | "EXISTING";
export type MarketDataFreshness =
  | "live_ws"
  | "live_rest"
  | "delayed"
  | "historical_cache"
  | "unavailable";

export interface MarketFeedStatus {
  provider: string;
  dataFreshness: MarketDataFreshness;
  lastUpdatedAt: string;
  wsSupported: boolean;
  warning?: string;
}

export interface LiveMicrostructureSnapshot {
  symbol: string;
  assetClass: "crypto" | "forex" | "commodity" | "index" | "bond" | "equity";
  provider: string;
  dataFreshness: MarketDataFreshness;
  fetchedAt: string;
  lastPrice: number | null;
  bestBid: number | null;
  bestAsk: number | null;
  spreadBps: number | null;
  bidVolumeTop10: number;
  askVolumeTop10: number;
  orderBookImbalancePct: number | null;
  bids: Array<{ price: number; size: number }>;
  asks: Array<{ price: number; size: number }>;
  recentTrades: Array<{ id: string; price: number; qty: number; side: "buy" | "sell"; time: string }>;
  volume24h: number | null;
  fundingRatePct: number | null;
  nextFundingTime: string | null;
  openInterest: number | null;
  derivativesNote: string;
  note?: string;
}

export interface SmcSupplyDemandZone {
  id: string;
  kind: "Supply Zone" | "Demand Zone";
  direction: "bullish" | "bearish";
  low: number;
  high: number;
  midpoint: number;
  time: number;
  date: string;
  impulseAtrMultiple: number;
  mitigated: boolean;
  fresh: boolean;
  confidence: number;
  reason: string;
  plainEnglish: string;
}

export interface SmcAnalysisOutput {
  bias: Bias;
  confidence: number;
  externalTrend: "Bullish" | "Bearish" | "Range";
  internalTrend: "Bullish" | "Bearish" | "Range";
  externalRangeHigh: number;
  externalRangeLow: number;
  premiumDiscountState: "Premium" | "Discount" | "Equilibrium";
  structureBreaks: Array<{
    idx: number;
    time: number;
    date: string;
    scope: "external" | "internal";
    kind: "BOS" | "CHOCH";
    direction: "bullish" | "bearish";
    levelBroken: number;
    closePrice: number;
    reason: string;
    plainEnglish: string;
  }>;
  supplyZones: SmcSupplyDemandZone[];
  demandZones: SmcSupplyDemandZone[];
  evidence: string[];
  riskWarnings: string[];
  beginnerSummary: string;
}

export type DrawingCategory =
  | "support_resistance"
  | "liquidity_pool"
  | "order_block"
  | "supply_demand"
  | "fvg"
  | "pdh_pdl"
  | "pwh_pwl"
  | "fibonacci"
  | "premium_discount"
  | "entry_zone"
  | "sl_tp"
  | "structure_events"
  | "sessions";

export interface OHLCVBar {
  time: number;
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface IctSwingPoint {
  idx: number;
  time: number;
  date: string;
  type: "high" | "low";
  price: number;
  tag: "HH" | "HL" | "LH" | "LL" | "SH" | "SL";
}

export interface IctStructureEvent {
  idx: number;
  time: number;
  date: string;
  kind: "BOS" | "MSS" | "CHOCH";
  direction: "bullish" | "bearish";
  brokenPrice: number;
  closePrice: number;
  hasDisplacement: boolean;
  confidence: number;
  reason: string;
}

export interface IctLiquidityPool {
  id: string;
  kind: "BSL" | "SSL" | "EQH" | "EQL" | "PDH" | "PDL" | "PWH" | "PWL" | "ASIAN_H" | "ASIAN_L";
  scope: "external" | "internal";
  side: "buy_side" | "sell_side";
  price: number;
  time: number;
  date: string;
  swept: boolean;
  sweptDate?: string;
  confidence: number;
  reason: string;
}

export interface IctLiquiditySweep {
  idx: number;
  time: number;
  date: string;
  direction: "bullish" | "bearish";
  poolKind: string;
  sweptLevel: number;
  wickExtreme: number;
  closePrice: number;
  confidence: number;
  reason: string;
}

export interface IctFvgZone {
  id: string;
  kind: "FVG" | "IFVG" | "VOLUME_IMBALANCE";
  direction: "bullish" | "bearish";
  low: number;
  high: number;
  midpoint: number;
  startTime: number;
  startDate: string;
  endTime: number;
  mitigated: boolean;
  inverted: boolean;
  confidence: number;
  reason: string;
}

export interface IctDisplacementMove {
  idx: number;
  time: number;
  date: string;
  direction: "bullish" | "bearish";
  atrMultiple: number;
  bodyRatio: number;
  low: number;
  high: number;
  reason: string;
}

export interface IctInstitutionalBlock {
  id: string;
  kind: "Order Block" | "Breaker Block" | "Mitigation Block" | "Rejection Block";
  direction: "bullish" | "bearish";
  low: number;
  high: number;
  midpoint: number;
  time: number;
  date: string;
  mitigated: boolean;
  confidence: number;
  reason: string;
}

export interface IctSessionWindow {
  session: "Asian" | "London" | "New York" | "London Kill Zone" | "New York Kill Zone";
  startTime: number;
  endTime: number;
  high: number;
  low: number;
  active: boolean;
}

export interface IctSmtDivergence {
  checkedWith: string;
  detected: boolean;
  direction: Bias;
  summary: string;
}

export interface IctDrawing {
  id: string;
  category: DrawingCategory;
  methodology?: DrawingMethodology;
  shape: "line" | "zone" | "marker" | "session_band";
  label: string;
  price?: number;
  priceLow?: number;
  priceHigh?: number;
  startTime?: number;
  endTime?: number;
  direction: "bullish" | "bearish" | "neutral";
  reason: string;
  plainEnglishHelp?: string;
  editable?: boolean;
  confidence: number;
  timeframe: string;
  color: string;
  lineStyle?: "solid" | "dashed" | "dotted";
}

export interface InstrumentSpecs {
  assetClass: string;
  contractSize: number;
  pipSize: number;
  unitLabel: string;
  estimatedSpreadBps: number;
  commissionPerRoundTurnPct: number;
}

export interface PositionSizingResult {
  accountBalance: number;
  accountCurrency: string;
  riskPct: number;
  riskUsd: number;
  entryPrice: number;
  stopLossPrice: number;
  stopDistance: number;
  stopDistancePct: number;
  stopDistancePipsOrPoints: number;
  recommendedQuantity: number;
  recommendedLotsOrUnitsText: string;
  estimatedSpreadCostUsd: number;
  estimatedCommissionUsd: number;
  totalEstimatedCostUsd: number;
  netRiskAfterCostsUsd: number;
  specs: InstrumentSpecs;
}

export interface IctTradeSetup {
  instrument: string;
  action: IctTradeAction;
  marketDirection: Bias;
  higherTimeframeBias: Bias;
  setupType: string;
  entryZone: { low: number; high: number; triggerPrice: number | null };
  entryConfirmationConditions: string[];
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3?: number | null;
  riskRewardRatio: number | null;
  estimatedDuration?: string;
  horizonCategory?: "scalp_10_30m" | "intraday_1_4h" | "long_term_gt_4h" | "no_trade";
  isLongTermSetup?: boolean;
  longTermExplanation?: string;
  positionSizing: PositionSizingResult | null;
  keyInvalidationLevel: number | null;
  supportingConcepts: string[];
  reasonsFor: string[];
  reasonsAgainst: string[];
  confidenceScore: number;
  setupCategory?: SetupCategory;
  shortTermProfit?: ShortTermProfitTargetMetrics | null;
  directionalConfidence?: number;
  setupQuality?: number;
  institutionalGate?: InstitutionalGateResult;
  dataQuality?: DataQualityReport;
  dealingZone?: DealingZoneReport;
  finalStatus?: AnalysisDecisionStatus;
  publicationEligibility?: PublicationEligibility;
  scoringMethodology?: ScoringMethodologyDoc;
  timeframe: string;
  timestamp: string;
}

export interface IctSequentialStep {
  step: number;
  title: string;
  status: "bullish" | "bearish" | "neutral" | "absent";
  finding: string;
}

export interface IctAnalysisReport {
  id: string;
  createdAt: string;
  symbol: string;
  timeframe: string;
  source: string;
  lastPrice: number;
  atr14: number;
  dailyBias: Bias;
  weeklyBias: Bias;
  htfBias: Bias;
  htfTimeframe: string;
  marketStructure: {
    trend: "Bullish (HH/HL)" | "Bearish (LH/LL)" | "Consolidation / Transition";
    swings: IctSwingPoint[];
    events: IctStructureEvent[];
    latestEvent: string;
  };
  liquidity: {
    pools: IctLiquidityPool[];
    sweeps: IctLiquiditySweep[];
    nearestBsl: IctLiquidityPool | null;
    nearestSsl: IctLiquidityPool | null;
    pdh: number | null;
    pdl: number | null;
    pwh: number | null;
    pwl: number | null;
    nearestTarget: string;
  };
  imbalances: {
    fvgs: IctFvgZone[];
    ifvgs: IctFvgZone[];
    volumeImbalances: IctFvgZone[];
    displacements: IctDisplacementMove[];
  };
  institutionalZones: {
    orderBlocks: IctInstitutionalBlock[];
    breakerBlocks: IctInstitutionalBlock[];
    mitigationBlocks: IctInstitutionalBlock[];
    rejectionBlocks: IctInstitutionalBlock[];
  };
  premiumDiscount: {
    dealingRangeHigh: number;
    dealingRangeLow: number;
    equilibrium50: number;
    currentZone: "Premium" | "Discount" | "Equilibrium";
    inOteZone: boolean;
    oteLow: number;
    oteHigh: number;
    oteSweetSpot705: number;
    fibLevels: Array<{ ratio: string; price: number; label: string }>;
  };
  advanced: {
    amdPhase: "Accumulation" | "Manipulation" | "Distribution" | "Unclear";
    amdDetail: string;
    judasSwing: string;
    inducement: string;
    turtleSoup: string;
    smtDivergence: IctSmtDivergence | null;
  };
  sessions: {
    currentUtcHour: number;
    activeSessions: string[];
    inKillZone: boolean;
    windows: IctSessionWindow[];
    asianRange: { high: number; low: number } | null;
  };
  sequenceSteps: IctSequentialStep[];
  drawings: IctDrawing[];
  setup: IctTradeSetup;
  bars: OHLCVBar[];
  quant: ConfluenceReport;
  pineScript: string;
  analysisMode?: AnalysisMode;
  smcAnalysis?: SmcAnalysisOutput;
  feedStatus?: MarketFeedStatus;
  microstructure?: LiveMicrostructureSnapshot;
  methodologyComparison?: {
    ictBias: Bias;
    smcBias: Bias;
    existingBias: Bias;
    confluenceScore: number;
    agreements: string[];
    disagreements: string[];
    ictEvidence: string[];
    smcEvidence: string[];
    existingEvidence: string[];
  };
  beginnerSummary?: {
    headline: string;
    marketStory: string;
    actionGuidance: string;
    keyZoneToWatch: string;
    riskRule: string;
  };
  setupCategory?: SetupCategory;
  shortTermProfit?: ShortTermProfitTargetMetrics | null;
  directionalConfidence?: number;
  setupQuality?: number;
  scoreFactors?: ScoreFactorsBreakdown;
  snapshot?: AnalysisSnapshotMetadata;
  evidenceLifecycle?: EvidenceLifecycleSummary;
  institutionalGate?: InstitutionalGateResult;
  dataQuality?: DataQualityReport;
  dealingZone?: DealingZoneReport;
  finalStatus?: AnalysisDecisionStatus;
  publicationEligibility?: PublicationEligibility;
  scoringMethodology?: ScoringMethodologyDoc;
}

export interface MultiTimeframeRow {
  timeframe: string;
  source: string;
  lastPrice: number;
  bias: Bias;
  structureTrend: string;
  latestEvent: string;
  zone: string;
  nearestTarget: string;
  activeFvgCount: number;
  activeObCount: number;
  recentSweep: string;
  killZoneContext: string;
  confidenceScore: number;
}

export interface MultiTimeframeAnalysisResult {
  symbol: string;
  createdAt: string;
  selectedTimeframes: string[];
  rows: MultiTimeframeRow[];
  overallBias: Bias;
  htfToLtfAlignmentScore: number;
  alignmentSummary: string;
  executionSummary: string;
  primarySetup: IctTradeSetup | null;
  smtDivergence: IctSmtDivergence | null;
}

export type ChartPlatform = "TradingView" | "Exness" | "MetaTrader" | "Mobile" | "Auto";
export type ScreenshotAnalysisMode =
  | "ict"
  | "traditional"
  | "combined"
  | "ict_only"
  | "smc_only"
  | "ict_smc"
  | "all_combined";

export interface VisualAnnotation {
  id: string;
  category:
    | "support_resistance"
    | "liquidity_pool"
    | "order_block"
    | "supply_demand"
    | "fvg"
    | "structure_events"
    | "premium_discount"
    | "entry_zone"
    | "sl_tp";
  shape: "box" | "line" | "marker";
  label: string;
  priceText: string;
  priceOrigin: "visually_estimated" | "verified_ohlc";
  direction: "bullish" | "bearish" | "neutral";
  x1Pct: number;
  y1Pct: number;
  x2Pct: number;
  y2Pct: number;
  confidence: number;
  reason: string;
}

export interface ScreenshotLevelItem {
  label: string;
  priceText: string;
  origin: "visually_estimated" | "verified_ohlc";
  direction: "bullish" | "bearish" | "neutral";
  reason: string;
  confidence: number;
}

export interface ScreenshotAnalysisReport {
  id: string;
  createdAt: string;
  platform: ChartPlatform;
  analysisMode: ScreenshotAnalysisMode;
  instrument: string;
  timeframe: string;
  isClear: boolean;
  clarityWarning: string;
  priceVerificationMode: "verified_ohlcv_fused" | "visually_estimated_only" | "unclear_screenshot";
  priceVerificationNote: string;
  visibleScaleDetected: string;
  candlestickFormations: string[];
  marketBehavior: string;
  overallDirection: Bias;
  identifiedIctConcepts: string[];
  identifiedSmcConcepts?: string[];
  traditionalSignals: string[];
  liquidityLevels: ScreenshotLevelItem[];
  orderBlocks: ScreenshotLevelItem[];
  supplyDemandZones?: ScreenshotLevelItem[];
  fairValueGaps: ScreenshotLevelItem[];
  supportAndResistance: ScreenshotLevelItem[];
  premiumDiscountSummary: string;
  potentialReversalAreas: string[];
  bullishScenario: string;
  bullishInvalidation: string;
  bearishScenario: string;
  bearishInvalidation: string;
  setupExists: boolean;
  setup: IctTradeSetup;
  visualAnnotations: VisualAnnotation[];
  verifiedLiveIct: IctAnalysisReport | null;
  verifiedAnnotatedChart?: AnnotatedChartResult | null;
  fundamentalContext?: FundamentalContextSnapshot | null;
  screenshotObservations?: string[];
  liveMarketObservations?: string[];
  aiInterpretations?: string[];
  unverifiedAssumptions?: string[];
  feedDiscrepancies?: {
    hasDiscrepancy: boolean;
    priceDriftPct: number | null;
    staleScreenshotWarning: string;
    timestampComparison: string;
  };
  beginnerSummary?: {
    headline: string;
    whatYouSee: string;
    whatToDo: string;
  };
  providerMeta: {
    providerId: string;
    providerLabel: string;
    model: string;
    failoverNotes?: string[];
  };
  directionalConfidence?: number;
  setupQuality?: number;
  institutionalGate?: InstitutionalGateResult;
  dataQuality?: DataQualityReport;
  dealingZone?: DealingZoneReport;
  finalStatus?: AnalysisDecisionStatus;
  publicationEligibility?: PublicationEligibility;
  scoringMethodology?: ScoringMethodologyDoc;
}

export interface HistoricalAnalysisReport {
  id: string;
  createdAt: string;
  kind: "ict_market" | "screenshot";
  symbol: string;
  timeframe: string;
  platform?: string;
  analysisMode?:
    | "ict"
    | "traditional"
    | "combined"
    | "ict_only"
    | "smc_only"
    | "ict_smc"
    | "existing"
    | "all_combined";
  direction: Bias;
  action: IctTradeAction;
  confidenceScore: number;
  summary: string;
  payload: any;
  imageDataUrl?: string;
}

export type NotificationKind =
  | "trade_signal"
  | "market_opportunity"
  | "outcome_update"
  | "signal_drop"
  | "announcement"
  | "community"
  | "direct_message"
  | "academy"
  | "economic_alert"
  | "breaking_news"
  | "trade_exit_alert"
  | "system";

export interface RadarScannedAnalysisSnapshot {
  symbol: string;
  timeframe: string;
  category: SignalCategory;
  source: string;
  lastPrice: number;
  scannedAt: string;
  bias: "Bullish" | "Bearish" | "Neutral";
  action: "BUY" | "SELL" | "WAIT";
  setupType: string;
  confidenceScore: number;
  htfBias: "Bullish" | "Bearish" | "Neutral";
  htfTimeframe: string;
  dailyBias: "Bullish" | "Bearish" | "Neutral";
  weeklyBias: "Bullish" | "Bearish" | "Neutral";
  marketStructureTrend: string;
  latestStructureEvent: string;
  currentZone: string;
  inOteZone: boolean;
  equilibrium50: number;
  amdPhase: string;
  entryZone: string;
  entryLow: number | null;
  entryHigh: number | null;
  triggerPrice: number | null;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2?: string;
  takeProfit3?: string;
  leverage?: string;
  breakevenRule?: string;
  capitalAllocationPct?: string;
  executionNote?: string;
  chartImageUrl?: string;
  riskRewardRatio?: number;
  invalidationLevel?: string;
  estimatedDuration?: string;
  horizonCategory?: "scalp_10_30m" | "intraday_1_4h" | "long_term_gt_4h" | "no_trade";
  isLongTermSetup?: boolean;
  longTermExplanation?: string;
  reasonsFor: string[];
  reasonsAgainst: string[];
  supportingConcepts: string[];
  entryConfirmations: string[];
  nearestTarget: string;
  pdh?: number | null;
  pdl?: number | null;
  recommendedLotsOrUnitsText?: string;
  aiHeadline?: string;
  aiReasoning?: string;
  aiProviderLabel?: string;
  publishedSignalId?: string;
  publishedTier?: "free" | "premium";
  publishedAt?: string;
  directionalConfidence?: number;
  setupQuality?: number;
  institutionalGate?: InstitutionalGateResult;
  dataQuality?: DataQualityReport;
  dealingZone?: DealingZoneReport;
  finalStatus?: AnalysisDecisionStatus;
  publicationEligibility?: PublicationEligibility;
  scoringMethodology?: ScoringMethodologyDoc;
}

export interface TradeNotification {
  id: string;
  userId?: string;
  createdAt: string;
  kind: NotificationKind;
  bias: "Bullish" | "Bearish" | "Neutral";
  action: "BUY" | "SELL" | "WAIT";
  symbol: string;
  timeframe: string;
  title: string;
  message: string;
  confidenceScore: number;
  entryZone?: string;
  stopLoss?: string;
  takeProfit?: string;
  leverage?: string;
  breakevenRule?: string;
  capitalAllocationPct?: string;
  executionNote?: string;
  chartImageUrl?: string;
  riskRewardRatio?: number;
  source?: string;
  aiReasoning?: string;
  targetTab?: PlatformViewTab;
  targetContext?: {
    signalId?: string;
    spaceId?: string;
    courseId?: string;
    threadId?: string;
    memberId?: string;
    subtab?: string;
    journalEntryId?: string;
  };
  adminOnlyRadar?: boolean;
  radarAnalysisSnapshot?: RadarScannedAnalysisSnapshot;
  isRead: boolean;
}

export type PositionHealthStatus = "ON_TRACK" | "CAUTION" | "CLOSE_POSITION";
export type PositionRecommendedAction = "HOLD" | "TIGHTEN_SL" | "CLOSE_POSITION";

export interface ActivePositionAssessment {
  id: string;
  sourceKind: "signal" | "journal";
  userId?: string;
  symbol: string;
  timeframe: string;
  direction: "BUY" | "SELL";
  entryMid: number;
  stopLoss: number;
  takeProfit1: number | null;
  invalidationLevel: number | null;
  livePrice: number;
  status: PositionHealthStatus;
  severity: "low" | "warning" | "urgent";
  recommendedAction: PositionRecommendedAction;
  adverseRatioToSl: number;
  unrealizedR: number | null;
  reasons: string[];
  closeInstruction: string;
  mistakeCandidate: string;
  checkedAt: string;
}

export interface ActivePositionMonitorSummary {
  checkedAt: string;
  activeCount: number;
  closeCount: number;
  cautionCount: number;
  alertsCreated: number;
  assessments: ActivePositionAssessment[];
  notifications: TradeNotification[];
}

export interface AutoAlertPreferences {
  userId: string;
  enabled: boolean;
  intervalMinutes: number;
  minConfidence: number;
  markets: string[];
  timeframes: string[];
  browserPushEnabled: boolean;
  emailAlertsEnabled: boolean;
  lastScanAt?: string;
  updatedAt: string;
}

export interface RadarStatusSnapshot {
  isScanning: boolean;
  lastScanAt: string | null;
  nextScanAt: string | null;
  lastScannedPairs: number;
  lastAlertsCreated: number;
  lastHeadline: string | null;
}

export interface RadarScanSummary {
  scannedAt: string;
  userId: string;
  scannedPairs: number;
  qualifiedCount: number;
  notificationsCreated: TradeNotification[];
  scannedAnalyses?: RadarScannedAnalysisSnapshot[];
  aiReviewed: boolean;
  aiProviderLabel?: string;
  headline: string;
}

// --- DPX Financial Education, Signals, Community, Academy, Stream & Billing Types ---

export type PlatformViewTab =
  | "home"
  | "community"
  | "signals"
  | "academy"
  | "challenges"
  | "dpx_ai"
  | "stream"
  | "team_dm"
  | "market_intel"
  | "membership"
  | "profile"
  | "member_profile"
  | "journal"
  | "backtest"
  | "scalping"
  | "strategies"
  | "admin";

export type SignalLifecycleStateView =
  | "UPCOMING"
  | "WAITING_FOR_CONFIRMATION"
  | "ENTRY_TRIGGERED"
  | "ACTIVE"
  | "TP_REACHED"
  | "SL_REACHED"
  | "MISSED_ENTRY"
  | "INVALIDATED"
  | "EXPIRED";

export interface SignalLifecycleEvidenceView {
  price: number | null;
  source: string;
  fetchedAtIso: string;
  ageMs: number;
  stale: boolean;
  spreadBps?: number | null;
  bid?: number | null;
  ask?: number | null;
}

export interface SignalPerformanceCountersView {
  opportunitiesIdentified: number;
  entriesReached: number;
  entriesMissed: number;
  signalsTriggered: number;
  signalsExpired: number;
  signalsInvalidated: number;
  actualSlOutcomes: number;
  actualTpOutcomes: number;
  openOrPending: number;
  entryFillRatePct: number | null;
  missedRatePct: number | null;
  /** Win rate over filled setups only; null when nothing has resolved yet. */
  winRatePct: number | null;
}

export interface SignalPerformanceBreakdownView {
  key: string;
  counters: SignalPerformanceCountersView;
}

export interface SignalPerformanceReportView {
  generatedAt: string;
  overall: SignalPerformanceCountersView;
  byInstrument: SignalPerformanceBreakdownView[];
  byTimeframe: SignalPerformanceBreakdownView[];
  bySetupType: SignalPerformanceBreakdownView[];
}

export interface PublicSignalView {
  id: string;
  symbol: string;
  category: SignalCategory;
  direction: "BUY" | "SELL" | "LOCKED";
  timeframe: string;
  tier: "free" | "premium";
  status: "draft" | "under_review" | "approved" | "published" | "archived";
  outcomeStatus: "ACTIVE" | "TP_HIT" | "SL_HIT" | "INVALIDATED" | "EXPIRED" | "CLOSED" | "MISSED_ENTRY";
  lifecycleState?: SignalLifecycleStateView | null;
  entryTriggered?: boolean;
  entryTriggeredAt?: string | null;
  entryFillPrice?: number | null;
  expiresAt?: string | null;
  lifecycleReason?: string | null;
  lifecycleEvidence?: SignalLifecycleEvidenceView | null;
  lastLifecycleCheckAt?: string | null;
  workflowState?: PublicationWorkflowState;
  publicationTrack?: PublicationTrack;
  analysisStatus?: AnalysisDecisionStatus;
  confidenceScore: number | null;
  directionalConfidence?: number | null;
  setupQuality?: number | null;
  scoreFactors?: ScoreFactorsBreakdown | null;
  snapshotId?: string | null;
  versionNumber?: number | null;
  snapshotMetadata?: SignalSnapshotMetadataSummary | null;
  historicalSnapshotFrozen?: SignalFrozenSnapshot | null;
  institutionalGate?: InstitutionalGateResult | null;
  dataQuality?: DataQualityReport | null;
  dealingZone?: DealingZoneReport | null;
  publicationEligibility?: PublicationEligibility | null;
  scoringMethodology?: ScoringMethodologyDoc | null;
  previewSummary: string;
  locked: boolean;
  entryZone: string | null;
  stopLoss: string | null;
  takeProfit1: string | null;
  takeProfit2: string | null;
  takeProfit3?: string | null;
  leverage?: string | null;
  breakevenRule?: string | null;
  capitalAllocationPct?: string | null;
  executionNote?: string | null;
  estimatedDuration?: string | null;
  isLongTermSetup?: boolean;
  riskRewardRatio: string | null;
  invalidationLevel: string | null;
  marketContext: string | null;
  educationalExplanation: string | null;
  ictSmcEvidence: string[];
  chartImageUrl: string | null;
  createdByName: string;
  publishedAt?: string;
  createdAt: string;
  commentsCount: number;
  comments: Array<{
    id: string;
    userId: string;
    userName: string;
    userHandle: string;
    userRole: UserRole;
    text: string;
    createdAt: string;
  }>;
}

export interface AdminSignalRecord {
  id: string;
  symbol: string;
  category: SignalCategory;
  direction: "BUY" | "SELL";
  timeframe: string;
  tier: "free" | "premium";
  status: "draft" | "under_review" | "approved" | "published" | "archived";
  outcomeStatus: "ACTIVE" | "TP_HIT" | "SL_HIT" | "INVALIDATED" | "EXPIRED" | "CLOSED" | "MISSED_ENTRY";
  lifecycleState?: SignalLifecycleStateView | null;
  entryTriggered?: boolean;
  entryTriggeredAt?: string | null;
  entryFillPrice?: number | null;
  expiresAt?: string | null;
  lifecycleReason?: string | null;
  lifecycleEvidence?: SignalLifecycleEvidenceView | null;
  lastLifecycleCheckAt?: string | null;
  workflowState?: PublicationWorkflowState;
  publicationTrack?: PublicationTrack;
  analysisStatus?: AnalysisDecisionStatus;
  confidenceScore: number;
  directionalConfidence?: number;
  setupQuality?: number;
  scoreFactors?: ScoreFactorsBreakdown;
  snapshotId?: string;
  versionNumber?: number;
  snapshotMetadata?: SignalSnapshotMetadataSummary;
  historicalSnapshotFrozen?: SignalFrozenSnapshot;
  institutionalGate?: InstitutionalGateResult;
  dataQuality?: DataQualityReport;
  dealingZone?: DealingZoneReport;
  publicationEligibility?: PublicationEligibility;
  scoringMethodology?: ScoringMethodologyDoc;
  previewSummary: string;
  entryZone: string;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2?: string;
  takeProfit3?: string;
  leverage?: string;
  breakevenRule?: string;
  capitalAllocationPct?: string;
  executionNote?: string;
  estimatedDuration?: string;
  isLongTermSetup?: boolean;
  riskRewardRatio: string;
  invalidationLevel: string;
  marketContext: string;
  educationalExplanation: string;
  ictSmcEvidence: string[];
  chartImageUrl?: string;
  createdById: string;
  createdByName: string;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
  comments: PublicSignalView["comments"];
}

export type CommunityPostPermission = "all" | "premium" | "free" | "staff";

export interface CommunitySpaceView {
  id: string;
  name: string;
  slug: string;
  category: "General" | "Learning" | "Market Analysis" | "Announcements" | "Success Stories" | "Premium";
  description: string;
  avatarUrl?: string;
  accessTier: "all" | "premium";
  postPermission: CommunityPostPermission;
  pinnedNotice?: string;
  locked: boolean;
  messageCount: number;
  activeParticipants: number;
  unreadCount: number;
  lastMessagePreview: string;
  lastActivityAt: string;
}

export interface CommunityPollData {
  question: string;
  allowMultiple?: boolean;
  options: Array<{
    id: string;
    text: string;
    voterIds: string[];
  }>;
}

export interface CommunityMessageView {
  id: string;
  spaceId: string;
  userId: string;
  userName: string;
  userHandle: string;
  userRole: UserRole;
  userMembershipTier?: "free" | "premium";
  avatarColor: string;
  avatarUrl?: string;
  text: string;
  imageUrl?: string;
  videoUrl?: string;
  voiceUrl?: string;
  voiceDurationSec?: number;
  fileUrl?: string;
  fileName?: string;
  fileSizeBytes?: number;
  replyToId?: string;
  replyPreview?: { userName: string; text: string };
  forwardedFrom?: {
    userName: string;
    spaceName?: string;
  };
  poll?: CommunityPollData;
  reactions: Record<string, string[]>;
  isPinned: boolean;
  isVerifiedAuthor?: boolean;
  repostedBy?: string[];
  bookmarkedBy?: string[];
  editedAt?: string;
  createdAt: string;
}

export interface TeamContactMember {
  id: string;
  displayName: string;
  handle: string;
  role: UserRole;
  teamCategory: "CEO" | "Admin" | "Instructor" | "Support";
  teamTitle: string;
  availability: "Online" | "Away" | "Offline";
  bio: string;
  avatarColor: string;
  avatarUrl?: string;
}

export interface DirectThreadView {
  id: string;
  participantIds: string[];
  subject?: string;
  department?: "CEO" | "Admin" | "Instructor" | "Support" | "Peer";
  lastMessageText: string;
  lastMessageAt: string;
  unreadCount: number;
  peer?: {
    id: string;
    displayName: string;
    handle: string;
    role: UserRole;
    teamTitle?: string;
    teamAvailability?: "Online" | "Away" | "Offline";
    avatarColor: string;
    avatarUrl?: string;
  };
  createdAt: string;
}

export interface DirectMessageView {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  attachmentUrl?: string;
  attachmentType?: "image" | "video" | "file" | "audio";
  voiceUrl?: string;
  voiceDurationSec?: number;
  fileName?: string;
  fileSizeBytes?: number;
  replyToId?: string;
  replyPreview?: { senderName?: string; userName?: string; text: string };
  reactions?: Record<string, string[]>;
  isPinned?: boolean;
  editedAt?: string;
  readBy: string[];
  createdAt: string;
}

export interface AdminMediaAssetView {
  assetId: string;
  url: string;
  mimeType: string;
  mediaType: "image" | "video" | "audio" | "file";
  sizeBytes: number;
  fileName: string;
  uploaderId?: string;
  createdAt?: string;
}

export interface AcademyCourseSummary {
  id: string;
  title: string;
  slug: string;
  category: "Trading Basics" | "ICT Concepts" | "Risk Management" | "Market Structure" | "Psychology" | "Crypto & Forex";
  level: "Beginner" | "Intermediate" | "Advanced";
  accessTier: "free" | "premium";
  description: string;
  coverImageUrl?: string;
  instructorId: string;
  instructorName: string;
  published: boolean;
  xpReward: number;
  moduleCount: number;
  lessonCount: number;
  totalMinutes: number;
  enrolled: boolean;
  completedLessonsCount: number;
  progressPct: number;
  completedAt?: string;
  locked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AcademyModuleItem {
  id: string;
  courseId: string;
  title: string;
  description: string;
  orderIndex: number;
}

export interface AcademyLessonItem {
  id: string;
  moduleId: string;
  courseId: string;
  title: string;
  summary: string;
  contentMarkdown: string;
  videoUrl?: string;
  durationMinutes: number;
  orderIndex: number;
  isFreePreview: boolean;
  locked: boolean;
  userNote: string;
  questions: Array<{
    id: string;
    userId: string;
    userName: string;
    userRole: UserRole;
    question: string;
    answer?: string;
    answeredByName?: string;
    createdAt: string;
    answeredAt?: string;
  }>;
}

export interface UpcomingClassItem {
  id: string;
  title: string;
  topic: string;
  category: string;
  instructorId: string;
  instructorName: string;
  scheduledAt: string;
  durationMinutes: number;
  accessTier: "free" | "premium";
  joinUrl?: string;
  description: string;
  reminded: boolean;
}

export interface StreamVideoView {
  id: string;
  title: string;
  caption: string;
  category: "Educational" | "Market Breakdown" | "Psychology" | "Platform Tip";
  videoUrl: string;
  thumbnailUrl?: string;
  creatorId: string;
  creatorName: string;
  creatorHandle: string;
  creatorRole: UserRole;
  accessTier: "free" | "premium";
  locked: boolean;
  likesCount: number;
  likedByMe: boolean;
  followingCreator: boolean;
  viewsCount: number;
  sharesCount: number;
  comments: Array<{
    id: string;
    userId: string;
    userName: string;
    text: string;
    createdAt: string;
  }>;
  createdAt: string;
}

export interface LearningChallengeView {
  id: string;
  title: string;
  description: string;
  type: "weekly_quiz" | "learning_task" | "consistency";
  status: "active" | "upcoming" | "past";
  accessTier: "free" | "premium";
  xpReward: number;
  badgeTitle: string;
  startsAt: string;
  endsAt: string;
  locked: boolean;
  questions: Array<{
    id: string;
    prompt: string;
    options: string[];
    correctIndex?: number;
    explanation?: string;
  }>;
  taskChecklist?: string[];
  participantsCount: number;
  mySubmission: {
    id: string;
    scorePct: number;
    correctCount: number;
    totalQuestions: number;
    xpAwarded: number;
    submittedAt: string;
  } | null;
}

export interface LeaderboardEntryView {
  userId: string;
  displayName: string;
  handle: string;
  role: UserRole;
  membershipTier: "free" | "premium";
  avatarColor: string;
  avatarUrl?: string;
  xpPoints: number;
  streakDays: number;
  lessonsCompleted: number;
  coursesCompleted: number;
  challengesCompleted: number;
  avgQuizScore: number;
  helpfulMessages: number;
  score: number;
}

export interface PlatformAnnouncementView {
  id: string;
  title: string;
  body: string;
  tag: "Update" | "Class" | "Challenge" | "System";
  ctaLabel?: string;
  ctaTab?: string;
  pinned: boolean;
  createdByName: string;
  createdAt: string;
}

export interface PaystackTransactionView {
  id: string;
  reference: string;
  userId: string;
  userEmail: string;
  userName: string;
  planCode: "dpx_premium_monthly";
  amountNgn: number;
  currency: "NGN";
  status: "pending" | "success" | "failed";
  channel?: string;
  verifiedAt?: string;
  createdAt: string;
}

export interface StudentAiSessionView {
  id: string;
  userId: string;
  title: string;
  turns: Array<{
    id: string;
    role: "user" | "assistant";
    content: string;
    recommendedCourseIds?: string[];
    providerLabel?: string;
    createdAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface ContentReportView {
  id: string;
  targetType: "community_message" | "stream_video" | "signal_comment" | "user";
  targetId: string;
  spaceId?: string;
  reporterId: string;
  reporterName: string;
  reason: string;
  snippet?: string;
  status: "open" | "resolved" | "dismissed";
  resolutionNote?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface AdminPlatformAnalytics {
  signalsTotal: number;
  signalsPublished: number;
  signalsDraft: number;
  signalWinRatePct: number | null;
  coursesPublished: number;
  coursesTotal: number;
  lessonsTotal: number;
  enrollmentsTotal: number;
  communitySpacesCount: number;
  communityMessagesCount: number;
  openReportsCount: number;
  openSupportThreadsCount: number;
  streamVideosCount: number;
  challengesCount: number;
  challengeSubmissionsCount: number;
  totalRevenueNgn: number;
  successfulPaymentsCount: number;
}

export type NoteVisibility = "everyone" | "followers" | "private";

export interface UserNoteView {
  id: string;
  userId: string;
  userName: string;
  userHandle: string;
  userRole: UserRole;
  avatarColor: string;
  avatarUrl?: string;
  text: string;
  imageUrl?: string;
  symbolTag?: string;
  visibility: NoteVisibility;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface PublicMemberSummary {
  id: string;
  displayName: string;
  handle: string;
  role: UserRole;
  membershipTier: "free" | "premium";
  bio: string;
  teamTitle?: string;
  teamAvailability?: "Online" | "Away" | "Offline";
  avatarColor: string;
  avatarUrl?: string;
  xpPoints: number;
  streakDays: number;
  followersCount: number;
  followingCount: number;
  isFollowing: boolean;
}

export interface PublicMemberFollowPerson {
  id: string;
  displayName: string;
  handle: string;
  role: UserRole;
  avatarColor: string;
  avatarUrl?: string;
}

export interface PublicMemberProfile extends PublicMemberSummary {
  experienceLevel: string;
  tradingStyle: string;
  preferredMarkets: string[];
  followsMe: boolean;
  followersList: PublicMemberFollowPerson[];
  followingList: PublicMemberFollowPerson[];
  activity?: {
    postsCount: number;
    enrolledCoursesCount: number;
    activeNotesCount: number;
    activeNote?: UserNoteView | null;
    recentPosts: Array<{
      id: string;
      spaceId: string;
      text: string;
      imageUrl?: string;
      videoUrl?: string;
      createdAt: string;
    }>;
  };
}

// --- DPX Global Market News & AI Economic Event Intelligence ---

export type MarketNewsCategory =
  | "Forex"
  | "Crypto"
  | "Stocks"
  | "Commodities"
  | "Central Banks"
  | "Macro";

export type NewsReportingType = "original" | "aggregated";

export interface NewsSourceStatus {
  id: string;
  name: string;
  url: string;
  category: MarketNewsCategory;
  reportingType: NewsReportingType;
  enabled: boolean;
  status: "ok" | "unavailable" | "disabled" | "pending";
  lastFetchedAt?: string;
  lastSuccessAt?: string;
  lastError?: string;
  articleCount: number;
  updatedAt: string;
}

export interface NewsArticleMarketImpact {
  summary: string;
  affectedAssets: string[];
  biasNote: string;
  generatedAt: string;
}

export interface NewsArticleView {
  id: string;
  sourceId: string;
  sourceName: string;
  author?: string;
  title: string;
  summary: string;
  url: string;
  imageUrl?: string;
  category: MarketNewsCategory;
  reportingType: NewsReportingType;
  isBreaking: boolean;
  publishedAt: string;
  fetchedAt: string;
  aiSummary?: string;
  aiMarketImpact?: NewsArticleMarketImpact | null;
  lockedForFree?: boolean;
}

export type EconomicEventImpact = "High" | "Medium" | "Low" | "Holiday";
export type EconomicEventStatus = "upcoming" | "live_window" | "released" | "historical";
export type EconomicEventCategory =
  | "CPI"
  | "Core CPI"
  | "NFP"
  | "Unemployment"
  | "FOMC"
  | "Interest Rate"
  | "Central Bank"
  | "GDP"
  | "PPI"
  | "PCE"
  | "Retail Sales"
  | "PMI"
  | "Macro";

export type ExecutionTimingVerdict =
  | "Enter immediately"
  | "Wait for price confirmation"
  | "Wait for volatility to settle"
  | "Avoid trading";

export type NewsSignalLifecycleStatus =
  | "monitoring"
  | "waiting_confirmation"
  | "active"
  | "tp_hit"
  | "sl_hit"
  | "invalidated"
  | "expired";

export interface MacroSurpriseAssessmentView {
  category: EconomicEventCategory;
  currency: string;
  actualValue?: string;
  forecastValue?: string;
  previousValue?: string;
  revisedPreviousValue?: string;
  actualVsForecastDelta: number | null;
  actualVsForecastPct: number | null;
  previousRevisionDelta: number | null;
  revisionConflict: boolean;
  isInvertedIndicator: boolean;
  surprise: "beat" | "miss" | "inline" | "pending" | "insufficient_data";
  surpriseStrength: "strong" | "moderate" | "mild" | "none";
  policyImplication: "hawkish" | "dovish" | "neutral" | "mixed" | "pending";
  currencyBias: "Bullish" | "Bearish" | "Neutral";
  hasSufficientData: boolean;
  insufficientDataReason?: string;
  summary: string;
  marketExpectationNote: string;
}

export interface AffectedInstrumentAssessmentView {
  symbol: string;
  assetClass: "Forex" | "Commodities" | "Indices" | "Crypto" | "Bonds";
  expectedDirection: "Bullish" | "Bearish" | "Neutral";
  sensitivity: "high" | "medium";
  rationale: string;
}

export interface LivePriceReactionView {
  symbol: string;
  initialPrice?: number | null;
  latestPrice: number | null;
  priceChangePct: number | null;
  checkedAtUtc: string;
  note: string;
}

export interface EconomicCalendarEventView {
  id: string;
  title: string;
  country: string;
  currency: string;
  category: EconomicEventCategory;
  impact: EconomicEventImpact;
  scheduledAtUtc: string;
  previousValue?: string;
  revisedPreviousValue?: string;
  forecastValue?: string;
  actualValue?: string;
  actualVerified: boolean;
  status: EconomicEventStatus;
  sourceName: string;
  sourceUrl?: string;
  aiAnalysisId?: string;
  lastVerifiedAt?: string;
  surpriseAssessment?: MacroSurpriseAssessmentView;
  updatedAt: string;
}

export interface InstrumentDirectionalBrief {
  symbol: string;
  assetClass: string;
  bias: "Bullish" | "Bearish" | "Neutral";
  rationale: string;
}

export interface SupportResistanceItem {
  symbol: string;
  support: string;
  resistance: string;
}

export interface ProposedEconomicSignalView {
  id: string;
  analysisId: string;
  eventId: string;
  symbol: string;
  category: AdminSignalRecord["category"];
  direction: "BUY" | "SELL" | "NO TRADE";
  timeframe: string;
  entryZone: string;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2: string;
  takeProfit3: string;
  riskRewardRatio: string;
  estimatedDuration: string;
  isLongTermSetup: boolean;
  longTermExplanation?: string;
  invalidationConditions: string;
  economicRationale: string;
  technicalEvidence: string;
  confidenceScore: number;
  confidenceMeaning: string;
  executionTiming?: ExecutionTimingVerdict;
  timingReason?: string;
  expectedMarketReaction?: string;
  validityMinutes?: number;
  expiresAtUtc?: string;
  spreadVolatilityNote?: string;
  signalLifecycleStatus?: NewsSignalLifecycleStatus;
  insufficientDataReason?: string;
  livePriceReaction?: LivePriceReactionView;
  approvalStatus: "pending_review" | "approved_published" | "rejected" | "no_trade";
  publishedSignalId?: string;
  reviewedById?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiEconomicAnalysisView {
  id: string;
  eventId: string;
  eventTitle: string;
  currency: string;
  category: EconomicEventCategory;
  triggerType: "actual_release" | "manual_trigger" | "pre_release_brief";
  status: "draft_pending_review" | "published" | "rejected";
  isAiGenerated: true;
  actualValue?: string;
  forecastValue?: string;
  previousValue?: string;
  revisedPreviousValue?: string;
  sourceName?: string;
  sourceUrl?: string;
  announcementTimestampUtc?: string;
  executionTiming?: ExecutionTimingVerdict;
  timingReason?: string;
  expectedMarketReaction?: string;
  surpriseAssessment?: MacroSurpriseAssessmentView;
  affectedInstruments?: AffectedInstrumentAssessmentView[];
  validityMinutes?: number;
  expiresAtUtc?: string;
  spreadVolatilityNote?: string;
  livePriceReaction?: LivePriceReactionView;
  signalLifecycleStatus?: NewsSignalLifecycleStatus;
  insufficientDataReason?: string;
  overallInterpretation: string;
  bullishInstruments: InstrumentDirectionalBrief[];
  bearishInstruments: InstrumentDirectionalBrief[];
  bullishScenario: string;
  bearishScenario: string;
  marketReasoning: string;
  technicalConfirmation: string;
  supportResistance: SupportResistanceItem[];
  invalidationConditions: string;
  proposedSignalId?: string;
  proposedSignal?: ProposedEconomicSignalView | null;
  publishedSignalId?: string;
  createdById: string;
  approvedById?: string;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
  lockedForFree?: boolean;
}

export interface MarketAlertPreferencesView {
  userId: string;
  cpiAlerts: boolean;
  nfpAlerts: boolean;
  fomcAlerts: boolean;
  rateDecisionAlerts: boolean;
  breakingNewsAlerts: boolean;
  aiAnalysisPublishedAlerts: boolean;
  approvedSignalAlerts: boolean;
  inAppEnabled: boolean;
  browserPushEnabled: boolean;
  emailEnabled: boolean;
  updatedAt: string;
}

export interface AlertDeliveryRecordView {
  id: string;
  triggerKind: string;
  title: string;
  summary: string;
  targetTier: "premium" | "all";
  recipientCount: number;
  channels: string[];
  eventId?: string;
  analysisId?: string;
  signalId?: string;
  status: "sent" | "partial" | "skipped";
  createdByName: string;
  createdAt: string;
}

export interface MarketIntelligenceSnapshot {
  hasPremiumAccess: boolean;
  lastSuccessfulSyncAt?: string;
  staleDataWarning: string | null;
  sourcesOnlineCount: number;
  sourcesTotalCount: number;
  sources: NewsSourceStatus[];
  breakingNews: NewsArticleView[];
  articles: NewsArticleView[];
  calendarEvents: EconomicCalendarEventView[];
  publishedAnalyses: AiEconomicAnalysisView[];
  preferences: MarketAlertPreferencesView;
  recentEconomicAlerts: TradeNotification[];
}

// --- Multi-Market Scanner, Intelligence Desk & Signal Versioning ---

export type ScannerMarketGroup = "crypto" | "forex" | "indices" | "commodities";
export type OpportunityRankCategory =
  | "Highest Quality"
  | "Strong"
  | "Developing"
  | "Weak"
  | "Rejected";

export interface IntelligenceScannerConfig {
  autoScanEnabled: boolean;
  intervalMinutes: number;
  minQualificationScore: number;
  enabledMarkets: ScannerMarketGroup[];
  defaultTimeframe: string;
  cryptoDiscoveryLimit: number;
  aiReasoningEnabled: boolean;
  shortTermScanEnabled: boolean;
  shortTermMinPips: number;
  shortTermMaxPips: number;
  lastAutoScanAt: string | null;
  updatedAt: string;
}

export interface LinkedMacroItem {
  kind: "calendar" | "news";
  id: string;
  title: string;
  source: string;
  timestamp: string;
  impact?: string;
  currency?: string;
  url?: string;
  verified: boolean;
}

export interface MacroScenarioSummary {
  verifiedEvents: LinkedMacroItem[];
  verifiedHeadlines: LinkedMacroItem[];
  highImpactCautionWindow: boolean;
  cautionReason: string | null;
  bullishScenario: string;
  bearishScenario: string;
  neutralScenario: string;
}

export interface EightFactorBreakdown {
  dataReliability: number;
  directionalConfidence: number;
  setupQuality: number;
  mtfAlignment: number;
  structuralClarity: number;
  liquidityConditions: number;
  riskRewardScore: number;
  supportingEvidence: number;
  compositeScore: number;
}

export interface AnalysisVersionDiff {
  versionId: string;
  versionNumber: number;
  previousVersionId: string | null;
  previousAnalyzedAt: string | null;
  previousSummary: string | null;
  currentSummary: string;
  changedFields: string[];
  changeReasons: string[];
  previousSetupStillValid: boolean;
  validityReason: string;
  priceDeltaPct: number | null;
  statusTransition: string;
}

export interface AnalysisVersionRecord {
  versionId: string;
  versionNumber: number;
  snapshotId: string;
  symbol: string;
  timeframe: string;
  analyzedAt: string;
  lastPrice: number;
  action: "BUY" | "SELL" | "NO TRADE";
  bias: "Bullish" | "Bearish" | "Neutral";
  finalStatus: AnalysisDecisionStatus;
  rankCategory: OpportunityRankCategory;
  directionalConfidence: number;
  setupQuality: number;
  compositeScore: number;
  entryZoneText: string;
  stopLoss: number | null;
  takeProfit1: number | null;
  invalidationLevel: number | null;
  proposedZoneLocation: string | null;
  latestEvent: string;
  summary: string;
  versionInfo: AnalysisVersionDiff;
}

export interface MultiTimeframeTierEntry {
  tier: "HTF" | "Intermediate" | "LTF";
  timeframe: string;
  bias: "Bullish" | "Bearish" | "Neutral";
  trend: string;
  zone: string;
}

export interface MultiTimeframeContextSummary {
  tiers: MultiTimeframeTierEntry[];
  agreements: string[];
  conflicts: string[];
  alignedCount: number;
  totalTiers: number;
  alignmentLabel: string;
}

export type ShortTermTargetCategoryPips = 10 | 20 | 30 | 40 | 50 | 60 | 70;

export type DirectionalConclusion =
  | "BUY CANDIDATE"
  | "SELL CANDIDATE"
  | "NEUTRAL"
  | "NO VALID SETUP";

export type EntryOpportunityState =
  | "CURRENT_OPPORTUNITY"
  | "CONDITIONAL_AWAITING_CONFIRMATION"
  | "ZONE_NOT_REACHED"
  | "EXPIRED_OPPORTUNITY"
  | "INVALIDATED_SETUP";

export type SetupQualityClassification =
  | "Exceptional setup quality"
  | "Strong setup quality"
  | "Moderate setup quality"
  | "Weak setup quality";

export type ShortTermFinalVerdict =
  | "STRONG CANDIDATE"
  | "CONDITIONAL CANDIDATE"
  | "WAIT FOR BETTER ENTRY"
  | "NO VALID SETUP";

export interface TargetCategoryEvaluation {
  pips: ShortTermTargetCategoryPips;
  priceDistance: number;
  targetPrice: number | null;
  feasible: boolean;
  atrMultiple: number | null;
  costDragPct: number | null;
  impliedRr: number | null;
  withinStructureRunway: boolean;
  reason: string;
}

export interface RealisticTargetSelection {
  selectedTargetPips: ShortTermTargetCategoryPips | null;
  selectedTargetPrice: number | null;
  targetBandLabel: string;
  realisticRangePips: { min: number; max: number };
  atrPips: number;
  estimatedSpreadPips: number;
  transactionCostPips: number;
  totalRoundTurnCostPips: number;
  distanceToNextStructurePips: number | null;
  sessionVolatilityFactor: number;
  evaluations: TargetCategoryEvaluation[];
  rationale: string;
}

export interface EvidenceArgument {
  factor: string;
  detail: string;
  weight: number;
  source: "structure" | "liquidity" | "zone" | "indicator" | "mtf" | "macro";
}

export interface DualDirectionEvaluation {
  bullishEvidence: EvidenceArgument[];
  bearishEvidence: EvidenceArgument[];
  bullishStrength: number;
  bearishStrength: number;
  edgeDelta: number;
  dominantStructure: "Bullish" | "Bearish" | "Ranging / Neutral";
  contradictoryEvidence: boolean;
  conclusion: DirectionalConclusion;
  rationale: string;
}

export interface MacroEventAssessment {
  detectedCategories: string[];
  highImpactRisk: boolean;
  uncertaintyWarning: string | null;
  volatilityBias: "elevated" | "normal" | "uncertain";
  activeEvents: Array<{
    title: string;
    category: string;
    impact: string;
    timestamp: string;
    actual?: string;
    forecast?: string;
    previous?: string;
    surpriseInterpretation: string;
  }>;
  guidance: string;
}

export interface MultiTimeframeTierDetail {
  timeframe: string;
  role: "broader_structure" | "directional_context" | "setup_identification" | "entry_refinement" | "confirmation";
  bias: "Bullish" | "Bearish" | "Neutral";
  structureEvent: string;
  atrPips: number | null;
  available: boolean;
  note: string;
}

export interface MultiTimeframeStackReport {
  tiers: MultiTimeframeTierDetail[];
  alignedCount: number;
  activeTierCount: number;
  agreements: string[];
  disagreements: string[];
  ltfOverrideDetected: boolean;
  summary: string;
}

export interface SixDimensionScores {
  directionalConfidence: number;
  setupQuality: number;
  entryPrecision: number;
  marketStructureAlignment: number;
  dataReliability: number;
  riskToRewardSuitability: number;
  classification: SetupQualityClassification;
  classificationBand: "90-100" | "80-89" | "70-79" | "Below 70";
  disclaimer: string;
}

export interface ShortTermAnalysisReport {
  version: "dpx-short-term-v1";
  marketInfo: {
    instrument: string;
    assetClass: string;
    currentPrice: number;
    dataSource: string;
    lastCandleTimestamp: string;
    analysisTimeframe: string;
    marketSession: string;
    sessionOpen: boolean;
    candleGapCount: number;
    isDelayed: boolean;
    feedFreshness: string;
  };
  marketStructure: {
    overallCondition: string;
    historicalStructure: string[];
    currentStructure: string[];
    importantLiquidityLevels: string[];
    supportResistanceLevels: string[];
    ictSmcObservations: string[];
    mitigatedOrBrokenCount: number;
  };
  opportunity: {
    conclusion: DirectionalConclusion;
    action: "BUY" | "SELL" | "NO TRADE";
    proposedEntryZone: string;
    distanceFromCurrentPrice: number | null;
    distanceInPips: number | null;
    distanceAtrMultiple: number | null;
    entryState: EntryOpportunityState;
    entryStateLabel: string;
    selectedTargetCategoryPips: ShortTermTargetCategoryPips | null;
    targetSelection: RealisticTargetSelection;
    invalidationLevel: number | null;
    potentialTargets: {
      tp1: number | null;
      tp2: number | null;
      tp3: number | null;
    };
    riskRewardRatio: number | null;
    estimatedDuration: string;
    requiredConfirmation: string[];
    invalidationConditions: string[];
  };
  quality: {
    scores: SixDimensionScores;
    mainSupportingEvidence: string[];
    mainOpposingEvidence: string[];
  };
  dualDirectionCase: DualDirectionEvaluation;
  macroEventRisk: MacroEventAssessment;
  mtfStack: MultiTimeframeStackReport;
  finalVerdict: ShortTermFinalVerdict;
  finalVerdictReason: string;
  educationalNotice: string;
}

export interface ContinuousReassessmentDiff {
  originalSnapshotId: string;
  updatedSnapshotId: string;
  originalTimestamp: string;
  updatedTimestamp: string;
  originalVerdict: string;
  updatedVerdict: string;
  originalAction: "BUY" | "SELL" | "NO TRADE";
  updatedAction: "BUY" | "SELL" | "NO TRADE";
  originalEntryState: EntryOpportunityState | null;
  updatedEntryState: EntryOpportunityState;
  originalStillValid: boolean;
  validityExplanation: string;
  priceChangePips: number | null;
  atrChangePct: number | null;
  whatChanged: string[];
  whyItChanged: string[];
  scoreDeltas: {
    directionalConfidence: number;
    setupQuality: number;
    entryPrecision: number;
    marketStructureAlignment: number;
    dataReliability: number;
    riskToRewardSuitability: number;
  };
}

export interface TargetCategoryPerformanceRow {
  targetPips: ShortTermTargetCategoryPips;
  totalObservations: number;
  wins: number;
  losses: number;
  breakevens: number;
  measuredWinRatePct: number;
  inSampleWinRatePct: number;
  outOfSampleWinRatePct: number;
  avgRiskReward: number;
  profitFactor: number;
  maxDrawdownPips: number;
  netExpectancyPips: number;
  totalCostsPips: number;
  insufficientSample: boolean;
  meetsTarget70: boolean;
}

export interface WalkForwardFoldResult {
  fold: number;
  trainStart: string;
  trainEnd: string;
  testStart: string;
  testEnd: string;
  inSampleTrades: number;
  inSampleWinRatePct: number;
  outOfSampleTrades: number;
  outOfSampleWinRatePct: number;
  outOfSampleMaxDrawdownPips: number;
}

export interface ShortTermPerformanceReport {
  symbol: string;
  timeframe: string;
  source: string;
  testingPeriod: {
    startDate: string;
    endDate: string;
    barsTested: number;
  };
  costsModel: {
    spreadPips: number;
    commissionPips: number;
    totalRoundTurnCostPips: number;
  };
  targetWinRateGoalPct: 70;
  minSampleSizeForClaim: 30;
  bestCategoryByWinRate: ShortTermTargetCategoryPips | null;
  overallSummary: {
    totalObservations: number;
    wins: number;
    losses: number;
    breakevens: number;
    measuredWinRatePct: number;
    outOfSampleObservations: number;
    outOfSampleWinRatePct: number;
    avgRiskReward: number;
    maxDrawdownPips: number;
    profitFactor: number;
    netExpectancyPips: number;
    insufficientSample: boolean;
    meetsTarget70: boolean;
    honestAssessment: string;
  };
  byTargetCategory: TargetCategoryPerformanceRow[];
  walkForwardFolds: WalkForwardFoldResult[];
  improvementAreas: string[];
  disclaimer: string;
}

export interface PaperTradingBreakdownRow {
  groupKey: string;
  totalObservations: number;
  wins: number;
  losses: number;
  breakevens: number;
  measuredWinRatePct: number;
  insufficientSample: boolean;
}

export interface PaperTradingPerformanceSummary {
  totalCompletedTrades: number;
  wins: number;
  losses: number;
  breakevens: number;
  measuredWinRatePct: number;
  byInstrument: PaperTradingBreakdownRow[];
  byTimeframe: PaperTradingBreakdownRow[];
  byTargetCategory: PaperTradingBreakdownRow[];
  isolatedNotice: string;
}

export interface IntelligenceOpportunityItem {
  id: string;
  symbol: string;
  assetClass: "crypto" | "forex" | "commodity" | "index" | "bond" | "equity";
  marketCategoryLabel: "Crypto" | "Forex" | "Indices" | "Commodities" | "Bonds" | "Equities";
  timeframe: string;
  htfTimeframe: string;
  provider: string;
  scannedAt: string;
  lastPrice: number;
  changePct: number;
  pipSize: number;
  tickSize: number;
  tradingSession: string;
  sessionOpen: boolean;
  signalLabel: "BUY / LONG" | "SELL / SHORT" | "NO TRADE";
  action: "BUY" | "SELL" | "NO TRADE";
  bias: "Bullish" | "Bearish" | "Neutral";
  htfBias: "Bullish" | "Bearish" | "Neutral";
  finalStatus: AnalysisDecisionStatus;
  rankCategory: OpportunityRankCategory;
  directionalConfidence: number;
  setupQuality: number;
  setupCategory?: SetupCategory;
  shortTermProfit?: ShortTermProfitTargetMetrics | null;
  shortTermReport?: ShortTermAnalysisReport;
  reassessmentDiff?: ContinuousReassessmentDiff;
  preSendAnalysisVerified?: boolean;
  preSendAnalysisNote?: string;
  compositeScore: number;
  factors: EightFactorBreakdown;
  scoreFactors?: ScoreFactorsBreakdown;
  snapshot?: AnalysisSnapshotMetadata;
  evidenceLifecycle?: EvidenceLifecycleSummary;
  versionInfo?: AnalysisVersionDiff;
  setupType: string;
  entryZoneText: string;
  entryLow: number | null;
  entryHigh: number | null;
  triggerPrice: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  riskRewardRatio: number | null;
  invalidationLevel: number | null;
  estimatedDuration: string;
  breakevenRule?: string;
  multiTimeframeContext: MultiTimeframeContextSummary;
  ictSmcSummary: {
    trend: string;
    latestEvent: string;
    currentZone: string;
    proposedZoneLocation: string | null;
    inOteZone: boolean;
    equilibrium50: number;
    amdPhase: string;
    nearestTarget: string;
    activeFvgs: number;
    activeObs: number;
    recentSweeps: string[];
    supportingConcepts: string[];
  };
  classicalSummary: {
    ema20: number;
    ema50: number;
    sma200: number | null;
    rsi14: number;
    stochRsi: { k: number; d: number; signal: string };
    macdMomentum: string;
    adx: number;
    adxRegime: string;
    obvTrend: string;
    vwap: number | null;
    channelState: string;
    trendlineBreakout: string;
    candlestickPattern: string;
    breakoutRetest: string;
    divergenceSummary: string;
  };
  dataQuality: DataQualityReport;
  dealingZone: DealingZoneReport;
  institutionalGate: InstitutionalGateResult;
  publicationEligibility: PublicationEligibility;
  macroContext: MacroScenarioSummary;
  aiReasoning: string;
  aiReasoningMode: "llm_enriched" | "deterministic";
  aiProviderUsed?: string;
  chartSvgDataUrl?: string;
  scoringDisclaimer: string;
}

export interface MarketHeatmapCell {
  symbol: string;
  assetClass: string;
  marketGroup: string;
  lastPrice: number;
  changePct: number;
  bias: "Bullish" | "Bearish" | "Neutral";
  directionalConfidence: number;
  setupQuality: number;
  compositeScore: number;
  finalStatus: AnalysisDecisionStatus;
  rankCategory: OpportunityRankCategory;
  mtfAlignmentLabel: string;
}

export interface IntelligenceScanRun {
  id: string;
  triggerKind: "manual_multi_market" | "manual_single_instrument" | "scheduled_auto";
  markets: ScannerMarketGroup[];
  timeframe: string;
  minQualificationScore: number;
  cryptoDiscoverySource: string;
  scannedCount: number;
  qualifiedCount: number;
  shortTermQualifiedCount?: number;
  highestQualityCount: number;
  dataErrorCount: number;
  durationMs: number;
  createdById: string;
  createdByName: string;
  createdAt: string;
  items: IntelligenceOpportunityItem[];
  heatmap: MarketHeatmapCell[];
  errors: Array<{ symbol: string; error: string }>;
}

export interface IntelligenceAdminDecision {
  id: string;
  scanId: string;
  symbol: string;
  timeframe: string;
  decision: "approve_review" | "send_to_review" | "publish_educational" | "publish_signal" | "reject" | "dismiss";
  finalStatus: AnalysisDecisionStatus;
  directionalConfidence: number;
  setupQuality: number;
  rankCategory: OpportunityRankCategory;
  publishedSignalId?: string;
  note?: string;
  decidedById: string;
  decidedByName: string;
  createdAt: string;
}

export interface ProviderHealthEntryView {
  provider: string;
  assetClasses: string[];
  status: "healthy" | "degraded" | "offline" | "idle";
  successCount: number;
  failureCount: number;
  lastSuccessAt?: string | null;
  lastFailureAt?: string | null;
  lastError?: string | null;
  avgLatencyMs?: number | null;
}

export interface IntelligenceDeskOverview {
  config: IntelligenceScannerConfig;
  latestRun: IntelligenceScanRun | null;
  recentRuns: Array<{
    id: string;
    triggerKind: IntelligenceScanRun["triggerKind"];
    markets: ScannerMarketGroup[];
    timeframe: string;
    minQualificationScore: number;
    cryptoDiscoverySource: string;
    scannedCount: number;
    qualifiedCount: number;
    shortTermQualifiedCount?: number;
    highestQualityCount: number;
    dataErrorCount: number;
    durationMs: number;
    createdByName: string;
    createdAt: string;
  }>;
  recentVersions: AnalysisVersionRecord[];
  decisions: IntelligenceAdminDecision[];
  marketFeedHealth: ProviderHealthEntryView[];
  aiProviders: AiProviderPublicStatus[];
  macroSummary: {
    lastSyncAt: string | null;
    sourcesOnline: number;
    sourcesTotal: number;
    upcomingHighImpactCount: number;
    articlesCount: number;
  };
  scoringMethodology: ScoringMethodologyDoc;
}




