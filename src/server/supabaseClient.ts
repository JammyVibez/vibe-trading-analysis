import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const SUPABASE_MEDIA_BUCKET = "dpx-media";

export interface SupabaseStatusInfo {
  configured: boolean;
  url: string;
  keySource: "service_role" | "secret" | "none";
}

let cachedClient: SupabaseClient | null = null;
let cachedKey = "";

/** Test and offline runs must never reach the shared remote database. */
function isRemoteDisabled(): boolean {
  return /^(1|true|yes)$/i.test(String(process.env.DPX_DISABLE_REMOTE ?? "").trim());
}

export function getSupabaseConfig(): SupabaseStatusInfo {
  if (isRemoteDisabled()) return { configured: false, url: "", keySource: "none" };
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  const serviceRole = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const secretKey = (process.env.SUPABASE_SECRET_KEY || "").trim();

  if (!url || (!serviceRole && !secretKey)) {
    return { configured: false, url: "", keySource: "none" };
  }

  return {
    configured: true,
    url,
    keySource: serviceRole ? "service_role" : "secret",
  };
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  if (isRemoteDisabled()) return null;
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ""
  ).trim();
  if (!url || !key) return null;

  const cacheId = `${url}::${key.slice(-12)}`;
  if (cachedClient && cachedKey === cacheId) {
    return cachedClient;
  }

  cachedClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  cachedKey = cacheId;
  return cachedClient;
}

export function isMissingSupabaseTableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code ?? "")
      : "";
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    code === "PGRST204" ||
    /could not find the table|relation .* does not exist|schema cache/i.test(msg)
  );
}

function camelToSnake(input: string): string {
  return input
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .toLowerCase();
}

function snakeToCamel(input: string): string {
  return input.replace(/_([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());
}

function toSnakeRow(obj: Record<string, unknown>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) continue;
    row[camelToSnake(key)] = value;
  }
  return row;
}

function toCamelRow<T = Record<string, unknown>>(row: Record<string, unknown>): T {
  const obj: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (value === null) {
      obj[snakeToCamel(key)] = undefined;
    } else {
      obj[snakeToCamel(key)] = value;
    }
  }
  return obj as T;
}

function throwIfError(error: { message: string; code?: string } | null, context: string): void {
  if (!error) return;
  const err = new Error(`[Supabase:${context}] ${error.message}`) as Error & { code?: string };
  if (error.code) err.code = error.code;
  throw err;
}

async function fetchAllRows(
  client: SupabaseClient,
  table: string,
  opts?: { eq?: [string, string]; order?: { col: string; ascending?: boolean } }
): Promise<Record<string, unknown>[]> {
  const pageSize = 1000;
  const all: Record<string, unknown>[] = [];
  let offset = 0;

  while (true) {
    let query = client.from(table).select("*").range(offset, offset + pageSize - 1);
    if (opts?.eq) {
      query = query.eq(opts.eq[0], opts.eq[1]);
    }
    if (opts?.order) {
      query = query.order(opts.order.col, { ascending: opts.order.ascending ?? true });
    }
    const { data, error } = await query;
    throwIfError(error, `select:${table}`);
    const batch = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
    all.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
    if (offset >= 25_000) break;
  }

  return all;
}

async function upsertRow(
  client: SupabaseClient,
  table: string,
  onConflict: string,
  payload: Record<string, unknown>
): Promise<void> {
  const { error } = await client.from(table).upsert(toSnakeRow(payload), { onConflict });
  throwIfError(error, `upsert:${table}`);
}

async function deleteEq(
  client: SupabaseClient,
  table: string,
  column: string,
  value: string
): Promise<void> {
  const { error } = await client.from(table).delete().eq(column, value);
  throwIfError(error, `delete:${table}`);
}

function safeParseJson<T = unknown>(raw: unknown): T | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

export async function uploadMediaToSupabaseStorage(params: {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<{ publicUrl: string; storagePath: string } | null> {
  const client = getSupabaseAdminClient();
  if (!client) return null;

  const storagePath = `uploads/${params.fileName}`;
  const { error } = await client.storage
    .from(SUPABASE_MEDIA_BUCKET)
    .upload(storagePath, params.buffer, {
      contentType: params.mimeType,
      upsert: true,
    });
  if (error) {
    throw new Error(`[Supabase:storage:upload] ${error.message}`);
  }
  const { data } = client.storage.from(SUPABASE_MEDIA_BUCKET).getPublicUrl(storagePath);
  return {
    publicUrl: data.publicUrl,
    storagePath,
  };
}

export async function removeMediaFromSupabaseStorage(storagePathOrFile: string): Promise<boolean> {
  const client = getSupabaseAdminClient();
  if (!client) return false;
  const storagePath = storagePathOrFile.startsWith("uploads/")
    ? storagePathOrFile
    : `uploads/${storagePathOrFile}`;
  const { error } = await client.storage.from(SUPABASE_MEDIA_BUCKET).remove([storagePath]);
  return !error;
}

export interface SupabaseBackendClient {
  query: (op: string, args?: Record<string, any>) => Promise<any>;
  mutation: (op: string, args?: Record<string, any>) => Promise<any>;
  rawClient: SupabaseClient;
}

async function handleQuery(
  client: SupabaseClient,
  op: string,
  args: Record<string, any> = {}
): Promise<any> {
  switch (op) {
    // --- tradingMemory ---
    case "tradingMemory.listUsers": {
      const rows = await fetchAllRows(client, "users");
      return rows.map((r) => {
        const u = toCamelRow<Record<string, any>>(r);
        return {
          ...u,
          id: u.userId,
          authProvider: u.authProvider ?? (u.passwordHash ? "password" : "google"),
          hasPassword: u.hasPassword ?? Boolean(u.passwordHash),
          role: u.role ?? "free_student",
        };
      });
    }
    case "tradingMemory.listAuthSessions": {
      const rows = await fetchAllRows(client, "auth_sessions");
      return rows.map((r) => toCamelRow(r));
    }
    case "tradingMemory.listSessionsWithTurns": {
      const sessionRows = await fetchAllRows(
        client,
        "agent_sessions",
        args.userId ? { eq: ["user_id", String(args.userId)] } : undefined
      );
      const turnRows = await fetchAllRows(
        client,
        "chat_turns",
        args.userId ? { eq: ["user_id", String(args.userId)] } : undefined
      );
      const turnsBySession = new Map<string, Record<string, any>[]>();
      for (const raw of turnRows) {
        const t = toCamelRow<Record<string, any>>(raw);
        const list = turnsBySession.get(t.sessionId) ?? [];
        list.push(t);
        turnsBySession.set(t.sessionId, list);
      }
      return sessionRows
        .map((r) => toCamelRow<Record<string, any>>(r))
        .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")))
        .map((s) => ({
          id: s.sessionId,
          userId: s.userId ?? "default",
          title: s.title,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
          turns: (turnsBySession.get(s.sessionId) ?? [])
            .sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")))
            .map((t) => ({
              id: t.turnId,
              role: t.role,
              content: t.content,
              createdAt: t.createdAt,
              hasImage: t.hasImage,
              brief: safeParseJson(t.briefJson),
              quant: safeParseJson(t.quantJson),
              htfQuant: safeParseJson(t.htfQuantJson),
              scanResults: safeParseJson(t.scanResultsJson),
              backtest: safeParseJson(t.backtestJson),
              sources: safeParseJson(t.sourcesJson),
              screenshotReport: safeParseJson(t.screenshotReportJson),
              toolsUsed: t.toolsUsed,
            })),
        }));
    }
    case "tradingMemory.listJournalEntries": {
      const rows = await fetchAllRows(
        client,
        "journal_entries",
        args.userId ? { eq: ["user_id", String(args.userId)] } : undefined
      );
      return rows
        .map((r) => toCamelRow<Record<string, any>>(r))
        .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
        .map((r) => ({
          id: r.entryId,
          userId: r.userId ?? "default",
          createdAt: r.createdAt,
          symbol: r.symbol,
          timeframe: r.timeframe,
          action: r.action,
          confidence: r.confidence,
          visualBias: r.visualBias,
          quantBias: r.quantBias,
          aligned: r.aligned,
          entryZone: r.entryZone,
          stopLoss: r.stopLoss,
          takeProfit: r.takeProfit,
          holdingPeriod: r.holdingPeriod,
          riskUsd: r.riskUsd,
          outcome: r.outcome,
          pnlPct: r.pnlPct,
          notes: r.notes,
        }));
    }
    case "tradingMemory.listMemories": {
      const rows = await fetchAllRows(
        client,
        "ai_memories",
        args.userId ? { eq: ["user_id", String(args.userId)] } : undefined
      );
      return rows
        .map((r) => toCamelRow<Record<string, any>>(r))
        .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
        .map((m) => ({
          id: m.memoryId,
          userId: m.userId ?? "default",
          createdAt: m.createdAt,
          category: m.category,
          symbol: m.symbol,
          timeframe: m.timeframe,
          title: m.title,
          lesson: m.lesson,
          mistakeTag: m.mistakeTag,
          sourceType: m.sourceType,
          sourceRefId: m.sourceRefId,
          importance: m.importance,
        }));
    }
    case "tradingMemory.listAllWalletsAndTransactions": {
      const [walletRows, txRows] = await Promise.all([
        fetchAllRows(client, "paper_wallets"),
        fetchAllRows(client, "wallet_transactions"),
      ]);
      return {
        wallets: walletRows.map((r) => toCamelRow(r)),
        transactions: txRows
          .map((r) => toCamelRow<Record<string, any>>(r))
          .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))),
      };
    }
    case "tradingMemory.listAnalysisReports": {
      const rows = await fetchAllRows(
        client,
        "analysis_reports",
        args.userId ? { eq: ["user_id", String(args.userId)] } : undefined
      );
      return rows
        .map((r) => toCamelRow<Record<string, any>>(r))
        .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
        .map((r) => ({
          id: r.reportId,
          userId: r.userId ?? "default",
          createdAt: r.createdAt,
          kind: r.kind,
          symbol: r.symbol,
          timeframe: r.timeframe,
          platform: r.platform,
          analysisMode: r.analysisMode,
          direction: r.direction,
          action: r.action,
          confidenceScore: r.confidenceScore,
          summary: r.summary,
          payload: safeParseJson(r.payloadJson) ?? {},
          imageDataUrl: r.imageDataUrl,
        }));
    }
    case "tradingMemory.listPasswordResets": {
      const rows = await fetchAllRows(client, "password_resets");
      return rows.map((r) => toCamelRow(r));
    }
    case "tradingMemory.listNotifications": {
      const rows = await fetchAllRows(
        client,
        "notifications",
        args.userId ? { eq: ["user_id", String(args.userId)] } : undefined
      );
      return rows
        .map((r) => toCamelRow<Record<string, any>>(r))
        .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
        .map((n) => ({
          ...n,
          id: n.notificationId,
          targetContext: safeParseJson(n.targetContextJson),
        }));
    }
    case "tradingMemory.listAlertPreferences": {
      const rows = await fetchAllRows(client, "alert_preferences");
      return rows.map((r) => toCamelRow(r));
    }
    case "tradingMemory.getAiRoutingConfig": {
      const { data, error } = await client
        .from("ai_routing_configs")
        .select("*")
        .eq("config_key", "default")
        .maybeSingle();
      throwIfError(error, "select:ai_routing_configs");
      return data ? toCamelRow(data as Record<string, unknown>) : null;
    }
    case "tradingMemory.getPlatformSnapshot": {
      const key = String(args.snapshotKey || "main");
      const { data, error } = await client
        .from("platform_snapshots")
        .select("*")
        .eq("snapshot_key", key)
        .maybeSingle();
      throwIfError(error, "select:platform_snapshots");
      return data ? toCamelRow(data as Record<string, unknown>) : null;
    }

    // --- platformTables ---
    case "platformTables.listFollows": {
      const rows = await fetchAllRows(client, "user_follows");
      return rows.map((r) => toCamelRow(r));
    }
    case "platformTables.listMediaAssets": {
      const rows = await fetchAllRows(client, "media_assets");
      return rows.map((r) => toCamelRow(r));
    }
    case "platformTables.listIntelligenceScanRuns": {
      const rows = await fetchAllRows(client, "intelligence_scan_runs");
      const limit = Math.min(50, Math.max(1, Number(args.limit) || 20));
      return rows
        .map((r) => toCamelRow<Record<string, any>>(r))
        .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
        .slice(0, limit);
    }
    case "platformTables.listPlatformTablesState": {
      const [
        stories,
        notes,
        spaceReads,
        userFollows,
        signals,
        communitySpaces,
        communityMessages,
        contentReports,
        directThreads,
        directMessages,
        academyCourses,
        academyModules,
        academyLessons,
        courseEnrollments,
        lessonNotes,
        lessonQuestions,
        upcomingClasses,
        streamVideos,
        challenges,
        challengeSubmissions,
        announcements,
        paymentTransactions,
        studentAiSessions,
        mediaAssets,
      ] = await Promise.all([
        fetchAllRows(client, "stories"),
        fetchAllRows(client, "notes"),
        fetchAllRows(client, "space_reads"),
        fetchAllRows(client, "user_follows"),
        fetchAllRows(client, "signals"),
        fetchAllRows(client, "community_spaces"),
        fetchAllRows(client, "community_messages"),
        fetchAllRows(client, "content_reports"),
        fetchAllRows(client, "direct_threads"),
        fetchAllRows(client, "direct_messages"),
        fetchAllRows(client, "academy_courses"),
        fetchAllRows(client, "academy_modules"),
        fetchAllRows(client, "academy_lessons"),
        fetchAllRows(client, "course_enrollments"),
        fetchAllRows(client, "lesson_notes"),
        fetchAllRows(client, "lesson_questions"),
        fetchAllRows(client, "upcoming_classes"),
        fetchAllRows(client, "stream_videos"),
        fetchAllRows(client, "challenges"),
        fetchAllRows(client, "challenge_submissions"),
        fetchAllRows(client, "announcements"),
        fetchAllRows(client, "payment_transactions"),
        fetchAllRows(client, "student_ai_sessions"),
        fetchAllRows(client, "media_assets"),
      ]);
      const mapRows = (rows: Record<string, unknown>[]) => rows.map((r) => toCamelRow(r));
      return {
        stories: mapRows(stories),
        notes: mapRows(notes),
        spaceReads: mapRows(spaceReads),
        userFollows: mapRows(userFollows),
        signals: mapRows(signals),
        communitySpaces: mapRows(communitySpaces),
        communityMessages: mapRows(communityMessages),
        contentReports: mapRows(contentReports),
        directThreads: mapRows(directThreads),
        directMessages: mapRows(directMessages),
        academyCourses: mapRows(academyCourses),
        academyModules: mapRows(academyModules),
        academyLessons: mapRows(academyLessons),
        courseEnrollments: mapRows(courseEnrollments),
        lessonNotes: mapRows(lessonNotes),
        lessonQuestions: mapRows(lessonQuestions),
        upcomingClasses: mapRows(upcomingClasses),
        streamVideos: mapRows(streamVideos),
        challenges: mapRows(challenges),
        challengeSubmissions: mapRows(challengeSubmissions),
        announcements: mapRows(announcements),
        paymentTransactions: mapRows(paymentTransactions),
        studentAiSessions: mapRows(studentAiSessions),
        mediaAssets: mapRows(mediaAssets),
      };
    }

    // --- marketIntelligence ---
    case "marketIntelligence.listNewsSources":
      return (await fetchAllRows(client, "news_sources")).map((r) => toCamelRow(r));
    case "marketIntelligence.listNewsArticles":
      return (await fetchAllRows(client, "news_articles")).map((r) => toCamelRow(r));
    case "marketIntelligence.listEconomicCalendarEvents":
      return (await fetchAllRows(client, "economic_calendar_events")).map((r) => toCamelRow(r));
    case "marketIntelligence.listAiEconomicAnalyses":
      return (await fetchAllRows(client, "ai_economic_analyses")).map((r) => toCamelRow(r));
    case "marketIntelligence.listProposedEconomicSignals":
      return (await fetchAllRows(client, "proposed_economic_signals")).map((r) => toCamelRow(r));
    case "marketIntelligence.listMarketAlertPreferences":
      return (await fetchAllRows(client, "market_alert_preferences")).map((r) => toCamelRow(r));
    case "marketIntelligence.listAlertDeliveryRecords":
      return (await fetchAllRows(client, "alert_delivery_records")).map((r) => toCamelRow(r));

    default:
      throw new Error(`Unsupported Supabase query operation: ${op}`);
  }
}

async function handleMutation(
  client: SupabaseClient,
  op: string,
  args: Record<string, any> = {}
): Promise<any> {
  switch (op) {
    // --- tradingMemory ---
    case "tradingMemory.upsertUser":
      await upsertRow(client, "users", "user_id", args);
      return args.userId;
    case "tradingMemory.deleteUserAccount": {
      const uid = String(args.userId || "");
      await Promise.all([
        deleteEq(client, "users", "user_id", uid),
        deleteEq(client, "auth_sessions", "user_id", uid),
        deleteEq(client, "notifications", "user_id", uid),
        deleteEq(client, "alert_preferences", "user_id", uid),
        deleteEq(client, "password_resets", "user_id", uid),
        deleteEq(client, "journal_entries", "user_id", uid),
        deleteEq(client, "agent_sessions", "user_id", uid),
        deleteEq(client, "chat_turns", "user_id", uid),
        deleteEq(client, "ai_memories", "user_id", uid),
        deleteEq(client, "paper_wallets", "user_id", uid),
        deleteEq(client, "wallet_transactions", "user_id", uid),
        deleteEq(client, "analysis_reports", "user_id", uid),
      ]);
      return true;
    }
    case "tradingMemory.createAuthSession":
      await upsertRow(client, "auth_sessions", "token_id", args);
      return true;
    case "tradingMemory.deleteAuthSession":
      await deleteEq(client, "auth_sessions", "token_id", String(args.tokenId));
      return true;
    case "tradingMemory.createSession":
      await upsertRow(client, "agent_sessions", "session_id", args);
      return {
        id: args.sessionId,
        userId: args.userId ?? "default",
        title: args.title,
        createdAt: args.createdAt,
        updatedAt: args.updatedAt,
        turns: [],
      };
    case "tradingMemory.appendTurn": {
      const { data: existingSession, error: sessErr } = await client
        .from("agent_sessions")
        .select("session_id, title")
        .eq("session_id", String(args.sessionId))
        .maybeSingle();
      throwIfError(sessErr, "select:agent_sessions");
      if (!existingSession) {
        await upsertRow(client, "agent_sessions", "session_id", {
          sessionId: args.sessionId,
          userId: args.userId,
          title: String(args.maybeTitle || "").trim() || "New Signal Research",
          createdAt: args.createdAt,
          updatedAt: args.createdAt,
        });
      } else {
        const updatePayload: Record<string, unknown> = { updated_at: args.createdAt };
        const defaultTitles = new Set([
          "DPX Signal Studio",
          "Chart Analysis Workspace",
          "New Signal Research",
          "New Chart Research",
          "New Chat",
        ]);
        if (args.maybeTitle && defaultTitles.has(String(existingSession.title || ""))) {
          updatePayload.title = String(args.maybeTitle).trim().slice(0, 80);
        }
        const { error: updErr } = await client
          .from("agent_sessions")
          .update(updatePayload)
          .eq("session_id", String(args.sessionId));
        throwIfError(updErr, "update:agent_sessions");
      }
      await upsertRow(client, "chat_turns", "turn_id", {
        turnId: args.turnId,
        sessionId: args.sessionId,
        userId: args.userId,
        role: args.role,
        content: args.content,
        createdAt: args.createdAt,
        hasImage: args.hasImage,
        briefJson: args.briefJson,
        quantJson: args.quantJson,
        htfQuantJson: args.htfQuantJson,
        scanResultsJson: args.scanResultsJson,
        backtestJson: args.backtestJson,
        sourcesJson: args.sourcesJson,
        screenshotReportJson: args.screenshotReportJson,
        toolsUsed: args.toolsUsed,
      });
      return true;
    }
    case "tradingMemory.renameSession": {
      const { error } = await client
        .from("agent_sessions")
        .update({
          title: String(args.title || "").trim().slice(0, 80) || "DPX Signal Studio",
          updated_at: new Date().toISOString(),
        })
        .eq("session_id", String(args.sessionId));
      throwIfError(error, "rename:agent_sessions");
      return true;
    }
    case "tradingMemory.deleteSession":
      await deleteEq(client, "chat_turns", "session_id", String(args.sessionId));
      await deleteEq(client, "agent_sessions", "session_id", String(args.sessionId));
      return true;
    case "tradingMemory.addJournalEntry":
      await upsertRow(client, "journal_entries", "entry_id", args);
      return args.entryId;
    case "tradingMemory.updateJournalEntry": {
      const patch: Record<string, unknown> = {};
      if (args.outcome !== undefined) patch.outcome = args.outcome;
      if (args.pnlPct !== undefined) patch.pnl_pct = args.pnlPct;
      if (args.notes !== undefined) patch.notes = args.notes;
      if (Object.keys(patch).length > 0) {
        const { error } = await client
          .from("journal_entries")
          .update(patch)
          .eq("entry_id", String(args.entryId));
        throwIfError(error, "update:journal_entries");
      }
      return true;
    }
    case "tradingMemory.deleteJournalEntry":
      await deleteEq(client, "journal_entries", "entry_id", String(args.entryId));
      return true;
    case "tradingMemory.addMemory":
      await upsertRow(client, "ai_memories", "memory_id", args);
      return args.memoryId;
    case "tradingMemory.deleteMemory":
      await deleteEq(client, "ai_memories", "memory_id", String(args.memoryId));
      return true;
    case "tradingMemory.upsertWalletState":
      await upsertRow(client, "paper_wallets", "wallet_id", args);
      return true;
    case "tradingMemory.addWalletTransaction":
      await upsertRow(client, "wallet_transactions", "tx_id", args);
      return args.txId;
    case "tradingMemory.createPasswordReset":
      await upsertRow(client, "password_resets", "token_hash", args);
      return args.resetId;
    case "tradingMemory.markPasswordResetUsed": {
      const { error } = await client
        .from("password_resets")
        .update({ used_at: args.usedAt })
        .eq("token_hash", String(args.tokenHash));
      throwIfError(error, "update:password_resets");
      return true;
    }
    case "tradingMemory.saveAnalysisReport":
      await upsertRow(client, "analysis_reports", "report_id", args);
      return args.reportId;
    case "tradingMemory.deleteAnalysisReport":
      await deleteEq(client, "analysis_reports", "report_id", String(args.reportId));
      return true;
    case "tradingMemory.createNotification":
      await upsertRow(client, "notifications", "notification_id", args);
      return args.notificationId;
    case "tradingMemory.markNotificationRead": {
      const { error } = await client
        .from("notifications")
        .update({ is_read: true })
        .eq("notification_id", String(args.notificationId));
      throwIfError(error, "update:notifications");
      return true;
    }
    case "tradingMemory.markAllNotificationsRead": {
      const { error } = await client
        .from("notifications")
        .update({ is_read: true })
        .eq("user_id", String(args.userId));
      throwIfError(error, "update:notifications:all");
      return true;
    }
    case "tradingMemory.deleteNotification":
      await deleteEq(client, "notifications", "notification_id", String(args.notificationId));
      return true;
    case "tradingMemory.clearUserNotifications":
      await deleteEq(client, "notifications", "user_id", String(args.userId));
      return true;
    case "tradingMemory.upsertAlertPreferences":
      await upsertRow(client, "alert_preferences", "user_id", args);
      return true;
    case "tradingMemory.upsertAiRoutingConfig":
      await upsertRow(client, "ai_routing_configs", "config_key", {
        configKey: "default",
        ...args,
      });
      return true;
    case "tradingMemory.upsertPlatformSnapshot":
      await upsertRow(client, "platform_snapshots", "snapshot_key", args);
      return args.snapshotKey;

    // --- platformTables ---
    case "platformTables.registerMediaAsset":
      await upsertRow(client, "media_assets", "asset_id", {
        assetId: args.assetId,
        uploaderId: args.uploaderId,
        mimeType: args.mimeType,
        fileName: args.fileName,
        sizeBytes: args.sizeBytes,
        storageId: args.storageId,
        publicUrl: args.publicUrl || "",
        createdAt: args.createdAt,
      });
      return { assetId: args.assetId, publicUrl: args.publicUrl || "" };
    case "platformTables.deleteMediaAsset":
      await deleteEq(client, "media_assets", "asset_id", String(args.assetId));
      return true;
    case "platformTables.upsertStory":
      await upsertRow(client, "stories", "story_id", args);
      return args.storyId;
    case "platformTables.deleteStory":
      await deleteEq(client, "stories", "story_id", String(args.storyId));
      return true;
    case "platformTables.setUserFollow": {
      const followKey = `${args.followerId}:${args.followingId}`;
      if (args.following) {
        await upsertRow(client, "user_follows", "follow_key", {
          followKey,
          followerId: args.followerId,
          followingId: args.followingId,
          createdAt: args.createdAt,
        });
      } else {
        await deleteEq(client, "user_follows", "follow_key", followKey);
      }
      return true;
    }
    case "platformTables.upsertSignal":
      await upsertRow(client, "signals", "signal_id", args);
      return args.signalId;
    case "platformTables.deleteSignal":
      await deleteEq(client, "signals", "signal_id", String(args.signalId));
      return true;
    case "platformTables.upsertCommunitySpace":
      await upsertRow(client, "community_spaces", "space_id", args);
      return args.spaceId;
    case "platformTables.upsertCommunityMessage":
      await upsertRow(client, "community_messages", "message_id", args);
      return args.messageId;
    case "platformTables.deleteCommunityMessage":
      await deleteEq(client, "community_messages", "message_id", String(args.messageId));
      return true;
    case "platformTables.upsertContentReport":
      await upsertRow(client, "content_reports", "report_id", args);
      return args.reportId;
    case "platformTables.upsertDirectThread":
      await upsertRow(client, "direct_threads", "thread_id", args);
      return args.threadId;
    case "platformTables.upsertDirectMessage":
      await upsertRow(client, "direct_messages", "message_id", args);
      return args.messageId;
    case "platformTables.deleteDirectMessage":
      await deleteEq(client, "direct_messages", "message_id", String(args.messageId));
      return true;
    case "platformTables.upsertAcademyCourse":
      await upsertRow(client, "academy_courses", "course_id", args);
      return args.courseId;
    case "platformTables.deleteAcademyCourse": {
      const cid = String(args.courseId);
      await Promise.all([
        deleteEq(client, "academy_courses", "course_id", cid),
        deleteEq(client, "academy_modules", "course_id", cid),
        deleteEq(client, "academy_lessons", "course_id", cid),
        deleteEq(client, "course_enrollments", "course_id", cid),
        deleteEq(client, "lesson_questions", "course_id", cid),
      ]);
      return true;
    }
    case "platformTables.upsertAcademyModule":
      await upsertRow(client, "academy_modules", "module_id", args);
      return args.moduleId;
    case "platformTables.upsertAcademyLesson":
      await upsertRow(client, "academy_lessons", "lesson_id", args);
      return args.lessonId;
    case "platformTables.deleteAcademyLesson": {
      const lid = String(args.lessonId);
      await Promise.all([
        deleteEq(client, "academy_lessons", "lesson_id", lid),
        deleteEq(client, "lesson_questions", "lesson_id", lid),
      ]);
      return true;
    }
    case "platformTables.upsertCourseEnrollment":
      await upsertRow(client, "course_enrollments", "enrollment_id", args);
      return args.enrollmentId;
    case "platformTables.upsertLessonNote": {
      const noteKey = `${args.userId}:${args.lessonId}`;
      await upsertRow(client, "lesson_notes", "note_key", { noteKey, ...args });
      return noteKey;
    }
    case "platformTables.upsertLessonQuestion":
      await upsertRow(client, "lesson_questions", "question_id", args);
      return args.questionId;
    case "platformTables.upsertUpcomingClass":
      await upsertRow(client, "upcoming_classes", "class_id", args);
      return args.classId;
    case "platformTables.deleteUpcomingClass":
      await deleteEq(client, "upcoming_classes", "class_id", String(args.classId));
      return true;
    case "platformTables.upsertStreamVideo":
      await upsertRow(client, "stream_videos", "video_id", args);
      return args.videoId;
    case "platformTables.deleteStreamVideo":
      await deleteEq(client, "stream_videos", "video_id", String(args.videoId));
      return true;
    case "platformTables.upsertChallenge":
      await upsertRow(client, "challenges", "challenge_id", args);
      return args.challengeId;
    case "platformTables.deleteChallenge":
      await deleteEq(client, "challenges", "challenge_id", String(args.challengeId));
      return true;
    case "platformTables.upsertChallengeSubmission":
      await upsertRow(client, "challenge_submissions", "submission_id", args);
      return args.submissionId;
    case "platformTables.upsertAnnouncement":
      await upsertRow(client, "announcements", "announcement_id", args);
      return args.announcementId;
    case "platformTables.deleteAnnouncement":
      await deleteEq(client, "announcements", "announcement_id", String(args.announcementId));
      return true;
    case "platformTables.upsertPaymentTransaction":
      await upsertRow(client, "payment_transactions", "tx_id", args);
      return args.txId;
    case "platformTables.upsertStudentAiSession":
      await upsertRow(client, "student_ai_sessions", "session_id", args);
      return args.sessionId;
    case "platformTables.deleteStudentAiSession":
      await deleteEq(client, "student_ai_sessions", "session_id", String(args.sessionId));
      return true;
    case "platformTables.upsertNote": {
      // Enforce single active note per user
      await deleteEq(client, "notes", "user_id", String(args.userId));
      await upsertRow(client, "notes", "note_id", args);
      return args.noteId;
    }
    case "platformTables.deleteNote":
      await deleteEq(client, "notes", "note_id", String(args.noteId));
      return true;
    case "platformTables.upsertSpaceRead":
      await upsertRow(client, "space_reads", "read_key", args);
      return args.readKey;
    case "platformTables.upsertIntelligenceScanRun":
      await upsertRow(client, "intelligence_scan_runs", "scan_id", args);
      return args.scanId;
    case "platformTables.upsertIntelligenceScannerConfig":
      await upsertRow(client, "intelligence_scanner_config", "config_id", args);
      return args.configId;
    case "platformTables.insertIntelligenceAdminDecision":
      await upsertRow(client, "intelligence_admin_decisions", "decision_id", args);
      return args.decisionId;
    case "platformTables.purgeUserPlatformData": {
      const uid = String(args.userId || "");
      await Promise.all([
        deleteEq(client, "stories", "user_id", uid),
        deleteEq(client, "notes", "user_id", uid),
        deleteEq(client, "space_reads", "user_id", uid),
        deleteEq(client, "user_follows", "follower_id", uid),
        deleteEq(client, "user_follows", "following_id", uid),
        deleteEq(client, "course_enrollments", "user_id", uid),
        deleteEq(client, "lesson_notes", "user_id", uid),
        deleteEq(client, "challenge_submissions", "user_id", uid),
        deleteEq(client, "student_ai_sessions", "user_id", uid),
        deleteEq(client, "community_messages", "user_id", uid),
        deleteEq(client, "media_assets", "uploader_id", uid),
      ]);
      const threads = await fetchAllRows(client, "direct_threads");
      for (const raw of threads) {
        const t = toCamelRow<{ threadId?: string; participantIds?: string[] }>(raw);
        if (t.threadId && Array.isArray(t.participantIds) && t.participantIds.includes(uid)) {
          await deleteEq(client, "direct_messages", "thread_id", t.threadId);
          await deleteEq(client, "direct_threads", "thread_id", t.threadId);
        }
      }
      return true;
    }

    // --- marketIntelligence ---
    case "marketIntelligence.upsertNewsSource":
      await upsertRow(client, "news_sources", "source_id", args);
      return args.sourceId;
    case "marketIntelligence.upsertNewsArticle":
      await upsertRow(client, "news_articles", "article_id", args);
      return args.articleId;
    case "marketIntelligence.upsertEconomicCalendarEvent":
      await upsertRow(client, "economic_calendar_events", "event_id", args);
      return args.eventId;
    case "marketIntelligence.upsertAiEconomicAnalysis":
      await upsertRow(client, "ai_economic_analyses", "analysis_id", args);
      return args.analysisId;
    case "marketIntelligence.upsertProposedEconomicSignal":
      await upsertRow(client, "proposed_economic_signals", "proposal_id", args);
      return args.proposalId;
    case "marketIntelligence.upsertMarketAlertPreference":
      await upsertRow(client, "market_alert_preferences", "user_id", args);
      return args.userId;
    case "marketIntelligence.createAlertDeliveryRecord":
      await upsertRow(client, "alert_delivery_records", "delivery_id", args);
      return args.deliveryId;

    default:
      throw new Error(`Unsupported Supabase mutation operation: ${op}`);
  }
}

export function createSupabaseBackendClient(): SupabaseBackendClient | null {
  const rawClient = getSupabaseAdminClient();
  if (!rawClient) return null;
  return {
    rawClient,
    query: (op, args) => handleQuery(rawClient, op, args),
    mutation: (op, args) => handleMutation(rawClient, op, args),
  };
}
