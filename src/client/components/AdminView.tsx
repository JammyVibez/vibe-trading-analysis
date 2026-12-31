import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  BarChart3,
  Bell,
  BookOpen,
  BookmarkCheck,
  Brain,
  CandlestickChart,
  Check,
  CheckCircle2,
  Compass,
  Cpu,
  CreditCard,
  Crosshair,
  Edit3,
  FileText,
  Film,
  FlaskConical,
  Globe,
  History,
  ImagePlus,
  Loader2,
  Lock,
  Megaphone,
  MessageSquare,
  MessageSquarePlus,
  Radar,
  Radio,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Trophy,
  UserX,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  apiRequest,
  fetchJsonWithWarmup,
  formatRoleLabel,
  isClientExecutiveAdmin,
  isClientSuperAdmin,
  uploadMediaFromDevice,
} from "../apiClient";
import {
  DEFAULT_BREAKEVEN_RULE,
  DEFAULT_CRYPTO_EXECUTION_NOTE,
  DEFAULT_SIGNAL_EXECUTION_NOTE,
  SIGNAL_CATEGORIES,
  buildDefaultBreakevenRule,
  formatEntryPointLabel,
  formatSignalCallText,
  formatSignalDirectionLabel,
  formatSignalSymbolDisplay,
  isCryptoSignalCategory,
  isStructuredSignalCategory,
} from "../../shared/cryptoSignalFormat";
import {
  AdminSignalDraft,
  buildSignalDraftFromBrief,
  buildSignalDraftFromScreenshot,
} from "../signalExtractor";
import {
  AcademyCourseSummary,
  AcademyLessonItem,
  AcademyModuleItem,
  ActivePositionAssessment,
  ActivePositionMonitorSummary,
  AdminMediaAssetView,
  AdminOverviewData,
  AdminPlatformAnalytics,
  AdminSignalRecord,
  AdminUserSummary,
  SignalPerformanceCountersView,
  SignalPerformanceReportView,
  AgentSession,
  AiEconomicAnalysisView,
  AiProviderStatusResponse,
  AlertDeliveryRecordView,
  AnalysisDecisionStatus,
  CommunityMessageView,
  CommunityPostPermission,
  CommunitySpaceView,
  ConfluenceReport,
  ContentReportView,
  DataQualityReport,
  DealingZoneReport,
  DirectMessageView,
  DirectThreadView,
  EconomicCalendarEventView,
  EconomicEventImpact,
  HybridBrief,
  InstitutionalGateResult,
  LearningChallengeView,
  LiveReadinessReport,
  MemoryStorageStatus,
  NewsSourceStatus,
  PaperWalletState,
  PaystackTransactionView,
  PlatformAnnouncementView,
  PlatformViewTab,
  ProposedEconomicSignalView,
  PublicationEligibility,
  PublicationTrack,
  PublicationWorkflowState,
  StreamVideoView,
  TradingMemory,
  UpcomingClassItem,
  UserNoteView,
  UserProfile,
  UserRole,
} from "../types";
import { IctAnalysisView } from "./IctAnalysisView";
import { IntelligenceDeskView } from "./IntelligenceDeskView";
import { MemoryView } from "./MemoryView";
import { QuantStudioView } from "./QuantStudioView";
import { ReportsHistoryView } from "./ReportsHistoryView";
import { RoleBadge } from "./RoleBadge";
import { SignalVaultView, type VaultSignalRecord } from "./SignalVaultView";
import { SniperScannerView } from "./SniperScannerView";
import { UnifiedAiStudio } from "./UnifiedAiStudio";

export interface AdminViewProps {
  currentUser: UserProfile;
  onCurrentUserRoleSync?: (user: UserProfile) => void;
  sessions: AgentSession[];
  activeSession: AgentSession | null;
  accountBalance: number;
  memories: TradingMemory[];
  storageStatus: MemoryStorageStatus | null;
  aiProvidersStatus: AiProviderStatusResponse | null;
  ictFocusTarget: { symbol: string; timeframe: string; key: number } | null;
  radarComposerDraft?: { key: number; draft: AdminSignalDraft } | null;
  onCreateSession: () => Promise<void>;
  onSelectSession: (id: string) => void;
  onDeleteSession: (id: string, e: React.MouseEvent) => Promise<void>;
  onSessionUpdated: (session: AgentSession) => void;
  onLogToJournal: (brief: HybridBrief, quant?: ConfluenceReport) => Promise<void>;
  onJournalChanged: () => Promise<void>;
  onWalletUpdated: (
    wallet?: PaperWalletState | null,
    liveReadiness?: LiveReadinessReport | null
  ) => Promise<void>;
  onRefreshMemories: () => Promise<void>;
  onFullRestore: () => Promise<void>;
  onOpenAiModal: () => void;
  onOpenNotifDrawer: () => void;
  onNavigate: (tab: PlatformViewTab) => void;
  navContext?: {
    subtab?: string;
    signalId?: string;
    journalEntryId?: string;
  };
}

type AdminModuleTab =
  | "overview"
  | "signal_vault"
  | "ai_studio"
  | "intelligence_desk"
  | "sniper_scanner"
  | "signals"
  | "market_intel"
  | "academy"
  | "moderation"
  | "support_inbox"
  | "users_billing"
  | "media_delete"
  | "content_hub"
  | "system_ai";

type PrivateStudioTab = "studio" | "ict" | "quant" | "reports" | "memory";

const ALL_ROLES: UserRole[] = [
  "super_admin",
  "admin",
  "ceo",
  "investor",
  "instructor",
  "premium_student",
  "free_student",
];

export const AdminView: React.FC<AdminViewProps> = ({
  currentUser,
  onCurrentUserRoleSync,
  sessions,
  activeSession,
  accountBalance,
  memories,
  storageStatus,
  aiProvidersStatus,
  ictFocusTarget,
  radarComposerDraft,
  onCreateSession,
  onSelectSession,
  onDeleteSession,
  onSessionUpdated,
  onLogToJournal,
  onJournalChanged,
  onWalletUpdated,
  onRefreshMemories,
  onFullRestore,
  onOpenAiModal,
  onOpenNotifDrawer,
  onNavigate,
  navContext,
}) => {
  const isExecutive = isClientExecutiveAdmin(currentUser.role);
  const isSuperAdmin = isClientSuperAdmin(currentUser.role);

  const [moduleTab, setModuleTab] = useState<AdminModuleTab>(() => {
    try {
      const saved = window.localStorage.getItem("dpx_admin_active_tab_v1") as AdminModuleTab | null;
      const valid: AdminModuleTab[] = [
        "overview",
        "signal_vault",
        "ai_studio",
        "intelligence_desk",
        "sniper_scanner",
        "signals",
        "market_intel",
        "academy",
        "moderation",
        "support_inbox",
        "users_billing",
        "media_delete",
        "content_hub",
        "system_ai",
      ];
      if (saved && valid.includes(saved)) return saved;
    } catch {
      // ignore storage errors
    }
    return "overview";
  });
  const [vaultBadgeCount, setVaultBadgeCount] = useState<number>(0);
  const [studioTab, setStudioTab] = useState<PrivateStudioTab>("studio");

  useEffect(() => {
    try {
      window.localStorage.setItem("dpx_admin_active_tab_v1", moduleTab);
    } catch {
      // ignore storage errors
    }
  }, [moduleTab]);

  useEffect(() => {
    if (!isExecutive) return;
    try {
      const raw = window.localStorage.getItem("dpx_admin_signal_vault_v1");
      if (raw) {
        const parsed = JSON.parse(raw) as { summary?: { total?: number; saved?: number } };
        setVaultBadgeCount(parsed?.summary?.saved || parsed?.summary?.total || 0);
      }
    } catch {
      // ignore storage errors
    }
  }, [isExecutive]);

  // Overview & Users
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [analytics, setAnalytics] = useState<AdminPlatformAnalytics | null>(null);
  const [transactions, setTransactions] = useState<PaystackTransactionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // User Moderation Modals (Ban, Mute, Delete, Bulk Delete)
  const [muteTarget, setMuteTarget] = useState<AdminUserSummary | null>(null);
  const [muteDurationHours, setMuteDurationHours] = useState<number | null>(24);
  const [muteReason, setMuteReason] = useState("");
  const [banTarget, setBanTarget] = useState<AdminUserSummary | null>(null);
  const [banReason, setBanReason] = useState("");
  const [deleteUserTarget, setDeleteUserTarget] = useState<AdminUserSummary | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [bulkDeleteTargets, setBulkDeleteTargets] = useState<AdminUserSummary[] | null>(null);
  const [bulkDeletingUsers, setBulkDeletingUsers] = useState(false);

  // Signals CMS state
  const [signals, setSignals] = useState<AdminSignalRecord[]>([]);
  const [signalPerformance, setSignalPerformance] = useState<SignalPerformanceCountersView | null>(null);
  const [editingSignalId, setEditingSignalId] = useState<string | null>(null);
  const [sigSymbol, setSigSymbol] = useState("BTCUSDT");
  const [sigCategory, setSigCategory] = useState<AdminSignalRecord["category"]>("Crypto");
  const [sigDirection, setSigDirection] = useState<"BUY" | "SELL">("BUY");
  const [sigTimeframe, setSigTimeframe] = useState("1h");
  const [sigTier, setSigTier] = useState<"free" | "premium">("premium");
  const [sigConfidence, setSigConfidence] = useState(82);
  const [sigPublicationTrack, setSigPublicationTrack] = useState<PublicationTrack>("approved_signal");
  const [sigAnalysisStatus, setSigAnalysisStatus] = useState<AnalysisDecisionStatus | undefined>(undefined);
  const [sigSetupQuality, setSigSetupQuality] = useState<number | undefined>(undefined);
  const [sigInstitutionalGate, setSigInstitutionalGate] = useState<InstitutionalGateResult | undefined>(undefined);
  const [sigDataQuality, setSigDataQuality] = useState<DataQualityReport | undefined>(undefined);
  const [sigDealingZone, setSigDealingZone] = useState<DealingZoneReport | undefined>(undefined);
  const [sigPublicationEligibility, setSigPublicationEligibility] = useState<PublicationEligibility | undefined>(undefined);
  const [sigEntry, setSigEntry] = useState("");
  const [sigSl, setSigSl] = useState("");
  const [sigTp1, setSigTp1] = useState("");
  const [sigTp2, setSigTp2] = useState("");
  const [sigTp3, setSigTp3] = useState("");
  const [sigLeverage, setSigLeverage] = useState("");
  const [sigBreakevenRule, setSigBreakevenRule] = useState("");
  const [sigCapitalPct, setSigCapitalPct] = useState("");
  const [sigExecutionNote, setSigExecutionNote] = useState(DEFAULT_CRYPTO_EXECUTION_NOTE);
  const [sigDuration, setSigDuration] = useState("1–4 hours");
  const [sigIsLongTerm, setSigIsLongTerm] = useState(false);
  const [sigRr, setSigRr] = useState("1:2.5");
  const [sigInvalidation, setSigInvalidation] = useState("");
  const [sigSummary, setSigSummary] = useState("");
  const [sigContext, setSigContext] = useState("");
  const [sigEdu, setSigEdu] = useState("");
  const [sigEvidence, setSigEvidence] = useState("");
  const [sigChartUrl, setSigChartUrl] = useState("");
  const [uploadingSigChart, setUploadingSigChart] = useState(false);
  const [sigSaving, setSigSaving] = useState(false);
  const [quickSignalDraft, setQuickSignalDraft] = useState<AdminSignalDraft | null>(null);
  const [quickSignalSaving, setQuickSignalSaving] = useState(false);
  const [positionMonitor, setPositionMonitor] = useState<ActivePositionMonitorSummary | null>(null);
  const [checkingPositions, setCheckingPositions] = useState(false);
  const [closingPositionId, setClosingPositionId] = useState<string | null>(null);

  // Academy CMS state
  const [courses, setCourses] = useState<AcademyCourseSummary[]>([]);
  const [classes, setClasses] = useState<UpcomingClassItem[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const [bulkDeletingCourses, setBulkDeletingCourses] = useState(false);
  const [courseModules, setCourseModules] = useState<AcademyModuleItem[]>([]);
  const [courseLessons, setCourseLessons] = useState<AcademyLessonItem[]>([]);
  const [cTitle, setCTitle] = useState("");
  const [cCategory, setCCategory] = useState<AcademyCourseSummary["category"]>("Trading Basics");
  const [cLevel, setCLevel] = useState<AcademyCourseSummary["level"]>("Beginner");
  const [cTier, setCTier] = useState<"free" | "premium">("free");
  const [cDesc, setCDesc] = useState("");
  const [cXp, setCXp] = useState(120);
  const [cCoverUrl, setCCoverUrl] = useState("");
  const [uploadingCourseCover, setUploadingCourseCover] = useState(false);
  const [mTitle, setMTitle] = useState("");
  const [mDesc, setMDesc] = useState("");
  const [lModuleId, setLModuleId] = useState("");
  const [lTitle, setLTitle] = useState("");
  const [lSummary, setLSummary] = useState("");
  const [lVideoUrl, setLVideoUrl] = useState("");
  const [uploadingLessonVideo, setUploadingLessonVideo] = useState(false);
  const [lDuration, setLDuration] = useState(12);
  const [lFreePreview, setLFreePreview] = useState(false);
  const [lMarkdown, setLMarkdown] = useState("");
  const [clsTitle, setClsTitle] = useState("");
  const [clsTopic, setClsTopic] = useState("");
  const [clsScheduledAt, setClsScheduledAt] = useState("");
  const [clsTier, setClsTier] = useState<"free" | "premium">("free");
  const [clsJoinUrl, setClsJoinUrl] = useState("");
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});

  // Moderation & Channels
  const [communitySpaces, setCommunitySpaces] = useState<CommunitySpaceView[]>([]);
  const [reports, setReports] = useState<ContentReportView[]>([]);
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});
  const [spaceName, setSpaceName] = useState("");
  const [spaceCategory, setSpaceCategory] = useState<"General" | "Learning" | "Market Analysis" | "Announcements" | "Success Stories" | "Premium">("General");
  const [spaceDesc, setSpaceDesc] = useState("");
  const [spaceTier, setSpaceTier] = useState<"all" | "premium">("all");
  const [spacePerm, setSpacePerm] = useState<CommunityPostPermission>("all");
  const [spaceAvatarUrl, setSpaceAvatarUrl] = useState("");
  const [uploadingSpaceAvatar, setUploadingSpaceAvatar] = useState(false);

  // Edit existing channel modal/card state
  const [editingSpaceId, setEditingSpaceId] = useState<string | null>(null);
  const [editSpaceName, setEditSpaceName] = useState("");
  const [editSpaceDesc, setEditSpaceDesc] = useState("");
  const [editSpaceNotice, setEditSpaceNotice] = useState("");
  const [editSpaceAvatar, setEditSpaceAvatar] = useState("");
  const [editSpaceTier, setEditSpaceTier] = useState<"all" | "premium">("all");
  const [editSpacePerm, setEditSpacePerm] = useState<CommunityPostPermission>("all");
  const [uploadingEditSpaceAvatar, setUploadingEditSpaceAvatar] = useState(false);
  const [savingSpace, setSavingSpace] = useState(false);

  // Staff Inbox & Team status
  const [inboxThreads, setInboxThreads] = useState<DirectThreadView[]>([]);
  const [activeThreadId, setActiveThreadId] = useState("");
  const [threadMessages, setThreadMessages] = useState<DirectMessageView[]>([]);
  const [replyText, setReplyText] = useState("");
  const [teamTitle, setTeamTitle] = useState(currentUser.teamTitle || "");
  const [teamAvailability, setTeamAvailability] = useState<"Online" | "Away" | "Offline">(
    currentUser.teamAvailability || "Online"
  );
  const [teamBio, setTeamBio] = useState(currentUser.teamBio || "");

  // Content Hub: Announcements, Challenges
  const [announcements, setAnnouncements] = useState<PlatformAnnouncementView[]>([]);
  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [annTag, setAnnTag] = useState<PlatformAnnouncementView["tag"]>("Update");
  const [annCtaLabel, setAnnCtaLabel] = useState("");
  const [annCtaTab, setAnnCtaTab] = useState("");
  const [annPinned, setAnnPinned] = useState(false);

  const [streamVideos, setStreamVideos] = useState<StreamVideoView[]>([]);

  const [challenges, setChallenges] = useState<LearningChallengeView[]>([]);
  const [chTitle, setChTitle] = useState("");
  const [chDesc, setChDesc] = useState("");
  const [chType, setChType] = useState<LearningChallengeView["type"]>("weekly_quiz");
  const [chStatus, setChStatus] = useState<LearningChallengeView["status"]>("active");
  const [chTier, setChTier] = useState<"free" | "premium">("free");
  const [chXp, setChXp] = useState(150);
  const [chBadge, setChBadge] = useState("DPX Achiever");
  const [qPrompt, setQPrompt] = useState("");
  const [qOptA, setQOptA] = useState("");
  const [qOptB, setQOptB] = useState("");
  const [qOptC, setQOptC] = useState("");
  const [qOptD, setQOptD] = useState("");
  const [qCorrectIdx, setQCorrectIdx] = useState(0);
  const [qExpl, setQExpl] = useState("");
  const [draftQuestions, setDraftQuestions] = useState<
    Array<{ id: string; prompt: string; options: string[]; correctIndex: number; explanation?: string }>
  >([]);

  // Universal Media & Content Delete Manager
  const [mediaAssets, setMediaAssets] = useState<AdminMediaAssetView[]>([]);
  const [adminNotes, setAdminNotes] = useState<UserNoteView[]>([]);
  const [adminCommunityMsgs, setAdminCommunityMsgs] = useState<CommunityMessageView[]>([]);
  const [mediaFilter, setMediaFilter] = useState<"uploads" | "stream" | "notes" | "community" | "lessons">("uploads");
  const [mediaSearch, setMediaSearch] = useState("");
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null);

  // Market Intelligence Control Console
  const [miLastSync, setMiLastSync] = useState<string | undefined>(undefined);
  const [miSources, setMiSources] = useState<NewsSourceStatus[]>([]);
  const [miArticlesCount, setMiArticlesCount] = useState(0);
  const [miBreakingCount, setMiBreakingCount] = useState(0);
  const [miCalendarEvents, setMiCalendarEvents] = useState<EconomicCalendarEventView[]>([]);
  const [miAnalyses, setMiAnalyses] = useState<AiEconomicAnalysisView[]>([]);
  const [miProposals, setMiProposals] = useState<ProposedEconomicSignalView[]>([]);
  const [miDeliveries, setMiDeliveries] = useState<AlertDeliveryRecordView[]>([]);
  const [miSyncing, setMiSyncing] = useState(false);
  const [miAnalyzingEventId, setMiAnalyzingEventId] = useState<string | null>(null);
  const [miActualDrafts, setMiActualDrafts] = useState<Record<string, string>>({});
  const [miBusyActionId, setMiBusyActionId] = useState<string | null>(null);
  // New verified calendar event form
  const [newEvTitle, setNewEvTitle] = useState("");
  const [newEvCurrency, setNewEvCurrency] = useState("USD");
  const [newEvImpact, setNewEvImpact] = useState<EconomicEventImpact>("High");
  const [newEvDateUtc, setNewEvDateUtc] = useState("");
  const [newEvPrev, setNewEvPrev] = useState("");
  const [newEvForecast, setNewEvForecast] = useState("");
  const [newEvActual, setNewEvActual] = useState("");
  const [newEvSourceUrl, setNewEvSourceUrl] = useState("");
  // Urgent alert broadcast form
  const [alertTitle, setAlertTitle] = useState("");
  const [alertSymbol, setAlertSymbol] = useState("USD");
  const [alertTriggerKind, setAlertTriggerKind] = useState("breaking_news");
  const [alertTier, setAlertTier] = useState<"premium" | "all">("premium");
  const [alertMessage, setAlertMessage] = useState("");

  // Integration readiness
  const [paystackConfigured, setPaystackConfigured] = useState<boolean | null>(null);
  const [resendConfigured, setResendConfigured] = useState<boolean | null>(null);
  const [googleConfigured, setGoogleConfigured] = useState<boolean | null>(null);

  const loadAllAdminData = async (quiet = false) => {
    if (!quiet) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const results = await Promise.allSettled([
        fetchJsonWithWarmup<AdminOverviewData & { detail?: string }>("/api/admin/overview"),
        fetchJsonWithWarmup<{ analytics: AdminPlatformAnalytics }>("/api/admin/analytics"),
        fetchJsonWithWarmup<{ signals: AdminSignalRecord[] }>("/api/admin/signals"),
        fetchJsonWithWarmup<{ courses: AcademyCourseSummary[]; classes: UpcomingClassItem[] }>(
          "/api/admin/academy/courses"
        ),
        fetchJsonWithWarmup<{ reports: ContentReportView[] }>("/api/admin/reports"),
        fetchJsonWithWarmup<{ threads: DirectThreadView[] }>("/api/dm/threads?scope=staff_inbox"),
        fetchJsonWithWarmup<{ announcements: PlatformAnnouncementView[] }>("/api/announcements"),
        fetchJsonWithWarmup<{ videos: StreamVideoView[] }>("/api/stream/videos?tab=for_you"),
        fetchJsonWithWarmup<{ challenges: LearningChallengeView[] }>("/api/challenges"),
        isExecutive
          ? fetchJsonWithWarmup<{ transactions: PaystackTransactionView[] }>("/api/admin/billing/transactions")
          : Promise.resolve({ ok: true, status: 200, data: { transactions: [] } }),
        fetchJsonWithWarmup<{ paystackConfigured?: boolean }>("/api/billing/subscription"),
        fetchJsonWithWarmup<{ configured?: boolean; hasResendEmail?: boolean }>("/api/auth/google/status"),
        fetchJsonWithWarmup<{ media: AdminMediaAssetView[] }>("/api/admin/media"),
        fetchJsonWithWarmup<{ notes: UserNoteView[] }>("/api/admin/notes"),
        fetchJsonWithWarmup<{ messages: CommunityMessageView[] }>("/api/admin/community/messages"),
        fetchJsonWithWarmup<{ spaces: CommunitySpaceView[] }>("/api/community/spaces"),
        fetchJsonWithWarmup<{
          lastSuccessfulSyncAt?: string;
          sources?: NewsSourceStatus[];
          articlesCount?: number;
          breakingCount?: number;
          calendarEvents?: EconomicCalendarEventView[];
          analyses?: AiEconomicAnalysisView[];
          proposedSignals?: ProposedEconomicSignalView[];
          deliveryRecords?: AlertDeliveryRecordView[];
        }>("/api/admin/market-intelligence/overview"),
        fetchJsonWithWarmup<{ monitor: ActivePositionMonitorSummary }>("/api/admin/position-monitor"),
        fetchJsonWithWarmup<SignalPerformanceReportView>("/api/signals/performance"),
      ]);

      const unwrap = <T,>(idx: number) => {
        const item = results[idx];
        return item && item.status === "fulfilled" ? (item.value as { ok: boolean; status: number; data: T }) : null;
      };

      const ovRes = unwrap<AdminOverviewData & { detail?: string }>(0);
      const anRes = unwrap<{ analytics: AdminPlatformAnalytics }>(1);
      const sigRes = unwrap<{ signals: AdminSignalRecord[] }>(2);
      const acRes = unwrap<{ courses: AcademyCourseSummary[]; classes: UpcomingClassItem[] }>(3);
      const repRes = unwrap<{ reports: ContentReportView[] }>(4);
      const dmRes = unwrap<{ threads: DirectThreadView[] }>(5);
      const annRes = unwrap<{ announcements: PlatformAnnouncementView[] }>(6);
      const stRes = unwrap<{ videos: StreamVideoView[] }>(7);
      const chRes = unwrap<{ challenges: LearningChallengeView[] }>(8);
      const txRes = unwrap<{ transactions: PaystackTransactionView[] }>(9);
      const subRes = unwrap<{ paystackConfigured?: boolean }>(10);
      const gRes = unwrap<{ configured?: boolean; hasResendEmail?: boolean }>(11);
      const medRes = unwrap<{ media: AdminMediaAssetView[] }>(12);
      const admNotesRes = unwrap<{ notes: UserNoteView[] }>(13);
      const admCommRes = unwrap<{ messages: CommunityMessageView[] }>(14);
      const spRes = unwrap<{ spaces: CommunitySpaceView[] }>(15);
      const miRes = unwrap<{
        lastSuccessfulSyncAt?: string;
        sources?: NewsSourceStatus[];
        articlesCount?: number;
        breakingCount?: number;
        calendarEvents?: EconomicCalendarEventView[];
        analyses?: AiEconomicAnalysisView[];
        proposedSignals?: ProposedEconomicSignalView[];
        deliveryRecords?: AlertDeliveryRecordView[];
      }>(16);

      if (ovRes?.ok && Array.isArray(ovRes.data?.users)) {
        setOverview(ovRes.data);
        const validIds = new Set(ovRes.data.users.map((u) => u.id));
        setSelectedUserIds((prev) => prev.filter((id) => validIds.has(id)));
      } else {
        setError(ovRes?.data?.detail || "Could not load registered users list. Click Retry Fetch Users.");
      }

      if (anRes?.ok && anRes.data?.analytics) setAnalytics(anRes.data.analytics);
      if (sigRes?.ok && sigRes.data?.signals) setSignals(sigRes.data.signals);
      if (acRes?.ok && acRes.data) {
        const list = acRes.data.courses || [];
        setCourses(list);
        setClasses(acRes.data.classes || []);
        setSelectedCourseIds((prev) => prev.filter((id) => list.some((c) => c.id === id)));
        if (list.length > 0) {
          setSelectedCourseId((prev) => (prev && list.some((c) => c.id === prev) ? prev : list[0].id));
        } else {
          setSelectedCourseId("");
        }
      }
      if (repRes?.ok && repRes.data?.reports) setReports(repRes.data.reports);
      if (dmRes?.ok && dmRes.data?.threads) {
        const th = dmRes.data.threads;
        setInboxThreads(th);
        if (th.length > 0 && !activeThreadId) setActiveThreadId(th[0].id);
      }
      if (annRes?.ok && annRes.data?.announcements) setAnnouncements(annRes.data.announcements);
      if (stRes?.ok && stRes.data?.videos) setStreamVideos(stRes.data.videos);
      if (chRes?.ok && chRes.data?.challenges) setChallenges(chRes.data.challenges);
      if (txRes?.ok && txRes.data?.transactions) setTransactions(txRes.data.transactions);
      if (subRes?.ok) setPaystackConfigured(Boolean(subRes.data?.paystackConfigured));
      if (gRes?.ok) {
        setGoogleConfigured(Boolean(gRes.data?.configured));
        setResendConfigured(Boolean(gRes.data?.hasResendEmail));
      }
      if (medRes?.ok && Array.isArray(medRes.data?.media)) setMediaAssets(medRes.data.media);
      if (admNotesRes?.ok && Array.isArray(admNotesRes.data?.notes)) {
        setAdminNotes(admNotesRes.data.notes);
      }
      if (admCommRes?.ok && Array.isArray(admCommRes.data?.messages)) {
        setAdminCommunityMsgs(admCommRes.data.messages);
      }
      if (spRes?.ok && Array.isArray(spRes.data?.spaces)) {
        setCommunitySpaces(spRes.data.spaces);
      }
      if (miRes?.ok && miRes.data) {
        setMiLastSync(miRes.data.lastSuccessfulSyncAt);
        setMiSources(miRes.data.sources || []);
        setMiArticlesCount(Number(miRes.data.articlesCount) || 0);
        setMiBreakingCount(Number(miRes.data.breakingCount) || 0);
        setMiCalendarEvents(miRes.data.calendarEvents || []);
        setMiAnalyses(miRes.data.analyses || []);
        setMiProposals(miRes.data.proposedSignals || []);
        setMiDeliveries(miRes.data.deliveryRecords || []);
      }
      const perfRes = unwrap<SignalPerformanceReportView>(18);
      if (perfRes?.ok && perfRes.data?.overall) setSignalPerformance(perfRes.data.overall);
      const posRes = unwrap<{ monitor: ActivePositionMonitorSummary }>(17);
      if (posRes?.ok && posRes.data?.monitor) {
        setPositionMonitor(posRes.data.monitor);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadAllAdminData(false);
  }, []);

  useEffect(() => {
    if (navContext?.subtab === "sniper_scanner" && isExecutive) {
      setModuleTab("sniper_scanner");
      return;
    }
    if (navContext?.subtab === "signals" || navContext?.signalId || navContext?.journalEntryId) {
      setModuleTab("signals");
    }
  }, [navContext?.subtab, navContext?.signalId, navContext?.journalEntryId, isExecutive]);

  useEffect(() => {
    if (!selectedCourseId) {
      setCourseModules([]);
      setCourseLessons([]);
      return;
    }
    apiRequest<{ modules: AcademyModuleItem[]; lessons: AcademyLessonItem[] }>(
      `/api/academy/courses/${encodeURIComponent(selectedCourseId)}`
    )
      .then((res) => {
        setCourseModules(res.modules || []);
        setCourseLessons(res.lessons || []);
        if (res.modules?.length && !res.modules.some((m) => m.id === lModuleId)) {
          setLModuleId(res.modules[0].id);
        }
      })
      .catch(() => {
        setCourseModules([]);
        setCourseLessons([]);
      });
  }, [selectedCourseId]);

  useEffect(() => {
    if (!activeThreadId) {
      setThreadMessages([]);
      return;
    }
    apiRequest<{ messages: DirectMessageView[] }>(
      `/api/dm/threads/${encodeURIComponent(activeThreadId)}/messages`
    )
      .then((res) => setThreadMessages(res.messages || []))
      .catch(() => setThreadMessages([]));
  }, [activeThreadId]);

  useEffect(() => {
    const onRealtime = (evt: Event) => {
      const detail = (evt as CustomEvent).detail as {
        type?: string;
        thread?: DirectThreadView;
        message?: DirectMessageView;
      };
      if (detail?.type === "dm:message" && detail.message) {
        if (detail.message.threadId === activeThreadId) {
          setThreadMessages((prev) =>
            prev.some((m) => m.id === detail.message!.id) ? prev : [...prev, detail.message!]
          );
        }
        apiRequest<{ threads: DirectThreadView[] }>("/api/dm/threads?scope=staff_inbox")
          .then((r) => setInboxThreads(r.threads || []))
          .catch(() => {});
      }
    };
    window.addEventListener("dpx:platform-event", onRealtime);
    return () => window.removeEventListener("dpx:platform-event", onRealtime);
  }, [activeThreadId]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setError(null);
  };

  // --- Signal CMS Handlers ---
  const resetSignalForm = () => {
    setEditingSignalId(null);
    setSigSymbol("BTCUSDT");
    setSigCategory("Crypto");
    setSigDirection("BUY");
    setSigTimeframe("1h");
    setSigTier("premium");
    setSigConfidence(82);
    setSigPublicationTrack("approved_signal");
    setSigAnalysisStatus(undefined);
    setSigSetupQuality(undefined);
    setSigInstitutionalGate(undefined);
    setSigDataQuality(undefined);
    setSigDealingZone(undefined);
    setSigPublicationEligibility(undefined);
    setSigEntry("");
    setSigSl("");
    setSigTp1("");
    setSigTp2("");
    setSigTp3("");
    setSigLeverage("");
    setSigBreakevenRule("");
    setSigCapitalPct("");
    setSigExecutionNote(DEFAULT_CRYPTO_EXECUTION_NOTE);
    setSigDuration("1–4 hours");
    setSigIsLongTerm(false);
    setSigRr("1:2.5");
    setSigInvalidation("");
    setSigSummary("");
    setSigContext("");
    setSigEdu("");
    setSigEvidence("");
    setSigChartUrl("");
  };

  const handleSaveSignal = async (
    status: "draft" | "approved" | "published",
    trackOverride?: PublicationTrack
  ) => {
    setSigSaving(true);
    setError(null);
    try {
      const evidence = sigEvidence
        .split(/\n|,/)
        .map((s) => s.trim())
        .filter(Boolean);
      const isCryptoForm = isCryptoSignalCategory(sigCategory, sigSymbol);
      const entryDisplay = formatEntryPointLabel(sigEntry, isCryptoForm);
      const effectiveTrack: PublicationTrack =
        trackOverride ??
        (status === "draft" ? "private_review" : sigPublicationTrack);
      const body = {
        symbol: sigSymbol,
        category: sigCategory,
        direction: sigDirection,
        timeframe: sigTimeframe,
        tier: sigTier,
        status,
        publicationTrack: effectiveTrack,
        analysisStatus: sigAnalysisStatus,
        confidenceScore: sigConfidence,
        directionalConfidence: sigConfidence,
        setupQuality: sigSetupQuality,
        institutionalGate: sigInstitutionalGate,
        dataQuality: sigDataQuality,
        dealingZone: sigDealingZone,
        publicationEligibility: sigPublicationEligibility,
        entryZone: entryDisplay,
        stopLoss: sigSl,
        takeProfit1: sigTp1,
        takeProfit2: sigTp2,
        takeProfit3: sigTp3 || undefined,
        leverage: isCryptoForm ? sigLeverage.trim() || undefined : undefined,
        breakevenRule: !isCryptoForm
          ? sigBreakevenRule.trim() || buildDefaultBreakevenRule(entryDisplay, sigTp1)
          : undefined,
        capitalAllocationPct: sigCapitalPct.trim() || undefined,
        executionNote: sigExecutionNote.trim() || DEFAULT_SIGNAL_EXECUTION_NOTE,
        estimatedDuration: sigDuration || undefined,
        isLongTermSetup: sigIsLongTerm,
        riskRewardRatio: sigRr,
        invalidationLevel: sigInvalidation || sigSl,
        previewSummary: sigSummary,
        marketContext: sigContext,
        educationalExplanation: sigEdu,
        ictSmcEvidence: evidence,
        chartImageUrl: sigChartUrl || undefined,
      };
      if (editingSignalId) {
        await apiRequest(`/api/admin/signals/${encodeURIComponent(editingSignalId)}`, "PATCH", body);
        flashNotice(`Updated ${sigSymbol.toUpperCase()} (${status} · ${effectiveTrack.replace("_", " ")}).`);
      } else {
        await apiRequest("/api/admin/signals", "POST", body);
        flashNotice(`Created ${sigSymbol.toUpperCase()} (${status} · ${effectiveTrack.replace("_", " ")}).`);
      }
      resetSignalForm();
      await loadAllAdminData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSigSaving(false);
    }
  };

  const handleSignalQuickPatch = async (
    signalId: string,
    patch: Partial<Pick<AdminSignalRecord, "status" | "outcomeStatus">>
  ) => {
    try {
      const res = await apiRequest<{ signal: AdminSignalRecord; memoryCreated?: unknown }>(
        `/api/admin/signals/${encodeURIComponent(signalId)}`,
        "PATCH",
        patch
      );
      await loadAllAdminData(true);
      if (res.memoryCreated) {
        await onRefreshMemories();
        flashNotice("Signal closed · AI extracted a new trade lesson into memory.");
      } else {
        flashNotice("Signal status updated.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSignalTransition = async (
    signalId: string,
    nextState: PublicationWorkflowState,
    reason?: string
  ) => {
    setError(null);
    try {
      await apiRequest<{ signal: AdminSignalRecord }>(
        `/api/admin/signals/${encodeURIComponent(signalId)}/transition`,
        "POST",
        { nextState, reason }
      );
      await loadAllAdminData(true);
      flashNotice(`Signal transitioned to ${nextState}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCheckLivePositions = async () => {
    setCheckingPositions(true);
    setError(null);
    try {
      const res = await apiRequest<{ monitor: ActivePositionMonitorSummary }>(
        "/api/admin/position-monitor/check",
        "POST"
      );
      setPositionMonitor(res.monitor);
      if (res.monitor.alertsCreated > 0) {
        flashNotice(
          `Checked live positions: ${res.monitor.alertsCreated} close-position alert(s) triggered for review.`
        );
      } else {
        flashNotice(
          `Checked ${res.monitor.activeCount} active position(s) against live market data.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingPositions(false);
    }
  };

  const handleClosePositionFromGuard = async (item: ActivePositionAssessment) => {
    setClosingPositionId(item.id);
    setError(null);
    try {
      if (item.sourceKind === "signal") {
        await apiRequest(`/api/admin/signals/${encodeURIComponent(item.id)}/close-and-learn`, "POST", {
          outcomeStatus: "INVALIDATED",
          closeReason: item.closeInstruction,
          livePrice: item.livePrice,
        });
      } else {
        await apiRequest(`/api/journal/${encodeURIComponent(item.id)}`, "PATCH", {
          outcome: "LOST",
          notes: item.closeInstruction,
          closeReason: item.closeInstruction,
          livePrice: item.livePrice,
        });
      }
      await Promise.all([loadAllAdminData(true), onRefreshMemories(), onJournalChanged()]);
      await handleCheckLivePositions();
      flashNotice(`Closed ${item.symbol} and stored an AI mistake lesson to prevent repeating this setup.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setClosingPositionId(null);
    }
  };

  const handleDeleteSignal = async (signalId: string) => {
    try {
      await apiRequest(`/api/admin/signals/${encodeURIComponent(signalId)}`, "DELETE");
      await loadAllAdminData(true);
      flashNotice("Signal removed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const applyDraftToSignalsCms = (draft: AdminSignalDraft) => {
    setEditingSignalId(null);
    setSigSymbol(draft.symbol);
    setSigCategory(draft.category);
    setSigDirection(draft.direction);
    setSigTimeframe(draft.timeframe);
    setSigTier(draft.tier);
    setSigConfidence(draft.directionalConfidence ?? draft.confidenceScore);
    const blockedApproved =
      draft.publicationEligibility?.canPublishApprovedSignal === false ||
      (draft.finalStatus !== undefined && draft.finalStatus !== "QUALIFIED");
    setSigPublicationTrack(blockedApproved ? "educational_breakdown" : "approved_signal");
    setSigAnalysisStatus(draft.finalStatus);
    setSigSetupQuality(draft.setupQuality);
    setSigInstitutionalGate(draft.institutionalGate);
    setSigDataQuality(draft.dataQuality);
    setSigDealingZone(draft.dealingZone);
    setSigPublicationEligibility(draft.publicationEligibility);
    setSigEntry(draft.entryZone);
    setSigSl(draft.stopLoss);
    setSigTp1(draft.takeProfit1);
    setSigTp2(draft.takeProfit2);
    setSigTp3(draft.takeProfit3 || "");
    const draftIsCrypto = isCryptoSignalCategory(draft.category, draft.symbol);
    setSigLeverage(draftIsCrypto ? draft.leverage || "" : "");
    setSigBreakevenRule(
      !draftIsCrypto
        ? draft.breakevenRule || buildDefaultBreakevenRule(draft.entryZone, draft.takeProfit1)
        : ""
    );
    setSigCapitalPct(draft.capitalAllocationPct || "");
    setSigExecutionNote(draft.executionNote || DEFAULT_SIGNAL_EXECUTION_NOTE);
    setSigDuration(draft.estimatedDuration || "1–4 hours");
    setSigIsLongTerm(Boolean(draft.isLongTermSetup));
    setSigRr(draft.riskRewardRatio || "");
    setSigInvalidation(draft.invalidationLevel);
    setSigSummary(draft.previewSummary);
    setSigContext(draft.marketContext);
    setSigEdu(draft.educationalExplanation);
    setSigEvidence(draft.ictSmcEvidence.join("\n"));
    setSigChartUrl(draft.chartImageUrl || "");
    setQuickSignalDraft(null);
    setModuleTab("signals");
    flashNotice(`Imported ${draft.symbol} setup from ${draft.sourceLabel} into Signals CMS.`);
  };

  const promoteVaultSignalToCms = (sig: VaultSignalRecord) => {
    const direction: "BUY" | "SELL" = sig.action === "SELL" ? "SELL" : "BUY";
    const category: AdminSignalRecord["category"] = /BTC|ETH|SOL|USDT|USDC/i.test(sig.symbol)
      ? "Crypto"
      : /XAU|XAG|OIL|WTI|BRENT|NGAS/i.test(sig.symbol)
        ? "Commodities"
        : /NAS|US30|SPX|DAX|UK100|JP225|NDX|DJI/i.test(sig.symbol)
          ? "Indices"
          : "Forex";
    const fmtNum = (n: number | null) => (n !== null && Number.isFinite(n) ? String(n) : "");
    applyDraftToSignalsCms({
      sourceLabel: "Signal Vault (3-Level Checked)",
      symbol: sig.symbol,
      category,
      direction,
      timeframe: sig.timeframe,
      tier: "premium",
      confidenceScore: sig.threeLevel.combinedScore,
      directionalConfidence: sig.directionalConfidence,
      setupQuality: sig.setupQuality,
      finalStatus: sig.threeLevel.readyToPlace ? "QUALIFIED" : "AWAITING_CONFIRMATION",
      wasWaitOrNoTrade: !sig.threeLevel.readyToPlace,
      entryZone: sig.entryZoneText,
      stopLoss: fmtNum(sig.stopLoss),
      takeProfit1: fmtNum(sig.takeProfit1),
      takeProfit2: fmtNum(sig.takeProfit2),
      takeProfit3: fmtNum(sig.takeProfit3),
      riskRewardRatio: sig.riskRewardRatio !== null ? `${sig.riskRewardRatio.toFixed(2)}` : "",
      invalidationLevel: fmtNum(sig.invalidationLevel ?? sig.stopLoss),
      previewSummary: `${sig.symbol} ${direction} · ${sig.threeLevel.agreementLabel} · ${sig.liveCheckIn.verdictLabel}`,
      marketContext: `${sig.tradingSession} · ${sig.provider} · Live price ${fmtNum(sig.liveCheckIn.livePrice)}`,
      educationalExplanation: sig.humanTraderRead.fullNote,
      ictSmcEvidence: [
        ...sig.threeLevel.levels.map((l) => `${l.label}: ${l.status} (${l.bias}, ${l.score})`),
        sig.liveCheckIn.headline,
      ],
      chartImageUrl: sig.chartSvgDataUrl || "",
    });
  };

  useEffect(() => {
    if (!radarComposerDraft?.draft) return;
    applyDraftToSignalsCms(radarComposerDraft.draft);
  }, [radarComposerDraft?.key]);

  const openQuickSignalModal = (draft: AdminSignalDraft) => {
    setQuickSignalDraft(draft);
  };

  const handleQuickPublishSignal = async (
    status: "draft" | "published",
    tierOverride?: "free" | "premium",
    trackOverride?: PublicationTrack
  ) => {
    if (!quickSignalDraft) return;
    setQuickSignalSaving(true);
    setError(null);
    try {
      const targetTier = tierOverride ?? quickSignalDraft.tier;
      const isCryptoDraft = isCryptoSignalCategory(
        quickSignalDraft.category,
        quickSignalDraft.symbol
      );
      const entryDisplay = formatEntryPointLabel(quickSignalDraft.entryZone, isCryptoDraft);
      const effectiveTrack: PublicationTrack =
        trackOverride ??
        (status === "draft" ? "private_review" : "approved_signal");
      await apiRequest("/api/admin/signals", "POST", {
        symbol: quickSignalDraft.symbol.toUpperCase(),
        category: quickSignalDraft.category,
        direction: quickSignalDraft.direction,
        timeframe: quickSignalDraft.timeframe,
        tier: targetTier,
        status,
        publicationTrack: effectiveTrack,
        analysisStatus: quickSignalDraft.finalStatus,
        confidenceScore: quickSignalDraft.directionalConfidence ?? quickSignalDraft.confidenceScore,
        directionalConfidence:
          quickSignalDraft.directionalConfidence ?? quickSignalDraft.confidenceScore,
        setupQuality: quickSignalDraft.setupQuality,
        institutionalGate: quickSignalDraft.institutionalGate,
        dataQuality: quickSignalDraft.dataQuality,
        dealingZone: quickSignalDraft.dealingZone,
        publicationEligibility: quickSignalDraft.publicationEligibility,
        wasWaitOrNoTrade: quickSignalDraft.wasWaitOrNoTrade,
        entryZone: entryDisplay,
        stopLoss: quickSignalDraft.stopLoss,
        takeProfit1: quickSignalDraft.takeProfit1,
        takeProfit2: quickSignalDraft.takeProfit2,
        takeProfit3: quickSignalDraft.takeProfit3 || undefined,
        leverage: isCryptoDraft ? quickSignalDraft.leverage?.trim() || undefined : undefined,
        breakevenRule: !isCryptoDraft
          ? quickSignalDraft.breakevenRule?.trim() ||
            buildDefaultBreakevenRule(entryDisplay, quickSignalDraft.takeProfit1)
          : undefined,
        capitalAllocationPct: quickSignalDraft.capitalAllocationPct?.trim() || undefined,
        executionNote: quickSignalDraft.executionNote?.trim() || DEFAULT_SIGNAL_EXECUTION_NOTE,
        estimatedDuration: quickSignalDraft.estimatedDuration || undefined,
        isLongTermSetup: Boolean(quickSignalDraft.isLongTermSetup),
        riskRewardRatio: quickSignalDraft.riskRewardRatio,
        invalidationLevel: quickSignalDraft.invalidationLevel || quickSignalDraft.stopLoss,
        previewSummary: quickSignalDraft.previewSummary,
        marketContext: quickSignalDraft.marketContext,
        educationalExplanation: quickSignalDraft.educationalExplanation,
        ictSmcEvidence: quickSignalDraft.ictSmcEvidence,
        chartImageUrl: quickSignalDraft.chartImageUrl || undefined,
      });
      const sym = quickSignalDraft.symbol.toUpperCase();
      setQuickSignalDraft(null);
      await loadAllAdminData(true);
      flashNotice(
        status === "published"
          ? effectiveTrack === "educational_breakdown"
            ? `Published ${sym} educational breakdown case study.`
            : `Published ${sym} (${targetTier.toUpperCase()}) directly to Signals Centre.`
          : `Saved ${sym} to Private Review drafts.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setQuickSignalSaving(false);
    }
  };

  const handlePrefillFromLastAiBrief = () => {
    const latestTurn = [...(activeSession?.turns || [])]
      .reverse()
      .find((t) => t.role === "assistant" && (t.brief || t.screenshotReport));
    if (latestTurn?.brief) {
      openQuickSignalModal(buildSignalDraftFromBrief(latestTurn.brief, latestTurn.quant));
      return;
    }
    if (latestTurn?.screenshotReport) {
      openQuickSignalModal(buildSignalDraftFromScreenshot(latestTurn.screenshotReport));
      return;
    }
    setError("Run an analysis in Private AI Studio first to extract its setup.");
  };

  // --- Academy CMS Handlers ---
  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ course: AcademyCourseSummary }>("/api/admin/academy/courses", "POST", {
        title: cTitle,
        category: cCategory,
        level: cLevel,
        accessTier: cTier,
        description: cDesc,
        xpReward: cXp,
        coverImageUrl: cCoverUrl || undefined,
        published: true,
      });
      setCTitle("");
      setCDesc("");
      setCCoverUrl("");
      setSelectedCourseId(res.course.id);
      await loadAllAdminData(true);
      flashNotice(`Published course "${res.course.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    try {
      await apiRequest(`/api/admin/academy/courses/${encodeURIComponent(courseId)}`, "DELETE");
      setSelectedCourseIds((prev) => prev.filter((id) => id !== courseId));
      await loadAllAdminData(true);
      flashNotice("Course deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const toggleSelectCourseId = (courseId: string) => {
    setSelectedCourseIds((prev) =>
      prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId]
    );
  };

  const handleBulkDeleteCourses = async () => {
    if (selectedCourseIds.length === 0) return;
    setBulkDeletingCourses(true);
    try {
      const res = await apiRequest<{ deletedCount: number }>(
        "/api/admin/academy/courses/bulk-delete",
        "POST",
        { courseIds: selectedCourseIds }
      );
      setSelectedCourseIds([]);
      await loadAllAdminData(true);
      flashNotice(`Deleted ${res.deletedCount} selected course(s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBulkDeletingCourses(false);
    }
  };

  const handleCreateModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId) return;
    try {
      const res = await apiRequest<{ module: AcademyModuleItem }>("/api/admin/academy/modules", "POST", {
        courseId: selectedCourseId,
        title: mTitle,
        description: mDesc,
      });
      setMTitle("");
      setMDesc("");
      setLModuleId(res.module.id);
      const detail = await apiRequest<{ modules: AcademyModuleItem[]; lessons: AcademyLessonItem[] }>(
        `/api/academy/courses/${encodeURIComponent(selectedCourseId)}`
      );
      setCourseModules(detail.modules || []);
      setCourseLessons(detail.lessons || []);
      await loadAllAdminData(true);
      flashNotice(`Added module "${res.module.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreateLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId || !lModuleId) {
      setError("Select a course and module first.");
      return;
    }
    try {
      await apiRequest("/api/admin/academy/lessons", "POST", {
        courseId: selectedCourseId,
        moduleId: lModuleId,
        title: lTitle,
        summary: lSummary,
        videoUrl: lVideoUrl || undefined,
        durationMinutes: lDuration,
        isFreePreview: lFreePreview,
        contentMarkdown: lMarkdown || lSummary || "Lesson notes.",
      });
      setLTitle("");
      setLSummary("");
      setLVideoUrl("");
      setLMarkdown("");
      const detail = await apiRequest<{ modules: AcademyModuleItem[]; lessons: AcademyLessonItem[] }>(
        `/api/academy/courses/${encodeURIComponent(selectedCourseId)}`
      );
      setCourseModules(detail.modules || []);
      setCourseLessons(detail.lessons || []);
      await loadAllAdminData(true);
      flashNotice("Lesson published.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAnswerLessonQuestion = async (questionId: string) => {
    const answer = (answerDrafts[questionId] || "").trim();
    if (!answer) return;
    try {
      await apiRequest(`/api/admin/academy/questions/${encodeURIComponent(questionId)}/answer`, "POST", {
        answer,
      });
      const detail = await apiRequest<{ modules: AcademyModuleItem[]; lessons: AcademyLessonItem[] }>(
        `/api/academy/courses/${encodeURIComponent(selectedCourseId)}`
      );
      setCourseModules(detail.modules || []);
      setCourseLessons(detail.lessons || []);
      flashNotice("Published official lesson answer.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/api/admin/academy/classes", "POST", {
        title: clsTitle,
        topic: clsTopic || clsTitle,
        scheduledAt: clsScheduledAt ? new Date(clsScheduledAt).toISOString() : undefined,
        accessTier: clsTier,
        joinUrl: clsJoinUrl || undefined,
      });
      setClsTitle("");
      setClsTopic("");
      setClsJoinUrl("");
      await loadAllAdminData(true);
      flashNotice("Live class scheduled.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  // --- Moderation & Community Channels ---
  const handleCreateSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/api/community/spaces", "POST", {
        name: spaceName,
        category: spaceCategory,
        description: spaceDesc,
        avatarUrl: spaceAvatarUrl || undefined,
        accessTier: spaceTier,
        postPermission: spacePerm,
      });
      setSpaceName("");
      setSpaceDesc("");
      setSpaceAvatarUrl("");
      await loadAllAdminData(true);
      flashNotice("Community channel created.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const openEditSpace = (spc: CommunitySpaceView) => {
    setEditingSpaceId(spc.id);
    setEditSpaceName(spc.name);
    setEditSpaceDesc(spc.description || "");
    setEditSpaceNotice(spc.pinnedNotice || "");
    setEditSpaceAvatar(spc.avatarUrl || "");
    setEditSpaceTier(spc.accessTier === "premium" ? "premium" : "all");
    setEditSpacePerm(spc.postPermission);
  };

  const handleSaveEditSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSpaceId) return;
    setSavingSpace(true);
    try {
      const res = await apiRequest<{ space: CommunitySpaceView }>(
        `/api/admin/community/spaces/${encodeURIComponent(editingSpaceId)}`,
        "PATCH",
        {
          name: editSpaceName.trim(),
          description: editSpaceDesc.trim(),
          pinnedNotice: editSpaceNotice.trim() || null,
          avatarUrl: editSpaceAvatar.trim() || null,
          accessTier: editSpaceTier,
          postPermission: editSpacePerm,
        }
      );
      setCommunitySpaces((prev) => prev.map((s) => (s.id === editingSpaceId ? res.space : s)));
      setEditingSpaceId(null);
      flashNotice(`Updated channel #${res.space.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingSpace(false);
    }
  };

  const handleResolveReport = async (reportId: string, status: "resolved" | "dismissed") => {
    try {
      await apiRequest(`/api/admin/reports/${encodeURIComponent(reportId)}`, "PATCH", {
        status,
        resolutionNote: reportNotes[reportId] || undefined,
      });
      await loadAllAdminData(true);
      flashNotice(`Report marked ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  // --- Support Inbox & Staff Team Profile ---
  const handleUpdateStaffAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ user: UserProfile }>("/api/profile", "PATCH", {
        teamTitle,
        teamAvailability,
        teamBio,
      });
      onCurrentUserRoleSync?.(res.user);
      flashNotice("Updated your DPX Team card & availability.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSendInboxReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThreadId || !replyText.trim()) return;
    try {
      const res = await apiRequest<{ message: DirectMessageView }>(
        `/api/dm/threads/${encodeURIComponent(activeThreadId)}/messages`,
        "POST",
        { text: replyText.trim() }
      );
      setThreadMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setReplyText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  // --- User Roles, Verification & Premium Grants ---
  const handleSetRole = async (target: AdminUserSummary, nextRole: UserRole) => {
    setBusyUserId(target.id);
    try {
      const res = await apiRequest<{ user?: UserProfile; overview?: AdminOverviewData }>(
        `/api/admin/users/${encodeURIComponent(target.id)}/role`,
        "PATCH",
        { role: nextRole }
      );
      if (res.overview) setOverview(res.overview);
      if (res.user && res.user.id === currentUser.id) onCurrentUserRoleSync?.(res.user);
      flashNotice(`Updated ${target.displayName} to ${formatRoleLabel(nextRole)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleAdminVerifyEmail = async (target: AdminUserSummary) => {
    setBusyUserId(target.id);
    try {
      await apiRequest(`/api/admin/users/${encodeURIComponent(target.id)}/verify-email`, "POST");
      await loadAllAdminData(true);
      flashNotice(`Manually verified email for ${target.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleMembershipAction = async (
    target: AdminUserSummary,
    action: "grant" | "revoke",
    months = 1
  ) => {
    setBusyUserId(target.id);
    try {
      await apiRequest(`/api/admin/users/${encodeURIComponent(target.id)}/membership`, "POST", {
        action,
        months,
      });
      await loadAllAdminData(true);
      flashNotice(
        action === "grant"
          ? `Granted ${months} month(s) of DPX Premium to ${target.displayName}.`
          : `Revoked Premium access for ${target.displayName}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleAdjustUserXp = async (target: AdminUserSummary, delta: number) => {
    setBusyUserId(target.id);
    try {
      await apiRequest(`/api/admin/users/${encodeURIComponent(target.id)}/xp`, "POST", { delta });
      await loadAllAdminData(true);
      flashNotice(`${delta >= 0 ? `+${delta}` : delta} XP applied to ${target.displayName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleSubmitBan = async (target: AdminUserSummary, ban: boolean, reasonText?: string) => {
    setBusyUserId(target.id);
    try {
      await apiRequest(`/api/admin/users/${encodeURIComponent(target.id)}/ban`, "POST", {
        action: ban ? "ban" : "unban",
        banned: ban,
        reason: reasonText?.trim() || undefined,
      });
      setBanTarget(null);
      setBanReason("");
      await loadAllAdminData(true);
      flashNotice(
        ban
          ? `${target.displayName} has been banned and all active sessions revoked.`
          : `Unbanned ${target.displayName}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleSubmitMute = async (
    target: AdminUserSummary,
    mute: boolean,
    durationHrs?: number | null,
    reasonText?: string
  ) => {
    setBusyUserId(target.id);
    try {
      await apiRequest(`/api/admin/users/${encodeURIComponent(target.id)}/mute`, "POST", {
        action: mute ? "mute" : "unmute",
        muted: mute,
        durationHours: durationHrs === undefined ? 24 : durationHrs,
        reason: reasonText?.trim() || undefined,
      });
      setMuteTarget(null);
      setMuteReason("");
      await loadAllAdminData(true);
      flashNotice(
        mute
          ? `Muted ${target.displayName}${durationHrs ? ` for ${durationHrs}h` : " permanently"}.`
          : `Unmuted ${target.displayName}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmDeleteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteUserTarget) return;
    const targetId = deleteUserTarget.id;
    const removedName = deleteUserTarget.displayName;
    setBusyUserId(targetId);
    try {
      const res = await apiRequest<{
        deleted?: { deletedUserId?: string; overview?: AdminOverviewData };
        deletedUserId?: string;
        overview?: AdminOverviewData;
      }>(`/api/admin/users/${encodeURIComponent(targetId)}`, "DELETE");

      const nextOverview = res.overview ?? res.deleted?.overview;
      if (nextOverview && Array.isArray(nextOverview.users)) {
        setOverview(nextOverview);
      } else {
        setOverview((prev) =>
          prev
            ? {
                ...prev,
                users: prev.users.filter((u) => u.id !== targetId),
              }
            : prev
        );
      }
      setSelectedUserIds((prev) => prev.filter((id) => id !== targetId));
      setDeleteUserTarget(null);
      setDeleteConfirmText("");
      await loadAllAdminData(true);
      flashNotice(`Permanently deleted ${removedName} and purged associated content.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const toggleSelectUserId = (userId: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const openBulkDeleteModal = () => {
    if (!overview?.users || selectedUserIds.length === 0) return;
    const selectedSet = new Set(selectedUserIds);
    const targets = overview.users.filter(
      (u) =>
        selectedSet.has(u.id) &&
        u.id !== currentUser.id &&
        (u.role !== "super_admin" || isSuperAdmin)
    );
    if (targets.length === 0) return;
    setBulkDeleteTargets(targets);
    setDeleteConfirmText("");
  };

  const handleConfirmBulkDeleteUsers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkDeleteTargets || bulkDeleteTargets.length === 0) return;
    setBulkDeletingUsers(true);
    try {
      const targetIds = bulkDeleteTargets.map((u) => u.id);
      const res = await apiRequest<{
        deletedUserIds: string[];
        failed?: Array<{ userId: string; reason: string }>;
        overview?: AdminOverviewData;
      }>("/api/admin/users/bulk-delete", "POST", { userIds: targetIds });

      const deletedSet = new Set(res.deletedUserIds || []);
      if (res.overview && Array.isArray(res.overview.users)) {
        setOverview(res.overview);
      } else if (deletedSet.size > 0) {
        setOverview((prev) =>
          prev
            ? {
                ...prev,
                users: prev.users.filter((u) => !deletedSet.has(u.id)),
              }
            : prev
        );
      }
      setSelectedUserIds((prev) => prev.filter((id) => !deletedSet.has(id)));
      setBulkDeleteTargets(null);
      setDeleteConfirmText("");
      await loadAllAdminData(true);

      const skippedCount = res.failed?.length ?? 0;
      flashNotice(
        skippedCount > 0
          ? `Permanently deleted ${deletedSet.size} user(s). ${skippedCount} protected account(s) were skipped.`
          : `Permanently deleted ${deletedSet.size} selected user account(s).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBulkDeletingUsers(false);
    }
  };

  // --- Content Hub Handlers ---
  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/api/admin/announcements", "POST", {
        title: annTitle,
        body: annBody,
        tag: annTag,
        ctaLabel: annCtaLabel || undefined,
        ctaTab: annCtaTab || undefined,
        pinned: annPinned,
      });
      setAnnTitle("");
      setAnnBody("");
      setAnnCtaLabel("");
      setAnnCtaTab("");
      await loadAllAdminData(true);
      flashNotice("Announcement published across student Home dashboards.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddQuizQuestion = () => {
    const opts = [qOptA, qOptB, qOptC, qOptD].map((s) => s.trim()).filter(Boolean);
    if (!qPrompt.trim() || opts.length < 2) {
      setError("Question prompt and at least 2 options are required.");
      return;
    }
    setDraftQuestions((prev) => [
      ...prev,
      {
        id: `q_${Date.now()}_${prev.length}`,
        prompt: qPrompt.trim(),
        options: opts,
        correctIndex: Math.min(qCorrectIdx, opts.length - 1),
        explanation: qExpl.trim() || undefined,
      },
    ]);
    setQPrompt("");
    setQOptA("");
    setQOptB("");
    setQOptC("");
    setQOptD("");
    setQExpl("");
  };

  const handlePublishChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/api/admin/challenges", "POST", {
        title: chTitle,
        description: chDesc,
        type: chType,
        status: chStatus,
        accessTier: chTier,
        xpReward: chXp,
        badgeTitle: chBadge,
        questions: draftQuestions,
      });
      setChTitle("");
      setChDesc("");
      setDraftQuestions([]);
      await loadAllAdminData(true);
      flashNotice("Challenge published.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  // --- Universal Media & Content Delete Handlers ---
  const handleDeleteMediaAsset = async (assetId: string) => {
    setDeletingItemId(assetId);
    try {
      await apiRequest(`/api/admin/media/${encodeURIComponent(assetId)}`, "DELETE");
      setMediaAssets((prev) => prev.filter((m) => m.assetId !== assetId));
      flashNotice("Uploaded media file deleted permanently.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeletingItemId(null);
    }
  };

  const handleDeleteAdminStreamVideo = async (videoId: string) => {
    setDeletingItemId(videoId);
    try {
      await apiRequest(`/api/stream/videos/${encodeURIComponent(videoId)}`, "DELETE");
      setStreamVideos((prev) => prev.filter((v) => v.id !== videoId));
      flashNotice("Stream video deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeletingItemId(null);
    }
  };

  const handleDeleteAdminNote = async (noteId: string) => {
    setDeletingItemId(noteId);
    try {
      await apiRequest(`/api/notes/${encodeURIComponent(noteId)}`, "DELETE");
      setAdminNotes((prev) => prev.filter((n) => n.id !== noteId));
      flashNotice("24h note deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeletingItemId(null);
    }
  };

  const handleDeleteAdminCommunityMsg = async (msg: CommunityMessageView) => {
    setDeletingItemId(msg.id);
    try {
      await apiRequest(
        `/api/community/spaces/${encodeURIComponent(msg.spaceId)}/messages/${encodeURIComponent(msg.id)}`,
        "DELETE"
      );
      setAdminCommunityMsgs((prev) => prev.filter((m) => m.id !== msg.id));
      flashNotice("Community / Success Story post deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeletingItemId(null);
    }
  };

  const handleDeleteAcademyLesson = async (lessonId: string) => {
    setDeletingItemId(lessonId);
    try {
      await apiRequest(`/api/admin/academy/lessons/${encodeURIComponent(lessonId)}`, "DELETE");
      setCourseLessons((prev) => prev.filter((l) => l.id !== lessonId));
      await loadAllAdminData(true);
      flashNotice("Academy lesson deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeletingItemId(null);
    }
  };

  const filteredUsers = useMemo(() => {
    const users = overview?.users ?? [];
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter === "staff" && !["super_admin", "admin", "ceo", "instructor"].includes(u.role)) {
        return false;
      } else if (roleFilter === "investor" && u.role !== "investor") {
        return false;
      } else if (roleFilter === "premium" && u.membershipTier !== "premium") {
        return false;
      } else if (roleFilter === "free" && u.membershipTier !== "free") {
        return false;
      } else if (roleFilter === "banned" && !u.isBanned) {
        return false;
      } else if (roleFilter === "muted" && !u.isMuted) {
        return false;
      }
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.handle.toLowerCase().includes(q)
      );
    });
  }, [overview, search, roleFilter]);

  const selectableFilteredUsers = useMemo(() => {
    if (!isExecutive) return [];
    return filteredUsers.filter(
      (u) => u.id !== currentUser.id && (u.role !== "super_admin" || isSuperAdmin)
    );
  }, [filteredUsers, isExecutive, currentUser.id, isSuperAdmin]);

  const allFilteredUsersSelected =
    selectableFilteredUsers.length > 0 &&
    selectableFilteredUsers.every((u) => selectedUserIds.includes(u.id));

  const toggleSelectAllFilteredUsers = () => {
    if (!isExecutive || selectableFilteredUsers.length === 0) return;
    const visibleIds = selectableFilteredUsers.map((u) => u.id);
    if (allFilteredUsersSelected) {
      const visibleSet = new Set(visibleIds);
      setSelectedUserIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedUserIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const moduleTabs: Array<{
    id: AdminModuleTab;
    label: string;
    group: "Signal Desk" | "Market & Academy" | "Community & Users" | "System";
    icon: React.ComponentType<{ className?: string }>;
    execOnly?: boolean;
    badge?: number;
  }> = [
    { id: "overview", label: "Studio Overview", group: "Signal Desk", icon: BarChart3 },
    {
      id: "signal_vault",
      label: "Signal Vault",
      group: "Signal Desk",
      icon: BookmarkCheck,
      execOnly: true,
      badge: vaultBadgeCount > 0 ? vaultBadgeCount : undefined,
    },
    { id: "sniper_scanner", label: "Sniper Scanner", group: "Signal Desk", icon: Crosshair, execOnly: true },
    { id: "intelligence_desk", label: "AI Scanner & Intel", group: "Signal Desk", icon: Radar, execOnly: true },
    { id: "ai_studio", label: "Private AI Studio", group: "Signal Desk", icon: CandlestickChart, execOnly: true },
    { id: "signals", label: "Signals CMS", group: "Signal Desk", icon: Radio, badge: signals.length },
    {
      id: "market_intel",
      label: "Market Intel",
      group: "Market & Academy",
      icon: Globe,
      badge: miProposals.filter((p) => p.approvalStatus === "pending_review").length,
    },
    { id: "academy", label: "Academy & Classes", group: "Market & Academy", icon: BookOpen, badge: courses.length },
    { id: "content_hub", label: "Announcements & Quizzes", group: "Market & Academy", icon: Trophy },
    {
      id: "users_billing",
      label: isExecutive ? "Users & Billing" : "Users",
      group: "Community & Users",
      icon: Users,
      badge: overview?.users.length,
    },
    {
      id: "moderation",
      label: "Channels & Mod",
      group: "Community & Users",
      icon: ShieldAlert,
      badge: reports.filter((r) => r.status === "open").length,
    },
    {
      id: "support_inbox",
      label: "Team & Support",
      group: "Community & Users",
      icon: MessageSquare,
      badge: analytics?.openSupportThreadsCount,
    },
    {
      id: "media_delete",
      label: "Media & Delete",
      group: "Community & Users",
      icon: Trash2,
      badge: mediaAssets.length + streamVideos.length + adminNotes.length,
    },
    { id: "system_ai", label: "AI Providers & Secrets", group: "System", icon: Cpu, execOnly: true },
  ];

  const visibleTabs = moduleTabs.filter((t) => !t.execOnly || isExecutive);
  const activeTabMeta = visibleTabs.find((t) => t.id === moduleTab) || visibleTabs[0];
  const sidebarGroups: Array<"Signal Desk" | "Market & Academy" | "Community & Users" | "System"> = [
    "Signal Desk",
    "Market & Academy",
    "Community & Users",
    "System",
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-xs text-dpx-muted gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-dpx-teal" />
        Loading DPX Admin Governance Console...
      </div>
    );
  }

  const stats = overview?.stats;
  const openQuestions = courseLessons.flatMap((l) =>
    l.questions.filter((q) => !q.answer).map((q) => ({ ...q, lessonTitle: l.title }))
  );

  return (
    <div className="text-xs pb-10 flex flex-col lg:flex-row gap-5 items-start">
      {/* Desktop Studio Sidebar Rail */}
      <aside
        aria-label="Admin Signal Studio navigation"
        className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 lg:sticky lg:top-20 rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-3 space-y-5"
      >
        <div className="px-2 pt-1 pb-2.5 border-b border-neutral-100 dark:border-dpx-border space-y-0.5">
          <div className="text-sm font-display font-bold text-neutral-950 dark:text-white tracking-tight">
            Signal Studio
          </div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {formatRoleLabel(currentUser.role)}
          </div>
        </div>

        <nav className="space-y-4">
          {sidebarGroups.map((group) => {
            const items = visibleTabs.filter((t) => t.group === group);
            if (items.length === 0) return null;
            return (
              <div key={group} className="space-y-1">
                <div className="px-2 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  {group}
                </div>
                {items.map((t) => {
                  const Icon = t.icon;
                  const active = moduleTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setModuleTab(t.id)}
                      className={`w-full min-h-[36px] flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                        active
                          ? "bg-dpx-teal text-black font-semibold"
                          : "text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-dpx-elevated hover:text-neutral-950 dark:hover:text-white"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate whitespace-nowrap">{t.label}</span>
                      </span>
                      {typeof t.badge === "number" && t.badge > 0 && (
                        <span
                          className={`font-mono text-[11px] tabular-nums shrink-0 ${
                            active ? "text-black/80" : "text-neutral-400 dark:text-neutral-500"
                          }`}
                        >
                          {t.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>
      </aside>

      {/* Main Studio Workspace */}
      <main className="flex-1 min-w-0 w-full space-y-5">
        {/* Studio Top Bar (Breadcrumb + 2 concise actions) */}
        <div className="rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
              <span>DPX Signal Studio</span>
              <span aria-hidden="true">/</span>
              <span className="text-neutral-900 dark:text-neutral-200 font-medium">
                {activeTabMeta?.group}
              </span>
            </div>
            <h1 className="text-lg sm:text-xl font-display font-bold text-neutral-950 dark:text-white tracking-tight truncate">
              {activeTabMeta?.label || "Admin Signal Studio"}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isExecutive && (
              <button
                type="button"
                onClick={onOpenNotifDrawer}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-elevated text-xs font-semibold text-neutral-900 dark:text-white hover:border-dpx-teal transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Bell className="w-3.5 h-3.5 text-dpx-teal" />
                AI Radar
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadAllAdminData(true)}
              disabled={refreshing}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-elevated text-xs font-semibold text-neutral-900 dark:text-white hover:border-dpx-teal transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin text-dpx-teal" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Module Rail */}
        <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto pb-1">
          {visibleTabs.map((t) => {
            const Icon = t.icon;
            const active = moduleTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setModuleTab(t.id)}
                className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? "bg-dpx-teal text-black border-dpx-teal"
                    : "bg-white dark:bg-dpx-surface border-neutral-200 dark:border-dpx-border text-neutral-700 dark:text-neutral-300"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{t.label}</span>
                {typeof t.badge === "number" && t.badge > 0 && (
                  <span className="font-mono text-[10px] tabular-nums opacity-75">
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="text-[11px] underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError(null)} className="text-[11px] underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* MODULE 1: OVERVIEW */}
      {moduleTab === "overview" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-1">
              <div className="text-neutral-500 dark:text-dpx-muted flex items-center justify-between">
                <span>Users</span>
                <Users className="w-4 h-4 text-dpx-teal" />
              </div>
              <div className="text-2xl font-display font-bold tabular-nums text-neutral-950 dark:text-white">
                {stats?.totalUsers ?? 0}
              </div>
              <div className="text-[11px] text-neutral-500 tabular-nums">
                {stats?.verifiedCount ?? 0} verified · {stats?.premiumStudentCount ?? 0} Premium · {stats?.bannedCount ?? 0} banned · {stats?.mutedCount ?? 0} muted
              </div>
            </div>

            <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-1">
              <div className="text-neutral-500 dark:text-dpx-muted flex items-center justify-between">
                <span>Paystack Revenue</span>
                <CreditCard className="w-4 h-4 text-dpx-teal" />
              </div>
              <div className="text-2xl font-display font-bold font-mono tabular-nums text-neutral-950 dark:text-white">
                ₦{(analytics?.totalRevenueNgn ?? 0).toLocaleString()}
              </div>
              <div className="text-[11px] text-neutral-500 tabular-nums">
                {analytics?.successfulPaymentsCount ?? 0} verified payments
              </div>
            </div>

            <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-1">
              <div className="text-neutral-500 dark:text-dpx-muted flex items-center justify-between">
                <span>Published Signals</span>
                <Radio className="w-4 h-4 text-dpx-teal" />
              </div>
              <div className="text-2xl font-display font-bold tabular-nums text-neutral-950 dark:text-white">
                {analytics?.signalsPublished ?? 0}
              </div>
              <div className="text-[11px] text-neutral-500 tabular-nums">
                {analytics?.signalsDraft ?? 0} drafts ·{" "}
                {analytics?.signalWinRatePct !== null && analytics?.signalWinRatePct !== undefined
                  ? `${analytics.signalWinRatePct}% TP rate`
                  : "No closed signals yet"}
              </div>
            </div>

            <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-1">
              <div className="text-neutral-500 dark:text-dpx-muted flex items-center justify-between">
                <span>Academy &amp; Community</span>
                <BookOpen className="w-4 h-4 text-dpx-teal" />
              </div>
              <div className="text-2xl font-display font-bold tabular-nums text-neutral-950 dark:text-white">
                {analytics?.coursesPublished ?? 0} <span className="text-xs font-normal text-neutral-500">courses</span>
              </div>
              <div className="text-[11px] text-neutral-500 tabular-nums">
                {analytics?.communityMessagesCount ?? 0} community msgs · {analytics?.openReportsCount ?? 0} reports
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {isExecutive && (
              <button
                type="button"
                onClick={() => setModuleTab("signal_vault")}
                className="text-left rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 hover:border-dpx-teal transition cursor-pointer space-y-1.5"
              >
                <div className="font-semibold text-neutral-950 dark:text-white flex items-center gap-2">
                  <BookmarkCheck className="w-4 h-4 text-dpx-teal" />
                  Signal Vault &amp; 3-Level Check
                </div>
                <p className="text-[11px] text-neutral-500 dark:text-dpx-muted">
                  Review saved scans that survive refreshes, run live market check-ins, and compare all 3 confirmation levels.
                </p>
              </button>
            )}
            {isExecutive && (
              <button
                type="button"
                onClick={() => setModuleTab("sniper_scanner")}
                className="text-left rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 hover:border-dpx-teal transition cursor-pointer space-y-1.5"
              >
                <div className="font-semibold text-neutral-950 dark:text-white flex items-center gap-2">
                  <Crosshair className="w-4 h-4 text-dpx-teal" />
                  Sniper Scanner Desk
                </div>
                <p className="text-[11px] text-neutral-500 dark:text-dpx-muted">
                  Scan TradingView, Binance, and Bybit automatically every 3–5 minutes for admin-only sniper entries.
                </p>
              </button>
            )}
            <button
              type="button"
              onClick={() => setModuleTab("signals")}
              className="text-left rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 hover:border-dpx-teal transition cursor-pointer space-y-1.5"
            >
              <div className="font-semibold text-neutral-950 dark:text-white flex items-center gap-2">
                <Radio className="w-4 h-4 text-dpx-teal" />
                Publish Signals CMS
              </div>
              <p className="text-[11px] text-neutral-500 dark:text-dpx-muted">
                Publish Free or Premium signals with Entry, SL/TP, R:R, and human trader breakdowns.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setModuleTab("academy")}
              className="text-left rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 hover:border-dpx-teal transition cursor-pointer space-y-1.5"
            >
              <div className="font-semibold text-neutral-950 dark:text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-dpx-teal" />
                Academy &amp; Live Classes
              </div>
              <p className="text-[11px] text-neutral-500 dark:text-dpx-muted">
                Publish courses, video modules, lesson notes, schedule live classes, and answer student Q&amp;A.
              </p>
            </button>
          </div>

          {/* Registered Users Quick Overview (always visible on Overview) */}
          <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface overflow-hidden">
            <div className="p-4 border-b border-neutral-200 dark:border-dpx-border flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-display font-bold text-neutral-950 dark:text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-dpx-teal" />
                  Registered Users &amp; Roles ({overview?.users.length ?? 0})
                </h2>
                <p className="text-[11px] text-neutral-500 dark:text-dpx-muted">
                  Live member directory synced from Convex &amp; durable store.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-52">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter users..."
                    className="w-full min-h-[34px] rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent pl-8 pr-2.5 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void loadAllAdminData(true)}
                  className="min-h-[34px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border text-xs font-semibold hover:border-dpx-teal cursor-pointer"
                >
                  Sync Users
                </button>
                <button
                  type="button"
                  onClick={() => setModuleTab("users_billing")}
                  className="min-h-[34px] px-3 rounded-xl bg-dpx-teal text-black text-xs font-bold cursor-pointer"
                >
                  Full Governance
                </button>
              </div>
            </div>

            {isExecutive && selectedUserIds.length > 0 && (
              <div className="px-4 py-2.5 border-b border-rose-500/30 bg-rose-500/10 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-rose-600 dark:text-rose-300">
                  {selectedUserIds.length} user{selectedUserIds.length === 1 ? "" : "s"} selected
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedUserIds([])}
                    className="px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-dpx-border text-xs font-semibold cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={openBulkDeleteModal}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Selected ({selectedUserIds.length})
                  </button>
                </div>
              </div>
            )}

            {!overview || overview.users.length === 0 ? (
              <div className="p-8 text-center space-y-2 text-neutral-500">
                <div className="font-semibold text-neutral-900 dark:text-white">
                  No registered members returned yet
                </div>
                <p className="text-[11px]">
                  If the database just woke up from cold start, click below to re-fetch users from Convex.
                </p>
                <button
                  type="button"
                  onClick={() => void loadAllAdminData(true)}
                  className="min-h-[36px] px-4 rounded-xl bg-dpx-teal text-black font-bold cursor-pointer"
                >
                  Retry Fetch Users
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-dpx-border text-[11px] uppercase tracking-wider text-neutral-500">
                      {isExecutive && (
                        <th className="py-2.5 pl-4 pr-2 w-8">
                          <input
                            type="checkbox"
                            aria-label="Select all visible users"
                            checked={allFilteredUsersSelected}
                            disabled={selectableFilteredUsers.length === 0}
                            onChange={toggleSelectAllFilteredUsers}
                            className="rounded border-neutral-300 dark:border-dpx-border accent-rose-600 cursor-pointer disabled:opacity-40"
                          />
                        </th>
                      )}
                      <th className="py-2.5 px-4">Member</th>
                      <th className="py-2.5 px-3">Role</th>
                      <th className="py-2.5 px-3">Tier</th>
                      <th className="py-2.5 px-3">Verified</th>
                      <th className="py-2.5 px-4 text-right">XP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-dpx-border">
                    {filteredUsers.slice(0, 15).map((u) => {
                      const canSelect = isExecutive && u.id !== currentUser.id && (u.role !== "super_admin" || isSuperAdmin);
                      const isSelected = selectedUserIds.includes(u.id);
                      return (
                        <tr
                          key={u.id}
                          className={`hover:bg-neutral-50 dark:hover:bg-dpx-elevated/40 ${
                            isSelected ? "bg-rose-500/8" : ""
                          }`}
                        >
                          {isExecutive && (
                            <td className="py-2.5 pl-4 pr-2">
                              <input
                                type="checkbox"
                                aria-label={`Select ${u.displayName}`}
                                checked={isSelected}
                                disabled={!canSelect}
                                onChange={() => toggleSelectUserId(u.id)}
                                className="rounded border-neutral-300 dark:border-dpx-border accent-rose-600 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                              />
                            </td>
                          )}
                          <td className="py-2.5 px-4">
                            <div className="font-semibold text-neutral-950 dark:text-white inline-flex items-center gap-1.5 flex-wrap">
                              <span>{u.displayName}</span>
                              <RoleBadge
                                role={u.role}
                                membershipTier={u.membershipTier}
                                premiumExpiresAt={u.premiumExpiresAt}
                              />
                              {u.id === currentUser.id && <span className="text-dpx-teal font-mono text-[11px]">(You)</span>}
                            </div>
                            <div className="text-[11px] text-neutral-500">@{u.handle} · {u.email}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-dpx-elevated font-semibold text-[11px]">
                              {formatRoleLabel(u.role)}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className={u.membershipTier === "premium" ? "text-dpx-teal font-semibold" : "text-neutral-500"}>
                              {u.membershipTier === "premium" ? "Premium" : "Free"}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            {u.emailVerified ? (
                              <span className="text-emerald-500 font-semibold">Verified</span>
                            ) : (
                              <span className="text-amber-500 font-semibold">Pending</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">{u.xpPoints}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODULE 2: PRIVATE AI SIGNAL STUDIO (EXECUTIVE ADMIN ONLY) */}
      {moduleTab === "ai_studio" && isExecutive && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-dpx-teal/30 bg-white dark:bg-dpx-surface p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: "studio", label: "Hybrid AI Studio", icon: CandlestickChart },
                  { id: "ict", label: "ICT Market & MTF", icon: Compass },
                  { id: "quant", label: "Quant Studio", icon: FlaskConical },
                  { id: "reports", label: "Analysis Reports", icon: History },
                  { id: "memory", label: "AI Memory", icon: Brain },
                ] as const
              ).map((st) => {
                const Icon = st.icon;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStudioTab(st.id)}
                    className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      studioTab === st.id
                        ? "bg-dpx-teal text-black"
                        : "bg-neutral-100 dark:bg-dpx-elevated text-neutral-700 dark:text-neutral-300"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {st.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePrefillFromLastAiBrief}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-dpx-teal text-black font-semibold text-xs cursor-pointer whitespace-nowrap shrink-0"
              >
                <Radio className="w-3.5 h-3.5" />
                Send Latest Setup to Signals CMS
              </button>
              <button
                type="button"
                onClick={() => void onCreateSession()}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-300 dark:border-dpx-border font-semibold text-xs cursor-pointer whitespace-nowrap shrink-0"
              >
                <MessageSquarePlus className="w-3.5 h-3.5 text-dpx-teal" />
                New AI Session
              </button>
            </div>
          </div>

          {studioTab === "studio" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-3 lg:sticky lg:top-20 lg:self-start rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-3 space-y-2 max-h-[600px] overflow-y-auto">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 px-1">
                  Admin AI Sessions ({sessions.length})
                </div>
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => onSelectSession(s.id)}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl cursor-pointer text-xs ${
                      activeSession?.id === s.id
                        ? "bg-dpx-teal/15 text-neutral-950 dark:text-white font-semibold border border-dpx-teal/30"
                        : "text-neutral-600 dark:text-dpx-muted hover:bg-neutral-100 dark:hover:bg-dpx-elevated"
                    }`}
                  >
                    <span className="truncate">{s.title}</span>
                    <button
                      type="button"
                      onClick={(e) => void onDeleteSession(s.id, e)}
                      className="p-1 text-neutral-400 hover:text-rose-500 cursor-pointer shrink-0"
                      aria-label="Delete session"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="lg:col-span-9">
                <UnifiedAiStudio
                  user={currentUser}
                  session={activeSession}
                  accountBalance={accountBalance}
                  onSessionUpdated={onSessionUpdated}
                  onLogToJournal={onLogToJournal}
                  onJournalChanged={onJournalChanged}
                  onWalletUpdated={onWalletUpdated}
                  onOpenPortfolio={() => onNavigate("profile")}
                  onAddToSignal={openQuickSignalModal}
                />
              </div>
            </div>
          )}

          {studioTab === "ict" && (
            <IctAnalysisView
              accountBalance={accountBalance}
              focusTarget={ictFocusTarget}
              onJournalLogged={onJournalChanged}
              onAddToSignal={openQuickSignalModal}
            />
          )}

          {studioTab === "quant" && <QuantStudioView />}

          {studioTab === "reports" && <ReportsHistoryView />}

          {studioTab === "memory" && (
            <MemoryView
              memories={memories}
              storageStatus={storageStatus}
              onRefresh={onRefreshMemories}
              onFullRestore={onFullRestore}
            />
          )}
        </div>
      )}

      {/* MODULE 1B: PERSISTENT SIGNAL VAULT, 3-LEVEL CONFIRMATION & LIVE CHECK-IN */}
      {moduleTab === "signal_vault" && isExecutive && (
        <SignalVaultView
          onOpenSniperScanner={() => setModuleTab("sniper_scanner")}
          onPromoteToSignal={promoteVaultSignalToCms}
          onFlashNotice={flashNotice}
          onReportError={(msg) => setError(msg)}
          onSummaryChange={(sum) => setVaultBadgeCount(sum.saved || sum.total)}
        />
      )}

      {/* MODULE 2B: MULTI-MARKET INTELLIGENCE DESK & SCANNER (EXECUTIVE ADMIN ONLY) */}
      {moduleTab === "intelligence_desk" && isExecutive && (
        <IntelligenceDeskView
          onSignalsChanged={() => loadAllAdminData(true)}
          onFlashNotice={flashNotice}
          onReportError={(msg) => setError(msg)}
        />
      )}

      {/* MODULE 2C: ADMIN-ONLY MULTI-SOURCE SNIPER SCANNER (BINANCE / BYBIT / TRADINGVIEW) */}
      {moduleTab === "sniper_scanner" && isExecutive && (
        <SniperScannerView
          onFlashNotice={flashNotice}
          onReportError={(msg) => setError(msg)}
          onRefreshMemories={onRefreshMemories}
        />
      )}

      {/* MODULE 3: SIGNALS CMS */}
      {moduleTab === "signals" && (
        <div className="space-y-5">
          {/* Active Position Guard & Exit Monitor */}
          <div className="rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface overflow-hidden">
            <div className="px-4 py-3.5 border-b border-neutral-200 dark:border-dpx-border flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    (positionMonitor?.closeCount || 0) > 0
                      ? "text-rose-500"
                      : (positionMonitor?.cautionCount || 0) > 0
                        ? "text-amber-500"
                        : "text-dpx-teal"
                  }`}
                />
                <div>
                  <h2 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                    Active Position Guard
                  </h2>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Monitors active signals and open admin trades against live price action, invalidation levels, and structure flips.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="text-neutral-500 dark:text-neutral-400">
                    Active{" "}
                    <strong className="text-neutral-950 dark:text-white font-semibold">
                      {positionMonitor?.activeCount ?? 0}
                    </strong>
                  </span>
                  <span className="text-rose-600 dark:text-rose-400">
                    Close Position{" "}
                    <strong className="font-semibold">
                      {positionMonitor?.closeCount ?? 0}
                    </strong>
                  </span>
                  <span className="text-amber-600 dark:text-amber-400">
                    Caution{" "}
                    <strong className="font-semibold">
                      {positionMonitor?.cautionCount ?? 0}
                    </strong>
                  </span>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    On Track{" "}
                    <strong className="font-semibold">
                      {Math.max(
                        0,
                        (positionMonitor?.activeCount ?? 0) -
                          (positionMonitor?.closeCount ?? 0) -
                          (positionMonitor?.cautionCount ?? 0)
                      )}
                    </strong>
                  </span>
                </div>
                <button
                  type="button"
                  disabled={checkingPositions}
                  onClick={() => void handleCheckLivePositions()}
                  className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated text-xs font-semibold text-neutral-800 dark:text-neutral-200 hover:border-dpx-teal cursor-pointer disabled:opacity-50"
                >
                  {checkingPositions ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-dpx-teal" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 text-dpx-teal" />
                  )}
                  Check Live Positions
                </button>
              </div>
            </div>

            {!positionMonitor || positionMonitor.assessments.length === 0 ? (
              <div className="px-4 py-4 text-xs text-neutral-500 dark:text-neutral-400">
                No active published signals or open admin trades are currently running. Click Check Live Positions after publishing a signal.
              </div>
            ) : (
              <div className="divide-y divide-neutral-200 dark:divide-dpx-border">
                {positionMonitor.assessments.map((pos) => {
                  const rowId = pos.id;
                  const isFocused =
                    Boolean(navContext?.signalId && pos.id === navContext.signalId) ||
                    Boolean(navContext?.journalEntryId && pos.id === navContext.journalEntryId);
                  const statusTone =
                    pos.status === "CLOSE_POSITION"
                      ? "text-rose-600 dark:text-rose-400"
                      : pos.status === "CAUTION"
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-emerald-600 dark:text-emerald-400";
                  const statusLabel =
                    pos.status === "CLOSE_POSITION"
                      ? "Close Position"
                      : pos.status === "CAUTION"
                        ? "Caution"
                        : "On Track";

                  return (
                    <div
                      key={pos.id}
                      className={`px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                        isFocused ? "bg-rose-500/5" : ""
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span className="font-mono font-bold text-neutral-950 dark:text-white">
                            {pos.symbol}
                          </span>
                          <span className="text-neutral-500 dark:text-neutral-400">
                            {pos.direction} · {pos.timeframe} · {pos.sourceKind === "signal" ? "Published Signal" : "Admin Journal"}
                          </span>
                          <span className={`font-semibold ${statusTone}`}>
                            {statusLabel}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                          <span>Entry {pos.entryMid}</span>
                          <span>Live {pos.livePrice}</span>
                          <span>SL {pos.stopLoss}</span>
                          {pos.unrealizedR !== null && (
                            <span>
                              Unrealized{" "}
                              <strong
                                className={
                                  pos.unrealizedR < 0
                                    ? "text-rose-600 dark:text-rose-400"
                                    : "text-emerald-600 dark:text-emerald-400"
                                }
                              >
                                {pos.unrealizedR >= 0 ? `+${pos.unrealizedR}R` : `${pos.unrealizedR}R`}
                              </strong>
                            </span>
                          )}
                          {pos.adverseRatioToSl > 0 && (
                            <span className="text-neutral-500 dark:text-neutral-400">
                              {Math.round(pos.adverseRatioToSl * 100)}% to SL
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-neutral-600 dark:text-neutral-300">
                          {pos.closeInstruction}
                        </p>
                        {pos.reasons.length > 0 && (
                          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            {pos.reasons.join(" · ")}
                          </p>
                        )}
                      </div>

                      {(pos.status === "CLOSE_POSITION" || pos.status === "CAUTION") && (
                        <div className="shrink-0 flex items-center gap-2">
                          <button
                            type="button"
                            disabled={closingPositionId === rowId}
                            onClick={() => void handleClosePositionFromGuard(pos)}
                            className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                              pos.status === "CLOSE_POSITION"
                                ? "bg-rose-600 text-white hover:bg-rose-500"
                                : "border border-amber-500/40 text-amber-600 dark:text-amber-300 hover:bg-amber-500/10"
                            }`}
                          >
                            {closingPositionId === rowId ? "Closing..." : "Close & Teach AI"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-neutral-950 dark:text-white">
                {editingSignalId ? "Edit Trading Signal" : "Author New Signal"}
              </h2>
              {editingSignalId && (
                <button type="button" onClick={resetSignalForm} className="text-xs text-dpx-teal underline cursor-pointer">
                  New Draft
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] text-neutral-500 block mb-1">Symbol</label>
                <input
                  type="text"
                  value={sigSymbol}
                  onChange={(e) => setSigSymbol(e.target.value)}
                  placeholder={
                    sigCategory === "Indices"
                      ? "NAS100"
                      : sigCategory === "Bonds"
                        ? "US10Y"
                        : sigCategory === "Commodities"
                          ? "USOIL"
                          : sigCategory === "Forex"
                            ? "EURUSD"
                            : sigCategory === "Gold"
                              ? "XAUUSD"
                              : sigCategory === "Stocks"
                                ? "NVDA"
                                : "BTCUSDT"
                  }
                  className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono uppercase"
                />
              </div>
              <div>
                <label className="text-[11px] text-neutral-500 block mb-1">Category</label>
                <select
                  value={sigCategory}
                  onChange={(e) => {
                    const nextCat = e.target.value as AdminSignalRecord["category"];
                    const nextIsCrypto = isCryptoSignalCategory(nextCat, sigSymbol);
                    const defaultSymbols: Record<AdminSignalRecord["category"], string> = {
                      Crypto: "BTCUSDT",
                      Forex: "EURUSD",
                      Indices: "NAS100",
                      Commodities: "USOIL",
                      Bonds: "US10Y",
                      Gold: "XAUUSD",
                      Stocks: "NVDA",
                    };
                    const curSymUpper = sigSymbol.trim().toUpperCase();
                    const isDefaultSym =
                      !curSymUpper || Object.values(defaultSymbols).includes(curSymUpper);
                    const nextSym =
                      !editingSignalId && isDefaultSym
                        ? defaultSymbols[nextCat] || sigSymbol
                        : sigSymbol;
                    setSigCategory(nextCat);
                    if (!editingSignalId && isDefaultSym) {
                      setSigSymbol(nextSym);
                    }
                    if (!editingSignalId) {
                      if (!nextIsCrypto) {
                        setSigLeverage("");
                        const nextEntry =
                          sigEntry.trim().toLowerCase() === "market price"
                            ? "Market Execution"
                            : sigEntry;
                        if (nextEntry !== sigEntry) setSigEntry(nextEntry);
                        if (!sigBreakevenRule.trim()) {
                          setSigBreakevenRule(buildDefaultBreakevenRule(nextEntry, sigTp1));
                        }
                      } else {
                        if (sigEntry.trim().toLowerCase() === "market execution") {
                          setSigEntry("Market Price");
                        }
                        setSigBreakevenRule("");
                      }
                    }
                  }}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                >
                  {SIGNAL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-neutral-500 block mb-1">Direction</label>
                <select
                  value={sigDirection}
                  onChange={(e) => setSigDirection(e.target.value as "BUY" | "SELL")}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                >
                  <option value="BUY">
                    {isCryptoSignalCategory(sigCategory, sigSymbol) ? "BUY (LONG)" : "BUY"}
                  </option>
                  <option value="SELL">
                    {isCryptoSignalCategory(sigCategory, sigSymbol) ? "SELL (SHORT)" : "SELL"}
                  </option>
                </select>
              </div>
              <div>
                <label className="text-[11px] text-neutral-500 block mb-1">Timeframe (15m / 1h / 4h)</label>
                <input
                  type="text"
                  value={sigTimeframe}
                  onChange={(e) => setSigTimeframe(e.target.value)}
                  placeholder="1h"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                />
              </div>
              <div>
                <label className="text-[11px] text-neutral-500 block mb-1">Access Tier</label>
                <select
                  value={sigTier}
                  onChange={(e) => setSigTier(e.target.value as "free" | "premium")}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                >
                  <option value="free">Free (All Students)</option>
                  <option value="premium">Premium Members Only</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] text-neutral-500 block mb-1">Confidence (%)</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={sigConfidence}
                  onChange={(e) => setSigConfidence(Number(e.target.value) || 75)}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="text-[11px] text-neutral-500">
                    {isCryptoSignalCategory(sigCategory, sigSymbol) ? "Entry Zone" : "Entry Point"}
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setSigEntry(
                        isCryptoSignalCategory(sigCategory, sigSymbol)
                          ? "Market Price"
                          : "Market Execution"
                      )
                    }
                    className="text-[10px] font-semibold text-dpx-teal hover:underline cursor-pointer"
                  >
                    {isCryptoSignalCategory(sigCategory, sigSymbol)
                      ? "Market Price"
                      : "Market Execution"}
                  </button>
                </div>
                <input
                  type="text"
                  value={sigEntry}
                  onChange={(e) => setSigEntry(e.target.value)}
                  placeholder={
                    isCryptoSignalCategory(sigCategory, sigSymbol)
                      ? "Market Price"
                      : "1.0850 or Market Execution"
                  }
                  className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] text-neutral-500 block mb-1">Stop Loss</label>
                <input
                  type="text"
                  value={sigSl}
                  onChange={(e) => setSigSl(e.target.value)}
                  placeholder="101,800"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] text-neutral-500 block mb-1">Take Profit 1</label>
                <input
                  type="text"
                  value={sigTp1}
                  onChange={(e) => setSigTp1(e.target.value)}
                  placeholder="103,500"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] text-neutral-500 block mb-1">Take Profit 2</label>
                <input
                  type="text"
                  value={sigTp2}
                  onChange={(e) => setSigTp2(e.target.value)}
                  placeholder="104,200"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] text-neutral-500 block mb-1">Take Profit 3</label>
                <input
                  type="text"
                  value={sigTp3}
                  onChange={(e) => setSigTp3(e.target.value)}
                  placeholder="105,000"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] text-neutral-500 block mb-1">Estimated Duration</label>
                <input
                  type="text"
                  value={sigDuration}
                  onChange={(e) => setSigDuration(e.target.value)}
                  placeholder="1–4 hours (or 10–30 min)"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                />
              </div>
              <div>
                <label className="text-[11px] text-neutral-500 block mb-1">Risk:Reward</label>
                <input
                  type="text"
                  value={sigRr}
                  onChange={(e) => setSigRr(e.target.value)}
                  placeholder="1:3.2"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] text-neutral-500 block mb-1">Invalidation Level</label>
                <input
                  type="text"
                  value={sigInvalidation}
                  onChange={(e) => setSigInvalidation(e.target.value)}
                  placeholder="1H close below 101,750"
                  className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                />
              </div>
              <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                <input
                  id="sig-long-term-toggle"
                  type="checkbox"
                  checked={sigIsLongTerm}
                  onChange={(e) => setSigIsLongTerm(e.target.checked)}
                  className="w-4 h-4 accent-amber-500 cursor-pointer"
                />
                <label htmlFor="sig-long-term-toggle" className="text-[11px] text-neutral-600 dark:text-neutral-300 cursor-pointer">
                  Label as <span className="font-semibold text-amber-500">Long-Term Setup (&gt;4 hours)</span>
                </label>
              </div>
            </div>

            {/* Publication Track & Qualification Audit Summary */}
            <div className="rounded-xl border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated/40 p-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-neutral-900 dark:text-white">
                    Publication Track
                  </div>
                  <div className="text-[10px] text-neutral-500">
                    Rejected / non-qualified setups cannot publish as Approved Signals.
                  </div>
                </div>
                {sigAnalysisStatus && (
                  <span
                    className={`px-2 py-0.5 rounded border font-mono text-[10px] font-bold uppercase ${
                      sigAnalysisStatus === "QUALIFIED"
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                        : sigAnalysisStatus === "AWAITING_CONFIRMATION" || sigAnalysisStatus === "ANALYSING"
                          ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                          : "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {sigAnalysisStatus}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "approved_signal", label: "Approved Signal" },
                    { id: "educational_breakdown", label: "Educational" },
                    { id: "private_review", label: "Private Review" },
                  ] as const
                ).map((t) => {
                  const disabledOpt =
                    t.id === "approved_signal" &&
                    sigAnalysisStatus !== undefined &&
                    sigAnalysisStatus !== "QUALIFIED";
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={disabledOpt}
                      onClick={() => setSigPublicationTrack(t.id)}
                      className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        sigPublicationTrack === t.id
                          ? "border-dpx-teal bg-dpx-teal/15 text-dpx-teal"
                          : "border-neutral-300 dark:border-dpx-border text-neutral-600 dark:text-neutral-400"
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {(sigSetupQuality !== undefined || sigDealingZone || sigInstitutionalGate || sigDataQuality) && (
                <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-dpx-border text-[11px]">
                  <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                    <div>
                      <span className="text-[10px] font-sans text-neutral-500 block">Directional</span>
                      <span className="font-bold text-neutral-900 dark:text-white">{sigConfidence}%</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-sans text-neutral-500 block">Setup Quality</span>
                      <span
                        className={`font-bold ${
                          typeof sigSetupQuality === "number" && sigSetupQuality >= 75
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {typeof sigSetupQuality === "number" ? `${sigSetupQuality}%` : "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-sans text-neutral-500 block">Spot / Entry Zone</span>
                      <span className="font-semibold text-neutral-900 dark:text-white truncate block">
                        {sigDealingZone
                          ? `${sigDealingZone.currentPriceLocation} / ${sigDealingZone.proposedZoneLocation || "N/A"}`
                          : "—"}
                      </span>
                    </div>
                  </div>
                  {sigDataQuality && (sigDataQuality.errors.length > 0 || sigDataQuality.warnings.length > 0) && (
                    <div className="text-amber-700 dark:text-amber-300 space-y-0.5">
                      {sigDataQuality.errors.map((e, i) => (
                        <div key={`ce-${i}`} className="text-rose-600 dark:text-rose-400 font-medium">
                          • {e}
                        </div>
                      ))}
                      {sigDataQuality.warnings.map((w, i) => (
                        <div key={`cw-${i}`}>• {w}</div>
                      ))}
                    </div>
                  )}
                  {sigInstitutionalGate && sigInstitutionalGate.failedCriteria.length > 0 && (
                    <div className="text-rose-600 dark:text-rose-400 space-y-0.5">
                      <div className="font-semibold">Failed Gate Criteria:</div>
                      {sigInstitutionalGate.failedCriteria.map((c, i) => (
                        <div key={`cf-${i}`}>✕ {c}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {isStructuredSignalCategory(sigCategory, sigSymbol) && (() => {
              const formIsCrypto = isCryptoSignalCategory(sigCategory, sigSymbol);
              const formEntryDisplay = formatEntryPointLabel(sigEntry, formIsCrypto);
              return (
                <div className="rounded-xl border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated/60 p-3 space-y-2.5">
                  {formIsCrypto ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] text-neutral-500 block mb-1">
                          Leverage (Optional · Manual)
                        </label>
                        <input
                          type="text"
                          value={sigLeverage}
                          onChange={(e) => setSigLeverage(e.target.value)}
                          placeholder="Optional (none auto-set)"
                          className="w-full min-h-[36px] px-2.5 rounded-lg border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-surface font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-neutral-500 block mb-1">
                          Capital % (Optional · Manual)
                        </label>
                        <input
                          type="text"
                          value={sigCapitalPct}
                          onChange={(e) => setSigCapitalPct(e.target.value)}
                          placeholder="Optional (none auto-set)"
                          className="w-full min-h-[36px] px-2.5 rounded-lg border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-surface font-mono"
                        />
                      </div>
                    </div>
                  ) : (
                    <>
                      <div>
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <label className="text-[11px] text-neutral-500">
                            Break-Even (BE) Logic
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              setSigBreakevenRule(buildDefaultBreakevenRule(sigEntry, sigTp1))
                            }
                            className="text-[10px] font-semibold text-dpx-teal hover:underline cursor-pointer"
                          >
                            Auto BE @ TP1
                          </button>
                        </div>
                        <input
                          type="text"
                          value={sigBreakevenRule}
                          onChange={(e) => setSigBreakevenRule(e.target.value)}
                          placeholder={DEFAULT_BREAKEVEN_RULE}
                          className="w-full min-h-[36px] px-2.5 rounded-lg border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-surface text-xs"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="text-[11px] text-neutral-500 block mb-1">
                            Risk % Per Trade (Optional)
                          </label>
                          <input
                            type="text"
                            value={sigCapitalPct}
                            onChange={(e) => setSigCapitalPct(e.target.value)}
                            placeholder="Optional (none auto-set)"
                            className="w-full min-h-[36px] px-2.5 rounded-lg border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-surface font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] text-neutral-500 block mb-1">
                            Execution Note
                          </label>
                          <input
                            type="text"
                            value={sigExecutionNote}
                            onChange={(e) => setSigExecutionNote(e.target.value)}
                            placeholder={DEFAULT_SIGNAL_EXECUTION_NOTE}
                            className="w-full min-h-[36px] px-2.5 rounded-lg border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-surface text-xs"
                          />
                        </div>
                      </div>
                    </>
                  )}
                  {formIsCrypto && (
                    <div>
                      <label className="text-[11px] text-neutral-500 block mb-1">Execution Note</label>
                      <input
                        type="text"
                        value={sigExecutionNote}
                        onChange={(e) => setSigExecutionNote(e.target.value)}
                        placeholder={DEFAULT_SIGNAL_EXECUTION_NOTE}
                        className="w-full min-h-[36px] px-2.5 rounded-lg border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-surface text-xs"
                      />
                    </div>
                  )}
                  <div className="space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500">
                      Signal Call Preview ({sigCategory})
                    </div>
                    <pre className="p-2.5 rounded-lg border border-neutral-200 dark:border-dpx-border bg-white dark:bg-[#0B0D11] font-mono text-[11px] leading-relaxed whitespace-pre-line text-neutral-900 dark:text-neutral-100">
                      {formatSignalCallText({
                        direction: sigDirection,
                        symbol: sigSymbol || (formIsCrypto ? "BTCUSDT" : "EURUSD"),
                        category: sigCategory,
                        entryZone: formEntryDisplay,
                        leverage: formIsCrypto ? sigLeverage || undefined : undefined,
                        breakevenRule: !formIsCrypto
                          ? sigBreakevenRule || buildDefaultBreakevenRule(sigEntry, sigTp1)
                          : undefined,
                        takeProfit1: sigTp1 || (formIsCrypto ? "48,924" : "1.0920"),
                        takeProfit2: sigTp2 || undefined,
                        takeProfit3: sigTp3 || undefined,
                        stopLoss: sigSl || (formIsCrypto ? "45,354" : "1.0810"),
                        capitalAllocationPct: sigCapitalPct || undefined,
                        executionNote: sigExecutionNote || DEFAULT_SIGNAL_EXECUTION_NOTE,
                      })}
                    </pre>
                  </div>
                </div>
              );
            })()}

            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">Preview Summary (visible to Free users)</label>
              <input
                type="text"
                value={sigSummary}
                onChange={(e) => setSigSummary(e.target.value)}
                placeholder="London session liquidity sweep into bullish 4H FVG..."
                className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
              />
            </div>

            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">Market Context</label>
              <textarea
                rows={2}
                value={sigContext}
                onChange={(e) => setSigContext(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
              />
            </div>

            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">Educational Breakdown (for Study Setup)</label>
              <textarea
                rows={3}
                value={sigEdu}
                onChange={(e) => setSigEdu(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
              />
            </div>

            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">ICT / SMC Evidence (one per line)</label>
              <textarea
                rows={2}
                value={sigEvidence}
                onChange={(e) => setSigEvidence(e.target.value)}
                placeholder="SSL Sweep at Asian Low&#10;Bullish 4H Fair Value Gap"
                className="w-full p-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] text-neutral-500 block">Chart Screenshot (from device, optional)</label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated text-xs font-semibold cursor-pointer hover:border-dpx-teal">
                  {uploadingSigChart ? <Loader2 className="w-3.5 h-3.5 animate-spin text-dpx-teal" /> : <ImagePlus className="w-3.5 h-3.5 text-dpx-teal" />}
                  {uploadingSigChart ? "Uploading..." : sigChartUrl ? "Replace Chart Image" : "Upload Chart Image"}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingSigChart}
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      setUploadingSigChart(true);
                      uploadMediaFromDevice(file, "image")
                        .then((asset) => setSigChartUrl(asset.url))
                        .catch((err) => setError(err instanceof Error ? err.message : String(err)))
                        .finally(() => setUploadingSigChart(false));
                    }}
                  />
                </label>
                {sigChartUrl && (
                  <button
                    type="button"
                    onClick={() => setSigChartUrl("")}
                    className="text-xs text-rose-500 hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
              {sigChartUrl && (
                <img
                  src={sigChartUrl}
                  alt="Signal chart preview"
                  className="w-full max-h-48 rounded-xl border border-neutral-200 dark:border-dpx-border object-contain bg-neutral-50 dark:bg-black"
                />
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={sigSaving}
                onClick={() => void handleSaveSignal("draft", "private_review")}
                className="min-h-[38px] px-3.5 rounded-xl border border-neutral-300 dark:border-dpx-border font-semibold cursor-pointer"
              >
                Save Private Draft
              </button>
              <button
                type="button"
                disabled={
                  sigSaving ||
                  (sigPublicationTrack === "approved_signal" &&
                    sigAnalysisStatus !== undefined &&
                    sigAnalysisStatus !== "QUALIFIED")
                }
                onClick={() => void handleSaveSignal("approved")}
                className="min-h-[38px] px-3.5 rounded-xl bg-dpx-teal text-black font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Approve
              </button>
              <button
                type="button"
                disabled={
                  sigSaving ||
                  (sigPublicationTrack === "approved_signal" &&
                    sigAnalysisStatus !== undefined &&
                    sigAnalysisStatus !== "QUALIFIED")
                }
                onClick={() => void handleSaveSignal("published")}
                className="min-h-[38px] flex-1 px-4 rounded-xl bg-dpx-teal text-black font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {sigPublicationTrack === "educational_breakdown"
                  ? "Publish Educational Breakdown"
                  : sigPublicationTrack === "private_review"
                    ? "Save Private Review"
                    : "Publish Approved Signal"}
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                Analysis &amp; Signal Review Queue ({signals.length})
              </h3>
              <span className="text-[11px] text-neutral-500">
                Directional vs Setup Quality · Track &amp; Gate Enforcement
              </span>
            </div>
            {signalPerformance && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-3 text-[11px] font-mono">
                <div>
                  <p className="text-neutral-500">Opportunities</p>
                  <p className="font-bold text-neutral-950 dark:text-white">
                    {signalPerformance.opportunitiesIdentified}
                  </p>
                </div>
                <div>
                  <p className="text-neutral-500">Entry Fill Rate</p>
                  <p className="font-bold text-neutral-950 dark:text-white">
                    {signalPerformance.entryFillRatePct === null ? "—" : `${signalPerformance.entryFillRatePct}%`}
                  </p>
                </div>
                <div>
                  <p className="text-neutral-500">Missed Entries</p>
                  <p className="font-bold text-amber-600 dark:text-amber-400">
                    {signalPerformance.entriesMissed}
                    {signalPerformance.missedRatePct === null ? "" : ` (${signalPerformance.missedRatePct}%)`}
                  </p>
                </div>
                <div>
                  <p className="text-neutral-500">Win Rate (filled only)</p>
                  <p className="font-bold text-neutral-950 dark:text-white">
                    {signalPerformance.winRatePct === null ? "—" : `${signalPerformance.winRatePct}%`}
                  </p>
                </div>
              </div>
            )}
            {signals.length === 0 ? (
              <div className="rounded-xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-8 text-center text-neutral-500">
                No signals created yet. Author one on the left or import from Private AI Studio.
              </div>
            ) : (
              signals.map((sig) => {
                const effStatus = sig.analysisStatus;
                const isRejectedOrBlocked =
                  effStatus === "REJECTED" ||
                  effStatus === "INVALIDATED" ||
                  effStatus === "DATA_ERROR" ||
                  effStatus === "EXPIRED" ||
                  effStatus === "AWAITING_CONFIRMATION";
                const canPublishSigApproved =
                  sig.publicationEligibility?.canPublishApprovedSignal ??
                  (!effStatus || effStatus === "QUALIFIED");
                const track = sig.publicationTrack || (sig.status === "draft" ? "private_review" : "approved_signal");
                return (
                  <div
                    key={sig.id}
                    className={`rounded-xl border bg-white dark:bg-dpx-surface p-4 space-y-2.5 ${
                      isRejectedOrBlocked
                        ? "border-rose-500/40"
                        : effStatus === "QUALIFIED"
                          ? "border-emerald-500/35"
                          : "border-neutral-200 dark:border-dpx-border"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-sm text-neutral-950 dark:text-white">
                          {formatSignalSymbolDisplay(sig.symbol, sig.category)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] ${
                            sig.direction === "BUY" ? "bg-emerald-500/15 text-emerald-500" : "bg-rose-500/15 text-rose-500"
                          }`}
                        >
                          {formatSignalDirectionLabel(sig.direction, sig.category, sig.symbol)}
                        </span>
                        {effStatus && (
                          <span
                            className={`px-2 py-0.5 rounded border font-mono text-[10px] font-bold uppercase ${
                              effStatus === "QUALIFIED"
                                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                : effStatus === "AWAITING_CONFIRMATION" || effStatus === "ANALYSING"
                                  ? "border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                                  : "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            {effStatus}
                          </span>
                        )}
                        <span className="text-[11px] text-neutral-500 uppercase">
                          {sig.timeframe} · {sig.category} · {sig.tier}
                          {isCryptoSignalCategory(sig.category, sig.symbol) && sig.leverage
                            ? ` · ${sig.leverage}`
                            : ""}
                          {sig.estimatedDuration ? ` · ${sig.estimatedDuration}` : ""}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {sig.versionNumber && (
                          <span className="px-2 py-0.5 rounded bg-neutral-100 dark:bg-dpx-elevated font-mono text-[10px] text-dpx-teal">
                            v{sig.versionNumber}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-neutral-100 dark:bg-dpx-elevated font-mono text-[10px] uppercase">
                          {track.replace("_", " ")}
                        </span>
                        <span className="px-2 py-0.5 rounded border border-neutral-300 dark:border-dpx-border font-mono text-[10px] uppercase font-bold">
                          {sig.workflowState ||
                            (sig.outcomeStatus === "INVALIDATED" || sig.outcomeStatus === "EXPIRED"
                              ? sig.outcomeStatus
                              : sig.status.toUpperCase())}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-dpx-teal/15 text-dpx-teal font-mono text-[10px]">
                          {sig.outcomeStatus}
                        </span>
                        {sig.lifecycleState && (
                          <span
                            className={`px-2 py-0.5 rounded border font-mono text-[10px] font-bold ${
                              sig.lifecycleState === "MISSED_ENTRY" ||
                              sig.lifecycleState === "INVALIDATED" ||
                              sig.lifecycleState === "EXPIRED"
                                ? "border-neutral-300 dark:border-dpx-border text-neutral-500 dark:text-neutral-400"
                                : sig.lifecycleState === "SL_REACHED"
                                  ? "border-red-300 dark:border-red-900 text-red-600 dark:text-red-400"
                                  : sig.lifecycleState === "TP_REACHED" ||
                                      sig.lifecycleState === "ENTRY_TRIGGERED" ||
                                      sig.lifecycleState === "ACTIVE"
                                    ? "border-emerald-300 dark:border-emerald-900 text-emerald-600 dark:text-emerald-400"
                                    : "border-amber-300 dark:border-amber-900 text-amber-600 dark:text-amber-400"
                            }`}
                            title={sig.lifecycleReason ?? undefined}
                          >
                            {sig.lifecycleState}
                          </span>
                        )}
                        {sig.entryTriggered === false && sig.status === "published" && (
                          <span
                            className="px-2 py-0.5 rounded border border-amber-300 dark:border-amber-900 font-mono text-[10px] text-amber-600 dark:text-amber-400"
                            title="No fill evidence yet — TP/SL cannot be recorded for this setup."
                          >
                            NO FILL
                          </span>
                        )}
                      </div>
                      {(sig.lifecycleReason || sig.lifecycleEvidence) && (
                        <p className="mt-1 text-[10px] font-mono text-neutral-500 dark:text-neutral-400">
                          {sig.lifecycleEvidence
                            ? `last check ${new Date(sig.lifecycleEvidence.fetchedAtIso).toLocaleTimeString()} via ${sig.lifecycleEvidence.source} @ ${sig.lifecycleEvidence.price}`
                            : ""}
                          {sig.lifecycleReason ? ` — ${sig.lifecycleReason}` : ""}
                        </p>
                      )}
                    </div>

                    {/* Separated Directional vs Setup Quality & Dealing Zone Readout */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                      <span>
                        Directional:{" "}
                        <strong className="text-neutral-950 dark:text-white">
                          {sig.directionalConfidence ?? sig.confidenceScore}%
                        </strong>
                      </span>
                      {typeof sig.setupQuality === "number" && (
                        <span>
                          Setup Quality:{" "}
                          <strong
                            className={
                              sig.setupQuality >= 75
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            }
                          >
                            {sig.setupQuality}%
                          </strong>
                        </span>
                      )}
                      {sig.dealingZone && (
                        <span>
                          Spot: <strong>{sig.dealingZone.currentPriceLocation}</strong> · Entry Zone:{" "}
                          <strong>{sig.dealingZone.proposedZoneLocation || "N/A"}</strong>
                        </span>
                      )}
                      {sig.snapshotId && (
                        <span className="text-neutral-400">Snap {sig.snapshotId.slice(0, 12)}</span>
                      )}
                    </div>

                    {sig.historicalSnapshotFrozen && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                        Historical Record Frozen ({sig.historicalSnapshotFrozen.reason || "Snapshot locked"}) · Original Entry {sig.historicalSnapshotFrozen.entryZone}, SL {sig.historicalSnapshotFrozen.stopLoss}, TP1 {sig.historicalSnapshotFrozen.takeProfit1}
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 font-mono text-[11px] text-neutral-600 dark:text-neutral-300 tabular-nums">
                      <div>Entry: {sig.entryZone}</div>
                      <div>SL: {sig.stopLoss}</div>
                      <div>TP1: {sig.takeProfit1}</div>
                      <div>TP2: {sig.takeProfit2 || "—"}</div>
                      <div>TP3: {sig.takeProfit3 || "—"}</div>
                      <div>R:R: {sig.riskRewardRatio}</div>
                    </div>

                    {(sig.institutionalGate?.failedCriteria?.length || sig.dataQuality?.errors?.length || sig.dataQuality?.warnings?.length) ? (
                      <div className="rounded-lg border border-rose-500/25 bg-rose-500/5 px-2.5 py-2 text-[11px] space-y-0.5 text-rose-700 dark:text-rose-300">
                        {sig.dataQuality?.errors?.map((err, idx) => (
                          <div key={`sqe-${idx}`}>Data Error: {err}</div>
                        ))}
                        {sig.institutionalGate?.failedCriteria?.map((fail, idx) => (
                          <div key={`sqf-${idx}`}>✕ {fail}</div>
                        ))}
                        {sig.dataQuality?.warnings?.map((warn, idx) => (
                          <div key={`sqw-${idx}`} className="text-amber-600 dark:text-amber-300">
                            ⚠ {warn}
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {sig.institutionalGate?.passedCriteria?.length ? (
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-400 truncate">
                        ✓ {sig.institutionalGate.passedCriteria.slice(0, 3).join(" · ")}
                      </div>
                    ) : null}

                    {!isCryptoSignalCategory(sig.category, sig.symbol) && sig.breakevenRule && (
                      <div className="text-[11px] text-dpx-teal font-medium">
                        BE: {sig.breakevenRule}
                      </div>
                    )}

                    {(() => {
                      const wf: PublicationWorkflowState =
                        sig.workflowState ||
                        (sig.outcomeStatus === "INVALIDATED"
                          ? "INVALIDATED"
                          : sig.outcomeStatus === "EXPIRED"
                            ? "EXPIRED"
                            : sig.status === "under_review"
                              ? "UNDER_REVIEW"
                              : sig.status === "approved"
                                ? "APPROVED"
                                : sig.status === "published"
                                  ? "PUBLISHED"
                                  : sig.status === "archived"
                                    ? "ARCHIVED"
                                    : "DRAFT");
                      const isPublishedLocked = wf === "PUBLISHED" || wf === "INVALIDATED" || wf === "EXPIRED";
                      return (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {wf === "DRAFT" && (
                            <button
                              type="button"
                              onClick={() => void handleSignalTransition(sig.id, "UNDER_REVIEW")}
                              className="px-2.5 py-1 rounded-lg border border-dpx-teal/50 text-dpx-teal font-semibold cursor-pointer"
                            >
                              Send to Review
                            </button>
                          )}
                          {wf === "UNDER_REVIEW" && (
                            <button
                              type="button"
                              disabled={!canPublishSigApproved && track === "approved_signal"}
                              title={
                                canPublishSigApproved || track !== "approved_signal"
                                  ? "Approve setup for publication"
                                  : sig.publicationEligibility?.blockedReason ||
                                    `Blocked: ${effStatus} setups cannot be approved`
                              }
                              onClick={() => void handleSignalTransition(sig.id, "APPROVED")}
                              className="px-2.5 py-1 rounded-lg border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              Approve Setup
                            </button>
                          )}
                          {wf === "APPROVED" && (
                            <button
                              type="button"
                              disabled={!canPublishSigApproved && track === "approved_signal"}
                              title={
                                canPublishSigApproved || track !== "approved_signal"
                                  ? "Publish Approved Signal"
                                  : sig.publicationEligibility?.blockedReason ||
                                    `Blocked: ${effStatus} setups cannot publish as Approved Signal`
                              }
                              onClick={() => void handleSignalTransition(sig.id, "PUBLISHED")}
                              className="px-2.5 py-1 rounded-lg bg-dpx-teal text-black font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {canPublishSigApproved || track !== "approved_signal"
                                ? "Publish Signal"
                                : "Signal Publish Blocked"}
                            </button>
                          )}
                          {wf === "PUBLISHED" && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleSignalTransition(
                                    sig.id,
                                    "INVALIDATED",
                                    "Marked invalidated by admin"
                                  )
                                }
                                className="px-2 py-1 rounded-lg border border-rose-500/40 text-rose-500 text-[10px] font-mono cursor-pointer"
                              >
                                Mark Invalidated
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleSignalTransition(
                                    sig.id,
                                    "EXPIRED",
                                    "Marked expired by admin"
                                  )
                                }
                                className="px-2 py-1 rounded-lg border border-amber-500/40 text-amber-500 text-[10px] font-mono cursor-pointer"
                              >
                                Mark Expired
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSignalTransition(sig.id, "ARCHIVED")}
                                className="px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-dpx-border cursor-pointer"
                              >
                                Archive
                              </button>
                            </>
                          )}
                          {(["TP_HIT", "SL_HIT", "CLOSED"] as const).map((out) => (
                            <button
                              key={out}
                              type="button"
                              onClick={() => void handleSignalQuickPatch(sig.id, { outcomeStatus: out })}
                              className="px-2 py-1 rounded-lg border border-neutral-300 dark:border-dpx-border text-[10px] font-mono cursor-pointer hover:border-dpx-teal"
                            >
                              Mark {out}
                            </button>
                          ))}
                          <button
                            type="button"
                            disabled={isPublishedLocked}
                            title={
                              isPublishedLocked
                                ? "Published/frozen historical signals cannot have geometry overwritten"
                                : "Edit draft/review setup"
                            }
                            onClick={() => {
                              const sigIsCrypto = isCryptoSignalCategory(sig.category, sig.symbol);
                              setEditingSignalId(sig.id);
                              setSigSymbol(sig.symbol);
                              setSigCategory(sig.category);
                              setSigDirection(sig.direction);
                              setSigTimeframe(sig.timeframe);
                              setSigTier(sig.tier);
                              setSigConfidence(sig.directionalConfidence ?? sig.confidenceScore);
                              setSigPublicationTrack(
                                sig.publicationTrack || (sig.status === "draft" ? "private_review" : "approved_signal")
                              );
                              setSigAnalysisStatus(sig.analysisStatus);
                              setSigSetupQuality(sig.setupQuality);
                              setSigInstitutionalGate(sig.institutionalGate);
                              setSigDataQuality(sig.dataQuality);
                              setSigDealingZone(sig.dealingZone);
                              setSigPublicationEligibility(sig.publicationEligibility);
                              setSigEntry(sig.entryZone);
                              setSigSl(sig.stopLoss);
                              setSigTp1(sig.takeProfit1);
                              setSigTp2(sig.takeProfit2 || "");
                              setSigTp3(sig.takeProfit3 || "");
                              setSigLeverage(sigIsCrypto ? sig.leverage || "" : "");
                              setSigBreakevenRule(
                                !sigIsCrypto
                                  ? sig.breakevenRule ||
                                      buildDefaultBreakevenRule(sig.entryZone, sig.takeProfit1)
                                  : ""
                              );
                              setSigCapitalPct(sig.capitalAllocationPct || "");
                              setSigExecutionNote(sig.executionNote || DEFAULT_SIGNAL_EXECUTION_NOTE);
                              setSigDuration(sig.estimatedDuration || "1–4 hours");
                              setSigIsLongTerm(Boolean(sig.isLongTermSetup));
                              setSigRr(sig.riskRewardRatio);
                              setSigInvalidation(sig.invalidationLevel);
                              setSigSummary(sig.previewSummary);
                              setSigContext(sig.marketContext);
                              setSigEdu(sig.educationalExplanation);
                              setSigEvidence(sig.ictSmcEvidence.join("\n"));
                              setSigChartUrl(sig.chartImageUrl || "");
                            }}
                            className="px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-dpx-border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            {isPublishedLocked ? "Locked (Frozen)" : "Edit"}
                          </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSignal(sig.id)}
                        className="px-2 py-1 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer ml-auto"
                      >
                        Delete
                      </button>
                    </div>
                      );
                    })()}
                  </div>
                );
              })
            )}
          </div>
        </div>
        </div>
      )}

      {/* MODULE 4: ACADEMY & LIVE CLASSES CMS */}
      {moduleTab === "academy" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={handleCreateCourse}
              className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-3"
            >
              <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                Create Course
              </h3>
              <input
                type="text"
                required
                value={cTitle}
                onChange={(e) => setCTitle(e.target.value)}
                placeholder="Course title (e.g., ICT Market Structure)"
                className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={cCategory}
                  onChange={(e) => setCCategory(e.target.value as AcademyCourseSummary["category"])}
                  className="min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                >
                  {(["Trading Basics", "ICT Concepts", "Risk Management", "Market Structure", "Psychology", "Crypto & Forex"] as const).map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
                <select
                  value={cLevel}
                  onChange={(e) => setCLevel(e.target.value as AcademyCourseSummary["level"])}
                  className="min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                >
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
                </select>
                <select
                  value={cTier}
                  onChange={(e) => setCTier(e.target.value as "free" | "premium")}
                  className="min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                >
                  <option value="free">Free</option>
                  <option value="premium">Premium</option>
                </select>
                <input
                  type="number"
                  min={10}
                  value={cXp}
                  onChange={(e) => setCXp(Number(e.target.value) || 120)}
                  placeholder="XP Reward"
                  className="min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono"
                />
              </div>
              <textarea
                rows={2}
                value={cDesc}
                onChange={(e) => setCDesc(e.target.value)}
                placeholder="Course description..."
                className="w-full p-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
              />
              <div className="flex flex-wrap items-center gap-2">
                <label className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated text-xs font-semibold cursor-pointer hover:border-dpx-teal">
                  {uploadingCourseCover ? <Loader2 className="w-3.5 h-3.5 animate-spin text-dpx-teal" /> : <ImagePlus className="w-3.5 h-3.5 text-dpx-teal" />}
                  {uploadingCourseCover ? "Uploading..." : cCoverUrl ? "Cover Attached" : "Upload Course Cover"}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingCourseCover}
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      setUploadingCourseCover(true);
                      uploadMediaFromDevice(file, "image")
                        .then((asset) => setCCoverUrl(asset.url))
                        .catch((err) => setError(err instanceof Error ? err.message : String(err)))
                        .finally(() => setUploadingCourseCover(false));
                    }}
                  />
                </label>
                {cCoverUrl && (
                  <button
                    type="button"
                    onClick={() => setCCoverUrl("")}
                    className="text-xs text-rose-500 hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              {cCoverUrl && (
                <img
                  src={cCoverUrl}
                  alt="Course cover preview"
                  className="max-h-28 w-full object-cover rounded-xl border border-neutral-200 dark:border-dpx-border"
                />
              )}
              <button
                type="submit"
                disabled={uploadingCourseCover}
                className="w-full min-h-[38px] rounded-xl bg-dpx-teal text-black font-semibold cursor-pointer disabled:opacity-50"
              >
                Publish Course
              </button>
            </form>

            <form
              onSubmit={handleCreateClass}
              className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-3"
            >
              <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                Schedule Upcoming Live Class
              </h3>
              <input
                type="text"
                required
                value={clsTitle}
                onChange={(e) => setClsTitle(e.target.value)}
                placeholder="Class title (e.g., ICT Market Structure)"
                className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
              />
              <input
                type="text"
                value={clsTopic}
                onChange={(e) => setClsTopic(e.target.value)}
                placeholder="Topic / Session focus"
                className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="datetime-local"
                  value={clsScheduledAt}
                  onChange={(e) => setClsScheduledAt(e.target.value)}
                  className="min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                />
                <select
                  value={clsTier}
                  onChange={(e) => setClsTier(e.target.value as "free" | "premium")}
                  className="min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                >
                  <option value="free">Free</option>
                  <option value="premium">Premium</option>
                </select>
              </div>
              <input
                type="url"
                value={clsJoinUrl}
                onChange={(e) => setClsJoinUrl(e.target.value)}
                placeholder="Zoom / YouTube Live Join URL (optional)"
                className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
              />
              <button
                type="submit"
                className="w-full min-h-[38px] rounded-xl bg-dpx-teal text-black font-semibold cursor-pointer"
              >
                Schedule Class
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                  Courses ({courses.length})
                </h3>
                {courses.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedCourseIds((prev) =>
                          prev.length === courses.length ? [] : courses.map((c) => c.id)
                        )
                      }
                      className="px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-dpx-border text-[11px] font-semibold hover:border-dpx-teal cursor-pointer"
                    >
                      {selectedCourseIds.length === courses.length ? "Clear Selection" : "Select All"}
                    </button>
                    {selectedCourseIds.length > 0 && (
                      <button
                        type="button"
                        disabled={bulkDeletingCourses}
                        onClick={() => void handleBulkDeleteCourses()}
                        className="px-3 py-1 rounded-lg bg-rose-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      >
                        <Trash2 className="w-3 h-3" />
                        {bulkDeletingCourses
                          ? "Deleting..."
                          : `Delete Selected (${selectedCourseIds.length})`}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {courses.length === 0 ? (
                <p className="text-neutral-500">Create your first course to add modules and lessons.</p>
              ) : (
                <>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {courses.map((c) => {
                      const checked = selectedCourseIds.includes(c.id);
                      const isActive = selectedCourseId === c.id;
                      return (
                        <div
                          key={c.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border transition ${
                            isActive
                              ? "border-dpx-teal bg-dpx-teal/10"
                              : "border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated/60 hover:border-neutral-300 dark:hover:border-neutral-700"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => toggleSelectCourseId(c.id)}
                              aria-label={`Select ${c.title}`}
                              className={`w-4.5 h-4.5 rounded border flex items-center justify-center shrink-0 cursor-pointer transition ${
                                checked
                                  ? "bg-dpx-teal border-dpx-teal text-black"
                                  : "border-neutral-400 dark:border-neutral-600"
                              }`}
                            >
                              {checked && <Check className="w-3 h-3 stroke-[3]" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedCourseId(c.id)}
                              className="text-left min-w-0 flex-1 cursor-pointer"
                            >
                              <div className="font-semibold text-neutral-950 dark:text-white truncate">
                                {c.title}
                              </div>
                              <div className="text-[11px] text-neutral-500">
                                {c.category} · {c.accessTier.toUpperCase()} · {c.lessonCount} lessons
                              </div>
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCourse(c.id)}
                            className="px-2.5 py-1 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <form onSubmit={handleCreateModule} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-neutral-200 dark:border-dpx-border">
                    <input
                      type="text"
                      required
                      value={mTitle}
                      onChange={(e) => setMTitle(e.target.value)}
                      placeholder="New module title..."
                      className="min-h-[36px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                    />
                    <input
                      type="text"
                      value={mDesc}
                      onChange={(e) => setMDesc(e.target.value)}
                      placeholder="Module summary"
                      className="min-h-[36px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                    />
                    <button
                      type="submit"
                      className="min-h-[36px] rounded-xl bg-neutral-950 dark:bg-dpx-elevated text-white font-semibold cursor-pointer"
                    >
                      + Add Module
                    </button>
                  </form>

                  {courseModules.length > 0 && (
                    <form onSubmit={handleCreateLesson} className="space-y-2.5 pt-2 border-t border-neutral-200 dark:border-dpx-border">
                      <div className="font-semibold text-neutral-950 dark:text-white">
                        Add Lesson to Module
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={lModuleId}
                          onChange={(e) => setLModuleId(e.target.value)}
                          className="min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                        >
                          {courseModules.map((m) => (
                            <option key={m.id} value={m.id}>{m.title}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          required
                          value={lTitle}
                          onChange={(e) => setLTitle(e.target.value)}
                          placeholder="Lesson title"
                          className="min-h-[36px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                        />
                        <div className="flex items-center gap-2 min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated">
                          <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer flex-1 truncate">
                            {uploadingLessonVideo ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-dpx-teal shrink-0" />
                            ) : (
                              <Video className="w-3.5 h-3.5 text-dpx-teal shrink-0" />
                            )}
                            <span className="truncate">
                              {uploadingLessonVideo
                                ? "Uploading lesson video..."
                                : lVideoUrl
                                  ? "Device video attached"
                                  : "Upload Lesson Video (optional)"}
                            </span>
                            <input
                              type="file"
                              accept="video/*"
                              disabled={uploadingLessonVideo}
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = "";
                                if (!file) return;
                                setUploadingLessonVideo(true);
                                uploadMediaFromDevice(file, "video")
                                  .then((asset) => setLVideoUrl(asset.url))
                                  .catch((err) => setError(err instanceof Error ? err.message : String(err)))
                                  .finally(() => setUploadingLessonVideo(false));
                              }}
                            />
                          </label>
                          {lVideoUrl && (
                            <button
                              type="button"
                              onClick={() => setLVideoUrl("")}
                              className="text-[11px] text-rose-500 hover:underline cursor-pointer shrink-0"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={1}
                            value={lDuration}
                            onChange={(e) => setLDuration(Number(e.target.value) || 10)}
                            className="w-20 min-h-[36px] px-2 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono"
                          />
                          <span className="text-neutral-500">min</span>
                          <label className="inline-flex items-center gap-1.5 ml-auto cursor-pointer">
                            <input
                              type="checkbox"
                              checked={lFreePreview}
                              onChange={(e) => setLFreePreview(e.target.checked)}
                            />
                            Free Preview
                          </label>
                        </div>
                      </div>
                      <input
                        type="text"
                        value={lSummary}
                        onChange={(e) => setLSummary(e.target.value)}
                        placeholder="Short lesson summary..."
                        className="w-full min-h-[36px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                      />
                      <textarea
                        rows={3}
                        value={lMarkdown}
                        onChange={(e) => setLMarkdown(e.target.value)}
                        placeholder="Lesson study guide / markdown content..."
                        className="w-full p-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                      />
                      <button
                        type="submit"
                        className="min-h-[38px] px-4 rounded-xl bg-dpx-teal text-black font-semibold cursor-pointer"
                      >
                        Publish Lesson
                      </button>
                    </form>
                  )}

                  {openQuestions.length > 0 && (
                    <div className="pt-3 border-t border-neutral-200 dark:border-dpx-border space-y-2">
                      <div className="font-semibold text-dpx-teal">
                        Pending Student Lesson Questions ({openQuestions.length})
                      </div>
                      {openQuestions.map((q) => (
                        <div key={q.id} className="p-3 rounded-xl bg-neutral-50 dark:bg-dpx-elevated space-y-2">
                          <div className="font-semibold text-neutral-950 dark:text-white">
                            {q.userName} on {q.lessonTitle}:
                          </div>
                          <p className="text-neutral-700 dark:text-neutral-300">{q.question}</p>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={answerDrafts[q.id] || ""}
                              onChange={(e) =>
                                setAnswerDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                              }
                              placeholder="Write official answer..."
                              className="flex-1 min-h-[34px] px-2.5 rounded-lg border border-neutral-300 dark:border-dpx-border bg-transparent"
                            />
                            <button
                              type="button"
                              onClick={() => void handleAnswerLessonQuestion(q.id)}
                              className="px-3 rounded-lg bg-dpx-teal text-black font-semibold cursor-pointer"
                            >
                              Reply
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {courseLessons.length > 0 && (
                    <div className="pt-3 border-t border-neutral-200 dark:border-dpx-border space-y-2">
                      <div className="font-semibold text-neutral-950 dark:text-white">
                        Lessons in Selected Course ({courseLessons.length})
                      </div>
                      <div className="space-y-1.5 max-h-56 overflow-y-auto">
                        {courseLessons.map((les) => (
                          <div
                            key={les.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-neutral-50 dark:bg-dpx-elevated"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-neutral-950 dark:text-white truncate">
                                {les.title}
                              </div>
                              <div className="text-[11px] text-neutral-500">
                                {les.durationMinutes} min {les.videoUrl ? "· Video attached" : "· Text lesson"}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={deletingItemId === les.id}
                              onClick={() => void handleDeleteAcademyLesson(les.id)}
                              className="px-2.5 py-1 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3 h-3" />
                              Delete
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {classes.length > 0 && (
              <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-2">
                <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                  Scheduled Classes ({classes.length})
                </h3>
                {classes.map((cls) => (
                  <div key={cls.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-neutral-100 dark:border-dpx-border last:border-0">
                    <div>
                      <div className="font-semibold text-neutral-950 dark:text-white">{cls.title}</div>
                      <div className="text-[11px] text-neutral-500">
                        {new Date(cls.scheduledAt).toLocaleString()} · {cls.accessTier}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void apiRequest(`/api/admin/academy/classes/${encodeURIComponent(cls.id)}`, "DELETE").then(
                          () => loadAllAdminData(true)
                        )
                      }
                      className="text-rose-500 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODULE 5: CHANNELS & MODERATION */}
      {moduleTab === "moderation" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleCreateSpace}
            className="lg:col-span-5 rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-3 h-fit"
          >
            <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
              Create Community Channel
            </h3>
            <input
              type="text"
              required
              value={spaceName}
              onChange={(e) => setSpaceName(e.target.value)}
              placeholder="Channel name..."
              className="w-full min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={spaceCategory}
                onChange={(e) => setSpaceCategory(e.target.value as typeof spaceCategory)}
                className="min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
              >
                {(["General", "Learning", "Market Analysis", "Announcements", "Success Stories", "Premium"] as const).map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
              <select
                value={spaceTier}
                onChange={(e) => setSpaceTier(e.target.value as "all" | "premium")}
                className="min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
              >
                <option value="all">Visible: All Members</option>
                <option value="premium">Visible: Premium Only</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                Who Can Send Messages
              </label>
              <select
                value={spacePerm}
                onChange={(e) => setSpacePerm(e.target.value as CommunityPostPermission)}
                className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
              >
                <option value="all">All Verified Members</option>
                <option value="premium">Premium / VIP &amp; Staff Only</option>
                <option value="free">Free Students &amp; Staff Only</option>
                <option value="staff">Staff / Admins / CEO Only</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label className="flex-1 min-h-[36px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated text-xs font-semibold cursor-pointer hover:border-dpx-teal">
                {uploadingSpaceAvatar ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-dpx-teal" />
                ) : (
                  <ImagePlus className="w-3.5 h-3.5 text-dpx-teal" />
                )}
                {uploadingSpaceAvatar ? "Uploading PFP..." : spaceAvatarUrl ? "Channel PFP Ready" : "Upload Channel PFP"}
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingSpaceAvatar}
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    setUploadingSpaceAvatar(true);
                    uploadMediaFromDevice(file, "image")
                      .then((asset) => setSpaceAvatarUrl(asset.url))
                      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
                      .finally(() => setUploadingSpaceAvatar(false));
                  }}
                />
              </label>
              {spaceAvatarUrl && (
                <img src={spaceAvatarUrl} alt="PFP preview" className="w-9 h-9 rounded-full object-cover border border-dpx-teal" />
              )}
            </div>
            <textarea
              rows={2}
              value={spaceDesc}
              onChange={(e) => setSpaceDesc(e.target.value)}
              placeholder="Channel description..."
              className="w-full p-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
            />
            <button
              type="submit"
              disabled={uploadingSpaceAvatar}
              className="w-full min-h-[38px] rounded-xl bg-dpx-teal text-black font-semibold cursor-pointer disabled:opacity-50"
            >
              Create Channel
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            {/* Existing Channels Editor (PFP, Description, Messaging Permissions) */}
            <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                  Manage Channels — PFP, Description &amp; Permissions ({communitySpaces.length})
                </h3>
              </div>

              {editingSpaceId && (
                <form
                  onSubmit={handleSaveEditSpace}
                  className="p-3.5 rounded-xl border border-dpx-teal/40 bg-dpx-teal/5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-neutral-950 dark:text-white">
                      Editing #{editSpaceName}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingSpaceId(null)}
                      className="text-xs text-neutral-500 hover:text-neutral-950 dark:hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {editSpaceAvatar ? (
                      <img
                        src={editSpaceAvatar}
                        alt={editSpaceName}
                        className="w-12 h-12 rounded-full object-cover border border-dpx-teal shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-dpx-teal/20 text-dpx-teal font-bold flex items-center justify-center shrink-0">
                        {editSpaceName.slice(0, 2).toUpperCase() || "#"}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="min-h-[34px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated text-xs font-semibold cursor-pointer hover:border-dpx-teal">
                        {uploadingEditSpaceAvatar ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-dpx-teal" />
                        ) : (
                          <ImagePlus className="w-3.5 h-3.5 text-dpx-teal" />
                        )}
                        {uploadingEditSpaceAvatar ? "Uploading..." : "Change Channel PFP"}
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingEditSpaceAvatar}
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            if (!file) return;
                            setUploadingEditSpaceAvatar(true);
                            uploadMediaFromDevice(file, "image")
                              .then((asset) => setEditSpaceAvatar(asset.url))
                              .catch((err) => setError(err instanceof Error ? err.message : String(err)))
                              .finally(() => setUploadingEditSpaceAvatar(false));
                          }}
                        />
                      </label>
                      {editSpaceAvatar && (
                        <button
                          type="button"
                          onClick={() => setEditSpaceAvatar("")}
                          className="text-xs text-rose-500 hover:underline cursor-pointer"
                        >
                          Remove PFP
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={editSpaceName}
                      onChange={(e) => setEditSpaceName(e.target.value)}
                      placeholder="Channel title"
                      className="min-h-[36px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                    />
                    <select
                      value={editSpaceTier}
                      onChange={(e) => setEditSpaceTier(e.target.value as "all" | "premium")}
                      className="min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                    >
                      <option value="all">Visible: All Members</option>
                      <option value="premium">Visible: Premium Only</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                      Who Can Send Messages in This Channel
                    </label>
                    <select
                      value={editSpacePerm}
                      onChange={(e) => setEditSpacePerm(e.target.value as CommunityPostPermission)}
                      className="w-full min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                    >
                      <option value="all">All Verified Members</option>
                      <option value="premium">Premium / VIP &amp; Staff Only</option>
                      <option value="free">Free Students &amp; Staff Only</option>
                      <option value="staff">Staff / Admins / CEO Only</option>
                    </select>
                  </div>

                  <textarea
                    rows={2}
                    value={editSpaceDesc}
                    onChange={(e) => setEditSpaceDesc(e.target.value)}
                    placeholder="Channel description..."
                    className="w-full p-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                  />

                  <input
                    type="text"
                    value={editSpaceNotice}
                    onChange={(e) => setEditSpaceNotice(e.target.value)}
                    placeholder="Pinned notice / channel rules (optional)..."
                    className="w-full min-h-[36px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                  />

                  <button
                    type="submit"
                    disabled={savingSpace || uploadingEditSpaceAvatar}
                    className="min-h-[36px] px-4 rounded-xl bg-dpx-teal text-black font-bold cursor-pointer disabled:opacity-60"
                  >
                    {savingSpace ? "Saving..." : "Save Channel Changes"}
                  </button>
                </form>
              )}

              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {communitySpaces.map((spc) => (
                  <div
                    key={spc.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated/50"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {spc.avatarUrl ? (
                        <img
                          src={spc.avatarUrl}
                          alt={spc.name}
                          className="w-10 h-10 rounded-full object-cover shrink-0 border border-neutral-200 dark:border-dpx-border"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-dpx-teal/15 text-dpx-teal font-bold flex items-center justify-center shrink-0">
                          {spc.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-neutral-950 dark:text-white truncate">
                            {spc.name}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-neutral-200/70 dark:bg-dpx-surface text-[10px] font-mono uppercase">
                            Send: {spc.postPermission}
                          </span>
                          {spc.accessTier === "premium" && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 text-[10px] font-mono uppercase inline-flex items-center gap-0.5">
                              <Lock className="w-2.5 h-2.5" /> VIP
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-neutral-500 truncate">
                          {spc.description || "No description"}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditSpace(spc)}
                      className="px-3 py-1.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-surface font-semibold inline-flex items-center gap-1 hover:border-dpx-teal cursor-pointer shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-dpx-teal" />
                      Edit
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                Reported Content Queue ({reports.length})
              </h3>
              {reports.length === 0 ? (
                <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-8 text-center text-neutral-500">
                  No reported messages or videos.
                </div>
              ) : (
                reports.map((rep) => (
                  <div key={rep.id} className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-neutral-950 dark:text-white">
                        {rep.targetType.replace(/_/g, " ")} · Reported by {rep.reporterName}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-dpx-elevated font-mono text-[10px] uppercase">
                        {rep.status}
                      </span>
                    </div>
                    <div className="text-neutral-700 dark:text-neutral-300">Reason: {rep.reason}</div>
                    {rep.snippet && (
                      <div className="p-2 rounded-lg bg-neutral-50 dark:bg-dpx-elevated text-[11px] text-neutral-500">
                        “{rep.snippet}”
                      </div>
                    )}
                    {rep.status === "open" && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <input
                          type="text"
                          value={reportNotes[rep.id] || ""}
                          onChange={(e) => setReportNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))}
                          placeholder="Resolution note..."
                          className="flex-1 min-h-[34px] px-2.5 rounded-lg border border-neutral-300 dark:border-dpx-border bg-transparent"
                        />
                        <button
                          type="button"
                          onClick={() => void handleResolveReport(rep.id, "resolved")}
                          className="px-3 rounded-lg bg-dpx-teal text-black font-semibold cursor-pointer"
                        >
                          Resolve
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResolveReport(rep.id, "dismissed")}
                          className="px-3 rounded-lg border border-neutral-300 dark:border-dpx-border cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODULE 6: DPX TEAM & SUPPORT INBOX */}
      {moduleTab === "support_inbox" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 space-y-4">
            <form
              onSubmit={handleUpdateStaffAvailability}
              className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-3"
            >
              <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                Your DPX Team Directory Card
              </h3>
              <input
                type="text"
                value={teamTitle}
                onChange={(e) => setTeamTitle(e.target.value)}
                placeholder="Title (e.g., Head of ICT Mentorship)"
                className="w-full min-h-[36px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
              />
              <select
                value={teamAvailability}
                onChange={(e) => setTeamAvailability(e.target.value as "Online" | "Away" | "Offline")}
                className="w-full min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
              >
                <option value="Online">Online</option>
                <option value="Away">Away</option>
                <option value="Offline">Offline</option>
              </select>
              <textarea
                rows={2}
                value={teamBio}
                onChange={(e) => setTeamBio(e.target.value)}
                placeholder="Short public mentor/staff bio..."
                className="w-full p-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
              />
              <button type="submit" className="w-full min-h-[36px] rounded-xl bg-dpx-teal text-black font-semibold cursor-pointer">
                Update Team Status
              </button>
            </form>

            <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-3 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 px-1">
                Student Support &amp; Team Inbox ({inboxThreads.length})
              </div>
              {inboxThreads.length === 0 ? (
                <p className="p-3 text-neutral-500">No student support threads yet.</p>
              ) : (
                inboxThreads.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => setActiveThreadId(th.id)}
                    className={`w-full text-left p-2.5 rounded-xl transition cursor-pointer ${
                      activeThreadId === th.id
                        ? "bg-dpx-teal/15 border border-dpx-teal/30"
                        : "hover:bg-neutral-100 dark:hover:bg-dpx-elevated"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-neutral-950 dark:text-white truncate">
                        {th.peer?.displayName || "Student"}
                      </span>
                      <span className="text-[10px] font-mono text-dpx-teal uppercase">
                        {th.department || "Support"}
                      </span>
                    </div>
                    <div className="text-[11px] text-neutral-500 truncate">
                      {th.lastMessageText || "No messages"}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-8 rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface flex flex-col min-h-[420px]">
            {!activeThreadId ? (
              <div className="m-auto text-neutral-500 p-8 text-center">
                Select a conversation on the left to reply as DPX Staff.
              </div>
            ) : (
              <>
                <div className="p-4 border-b border-neutral-200 dark:border-dpx-border font-semibold text-neutral-950 dark:text-white">
                  Staff Support Conversation
                </div>
                <div className="flex-1 p-4 space-y-2.5 overflow-y-auto max-h-[380px]">
                  {threadMessages.map((m) => {
                    const isMe = m.senderId === currentUser.id;
                    return (
                      <div key={m.id} className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}>
                        <div className="text-[10px] text-neutral-500 mb-0.5">
                          {m.senderName} · {formatRoleLabel(m.senderRole)}
                        </div>
                        <div
                          className={`max-w-[80%] px-3.5 py-2 rounded-2xl text-xs ${
                            isMe
                              ? "bg-dpx-teal text-black"
                              : "bg-neutral-100 dark:bg-dpx-elevated text-neutral-950 dark:text-white"
                          }`}
                        >
                          {m.text}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <form onSubmit={handleSendInboxReply} className="p-3 border-t border-neutral-200 dark:border-dpx-border flex gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Reply to student..."
                    className="flex-1 min-h-[38px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                  />
                  <button
                    type="submit"
                    className="min-h-[38px] px-4 rounded-xl bg-dpx-teal text-black font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODULE 7: USERS, 6-ROLE GOVERNANCE & PAYSTACK LEDGER */}
      {moduleTab === "users_billing" && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface overflow-hidden">
            <div className="p-4 border-b border-neutral-200 dark:border-dpx-border flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, @handle, or email..."
                  className="w-full min-h-[38px] rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent pl-9 pr-3 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {[
                  { id: "all", label: `All Users (${overview?.users.length ?? 0})` },
                  { id: "staff", label: "Staff" },
                  { id: "investor", label: "Investors" },
                  { id: "premium", label: "Premium" },
                  { id: "free", label: "Free" },
                  { id: "muted", label: `Muted (${stats?.mutedCount ?? 0})` },
                  { id: "banned", label: `Banned (${stats?.bannedCount ?? 0})` },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRoleFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      roleFilter === f.id
                        ? "bg-dpx-teal text-black"
                        : "bg-neutral-100 dark:bg-dpx-elevated text-neutral-600 dark:text-neutral-300"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => void loadAllAdminData(true)}
                  className="ml-1 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-dpx-border text-xs font-semibold hover:border-dpx-teal cursor-pointer"
                >
                  Retry Sync
                </button>
              </div>
            </div>

            {!isSuperAdmin && (
              <div className="px-4 py-2.5 border-b border-neutral-200 dark:border-dpx-border bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                Only Super Admin can change user roles. Staff can verify emails and manage memberships.
              </div>
            )}

            {isExecutive && selectedUserIds.length > 0 && (
              <div className="px-4 py-3 border-b border-rose-500/30 bg-rose-500/10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-rose-600 dark:text-rose-300">
                  <UserX className="w-4 h-4 shrink-0" />
                  <span>
                    {selectedUserIds.length} user{selectedUserIds.length === 1 ? "" : "s"} selected for bulk action
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!allFilteredUsersSelected && selectableFilteredUsers.length > 0 && (
                    <button
                      type="button"
                      onClick={toggleSelectAllFilteredUsers}
                      className="px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-dpx-border text-xs font-semibold hover:border-dpx-teal cursor-pointer"
                    >
                      Select all filtered ({selectableFilteredUsers.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedUserIds([])}
                    className="px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-dpx-border text-xs font-semibold cursor-pointer"
                  >
                    Clear selection
                  </button>
                  <button
                    type="button"
                    onClick={openBulkDeleteModal}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Selected ({selectedUserIds.length})
                  </button>
                </div>
              </div>
            )}

            {filteredUsers.length === 0 ? (
              <div className="p-8 text-center space-y-2 text-neutral-500">
                <div className="font-semibold text-neutral-900 dark:text-white">
                  {overview?.users.length ? "No users match this filter." : "Could not load registered users yet."}
                </div>
                <button
                  type="button"
                  onClick={() => void loadAllAdminData(true)}
                  className="px-4 py-1.5 rounded-xl bg-dpx-teal text-black font-bold cursor-pointer"
                >
                  Refresh Users List
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-dpx-border text-[11px] uppercase tracking-wider text-neutral-500">
                      {isExecutive && (
                        <th className="py-3 pl-4 pr-2 w-8">
                          <input
                            type="checkbox"
                            aria-label="Select all filtered users"
                            checked={allFilteredUsersSelected}
                            disabled={selectableFilteredUsers.length === 0}
                            onChange={toggleSelectAllFilteredUsers}
                            className="rounded border-neutral-300 dark:border-dpx-border accent-rose-600 cursor-pointer disabled:opacity-40"
                          />
                        </th>
                      )}
                      <th className="py-3 px-4">Member</th>
                      <th className="py-3 px-3">Role</th>
                      <th className="py-3 px-3">Verification</th>
                      <th className="py-3 px-3">Membership</th>
                      <th className="py-3 px-3 text-right">XP</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-dpx-border">
                    {filteredUsers.map((u) => {
                      const busy = busyUserId === u.id;
                      const isSelf = u.id === currentUser.id;
                      const canModerateTarget = !isSelf && (u.role !== "super_admin" || isSuperAdmin);
                      const isSelected = selectedUserIds.includes(u.id);
                      return (
                        <tr
                          key={u.id}
                          className={`hover:bg-neutral-50 dark:hover:bg-dpx-elevated/40 ${
                            isSelected
                              ? "bg-rose-500/10"
                              : u.isBanned
                                ? "bg-rose-500/5"
                                : u.isMuted
                                  ? "bg-amber-500/5"
                                  : ""
                          }`}
                        >
                          {isExecutive && (
                            <td className="py-3 pl-4 pr-2">
                              <input
                                type="checkbox"
                                aria-label={`Select ${u.displayName}`}
                                checked={isSelected}
                                disabled={!canModerateTarget || busy}
                                onChange={() => toggleSelectUserId(u.id)}
                                title={
                                  !canModerateTarget
                                    ? isSelf
                                      ? "You cannot delete your own account"
                                      : "Protected Super Admin account"
                                    : `Select ${u.displayName}`
                                }
                                className="rounded border-neutral-300 dark:border-dpx-border accent-rose-600 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                              />
                            </td>
                          )}
                          <td className="py-3 px-4">
                            <div className="font-semibold text-neutral-950 dark:text-white inline-flex items-center gap-1.5 flex-wrap">
                              <span>{u.displayName}</span>
                              <RoleBadge
                                role={u.role}
                                membershipTier={u.membershipTier}
                                premiumExpiresAt={u.premiumExpiresAt}
                              />
                              {u.isBanned && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-500 font-mono text-[10px] font-bold">
                                  BANNED
                                </span>
                              )}
                              {u.isMuted && !u.isBanned && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 font-mono text-[10px] font-bold">
                                  MUTED
                                </span>
                              )}
                              {isSelf && <span className="text-dpx-teal font-mono text-[11px]">(You)</span>}
                            </div>
                            <div className="text-[11px] text-neutral-500">
                              @{u.handle} · {u.email}
                            </div>
                            {(u.banReason || u.muteReason) && (
                              <div className="text-[10px] text-neutral-400 mt-0.5">
                                {u.isBanned && u.banReason ? `Ban reason: ${u.banReason}` : ""}
                                {u.isMuted && u.muteReason
                                  ? `Mute: ${u.muteReason}${
                                      u.mutedUntil ? ` (until ${new Date(u.mutedUntil).toLocaleDateString()})` : ""
                                    }`
                                  : ""}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <select
                              disabled={busy || isSelf || !isSuperAdmin}
                              title={!isSuperAdmin ? "Only Super Admin can reassign roles" : undefined}
                              value={u.role}
                              onChange={(e) => void handleSetRole(u, e.target.value as UserRole)}
                              className="min-h-[32px] px-2 rounded-lg border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated text-xs disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                              {ALL_ROLES.map((r) => (
                                <option key={r} value={r}>{formatRoleLabel(r)}</option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {u.emailVerified ? (
                              <span className="text-emerald-500 font-semibold">Verified</span>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleAdminVerifyEmail(u)}
                                className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-500 font-semibold hover:bg-amber-500/25 cursor-pointer"
                              >
                                Verify Email
                              </button>
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className={u.membershipTier === "premium" ? "text-dpx-teal font-semibold" : "text-neutral-500"}>
                              {u.membershipTier === "premium" ? "Premium" : "Free"}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleAdjustUserXp(u, -50)}
                                title="Subtract 50 XP"
                                className="w-5 h-5 rounded border border-neutral-300 dark:border-dpx-border text-[10px] hover:border-dpx-teal cursor-pointer disabled:opacity-40"
                              >
                                -
                              </button>
                              <span className="min-w-[36px] text-center">{u.xpPoints}</span>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleAdjustUserXp(u, 50)}
                                title="Award +50 XP"
                                className="w-5 h-5 rounded border border-neutral-300 dark:border-dpx-border text-[10px] hover:border-dpx-teal cursor-pointer disabled:opacity-40"
                              >
                                +
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleMembershipAction(u, "grant", 1)}
                                className="px-2.5 py-1 rounded-lg bg-dpx-teal text-black font-semibold cursor-pointer disabled:opacity-50"
                              >
                                +1 Mo
                              </button>
                              {u.membershipTier === "premium" && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleMembershipAction(u, "revoke")}
                                  className="px-2 py-1 rounded-lg border border-neutral-300 dark:border-dpx-border text-rose-500 cursor-pointer disabled:opacity-50"
                                >
                                  Revoke
                                </button>
                              )}
                              {canModerateTarget && (
                                <>
                                  {u.isMuted ? (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleSubmitMute(u, false)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10 cursor-pointer disabled:opacity-50"
                                      title="Unmute account"
                                    >
                                      <Volume2 className="w-3 h-3" />
                                      Unmute
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => {
                                        setMuteTarget(u);
                                        setMuteDurationHours(24);
                                        setMuteReason("");
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-amber-500/40 text-amber-500 hover:bg-amber-500/10 cursor-pointer disabled:opacity-50"
                                      title="Mute account from posting/messaging"
                                    >
                                      <VolumeX className="w-3 h-3" />
                                      Mute
                                    </button>
                                  )}
                                  {isExecutive &&
                                    (u.isBanned ? (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void handleSubmitBan(u, false)}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10 cursor-pointer disabled:opacity-50"
                                        title="Unban user"
                                      >
                                        Unban
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => {
                                          setBanTarget(u);
                                          setBanReason("");
                                        }}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 cursor-pointer disabled:opacity-50"
                                        title="Ban user from signing in"
                                      >
                                        <Ban className="w-3 h-3" />
                                        Ban
                                      </button>
                                    ))}
                                  {isExecutive && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => {
                                        setDeleteUserTarget(u);
                                        setDeleteConfirmText("");
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-600/15 border border-rose-500/40 text-rose-500 hover:bg-rose-600 hover:text-white cursor-pointer disabled:opacity-50 transition"
                                      title="Permanently delete user"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      Delete
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Paystack Ledger (Executive Admin Only) */}
          {isExecutive && (
            <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-3">
              <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                Paystack Subscription Transactions ({transactions.length})
              </h3>
              {transactions.length === 0 ? (
                <p className="text-neutral-500">No Paystack transactions recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-neutral-200 dark:border-dpx-border text-[11px] uppercase text-neutral-500">
                        <th className="py-2 pr-3">Reference</th>
                        <th className="py-2 px-3">Student</th>
                        <th className="py-2 px-3">Amount</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 pl-3">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 dark:divide-dpx-border">
                      {transactions.map((tx) => (
                        <tr key={tx.id}>
                          <td className="py-2 pr-3 font-mono text-[11px]">{tx.reference}</td>
                          <td className="py-2 px-3">{tx.userName} ({tx.userEmail})</td>
                          <td className="py-2 px-3 font-mono tabular-nums">₦{tx.amountNgn.toLocaleString()}</td>
                          <td className="py-2 px-3 uppercase font-mono text-[11px]">{tx.status}</td>
                          <td className="py-2 pl-3 font-mono text-[11px] text-neutral-500">
                            {tx.createdAt.slice(0, 10)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODULE 7B: UNIVERSAL MEDIA & CONTENT DELETE MANAGER */}
      {moduleTab === "media_delete" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-bold text-neutral-950 dark:text-white flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-rose-500" />
                Media &amp; Content Delete Manager
              </h2>
              <p className="text-[11px] text-neutral-500 dark:text-dpx-muted">
                Preview and permanently delete any uploaded video, image, voice note, 24h note, Stream clip, community post, Success Story, or Academy lesson.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={mediaSearch}
                onChange={(e) => setMediaSearch(e.target.value)}
                placeholder="Filter by title, author, filename..."
                className="w-full min-h-[36px] rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent pl-8 pr-3 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "uploads", label: `Uploaded Media & Videos (${mediaAssets.length})` },
                { id: "stream", label: `Stream Clips (${streamVideos.length})` },
                { id: "notes", label: `24h Notes (${adminNotes.length})` },
                { id: "community", label: `Community & Success Stories (${adminCommunityMsgs.length})` },
                { id: "lessons", label: `Academy Lessons (${courseLessons.length})` },
              ] as const
            ).map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setMediaFilter(sub.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  mediaFilter === sub.id
                    ? "bg-dpx-teal text-black font-bold"
                    : "border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface text-neutral-600 dark:text-neutral-300"
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>

          {mediaFilter === "uploads" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {mediaAssets
                .filter((m) =>
                  !mediaSearch.trim()
                    ? true
                    : m.fileName.toLowerCase().includes(mediaSearch.toLowerCase()) ||
                      m.mediaType.toLowerCase().includes(mediaSearch.toLowerCase())
                )
                .map((asset) => (
                  <div
                    key={asset.assetId}
                    className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface overflow-hidden flex flex-col"
                  >
                    <div className="h-44 bg-black flex items-center justify-center overflow-hidden">
                      {asset.mediaType === "video" ? (
                        <video src={asset.url} controls playsInline className="w-full h-full object-contain" />
                      ) : asset.mediaType === "image" ? (
                        <img src={asset.url} alt={asset.fileName} className="w-full h-full object-cover" />
                      ) : asset.mediaType === "audio" ? (
                        <audio src={asset.url} controls className="w-5/6" />
                      ) : (
                        <div className="flex flex-col items-center gap-1.5 text-neutral-300">
                          <FileText className="w-8 h-8 text-dpx-teal" />
                          <span className="text-[11px] font-mono">{asset.mimeType}</span>
                        </div>
                      )}
                    </div>
                    <div className="p-3.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-neutral-950 dark:text-white truncate">
                          {asset.fileName}
                        </div>
                        <div className="text-[11px] text-neutral-500 font-mono">
                          {asset.mediaType.toUpperCase()} · {Math.max(1, Math.round(asset.sizeBytes / 1024))} KB
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={deletingItemId === asset.assetId}
                        onClick={() => void handleDeleteMediaAsset(asset.assetId)}
                        className="px-3 py-1.5 rounded-xl bg-rose-500 text-white font-bold inline-flex items-center gap-1 hover:opacity-90 cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              {mediaAssets.length === 0 && (
                <div className="col-span-full rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-8 text-center text-neutral-500">
                  No uploaded device media files stored yet.
                </div>
              )}
            </div>
          )}

          {mediaFilter === "stream" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {streamVideos
                .filter((v) =>
                  !mediaSearch.trim()
                    ? true
                    : v.title.toLowerCase().includes(mediaSearch.toLowerCase()) ||
                      v.creatorName.toLowerCase().includes(mediaSearch.toLowerCase())
                )
                .map((vid) => (
                  <div
                    key={vid.id}
                    className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface overflow-hidden flex flex-col"
                  >
                    <div className="h-44 bg-black flex items-center justify-center">
                      <video
                        src={vid.videoUrl}
                        poster={vid.thumbnailUrl}
                        controls
                        playsInline
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="p-3.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-neutral-950 dark:text-white truncate">
                          {vid.title}
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          @{vid.creatorHandle} · {vid.category} · {vid.accessTier}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={deletingItemId === vid.id}
                        onClick={() => void handleDeleteAdminStreamVideo(vid.id)}
                        className="px-3 py-1.5 rounded-xl bg-rose-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )}

          {mediaFilter === "notes" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {adminNotes
                .filter((n) =>
                  !mediaSearch.trim()
                    ? true
                    : n.userName.toLowerCase().includes(mediaSearch.toLowerCase()) ||
                      n.text.toLowerCase().includes(mediaSearch.toLowerCase()) ||
                      (n.symbolTag || "").toLowerCase().includes(mediaSearch.toLowerCase())
                )
                .map((note) => (
                  <div
                    key={note.id}
                    className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-neutral-950 dark:text-white truncate">
                          {note.userRole === "ceo" ? "CEO" : note.userName}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-white/10 text-[10px] font-bold uppercase text-neutral-600 dark:text-neutral-300">
                          {note.visibility}
                        </span>
                      </div>
                      {note.imageUrl && (
                        <img
                          src={note.imageUrl}
                          alt={note.text || "Note attachment"}
                          referrerPolicy="no-referrer"
                          className="w-full h-36 rounded-xl object-cover bg-black"
                        />
                      )}
                      {note.text && (
                        <p className="text-xs text-neutral-800 dark:text-neutral-200 leading-relaxed break-words">
                          {note.text}
                        </p>
                      )}
                      {note.symbolTag && (
                        <span className="inline-block px-2 py-0.5 rounded bg-dpx-teal/15 text-dpx-teal text-[10px] font-mono font-bold">
                          ${note.symbolTag}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-neutral-100 dark:border-dpx-border">
                      <span className="text-[11px] text-neutral-500">
                        Expires {new Date(note.expiresAt).toLocaleString()}
                      </span>
                      <button
                        type="button"
                        disabled={deletingItemId === note.id}
                        onClick={() => void handleDeleteAdminNote(note.id)}
                        className="px-2.5 py-1.5 rounded-xl bg-rose-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              {adminNotes.length === 0 && (
                <div className="col-span-full rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-8 text-center text-neutral-500">
                  No active 24h notes.
                </div>
              )}
            </div>
          )}

          {mediaFilter === "community" && (
            <div className="space-y-2.5">
              {adminCommunityMsgs
                .filter((m) =>
                  !mediaSearch.trim()
                    ? true
                    : m.text.toLowerCase().includes(mediaSearch.toLowerCase()) ||
                      m.userName.toLowerCase().includes(mediaSearch.toLowerCase())
                )
                .map((m) => (
                  <div
                    key={m.id}
                    className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-neutral-950 dark:text-white">
                          {m.userRole === "ceo" ? "CEO" : m.userName}
                        </span>
                        <span className="text-[11px] text-neutral-500">
                          @{m.userHandle} · {m.spaceId} · {m.createdAt.slice(0, 16).replace("T", " ")}
                        </span>
                      </div>
                      {m.text && <p className="text-xs text-neutral-700 dark:text-neutral-300">{m.text}</p>}
                      {m.videoUrl && (
                        <video src={m.videoUrl} controls className="max-h-36 rounded-xl bg-black" />
                      )}
                      {m.imageUrl && (
                        <img
                          src={m.imageUrl}
                          alt="Post media"
                          referrerPolicy="no-referrer"
                          className="max-h-32 rounded-xl object-cover"
                        />
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={deletingItemId === m.id}
                      onClick={() => void handleDeleteAdminCommunityMsg(m)}
                      className="px-3 py-1.5 rounded-xl bg-rose-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                ))}
            </div>
          )}

          {mediaFilter === "lessons" && (
            <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-neutral-950 dark:text-white flex items-center gap-1.5">
                  <Film className="w-4 h-4 text-dpx-teal" />
                  Select Course to Manage Lessons
                </span>
                <select
                  value={selectedCourseId}
                  onChange={(e) => setSelectedCourseId(e.target.value)}
                  className="min-h-[36px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated font-semibold"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.lessonCount} lessons)
                    </option>
                  ))}
                </select>
              </div>
              {courseLessons.length === 0 ? (
                <p className="text-neutral-500 py-4 text-center">No lessons in this course.</p>
              ) : (
                <div className="space-y-2">
                  {courseLessons.map((les) => (
                    <div
                      key={les.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-neutral-50 dark:bg-dpx-elevated"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-neutral-950 dark:text-white truncate">
                          {les.title}
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          {les.durationMinutes} min · {les.videoUrl ? "Has video attachment" : "Text guide"}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={deletingItemId === les.id}
                        onClick={() => void handleDeleteAcademyLesson(les.id)}
                        className="px-3 py-1.5 rounded-xl bg-rose-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete Lesson
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODULE 8: ANNOUNCEMENTS & WEEKLY QUIZZES */}
      {moduleTab === "content_hub" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Announcements */}
          <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-3">
            <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white flex items-center gap-1.5">
              <Megaphone className="w-4 h-4 text-dpx-teal" />
              Announcements ({announcements.length})
            </h3>
            <form onSubmit={handleCreateAnnouncement} className="space-y-2.5">
              <input
                type="text"
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Headline..."
                className="w-full min-h-[36px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
              />
              <textarea
                rows={2}
                required
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder="Announcement details..."
                className="w-full p-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={annTag}
                  onChange={(e) => setAnnTag(e.target.value as PlatformAnnouncementView["tag"])}
                  className="min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                >
                  <option value="Update">Update</option>
                  <option value="Class">Class</option>
                  <option value="Challenge">Challenge</option>
                  <option value="System">System</option>
                </select>
                <label className="inline-flex items-center gap-1.5 px-2 cursor-pointer">
                  <input type="checkbox" checked={annPinned} onChange={(e) => setAnnPinned(e.target.checked)} />
                  Pin banner
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={annCtaLabel}
                  onChange={(e) => setAnnCtaLabel(e.target.value)}
                  placeholder="Button label (opt)"
                  className="min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                />
                <input
                  type="text"
                  value={annCtaTab}
                  onChange={(e) => setAnnCtaTab(e.target.value)}
                  placeholder="Tab (signals/academy)"
                  className="min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                />
              </div>
              <button type="submit" className="w-full min-h-[36px] rounded-xl bg-dpx-teal text-black font-semibold cursor-pointer">
                Post Announcement
              </button>
            </form>
            <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-dpx-border">
              {announcements.map((a) => (
                <div key={a.id} className="flex items-start justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-neutral-900 dark:text-white">{a.title}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void apiRequest(`/api/admin/announcements/${encodeURIComponent(a.id)}`, "DELETE").then(() =>
                        loadAllAdminData(true)
                      )
                    }
                    className="text-rose-500 cursor-pointer shrink-0"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Weekly Quiz / Challenges */}
          <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-3">
            <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-dpx-teal" />
              Challenges &amp; Quizzes ({challenges.length})
            </h3>
            <form onSubmit={handlePublishChallenge} className="space-y-2.5">
              <input
                type="text"
                required
                value={chTitle}
                onChange={(e) => setChTitle(e.target.value)}
                placeholder="Challenge title (e.g., Weekly Quiz Challenge)"
                className="w-full min-h-[36px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
              />
              <textarea
                rows={2}
                value={chDesc}
                onChange={(e) => setChDesc(e.target.value)}
                placeholder="Challenge description..."
                className="w-full p-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={chType}
                  onChange={(e) => setChType(e.target.value as LearningChallengeView["type"])}
                  className="min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                >
                  <option value="weekly_quiz">Weekly Quiz</option>
                  <option value="learning_task">Learning Task</option>
                  <option value="consistency">Consistency</option>
                </select>
                <select
                  value={chStatus}
                  onChange={(e) => setChStatus(e.target.value as LearningChallengeView["status"])}
                  className="min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                >
                  <option value="active">Active</option>
                  <option value="upcoming">Upcoming</option>
                  <option value="past">Past</option>
                </select>
                <select
                  value={chTier}
                  onChange={(e) => setChTier(e.target.value as "free" | "premium")}
                  className="min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                >
                  <option value="free">Free</option>
                  <option value="premium">Premium</option>
                </select>
                <input
                  type="number"
                  min={25}
                  value={chXp}
                  onChange={(e) => setChXp(Number(e.target.value) || 150)}
                  placeholder="XP Reward"
                  className="min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono"
                />
              </div>
              <input
                type="text"
                value={chBadge}
                onChange={(e) => setChBadge(e.target.value)}
                placeholder="Badge title"
                className="w-full min-h-[36px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
              />

              {/* Quiz Builder */}
              <div className="p-2.5 rounded-xl bg-neutral-50 dark:bg-dpx-elevated space-y-2">
                <div className="font-semibold text-[11px]">
                  Quiz Questions ({draftQuestions.length} added)
                </div>
                <input
                  type="text"
                  value={qPrompt}
                  onChange={(e) => setQPrompt(e.target.value)}
                  placeholder="Question prompt..."
                  className="w-full min-h-[32px] px-2.5 rounded-lg border border-neutral-300 dark:border-dpx-border bg-transparent"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input type="text" value={qOptA} onChange={(e) => setQOptA(e.target.value)} placeholder="Option A" className="min-h-[30px] px-2 rounded-lg border border-neutral-300 dark:border-dpx-border bg-transparent" />
                  <input type="text" value={qOptB} onChange={(e) => setQOptB(e.target.value)} placeholder="Option B" className="min-h-[30px] px-2 rounded-lg border border-neutral-300 dark:border-dpx-border bg-transparent" />
                  <input type="text" value={qOptC} onChange={(e) => setQOptC(e.target.value)} placeholder="Option C" className="min-h-[30px] px-2 rounded-lg border border-neutral-300 dark:border-dpx-border bg-transparent" />
                  <input type="text" value={qOptD} onChange={(e) => setQOptD(e.target.value)} placeholder="Option D" className="min-h-[30px] px-2 rounded-lg border border-neutral-300 dark:border-dpx-border bg-transparent" />
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={qCorrectIdx}
                    onChange={(e) => setQCorrectIdx(Number(e.target.value))}
                    className="min-h-[30px] px-2 rounded-lg border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-surface"
                  >
                    <option value={0}>Correct: A</option>
                    <option value={1}>Correct: B</option>
                    <option value={2}>Correct: C</option>
                    <option value={3}>Correct: D</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleAddQuizQuestion}
                    className="px-2.5 py-1 rounded-lg bg-neutral-950 dark:bg-dpx-surface text-white font-semibold cursor-pointer ml-auto"
                  >
                    + Add Question
                  </button>
                </div>
              </div>

              <button type="submit" className="w-full min-h-[36px] rounded-xl bg-dpx-teal text-black font-semibold cursor-pointer">
                Publish Challenge
              </button>
            </form>
            <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-dpx-border">
              {challenges.map((ch) => (
                <div key={ch.id} className="flex items-start justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-neutral-900 dark:text-white">{ch.title}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void apiRequest(`/api/admin/challenges/${encodeURIComponent(ch.id)}`, "DELETE").then(() =>
                        loadAllAdminData(true)
                      )
                    }
                    className="text-rose-500 cursor-pointer shrink-0"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODULE: MARKET INTELLIGENCE & MACRO AI CONTROL CONSOLE */}
      {moduleTab === "market_intel" && (
        <div className="space-y-5">
          {/* Top Sync & Summary Bar */}
          <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-dpx-teal font-bold">
                <Globe className="w-3.5 h-3.5" />
                DPX News, Economic Calendar &amp; Macro AI Approval Queue
              </div>
              <h2 className="text-base font-display font-bold text-neutral-950 dark:text-white">
                {miArticlesCount} Verified Headlines ({miBreakingCount} Breaking) · {miCalendarEvents.length} Calendar Events
              </h2>
              <p className="text-[11px] text-neutral-500 font-mono">
                Last Sync: {miLastSync ? new Date(miLastSync).toUTCString() : "Pending"} · Pending AI Proposals:{" "}
                {miProposals.filter((p) => p.approvalStatus === "pending_review").length}
              </p>
            </div>
            <button
              type="button"
              disabled={miSyncing}
              onClick={async () => {
                setMiSyncing(true);
                setError(null);
                try {
                  const res = await apiRequest<{
                    syncResult: { articlesAdded: number; eventsSynced: number; errors: string[] };
                    overview: {
                      lastSuccessfulSyncAt?: string;
                      sources?: NewsSourceStatus[];
                      articlesCount?: number;
                      breakingCount?: number;
                      calendarEvents?: EconomicCalendarEventView[];
                      analyses?: AiEconomicAnalysisView[];
                      proposedSignals?: ProposedEconomicSignalView[];
                      deliveryRecords?: AlertDeliveryRecordView[];
                    };
                  }>("/api/admin/market-intelligence/sync", "POST");
                  setMiLastSync(res.overview.lastSuccessfulSyncAt);
                  setMiSources(res.overview.sources || []);
                  setMiArticlesCount(Number(res.overview.articlesCount) || 0);
                  setMiBreakingCount(Number(res.overview.breakingCount) || 0);
                  setMiCalendarEvents(res.overview.calendarEvents || []);
                  setMiAnalyses(res.overview.analyses || []);
                  setMiProposals(res.overview.proposedSignals || []);
                  setMiDeliveries(res.overview.deliveryRecords || []);
                  flashNotice(
                    `Synced ${res.syncResult.articlesAdded} new headlines & ${res.syncResult.eventsSynced} calendar prints.`
                  );
                } catch (err) {
                  setError(err instanceof Error ? err.message : String(err));
                } finally {
                  setMiSyncing(false);
                }
              }}
              className="min-h-[40px] px-4 rounded-xl bg-dpx-teal text-black font-bold text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {miSyncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              {miSyncing ? "Syncing Live Feeds..." : "Sync Live Feeds & Calendar"}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Column: AI Proposals Approval Queue + Event AI Trigger */}
            <div className="lg:col-span-7 space-y-5">
              {/* Pending & Published AI Analyses + Proposed Signals */}
              <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-3">
                <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white flex items-center gap-2">
                  <Brain className="w-4 h-4 text-dpx-teal" />
                  AI Economic Analyses &amp; Proposed Signals ({miAnalyses.length})
                </h3>
                {miAnalyses.length === 0 ? (
                  <p className="text-xs text-neutral-500 py-4">
                    No CPI, NFP, or FOMC AI analyses generated yet. Enter a verified actual value on a calendar event below and click Run AI Analysis.
                  </p>
                ) : (
                  <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                    {miAnalyses.map((an) => {
                      const prop =
                        an.proposedSignal ||
                        miProposals.find((p) => p.id === an.proposedSignalId) ||
                        null;
                      return (
                        <div
                          key={an.id}
                          className="rounded-xl border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated/50 p-3.5 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="font-bold text-neutral-950 dark:text-white">
                                {an.eventTitle} ({an.currency} · {an.category})
                              </div>
                              <div className="text-[11px] font-mono text-neutral-500">
                                Actual: {an.actualValue || "Pending"} · Fcst: {an.forecastValue || "—"} · Prev: {an.previousValue || "—"}
                              </div>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                                an.status === "published"
                                  ? "bg-emerald-500/15 text-emerald-500"
                                  : "bg-amber-500/15 text-amber-500"
                              }`}
                            >
                              {an.status === "published" ? "Published to Premium" : "Draft Pending Review"}
                            </span>
                          </div>

                          <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                            {an.overallInterpretation}
                          </p>

                          {prop && (
                            <div className="rounded-lg border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-2.5 space-y-1.5 text-[11px] font-mono">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-neutral-950 dark:text-white">
                                  Proposed: {prop.symbol} {prop.direction} ({prop.timeframe} · {prop.estimatedDuration})
                                  {prop.isLongTermSetup ? " [Long-Term >4h]" : ""}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded uppercase text-[10px] font-bold ${
                                    prop.approvalStatus === "approved_published"
                                      ? "bg-emerald-500/15 text-emerald-500"
                                      : prop.approvalStatus === "rejected"
                                        ? "bg-rose-500/15 text-rose-500"
                                        : prop.approvalStatus === "no_trade"
                                          ? "bg-neutral-200 dark:bg-neutral-800 text-neutral-500"
                                          : "bg-amber-500/15 text-amber-500"
                                  }`}
                                >
                                  {prop.approvalStatus.replace(/_/g, " ")}
                                </span>
                              </div>
                              {prop.direction !== "NO TRADE" && (
                                <div className="text-neutral-600 dark:text-neutral-300">
                                  Entry {prop.entryZone} · SL {prop.stopLoss} · TP1 {prop.takeProfit1} · TP2 {prop.takeProfit2} · TP3 {prop.takeProfit3} · Conf {prop.confidenceScore}%
                                </div>
                              )}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {an.status !== "published" && (
                              <button
                                type="button"
                                disabled={miBusyActionId === an.id}
                                onClick={async () => {
                                  setMiBusyActionId(an.id);
                                  setError(null);
                                  try {
                                    await apiRequest(
                                      `/api/admin/market-intelligence/analyses/${encodeURIComponent(an.id)}/publish`,
                                      "POST",
                                      { notifyPremium: true }
                                    );
                                    flashNotice(`Published AI macro briefing for ${an.eventTitle} to Premium members.`);
                                    await loadAllAdminData(true);
                                  } catch (err) {
                                    setError(err instanceof Error ? err.message : String(err));
                                  } finally {
                                    setMiBusyActionId(null);
                                  }
                                }}
                                className="px-3 py-1.5 rounded-lg bg-dpx-teal text-black font-bold text-[11px] cursor-pointer disabled:opacity-50"
                              >
                                Publish Briefing to Premium
                              </button>
                            )}

                            {prop && prop.approvalStatus === "pending_review" && prop.direction !== "NO TRADE" && (
                              <>
                                <button
                                  type="button"
                                  disabled={miBusyActionId === prop.id}
                                  onClick={async () => {
                                    setMiBusyActionId(prop.id);
                                    setError(null);
                                    try {
                                      await apiRequest(
                                        `/api/admin/market-intelligence/proposals/${encodeURIComponent(prop.id)}/review`,
                                        "POST",
                                        { decision: "approve", tier: "premium" }
                                      );
                                      flashNotice(`Approved & published ${prop.symbol} ${prop.direction} to Signals Centre.`);
                                      await loadAllAdminData(true);
                                    } catch (err) {
                                      setError(err instanceof Error ? err.message : String(err));
                                    } finally {
                                      setMiBusyActionId(null);
                                    }
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                                >
                                  Approve &amp; Publish Signal
                                </button>
                                <button
                                  type="button"
                                  disabled={miBusyActionId === prop.id}
                                  onClick={async () => {
                                    setMiBusyActionId(prop.id);
                                    setError(null);
                                    try {
                                      await apiRequest(
                                        `/api/admin/market-intelligence/proposals/${encodeURIComponent(prop.id)}/review`,
                                        "POST",
                                        { decision: "reject" }
                                      );
                                      flashNotice(`Rejected proposed setup for ${prop.symbol}.`);
                                      await loadAllAdminData(true);
                                    } catch (err) {
                                      setError(err instanceof Error ? err.message : String(err));
                                    } finally {
                                      setMiBusyActionId(null);
                                    }
                                  }}
                                  className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-500 font-semibold text-[11px] cursor-pointer disabled:opacity-50"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Economic Calendar Events + Manual Verified Print / AI Trigger */}
              <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-3">
                <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                  High &amp; Medium Impact Economic Releases ({miCalendarEvents.filter((e) => e.impact === "High" || e.impact === "Medium").length})
                </h3>
                <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                  {miCalendarEvents
                    .filter((e) => e.impact === "High" || e.impact === "Medium")
                    .slice(0, 40)
                    .map((ev) => {
                      const draftVal = miActualDrafts[ev.id] ?? ev.actualValue ?? "";
                      const running = miAnalyzingEventId === ev.id;
                      return (
                        <div
                          key={ev.id}
                          className="rounded-xl border border-neutral-200 dark:border-dpx-border p-3 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-neutral-950 dark:text-white truncate">
                              [{ev.currency}] {ev.title}
                            </div>
                            <div className="text-[11px] font-mono text-neutral-500">
                              {new Date(ev.scheduledAtUtc).toISOString().slice(0, 16).replace("T", " ")} UTC · {ev.impact} · Fcst: {ev.forecastValue || "—"} · Prev: {ev.previousValue || "—"}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <input
                              type="text"
                              value={draftVal}
                              onChange={(e) =>
                                setMiActualDrafts((prev) => ({ ...prev, [ev.id]: e.target.value }))
                              }
                              placeholder="Verified Actual"
                              className="w-28 min-h-[32px] px-2 rounded-lg border border-neutral-300 dark:border-dpx-border bg-transparent font-mono text-[11px]"
                            />
                            <button
                              type="button"
                              disabled={running}
                              onClick={async () => {
                                setMiAnalyzingEventId(ev.id);
                                setError(null);
                                try {
                                  const res = await apiRequest<{
                                    analysis: AiEconomicAnalysisView;
                                  }>(
                                    `/api/admin/market-intelligence/events/${encodeURIComponent(ev.id)}/analyze`,
                                    "POST",
                                    {
                                      verifiedActual: draftVal.trim() || undefined,
                                      triggerType: draftVal.trim() ? "actual_release" : "manual_trigger",
                                    }
                                  );
                                  flashNotice(
                                    `Generated private AI draft briefing for ${res.analysis.eventTitle}. Review above before publishing.`
                                  );
                                  await loadAllAdminData(true);
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : String(err));
                                } finally {
                                  setMiAnalyzingEventId(null);
                                }
                              }}
                              className="min-h-[32px] px-2.5 rounded-lg bg-dpx-teal text-black font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              {running ? <Loader2 className="w-3 h-3 animate-spin" /> : <Brain className="w-3 h-3" />}
                              {running ? "Analyzing..." : "Run AI Analysis"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>

            {/* Right Column: Record Verified Official Event + Broadcast Alert + Source Toggles */}
            <div className="lg:col-span-5 space-y-5">
              {/* Record Verified Official Event */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError(null);
                  try {
                    const iso = newEvDateUtc
                      ? new Date(newEvDateUtc).toISOString()
                      : new Date().toISOString();
                    await apiRequest("/api/admin/market-intelligence/events", "POST", {
                      title: newEvTitle,
                      currency: newEvCurrency,
                      impact: newEvImpact,
                      scheduledAtUtc: iso,
                      previousValue: newEvPrev || undefined,
                      forecastValue: newEvForecast || undefined,
                      actualValue: newEvActual || undefined,
                      sourceUrl: newEvSourceUrl || undefined,
                    });
                    setNewEvTitle("");
                    setNewEvPrev("");
                    setNewEvForecast("");
                    setNewEvActual("");
                    setNewEvSourceUrl("");
                    flashNotice("Recorded official verified economic event.");
                    await loadAllAdminData(true);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err));
                  }
                }}
                className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-2.5"
              >
                <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                  Add Verified Official Release (CPI / NFP / FOMC)
                </h3>
                <input
                  type="text"
                  required
                  value={newEvTitle}
                  onChange={(e) => setNewEvTitle(e.target.value)}
                  placeholder="Event title (e.g., US CPI y/y)"
                  className="w-full min-h-[36px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={newEvCurrency}
                    onChange={(e) => setNewEvCurrency(e.target.value.toUpperCase())}
                    placeholder="USD"
                    className="min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono uppercase"
                  />
                  <select
                    value={newEvImpact}
                    onChange={(e) => setNewEvImpact(e.target.value as EconomicEventImpact)}
                    className="min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                  >
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                  <input
                    type="datetime-local"
                    value={newEvDateUtc}
                    onChange={(e) => setNewEvDateUtc(e.target.value)}
                    className="min-h-[36px] px-2 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={newEvPrev}
                    onChange={(e) => setNewEvPrev(e.target.value)}
                    placeholder="Prev (2.9%)"
                    className="min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono"
                  />
                  <input
                    type="text"
                    value={newEvForecast}
                    onChange={(e) => setNewEvForecast(e.target.value)}
                    placeholder="Fcst (2.8%)"
                    className="min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono"
                  />
                  <input
                    type="text"
                    value={newEvActual}
                    onChange={(e) => setNewEvActual(e.target.value)}
                    placeholder="Actual (opt)"
                    className="min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono"
                  />
                </div>
                <input
                  type="url"
                  value={newEvSourceUrl}
                  onChange={(e) => setNewEvSourceUrl(e.target.value)}
                  placeholder="Official source URL (bls.gov, federalreserve.gov...)"
                  className="w-full min-h-[36px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                />
                <button
                  type="submit"
                  className="w-full min-h-[36px] rounded-xl bg-dpx-teal text-black font-bold cursor-pointer"
                >
                  Save Verified Event
                </button>
              </form>

              {/* Urgent Market Alert Broadcast */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError(null);
                  try {
                    const res = await apiRequest<{ delivery: AlertDeliveryRecordView }>(
                      "/api/admin/market-intelligence/alerts/broadcast",
                      "POST",
                      {
                        title: alertTitle,
                        symbol: alertSymbol,
                        triggerKind: alertTriggerKind,
                        kind: alertTriggerKind === "breaking_news" ? "breaking_news" : "economic_alert",
                        targetTier: alertTier,
                        message: alertMessage,
                      }
                    );
                    setAlertTitle("");
                    setAlertMessage("");
                    flashNotice(
                      `Dispatched urgent market alert to ${res.delivery.recipientCount} matching user(s).`
                    );
                    await loadAllAdminData(true);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err));
                  }
                }}
                className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-2.5"
              >
                <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white flex items-center gap-1.5">
                  <Megaphone className="w-4 h-4 text-dpx-teal" />
                  Broadcast Urgent News / Economic Alert
                </h3>
                <input
                  type="text"
                  required
                  value={alertTitle}
                  onChange={(e) => setAlertTitle(e.target.value)}
                  placeholder="Alert headline (e.g., US CPI Prints Hotter at 3.1%)"
                  className="w-full min-h-[36px] px-3 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={alertSymbol}
                    onChange={(e) => setAlertSymbol(e.target.value.toUpperCase())}
                    placeholder="USD"
                    className="min-h-[36px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono uppercase"
                  />
                  <select
                    value={alertTriggerKind}
                    onChange={(e) => setAlertTriggerKind(e.target.value)}
                    className="min-h-[36px] px-2 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                  >
                    <option value="breaking_news">Breaking News</option>
                    <option value="cpi_release">CPI Release</option>
                    <option value="nfp_release">NFP Release</option>
                    <option value="fomc_release">FOMC / Rate</option>
                  </select>
                  <select
                    value={alertTier}
                    onChange={(e) => setAlertTier(e.target.value as "premium" | "all")}
                    className="min-h-[36px] px-2 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated"
                  >
                    <option value="premium">Premium Only</option>
                    <option value="all">All Users</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  required
                  value={alertMessage}
                  onChange={(e) => setAlertMessage(e.target.value)}
                  placeholder="Concise verified context & watch levels..."
                  className="w-full p-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent"
                />
                <button
                  type="submit"
                  className="w-full min-h-[36px] rounded-xl bg-neutral-950 dark:bg-dpx-teal text-white dark:text-black font-bold cursor-pointer"
                >
                  Send Urgent Alert
                </button>
              </form>

              {/* RSS Feed Health & Toggle */}
              <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-2.5">
                <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                  Live RSS / Atom Sources ({miSources.length})
                </h3>
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {miSources.map((src) => (
                    <div
                      key={src.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-neutral-200 dark:border-dpx-border text-[11px]"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-neutral-900 dark:text-white truncate">
                          {src.name}
                        </div>
                        <div className="text-[10px] text-neutral-500 truncate">
                          {src.status === "ok"
                            ? `${src.articleCount} articles`
                            : src.lastError || src.status}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiRequest(
                              `/api/admin/market-intelligence/sources/${encodeURIComponent(src.id)}`,
                              "PATCH",
                              { enabled: !src.enabled }
                            );
                            await loadAllAdminData(true);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : String(err));
                          }
                        }}
                        className={`px-2 py-1 rounded font-mono text-[10px] font-bold cursor-pointer shrink-0 ${
                          src.enabled
                            ? "bg-emerald-500/15 text-emerald-500"
                            : "bg-neutral-200 dark:bg-neutral-800 text-neutral-500"
                        }`}
                      >
                        {src.enabled ? "Enabled" : "Disabled"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Delivery Audit Log */}
              <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-2.5">
                <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                  Alert Delivery Log ({miDeliveries.length})
                </h3>
                {miDeliveries.length === 0 ? (
                  <p className="text-[11px] text-neutral-500">No macro alerts dispatched yet.</p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {miDeliveries.slice(0, 15).map((rec) => (
                      <div
                        key={rec.id}
                        className="rounded-lg bg-neutral-50 dark:bg-dpx-elevated/60 px-2.5 py-2 text-[11px] space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold text-neutral-900 dark:text-white">
                          <span className="truncate">{rec.title}</span>
                          <span className="font-mono text-[10px] text-dpx-teal shrink-0">
                            {rec.recipientCount} users
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-neutral-500">
                          {rec.triggerKind} · {rec.channels.join(", ")} · {new Date(rec.createdAt).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODULE 9: AI PROVIDERS & SYSTEM INTEGRATIONS */}
      {moduleTab === "system_ai" && isExecutive && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-display font-bold text-neutral-950 dark:text-white">
                AI Routing, Multi-Key Pool &amp; Rate-Limit Failover
              </h3>
              <p className="text-xs text-neutral-500 dark:text-dpx-muted">
                Configure provider priority order, models, key health, and automatic 429 cooldown failover across Gemini, Groq, OpenRouter, OpenAI, xAI, and Anthropic.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAiModal}
              className="min-h-[40px] px-4 rounded-xl bg-dpx-teal text-black font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Cpu className="w-4 h-4" />
              Configure AI Routing
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[
              {
                label: "Paystack NGN 5,000 Billing",
                ready: paystackConfigured,
                secretName: "PAYSTACK_SECRET_KEY",
              },
              {
                label: "Resend Email Verification (6-Digit OTP)",
                ready: resendConfigured,
                secretName: "RESEND_API_KEY",
              },
              {
                label: "Google OAuth 2.0",
                ready: googleConfigured,
                secretName: "GOOGLE_CLIENT_ID",
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-neutral-950 dark:text-white">{item.label}</span>
                  <span
                    className={`font-mono text-[10px] font-bold uppercase ${
                      item.ready ? "text-emerald-500" : "text-amber-500"
                    }`}
                  >
                    {item.ready ? "Ready" : "Pending Secret"}
                  </span>
                </div>
                <div className="text-[11px] text-neutral-500 font-mono">
                  Env: {item.secretName}
                </div>
              </div>
            ))}
          </div>

          {aiProvidersStatus?.providers && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {aiProvidersStatus.providers.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-neutral-950 dark:text-white">{p.label}</span>
                    <span
                      className={`text-[10px] font-mono uppercase font-bold ${
                        !p.configured
                          ? "text-neutral-400"
                          : (p.cooldownRemainingSec ?? 0) > 0
                            ? "text-amber-500"
                            : "text-emerald-500"
                      }`}
                    >
                      {!p.configured
                        ? "Not Configured"
                        : (p.cooldownRemainingSec ?? 0) > 0
                          ? `Cooldown ${p.cooldownRemainingSec}s`
                          : `Healthy (${p.healthyKeyCount ?? 1}/${p.keyCount ?? 1} keys)`}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-neutral-500 truncate">
                    Model: {p.selectedModel}
                  </div>
                  {p.tokenUsage && (
                    <div className="text-[11px] font-mono tabular-nums text-neutral-500">
                      {p.tokenUsage.requests} req · {p.tokenUsage.totalTokens.toLocaleString()} tokens
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      </main>
      {/* QUICK ADD TO SIGNAL MODAL */}
      {quickSignalDraft && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-xs">
          <div className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-card p-5 space-y-4 max-h-[90dvh] overflow-y-auto shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-dpx-teal font-bold">
                  AI Setup Extracted · {quickSignalDraft.sourceLabel}
                </div>
                <h3 className="text-base font-display font-bold text-neutral-950 dark:text-white">
                  Add {quickSignalDraft.symbol} to Signals
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setQuickSignalDraft(null)}
                className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-950 dark:hover:text-white cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const draftStatus: AnalysisDecisionStatus =
                quickSignalDraft.finalStatus ??
                (quickSignalDraft.wasWaitOrNoTrade ? "REJECTED" : "QUALIFIED");
              const draftCanApproved =
                quickSignalDraft.publicationEligibility?.canPublishApprovedSignal ??
                (!quickSignalDraft.wasWaitOrNoTrade && draftStatus === "QUALIFIED");
              const draftCanEdu =
                quickSignalDraft.publicationEligibility?.canPublishEducationalBreakdown ??
                draftStatus !== "DATA_ERROR";
              return (
                <div className="rounded-xl border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated/50 p-3 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-900 dark:text-white">
                      Qualification &amp; Publication Audit
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border font-mono text-[10px] font-bold uppercase ${
                        draftStatus === "QUALIFIED"
                          ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : draftStatus === "AWAITING_CONFIRMATION" || draftStatus === "ANALYSING"
                            ? "border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                            : "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {draftStatus}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-[11px]">
                    <div>
                      <span className="text-[10px] font-sans text-neutral-500 block">Directional</span>
                      <strong>
                        {quickSignalDraft.directionalConfidence ?? quickSignalDraft.confidenceScore}%
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] font-sans text-neutral-500 block">Setup Quality</span>
                      <strong
                        className={
                          typeof quickSignalDraft.setupQuality === "number" &&
                          quickSignalDraft.setupQuality >= 75
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }
                      >
                        {typeof quickSignalDraft.setupQuality === "number"
                          ? `${quickSignalDraft.setupQuality}%`
                          : "—"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] font-sans text-neutral-500 block">
                        Spot / Zone
                      </span>
                      <strong className="truncate block">
                        {quickSignalDraft.dealingZone
                          ? `${quickSignalDraft.dealingZone.currentPriceLocation} / ${
                              quickSignalDraft.dealingZone.proposedZoneLocation || "N/A"
                            }`
                          : "—"}
                      </strong>
                    </div>
                  </div>
                  {quickSignalDraft.institutionalGate?.failedCriteria?.length ? (
                    <div className="text-[11px] text-rose-600 dark:text-rose-400 space-y-0.5">
                      {quickSignalDraft.institutionalGate.failedCriteria.map((f, i) => (
                        <div key={i}>✕ {f}</div>
                      ))}
                    </div>
                  ) : null}
                  {!draftCanApproved && (
                    <div className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                      {quickSignalDraft.publicationEligibility?.blockedReason ||
                        "Not qualified for Approved Signal publication. Save to Private Review or publish as Educational Breakdown."}
                    </div>
                  )}
                  <div className="hidden" aria-hidden="true">
                    {String(draftCanEdu)}
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                  Symbol
                </label>
                <input
                  type="text"
                  value={quickSignalDraft.symbol}
                  onChange={(e) =>
                    setQuickSignalDraft({ ...quickSignalDraft, symbol: e.target.value.toUpperCase() })
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono font-semibold text-neutral-950 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                  Category
                </label>
                <select
                  value={quickSignalDraft.category}
                  onChange={(e) => {
                    const nextCat = e.target.value as AdminSignalRecord["category"];
                    const nextIsCrypto = isCryptoSignalCategory(nextCat, quickSignalDraft.symbol);
                    const nextLev = nextIsCrypto ? quickSignalDraft.leverage?.trim() || undefined : undefined;
                    const curEntry = (quickSignalDraft.entryZone || "").trim();
                    const nextEntry = nextIsCrypto
                      ? curEntry.toLowerCase() === "market execution"
                        ? "Market Price"
                        : curEntry
                      : curEntry.toLowerCase() === "market price"
                        ? "Market Execution"
                        : curEntry;
                    const nextBe = !nextIsCrypto
                      ? quickSignalDraft.breakevenRule ||
                        buildDefaultBreakevenRule(nextEntry, quickSignalDraft.takeProfit1)
                      : undefined;
                    setQuickSignalDraft({
                      ...quickSignalDraft,
                      category: nextCat,
                      entryZone: nextEntry,
                      leverage: nextLev,
                      breakevenRule: nextBe,
                    });
                  }}
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated text-neutral-950 dark:text-white"
                >
                  {SIGNAL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                  Direction
                </label>
                <select
                  value={quickSignalDraft.direction}
                  onChange={(e) =>
                    setQuickSignalDraft({
                      ...quickSignalDraft,
                      direction: e.target.value as "BUY" | "SELL",
                    })
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-white dark:bg-dpx-elevated font-semibold text-neutral-950 dark:text-white"
                >
                  <option value="BUY">
                    {isCryptoSignalCategory(quickSignalDraft.category, quickSignalDraft.symbol)
                      ? "BUY (LONG)"
                      : "BUY"}
                  </option>
                  <option value="SELL">
                    {isCryptoSignalCategory(quickSignalDraft.category, quickSignalDraft.symbol)
                      ? "SELL (SHORT)"
                      : "SELL"}
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                  Timeframe
                </label>
                <input
                  type="text"
                  value={quickSignalDraft.timeframe}
                  onChange={(e) =>
                    setQuickSignalDraft({ ...quickSignalDraft, timeframe: e.target.value })
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono text-neutral-950 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="block text-[10px] font-semibold uppercase text-neutral-500">
                    {isCryptoSignalCategory(quickSignalDraft.category, quickSignalDraft.symbol)
                      ? "Entry Zone"
                      : "Entry Point"}
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setQuickSignalDraft({
                        ...quickSignalDraft,
                        entryZone: isCryptoSignalCategory(
                          quickSignalDraft.category,
                          quickSignalDraft.symbol
                        )
                          ? "Market Price"
                          : "Market Execution",
                      })
                    }
                    className="text-[10px] font-semibold text-dpx-teal hover:underline cursor-pointer"
                  >
                    {isCryptoSignalCategory(quickSignalDraft.category, quickSignalDraft.symbol)
                      ? "Market Price"
                      : "Market Execution"}
                  </button>
                </div>
                <input
                  type="text"
                  value={quickSignalDraft.entryZone}
                  onChange={(e) =>
                    setQuickSignalDraft({ ...quickSignalDraft, entryZone: e.target.value })
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono text-neutral-950 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                  Stop Loss
                </label>
                <input
                  type="text"
                  value={quickSignalDraft.stopLoss}
                  onChange={(e) =>
                    setQuickSignalDraft({ ...quickSignalDraft, stopLoss: e.target.value })
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono text-rose-500"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                  Take Profit 1
                </label>
                <input
                  type="text"
                  value={quickSignalDraft.takeProfit1}
                  onChange={(e) =>
                    setQuickSignalDraft({ ...quickSignalDraft, takeProfit1: e.target.value })
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono text-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                  Take Profit 2
                </label>
                <input
                  type="text"
                  value={quickSignalDraft.takeProfit2}
                  onChange={(e) =>
                    setQuickSignalDraft({ ...quickSignalDraft, takeProfit2: e.target.value })
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono text-neutral-950 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                  Take Profit 3
                </label>
                <input
                  type="text"
                  value={quickSignalDraft.takeProfit3 || ""}
                  onChange={(e) =>
                    setQuickSignalDraft({ ...quickSignalDraft, takeProfit3: e.target.value })
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono text-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                  Est. Duration
                </label>
                <input
                  type="text"
                  value={quickSignalDraft.estimatedDuration || ""}
                  onChange={(e) =>
                    setQuickSignalDraft({ ...quickSignalDraft, estimatedDuration: e.target.value })
                  }
                  placeholder="10–30 min / 1–4 hours"
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent text-neutral-950 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs items-end">
              <div>
                <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                  Risk:Reward · Directional Confidence %
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={quickSignalDraft.riskRewardRatio}
                    onChange={(e) =>
                      setQuickSignalDraft({ ...quickSignalDraft, riskRewardRatio: e.target.value })
                    }
                    className="w-1/2 min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono text-neutral-950 dark:text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={quickSignalDraft.confidenceScore}
                    onChange={(e) =>
                      setQuickSignalDraft({
                        ...quickSignalDraft,
                        confidenceScore: Number(e.target.value) || 0,
                      })
                    }
                    className="w-1/2 min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono text-neutral-950 dark:text-white"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 min-h-[38px] px-3 rounded-xl border border-neutral-200 dark:border-dpx-border cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(quickSignalDraft.isLongTermSetup)}
                  onChange={(e) =>
                    setQuickSignalDraft({ ...quickSignalDraft, isLongTermSetup: e.target.checked })
                  }
                  className="w-4 h-4 accent-amber-500 cursor-pointer"
                />
                <span className="text-[11px] font-medium text-neutral-700 dark:text-neutral-300">
                  Long-Term Setup (&gt;4h)
                </span>
              </label>
            </div>

            {isStructuredSignalCategory(quickSignalDraft.category, quickSignalDraft.symbol) && (() => {
              const draftIsCrypto = isCryptoSignalCategory(
                quickSignalDraft.category,
                quickSignalDraft.symbol
              );
              const draftEntryDisplay = formatEntryPointLabel(
                quickSignalDraft.entryZone,
                draftIsCrypto
              );
              return (
                <div className="space-y-2.5">
                  {draftIsCrypto ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                          Leverage (Optional)
                        </label>
                        <input
                          type="text"
                          value={quickSignalDraft.leverage ?? ""}
                          placeholder="Optional"
                          onChange={(e) =>
                            setQuickSignalDraft({ ...quickSignalDraft, leverage: e.target.value })
                          }
                          className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono text-neutral-950 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                          Capital % (Optional)
                        </label>
                        <input
                          type="text"
                          value={quickSignalDraft.capitalAllocationPct ?? ""}
                          placeholder="Optional"
                          onChange={(e) =>
                            setQuickSignalDraft({
                              ...quickSignalDraft,
                              capitalAllocationPct: e.target.value,
                            })
                          }
                          className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono text-neutral-950 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                          Execution Note
                        </label>
                        <input
                          type="text"
                          value={quickSignalDraft.executionNote ?? DEFAULT_SIGNAL_EXECUTION_NOTE}
                          onChange={(e) =>
                            setQuickSignalDraft({
                              ...quickSignalDraft,
                              executionNote: e.target.value,
                            })
                          }
                          className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent text-neutral-950 dark:text-white"
                        />
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="text-xs">
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <label className="block text-[10px] font-semibold uppercase text-neutral-500">
                            Break-Even (BE) Logic
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              setQuickSignalDraft({
                                ...quickSignalDraft,
                                breakevenRule: buildDefaultBreakevenRule(
                                  draftEntryDisplay,
                                  quickSignalDraft.takeProfit1
                                ),
                              })
                            }
                            className="text-[10px] font-semibold text-dpx-teal hover:underline cursor-pointer"
                          >
                            Auto BE @ TP1
                          </button>
                        </div>
                        <input
                          type="text"
                          value={
                            quickSignalDraft.breakevenRule ??
                            buildDefaultBreakevenRule(
                              draftEntryDisplay,
                              quickSignalDraft.takeProfit1
                            )
                          }
                          onChange={(e) =>
                            setQuickSignalDraft({
                              ...quickSignalDraft,
                              breakevenRule: e.target.value,
                            })
                          }
                          className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent text-neutral-950 dark:text-white"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <div>
                          <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                            Risk % Per Trade (Optional)
                          </label>
                          <input
                            type="text"
                            value={quickSignalDraft.capitalAllocationPct ?? ""}
                            placeholder="Optional"
                            onChange={(e) =>
                              setQuickSignalDraft({
                                ...quickSignalDraft,
                                capitalAllocationPct: e.target.value,
                              })
                            }
                            className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent font-mono text-neutral-950 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                            Execution Note
                          </label>
                          <input
                            type="text"
                            value={quickSignalDraft.executionNote ?? DEFAULT_SIGNAL_EXECUTION_NOTE}
                            onChange={(e) =>
                              setQuickSignalDraft({
                                ...quickSignalDraft,
                                executionNote: e.target.value,
                              })
                            }
                            className="w-full min-h-[38px] px-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent text-neutral-950 dark:text-white"
                          />
                        </div>
                      </div>
                    </>
                  )}
                  <pre className="p-2.5 rounded-lg border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-[#0B0D11] font-mono text-[11px] leading-relaxed whitespace-pre-line text-neutral-900 dark:text-neutral-100">
                    {formatSignalCallText({
                      direction: quickSignalDraft.direction,
                      symbol: quickSignalDraft.symbol,
                      category: quickSignalDraft.category,
                      entryZone: draftEntryDisplay,
                      leverage: draftIsCrypto ? quickSignalDraft.leverage || undefined : undefined,
                      breakevenRule: !draftIsCrypto
                        ? quickSignalDraft.breakevenRule ??
                          buildDefaultBreakevenRule(
                            draftEntryDisplay,
                            quickSignalDraft.takeProfit1
                          )
                        : undefined,
                      takeProfit1: quickSignalDraft.takeProfit1,
                      takeProfit2: quickSignalDraft.takeProfit2 || undefined,
                      takeProfit3: quickSignalDraft.takeProfit3 || undefined,
                      stopLoss: quickSignalDraft.stopLoss,
                      capitalAllocationPct: quickSignalDraft.capitalAllocationPct || undefined,
                      executionNote:
                        quickSignalDraft.executionNote ?? DEFAULT_SIGNAL_EXECUTION_NOTE,
                    })}
                  </pre>
                </div>
              );
            })()}

            {quickSignalDraft.chartImageUrl && (
              <div className="rounded-xl overflow-hidden border border-neutral-200 dark:border-dpx-border bg-neutral-50 dark:bg-black">
                <img
                  src={quickSignalDraft.chartImageUrl}
                  alt={`${quickSignalDraft.symbol} annotated chart`}
                  className="w-full max-h-48 object-contain"
                />
              </div>
            )}

            <div className="text-xs">
              <label className="block text-[10px] font-semibold uppercase text-neutral-500 mb-1">
                Student Summary
              </label>
              <textarea
                rows={2}
                value={quickSignalDraft.previewSummary}
                onChange={(e) =>
                  setQuickSignalDraft({ ...quickSignalDraft, previewSummary: e.target.value })
                }
                className="w-full p-2.5 rounded-xl border border-neutral-300 dark:border-dpx-border bg-transparent text-neutral-950 dark:text-white"
              />
            </div>

            {(() => {
              const draftCanApproved =
                quickSignalDraft.publicationEligibility?.canPublishApprovedSignal ??
                (!quickSignalDraft.wasWaitOrNoTrade &&
                  (!quickSignalDraft.finalStatus || quickSignalDraft.finalStatus === "QUALIFIED"));
              const draftCanEdu =
                quickSignalDraft.publicationEligibility?.canPublishEducationalBreakdown ??
                quickSignalDraft.finalStatus !== "DATA_ERROR";
              return (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-200 dark:border-dpx-border">
                  <button
                    type="button"
                    disabled={quickSignalSaving || !draftCanApproved}
                    onClick={() => void handleQuickPublishSignal("published", "premium", "approved_signal")}
                    className="min-h-[42px] px-4 rounded-xl bg-dpx-teal text-black text-xs font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    {quickSignalSaving
                      ? "Publishing..."
                      : draftCanApproved
                        ? "Publish Approved (VIP)"
                        : "Approved Signal Blocked"}
                  </button>
                  <button
                    type="button"
                    disabled={quickSignalSaving || !draftCanApproved}
                    onClick={() => void handleQuickPublishSignal("published", "free", "approved_signal")}
                    className="min-h-[42px] px-4 rounded-xl bg-dpx-teal text-black text-xs font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    Publish Approved (Free)
                  </button>
                  {draftCanEdu && (
                    <button
                      type="button"
                      disabled={quickSignalSaving}
                      onClick={() =>
                        void handleQuickPublishSignal("published", "free", "educational_breakdown")
                      }
                      className="min-h-[42px] px-3.5 rounded-xl border border-neutral-300 dark:border-dpx-border text-xs font-semibold text-neutral-900 dark:text-white cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Publish Educational Breakdown
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={quickSignalSaving}
                    onClick={() => void handleQuickPublishSignal("draft", undefined, "private_review")}
                    className="min-h-[42px] px-3.5 rounded-xl border border-neutral-300 dark:border-dpx-border text-xs font-semibold text-neutral-900 dark:text-white cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Save Private Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDraftToSignalsCms(quickSignalDraft)}
                    className="min-h-[42px] px-3 rounded-xl text-xs font-semibold text-dpx-teal hover:underline cursor-pointer ml-auto whitespace-nowrap shrink-0"
                  >
                    Edit in Signals CMS
                  </button>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Mute User Modal */}
      {muteTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmitMute(muteTarget, true, muteDurationHours, muteReason);
            }}
            className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-dpx-border bg-white dark:bg-dpx-surface p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
                  <VolumeX className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                    Mute {muteTarget.displayName}
                  </h3>
                  <p className="text-[11px] text-neutral-500">
                    Blocks community posting, Stories, comments, DMs, and 24h notes.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMuteTarget(null)}
                className="p-1.5 rounded-lg border border-neutral-200 dark:border-dpx-border cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Mute Duration
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {[
                  { label: "1h", hours: 1 },
                  { label: "24h", hours: 24 },
                  { label: "7d", hours: 24 * 7 },
                  { label: "30d", hours: 24 * 30 },
                  { label: "Perm", hours: null },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setMuteDurationHours(opt.hours)}
                    className={`py-2 rounded-xl border text-xs font-mono font-semibold cursor-pointer ${
                      muteDurationHours === opt.hours
                        ? "border-amber-500 bg-amber-500/15 text-amber-500"
                        : "border-neutral-300 dark:border-dpx-border text-neutral-600 dark:text-neutral-300"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Reason (shown to user)
              </label>
              <textarea
                rows={2}
                value={muteReason}
                onChange={(e) => setMuteReason(e.target.value)}
                placeholder="e.g. Spamming unverified external links..."
                className="w-full rounded-xl border border-neutral-300 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated p-2.5 text-xs focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setMuteTarget(null)}
                className="min-h-[38px] px-4 rounded-xl border border-neutral-300 dark:border-dpx-border text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyUserId === muteTarget.id}
                className="min-h-[38px] px-4 rounded-xl bg-amber-500 text-black text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {busyUserId === muteTarget.id ? "Applying..." : "Mute Account"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Ban User Modal */}
      {banTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmitBan(banTarget, true, banReason);
            }}
            className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-white dark:bg-dpx-surface p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center">
                  <Ban className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                    Ban {banTarget.displayName}
                  </h3>
                  <p className="text-[11px] text-neutral-500">
                    Revokes active tokens and blocks password &amp; Google sign-in.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBanTarget(null)}
                className="p-1.5 rounded-lg border border-neutral-200 dark:border-dpx-border cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Suspension Reason
              </label>
              <textarea
                rows={2}
                required
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder="Reason for account suspension..."
                className="w-full rounded-xl border border-neutral-300 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated p-2.5 text-xs focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setBanTarget(null)}
                className="min-h-[38px] px-4 rounded-xl border border-neutral-300 dark:border-dpx-border text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyUserId === banTarget.id}
                className="min-h-[38px] px-4 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {busyUserId === banTarget.id ? "Banning..." : "Ban Account"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete User Two-Step Confirmation Modal */}
      {deleteUserTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmDeleteUser}
            className="w-full max-w-md rounded-2xl border border-rose-500/50 bg-white dark:bg-dpx-surface p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center">
                  <UserX className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                    Delete {deleteUserTarget.displayName}?
                  </h3>
                  <p className="text-[11px] text-rose-500 font-medium">
                    Irreversible: removes user, sessions, journal, wallet, DMs &amp; messages.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteUserTarget(null)}
                className="p-1.5 rounded-lg border border-neutral-200 dark:border-dpx-border cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] text-neutral-600 dark:text-neutral-300">
                Type <span className="font-mono font-bold text-rose-500">@{deleteUserTarget.handle}</span> to confirm permanent deletion:
              </label>
              <input
                type="text"
                required
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder={`@${deleteUserTarget.handle}`}
                className="w-full min-h-[38px] rounded-xl border border-neutral-300 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated px-3 text-xs font-mono focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteUserTarget(null)}
                className="min-h-[38px] px-4 rounded-xl border border-neutral-300 dark:border-dpx-border text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  busyUserId === deleteUserTarget.id ||
                  deleteConfirmText.trim().replace(/^@/, "").toLowerCase() !==
                    deleteUserTarget.handle.toLowerCase()
                }
                className="min-h-[38px] px-4 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer disabled:opacity-45"
              >
                {busyUserId === deleteUserTarget.id ? "Deleting..." : "Delete Permanently"}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Bulk Delete Selected Users Two-Step Confirmation Modal */}
      {bulkDeleteTargets && bulkDeleteTargets.length > 0 && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmBulkDeleteUsers}
            className="w-full max-w-lg rounded-2xl border border-rose-500/50 bg-white dark:bg-dpx-surface p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                  <UserX className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                    Delete {bulkDeleteTargets.length} Selected User{bulkDeleteTargets.length === 1 ? "" : "s"}?
                  </h3>
                  <p className="text-[11px] text-rose-500 font-medium">
                    Irreversible: permanently deletes all selected accounts, sessions, wallets, journals, messages &amp; DMs.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBulkDeleteTargets(null);
                  setDeleteConfirmText("");
                }}
                className="p-1.5 rounded-lg border border-neutral-200 dark:border-dpx-border cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-44 overflow-y-auto rounded-xl border border-neutral-200 dark:border-dpx-border divide-y divide-neutral-200 dark:divide-dpx-border bg-neutral-50 dark:bg-dpx-elevated/60">
              {bulkDeleteTargets.map((target) => (
                <div key={target.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-neutral-950 dark:text-white truncate">
                      {target.displayName}
                    </div>
                    <div className="text-[11px] text-neutral-500 truncate">
                      @{target.handle} · {target.email}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-neutral-200/70 dark:bg-dpx-surface font-semibold text-[10px] shrink-0">
                    {formatRoleLabel(target.role)}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] text-neutral-600 dark:text-neutral-300">
                Type <span className="font-mono font-bold text-rose-500">DELETE</span> to permanently delete these {bulkDeleteTargets.length} account{bulkDeleteTargets.length === 1 ? "" : "s"}:
              </label>
              <input
                type="text"
                required
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
                className="w-full min-h-[38px] rounded-xl border border-neutral-300 dark:border-dpx-border bg-neutral-50 dark:bg-dpx-elevated px-3 text-xs font-mono focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setBulkDeleteTargets(null);
                  setDeleteConfirmText("");
                }}
                className="min-h-[38px] px-4 rounded-xl border border-neutral-300 dark:border-dpx-border text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  bulkDeletingUsers || deleteConfirmText.trim().toUpperCase() !== "DELETE"
                }
                className="min-h-[38px] px-4 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer disabled:opacity-45"
              >
                {bulkDeletingUsers
                  ? "Deleting..."
                  : `Delete ${bulkDeleteTargets.length} Account${bulkDeleteTargets.length === 1 ? "" : "s"}`}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
