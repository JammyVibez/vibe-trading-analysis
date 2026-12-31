import crypto from "node:crypto";
import { Request, Response, Router } from "express";
import type { PublicationWorkflowState } from "../server/analysisQualification.js";
import { formatProviderErrorMessage } from "../server/aiProviders.js";
import {
  activatePremiumForUser,
  adjustUserXpByAdmin,
  adminVerifyUserEmail,
  banUserByAdmin,
  deleteUserByAdmin,
  deleteUsersByAdmin,
  flushConvexWrites,
  getCurrentUserProfile,
  getPublicMemberProfile,
  issueEmailVerificationCode,
  listPublicMemberDirectory,
  listTeamMembersPublic,
  markNotificationRead,
  muteUserByAdmin,
  revokePremiumForUser,
  toggleClassReminder,
  toggleFollowUser,
  UserProfile,
  verifyEmailCode,
} from "../server/journalStore.js";
import { gateAdminSignalPublication } from "../server/adminSignalGate.js";
import { learnFromClosedSignalOutcome } from "../server/mistakeLearning.js";
import { assessAllActiveAdminPositions } from "../server/tradePositionMonitor.js";
import {
  deleteMediaAssetById,
  listAllMediaAssets,
  resolveLocalMediaFilePath,
  saveUploadedMediaFromDevice,
} from "../server/mediaUpload.js";
import {
  addSignalComment,
  addStreamComment,
  addLessonQuestion,
  answerLessonQuestion,
  appendStudentAiTurn,
  completePaystackTransaction,
  createAnnouncement,
  createCommunitySpace,
  createContentReport,
  PublicationRestrictionError,
  createOrDraftAdminSignal,
  createPendingPaystackTransaction,
  createStudentAiSession,
  deleteAcademyCourse,
  deleteAcademyLesson,
  deleteAdminSignal,
  deleteAnnouncement,
  deleteChallenge,
  deleteCommunityMessage,
  deleteDirectMessage,
  deleteStreamVideo,
  deleteStudentAiSession,
  deleteUpcomingClass,
  deleteUserNote,
  editCommunityMessage,
  editDirectMessage,
  enrollInCourse,
  getCourseDetailForUser,
  getEducationalLeaderboard,
  getMemberActivitySummary,
  getOrCreateDirectThread,
  getPlatformAnalyticsForAdmin,
  getPublishedSignalDetailForUser,
  getSignalPerformanceReport,
  monitorPublishedSignalLifecycles,
  getStudentAiSession,
  listActiveNotesForUser,
  listAdminSignals,
  listAllCommunityMessagesForAdmin,
  listAllNotesForAdmin,
  listAllPaystackTransactionsForAdmin,
  listAnnouncements,
  listChallengesForUser,
  listCommunityMessages,
  listCommunitySpacesForUser,
  listContentReports,
  listCoursesForUser,
  listDirectMessages,
  listDirectThreadsForUser,
  listPaystackTransactionsForUser,
  listPublishedSignalsForUser,
  listStreamVideos,
  listStudentAiSessions,
  listUpcomingClasses,
  markCommunitySpaceRead,
  type NoteVisibility,
  pinDirectMessage,
  postCommunityMessage,
  PREMIUM_MONTHLY_KOBO,
  PREMIUM_MONTHLY_NGN,
  publishStreamVideo,
  purgeUserPlatformData,
  reactToDirectMessage,
  resolveContentReport,
  saveLessonNote,
  sendDirectMessage,
  submitChallengeAttempt,
  subscribePlatformEvents,
  toggleCommunityBookmark,
  toggleCommunityMessagePin,
  toggleCommunityReaction,
  toggleCommunityRepost,
  toggleLessonCompletion,
  toggleStreamLike,
  trackStreamEngagement,
  transitionAdminSignalWorkflow,
  updateAdminSignal,
  updateCommunitySpace,
  upsertAcademyCourse,
  upsertAcademyLesson,
  upsertAcademyModule,
  upsertChallenge,
  upsertUpcomingClass,
  upsertUserNote,
  voteCommunityPoll,
} from "../server/platformStore.js";
import { canAccessPremiumContent, isExecutiveAdminRole, isStaffRole } from "../server/rbac.js";
import { validateInstrumentFeed } from "../server/marketDataValidation.js";
import { runStudentAiAssistant } from "../server/studentAi.js";

const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME
);

async function flushIfServerless() {
  if (IS_SERVERLESS) {
    await flushConvexWrites(4000);
  }
}

function requireAuth(req: Request, res: Response): UserProfile | null {
  const user = getCurrentUserProfile();
  if (!user) {
    res.status(401).json({ detail: "Please sign in to continue." });
    return null;
  }
  return user;
}

function requireStaff(res: Response): UserProfile | null {
  const user = getCurrentUserProfile();
  if (!user) {
    res.status(401).json({ detail: "Please sign in to continue." });
    return null;
  }
  if (!isStaffRole(user.role)) {
    res.status(403).json({ detail: "DPX Staff or Admin privileges required." });
    return null;
  }
  return user;
}

function requireExecutiveAdmin(res: Response): UserProfile | null {
  const user = getCurrentUserProfile();
  if (!user) {
    res.status(401).json({ detail: "Please sign in to continue." });
    return null;
  }
  if (!isExecutiveAdminRole(user.role)) {
    res.status(403).json({ detail: "Executive Admin privileges required." });
    return null;
  }
  return user;
}

function resolveOrigin(req: Request, bodyOrigin?: string): string {
  const clean = (v: string) => v.trim().replace(/\/+$/, "");
  if (bodyOrigin) {
    try {
      const u = new URL(bodyOrigin);
      if (u.protocol === "https:" || u.protocol === "http:") return u.origin;
    } catch {
      // fallback
    }
  }
  if (process.env.APP_URL?.trim()) return clean(process.env.APP_URL);
  const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0]?.trim() || req.protocol || "https";
  const host = (req.headers["x-forwarded-host"] as string)?.split(",")[0]?.trim() || req.get("host") || "localhost:3000";
  return `${proto}://${host}`;
}

export const platformRouter = Router();

// --- Email Verification ---
platformRouter.post("/api/auth/verify-email", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const updated = verifyEmailCode(user.id, String(req.body?.code || ""));
    await flushIfServerless();
    res.json({ user: updated });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/auth/resend-verification", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const result = await issueEmailVerificationCode(user.id);
    await flushIfServerless();
    res.json(result);
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

// --- Signals Centre (Student Paywall-Sanitized) ---
platformRouter.get("/api/signals", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const category = typeof req.query.category === "string" ? req.query.category : undefined;
  const tier = req.query.tier === "free" || req.query.tier === "premium" ? req.query.tier : undefined;
  res.json({
    signals: listPublishedSignalsForUser(user, { category, tier }),
    hasPremiumAccess: canAccessPremiumContent(user),
  });
});

platformRouter.get("/api/market/data-validation", async (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const symbol = typeof req.query.symbol === "string" ? req.query.symbol.trim() : "";
  const timeframe = typeof req.query.timeframe === "string" ? req.query.timeframe.trim() : "5m";
  if (!symbol) {
    res.status(400).json({ detail: "Query parameter 'symbol' is required." });
    return;
  }
  try {
    res.json(await validateInstrumentFeed(symbol, timeframe));
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.get("/api/signals/performance", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  res.json(getSignalPerformanceReport());
});

platformRouter.post("/api/admin/signals/lifecycle/refresh", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const result = await monitorPublishedSignalLifecycles();
    res.json(result);
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.get("/api/signals/:id", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const sig = getPublishedSignalDetailForUser(user, String(req.params.id));
  if (!sig) {
    res.status(404).json({ detail: "Signal not found." });
    return;
  }
  res.json({ signal: sig });
});

platformRouter.post("/api/signals/:id/comments", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const signal = addSignalComment(user, String(req.params.id), String(req.body?.text || ""));
    await flushIfServerless();
    res.status(201).json({ signal });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(/Upgrade|muted|suspended|banned|verify/i.test(msg) ? 403 : 400).json({ detail: msg });
  }
});

// --- Community Spaces & Real-Time Channels ---
platformRouter.get("/api/community/spaces", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  res.json({ spaces: listCommunitySpacesForUser(user) });
});

platformRouter.post("/api/community/spaces", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const space = createCommunitySpace(staff, req.body ?? {});
    await flushIfServerless();
    res.status(201).json({ space });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.patch("/api/community/spaces/:id", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const space = updateCommunitySpace(staff, String(req.params.id), req.body ?? {});
    await flushIfServerless();
    res.json({ space });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.patch("/api/admin/community/spaces/:id", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const space = updateCommunitySpace(staff, String(req.params.id), req.body ?? {});
    await flushIfServerless();
    res.json({ space });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.get("/api/community/spaces/:id/messages", (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const spaceId = String(req.params.id);
    const messages = listCommunityMessages(user, spaceId);
    markCommunitySpaceRead(user.id, spaceId);
    res.json({ messages });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(msg.includes("Upgrade") ? 403 : 404).json({ detail: msg });
  }
});

platformRouter.post("/api/community/spaces/:id/read", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    markCommunitySpaceRead(user.id, String(req.params.id));
    await flushIfServerless();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/community/spaces/:id/messages", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const message = postCommunityMessage(user, String(req.params.id), {
      text: String(req.body?.text || ""),
      imageUrl: typeof req.body?.imageUrl === "string" ? req.body.imageUrl : undefined,
      videoUrl: typeof req.body?.videoUrl === "string" ? req.body.videoUrl : undefined,
      voiceUrl: typeof req.body?.voiceUrl === "string" ? req.body.voiceUrl : undefined,
      voiceDurationSec:
        typeof req.body?.voiceDurationSec === "number" ? req.body.voiceDurationSec : undefined,
      fileName: typeof req.body?.fileName === "string" ? req.body.fileName : undefined,
      fileSizeBytes:
        typeof req.body?.fileSizeBytes === "number" ? req.body.fileSizeBytes : undefined,
      replyToId: typeof req.body?.replyToId === "string" ? req.body.replyToId : undefined,
      forwardedFrom: req.body?.forwardedFrom,
      poll: req.body?.poll,
    });
    await flushIfServerless();
    res.status(201).json({ message });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res
      .status(
        /Only|Upgrade|configured|muted|suspended|banned|Verify/i.test(msg) ? 403 : 400
      )
      .json({ detail: msg });
  }
});

platformRouter.patch("/api/community/spaces/:id/messages/:msgId", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const message = editCommunityMessage(
      user,
      String(req.params.id),
      String(req.params.msgId),
      String(req.body?.text || "")
    );
    await flushIfServerless();
    res.json({ message });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(/only edit|muted|suspended|banned/i.test(msg) ? 403 : 400).json({ detail: msg });
  }
});

platformRouter.post("/api/community/spaces/:id/messages/:msgId/react", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const message = toggleCommunityReaction(
      user,
      String(req.params.id),
      String(req.params.msgId),
      String(req.body?.emoji || "")
    );
    await flushIfServerless();
    res.json({ message });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/community/spaces/:id/messages/:msgId/repost", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const message = toggleCommunityRepost(user, String(req.params.id), String(req.params.msgId));
    await flushIfServerless();
    res.json({ message });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/community/spaces/:id/messages/:msgId/bookmark", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const message = toggleCommunityBookmark(user, String(req.params.id), String(req.params.msgId));
    await flushIfServerless();
    res.json({ message });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/community/spaces/:id/messages/:msgId/poll-vote", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const message = voteCommunityPoll(
      user,
      String(req.params.id),
      String(req.params.msgId),
      String(req.body?.optionId || "")
    );
    await flushIfServerless();
    res.json({ message });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/community/spaces/:id/messages/:msgId/pin", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const message = toggleCommunityMessagePin(staff, String(req.params.id), String(req.params.msgId));
    await flushIfServerless();
    res.json({ message });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.delete("/api/community/spaces/:id/messages/:msgId", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const deleted = deleteCommunityMessage(user, String(req.params.id), String(req.params.msgId));
    if (!deleted) {
      res.status(404).json({ detail: "Message not found." });
      return;
    }
    await flushIfServerless();
    res.json({ deleted: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(msg.includes("permission") ? 403 : 400).json({ detail: msg });
  }
});

platformRouter.post("/api/reports/content", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const report = createContentReport(user, req.body ?? {});
    await flushIfServerless();
    res.status(201).json({ report });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

// --- Device Media Uploads (Images & Videos from User/Admin Devices) ---
platformRouter.post("/api/media/upload", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const dataBase64 = typeof req.body?.dataBase64 === "string" ? req.body.dataBase64 : "";
    const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType : "";
    const fileName = typeof req.body?.fileName === "string" ? req.body.fileName : undefined;
    const asset = await saveUploadedMediaFromDevice({
      uploaderId: user.id,
      dataBase64,
      mimeType,
      fileName,
    });
    await flushIfServerless();
    res.status(201).json({ asset });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.get("/api/media/:fileName", (req: Request, res: Response) => {
  const found = resolveLocalMediaFilePath(String(req.params.fileName || ""));
  if (!found) {
    res.status(404).json({ detail: "Media asset not found." });
    return;
  }
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.setHeader("Content-Type", found.mimeType);
  res.sendFile(found.filePath);
});

// --- Instagram-Style 24h Notes ---
platformRouter.get("/api/notes", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  res.json({ notes: listActiveNotesForUser(user) });
});

platformRouter.post("/api/notes", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const rawVis = req.body?.visibility;
    const visibility: NoteVisibility | undefined =
      rawVis === "private" || rawVis === "followers" || rawVis === "everyone" ? rawVis : undefined;
    const note = upsertUserNote(user, {
      text: typeof req.body?.text === "string" ? req.body.text : "",
      imageUrl: typeof req.body?.imageUrl === "string" ? req.body.imageUrl : undefined,
      symbolTag: typeof req.body?.symbolTag === "string" ? req.body.symbolTag : undefined,
      visibility,
    });
    await flushIfServerless();
    res.status(201).json({ note, notes: listActiveNotesForUser(user) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(/muted|suspended|banned/i.test(msg) ? 403 : 400).json({ detail: msg });
  }
});

platformRouter.delete("/api/notes/:id", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const deleted = deleteUserNote(user, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ detail: "Note not found." });
      return;
    }
    await flushIfServerless();
    res.json({ deleted: true, notes: listActiveNotesForUser(user) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(msg.includes("own note") ? 403 : 500).json({ detail: msg });
  }
});

// --- DPX Team, Member Directory, Profiles & Follow ---
platformRouter.get("/api/team", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  res.json({ team: listTeamMembersPublic() });
});

platformRouter.get("/api/members", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const q = typeof req.query.q === "string" ? req.query.q : "";
  res.json({ members: listPublicMemberDirectory(user.id, q) });
});

platformRouter.get("/api/members/:id", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const targetId = String(req.params.id);
  const profile = getPublicMemberProfile(targetId, user.id);
  if (!profile) {
    res.status(404).json({ detail: "Member not found." });
    return;
  }
  const activity = profile.isPrivate
    ? { postsCount: 0, enrolledCoursesCount: 0, activeNotesCount: 0, activeNote: null, recentPosts: [] }
    : getMemberActivitySummary(targetId, user);
  res.json({ member: { ...profile, activity } });
});

platformRouter.post("/api/members/:id/follow", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const out = toggleFollowUser(user.id, String(req.params.id));
    await flushIfServerless();
    res.json(out);
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

// --- Direct Messaging ---
platformRouter.get("/api/dm/threads", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const scope = req.query.scope === "staff_inbox" ? "staff_inbox" : "personal";
  res.json({ threads: listDirectThreadsForUser(user, scope) });
});

platformRouter.post("/api/dm/threads", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const body = req.body ?? {};
    const recipientId =
      typeof body.recipientId === "string" && body.recipientId.trim()
        ? body.recipientId.trim()
        : typeof body.targetUserId === "string" && body.targetUserId.trim()
          ? body.targetUserId.trim()
          : undefined;
    const thread = getOrCreateDirectThread(user, {
      recipientId,
      department: body.department,
      subject: typeof body.subject === "string" ? body.subject : undefined,
    });
    await flushIfServerless();
    res.status(201).json({ thread });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(/only|muted|suspended|banned|Verify/i.test(msg) ? 403 : 400).json({ detail: msg });
  }
});

platformRouter.get("/api/dm/threads/:id/messages", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const messages = listDirectMessages(user, String(req.params.id));
    await flushIfServerless();
    res.json({ messages });
  } catch (err) {
    res.status(403).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/dm/threads/:id/messages", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const attType = req.body?.attachmentType;
    const message = sendDirectMessage(user, String(req.params.id), {
      text: String(req.body?.text || ""),
      attachmentUrl: typeof req.body?.attachmentUrl === "string" ? req.body.attachmentUrl : undefined,
      attachmentType:
        attType === "video" || attType === "file" || attType === "audio" || attType === "image"
          ? attType
          : undefined,
      voiceUrl: typeof req.body?.voiceUrl === "string" ? req.body.voiceUrl : undefined,
      voiceDurationSec:
        typeof req.body?.voiceDurationSec === "number" ? req.body.voiceDurationSec : undefined,
      fileName: typeof req.body?.fileName === "string" ? req.body.fileName : undefined,
      fileSizeBytes:
        typeof req.body?.fileSizeBytes === "number" ? req.body.fileSizeBytes : undefined,
      replyToId: typeof req.body?.replyToId === "string" ? req.body.replyToId : undefined,
      forwardedFrom: req.body?.forwardedFrom,
    });
    await flushIfServerless();
    res.status(201).json({ message });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res
      .status(/only available|muted|suspended|banned|Verify/i.test(msg) ? 403 : 400)
      .json({ detail: msg });
  }
});

platformRouter.patch("/api/dm/threads/:id/messages/:msgId", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const message = editDirectMessage(
      user,
      String(req.params.id),
      String(req.params.msgId),
      String(req.body?.text || "")
    );
    await flushIfServerless();
    res.json({ message });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(/only edit|muted|suspended|banned/i.test(msg) ? 403 : 400).json({ detail: msg });
  }
});

platformRouter.post("/api/dm/threads/:id/messages/:msgId/react", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const message = reactToDirectMessage(
      user,
      String(req.params.id),
      String(req.params.msgId),
      String(req.body?.emoji || "")
    );
    await flushIfServerless();
    res.json({ message });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/dm/threads/:id/messages/:msgId/pin", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const message = pinDirectMessage(user, String(req.params.id), String(req.params.msgId));
    await flushIfServerless();
    res.json({ message });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.delete("/api/dm/threads/:id/messages/:msgId", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const deleted = deleteDirectMessage(user, String(req.params.id), String(req.params.msgId));
    if (!deleted) {
      res.status(404).json({ detail: "Message not found." });
      return;
    }
    await flushIfServerless();
    res.json({ deleted: true });
  } catch (err) {
    res.status(403).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

// --- DPX Academy LMS & Upcoming Classes ---
platformRouter.get("/api/academy/courses", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  res.json({ courses: listCoursesForUser(user, false) });
});

platformRouter.get("/api/academy/courses/:id", (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    res.json(getCourseDetailForUser(user, String(req.params.id)));
  } catch (err) {
    res.status(404).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/academy/courses/:id/enroll", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const enrollment = enrollInCourse(user, String(req.params.id));
    await flushIfServerless();
    res.status(201).json({ enrollment });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(msg.includes("Upgrade") ? 403 : 400).json({ detail: msg });
  }
});

platformRouter.post("/api/academy/courses/:id/lessons/:lessonId/toggle", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const detail = toggleLessonCompletion(user, String(req.params.id), String(req.params.lessonId));
    await flushIfServerless();
    res.json({ ...detail, user: getCurrentUserProfile() });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.put("/api/academy/lessons/:lessonId/note", async (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const note = saveLessonNote(user, String(req.params.lessonId), String(req.body?.note || ""));
  await flushIfServerless();
  res.json({ note });
});

platformRouter.post("/api/academy/courses/:id/lessons/:lessonId/questions", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const question = addLessonQuestion(
      user,
      String(req.params.id),
      String(req.params.lessonId),
      String(req.body?.question || "")
    );
    await flushIfServerless();
    res.status(201).json({ question });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(/muted|suspended|banned|Verify/i.test(msg) ? 403 : 400).json({ detail: msg });
  }
});

platformRouter.get("/api/academy/classes", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  res.json({ classes: listUpcomingClasses(user) });
});

platformRouter.post("/api/academy/classes/:id/remind", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const out = toggleClassReminder(user.id, String(req.params.id));
    await flushIfServerless();
    res.json(out);
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

// --- DPX Stream ---
platformRouter.get("/api/stream/videos", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const rawTab = String(req.query.tab || "for_you").toLowerCase();
  const tab = (
    ["for_you", "following", "educational", "trending"].includes(rawTab) ? rawTab : "for_you"
  ) as "for_you" | "following" | "educational" | "trending";
  res.json({ videos: listStreamVideos(user, tab) });
});

platformRouter.post("/api/stream/videos", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const video = publishStreamVideo(staff, req.body ?? {});
    await flushIfServerless();
    res.status(201).json({ video });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.delete("/api/stream/videos/:id", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const ok = deleteStreamVideo(staff, String(req.params.id));
    if (!ok) {
      res.status(404).json({ detail: "Video not found." });
      return;
    }
    await flushIfServerless();
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/stream/videos/:id/like", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const out = toggleStreamLike(user, String(req.params.id));
    await flushIfServerless();
    res.json(out);
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/stream/videos/:id/comments", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const comments = addStreamComment(user, String(req.params.id), String(req.body?.text || ""));
    await flushIfServerless();
    res.status(201).json({ comments });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(/muted|suspended|banned|Verify/i.test(msg) ? 403 : 400).json({ detail: msg });
  }
});

platformRouter.post("/api/stream/videos/:id/track", async (req: Request, res: Response) => {
  try {
    const action = req.body?.action === "share" ? "share" : "view";
    const out = trackStreamEngagement(String(req.params.id), action);
    await flushIfServerless();
    res.json(out ?? { ok: false });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

// --- Challenges & Educational Leaderboard ---
platformRouter.get("/api/challenges", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  res.json({ challenges: listChallengesForUser(user) });
});

platformRouter.post("/api/challenges/:id/submit", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const out = submitChallengeAttempt(user, String(req.params.id), {
      answers: Array.isArray(req.body?.answers) ? req.body.answers : undefined,
      reflectionNote: typeof req.body?.reflectionNote === "string" ? req.body.reflectionNote : undefined,
    });
    await flushIfServerless();
    res.status(201).json({ ...out, user: getCurrentUserProfile() });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(msg.includes("Upgrade") ? 403 : 400).json({ detail: msg });
  }
});

platformRouter.get("/api/leaderboard", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  res.json({ leaderboard: getEducationalLeaderboard(user) });
});

// --- Announcements ---
platformRouter.get("/api/announcements", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  res.json({ announcements: listAnnouncements(12) });
});

// --- Student DPX AI Assistant (Premium + Isolated from Admin AI Provider Details) ---
function sanitizeStudentAiSessionForViewer(
  sess: ReturnType<typeof listStudentAiSessions>[number],
  showProviderMeta: boolean
) {
  if (showProviderMeta) return sess;
  return {
    ...sess,
    turns: sess.turns.map((t) => ({
      id: t.id,
      role: t.role,
      content: t.content,
      recommendedCourseIds: t.recommendedCourseIds,
      createdAt: t.createdAt,
    })),
  };
}

platformRouter.get("/api/student-ai/sessions", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const showProviderMeta = isExecutiveAdminRole(user.role);
  res.json({
    sessions: listStudentAiSessions(user.id).map((s) =>
      sanitizeStudentAiSessionForViewer(s, showProviderMeta)
    ),
  });
});

platformRouter.post("/api/student-ai/sessions", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const session = createStudentAiSession(
      user.id,
      typeof req.body?.title === "string" ? req.body.title : undefined
    );
    await flushIfServerless();
    res.status(201).json({
      session: sanitizeStudentAiSessionForViewer(session, isExecutiveAdminRole(user.role)),
    });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.delete("/api/student-ai/sessions/:id", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const deleted = deleteStudentAiSession(user.id, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ detail: "Session not found." });
      return;
    }
    await flushIfServerless();
    const showProviderMeta = isExecutiveAdminRole(user.role);
    res.json({
      deleted: true,
      sessions: listStudentAiSessions(user.id).map((s) =>
        sanitizeStudentAiSessionForViewer(s, showProviderMeta)
      ),
    });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/student-ai/chat", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const message = String(req.body?.message || "").trim();
    if (!message) {
      res.status(400).json({ detail: "Ask a question to start chatting with DPX AI." });
      return;
    }
    const reqSessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
    const existingSession =
      (reqSessionId ? getStudentAiSession(user.id, reqSessionId) : null) ||
      listStudentAiSessions(user.id)[0] ||
      createStudentAiSession(user.id, message.slice(0, 42));

    const history = existingSession.turns.map((t) => ({ role: t.role, content: t.content }));
    const result = await runStudentAiAssistant({ user, message, history });

    appendStudentAiTurn(
      user.id,
      existingSession.id,
      { role: "user", content: message },
      message.slice(0, 42)
    );
    const updatedSession = appendStudentAiTurn(user.id, existingSession.id, {
      role: "assistant",
      content: result.reply,
      recommendedCourseIds: result.recommendedCourses.map((c) => c.id),
      providerLabel: `${result.providerMeta.providerLabel} · ${result.providerMeta.model}`,
    });

    await flushIfServerless();
    const showProviderMeta = isExecutiveAdminRole(user.role);
    res.json({
      session: sanitizeStudentAiSessionForViewer(updatedSession, showProviderMeta),
      reply: result.reply,
      recommendedCourses: result.recommendedCourses,
      ...(showProviderMeta ? { providerMeta: result.providerMeta } : {}),
    });
  } catch (err) {
    const msg = formatProviderErrorMessage(err);
    const status = /\b429\b|quota|rate|cooldown/i.test(msg) ? 429 : 500;
    res.status(status).json({ detail: msg });
  }
});

// --- Paystack Billing & Membership (NGN 5,000 / month) ---
platformRouter.get("/api/billing/subscription", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const paystackSecret = (process.env.PAYSTACK_SECRET_KEY || "").trim();
  const paystackPublicKey = (process.env.PAYSTACK_PUBLIC_KEY || "").trim();
  res.json({
    plan: {
      code: "dpx_premium_monthly",
      name: "DPX Premium",
      priceNgn: PREMIUM_MONTHLY_NGN,
      interval: "monthly",
    },
    paystackConfigured: Boolean(paystackSecret),
    paystackPublicKey: paystackPublicKey || undefined,
    membershipTier: user.membershipTier,
    hasPremiumAccess: canAccessPremiumContent(user),
    premiumStartedAt: user.premiumStartedAt,
    premiumExpiresAt: user.premiumExpiresAt,
    transactions: listPaystackTransactionsForUser(user.id),
  });
});

platformRouter.post("/api/billing/paystack/initialize", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const paystackSecret = (process.env.PAYSTACK_SECRET_KEY || "").trim();
    if (!paystackSecret) {
      res.status(503).json({
        detail:
          "Paystack billing requires PAYSTACK_SECRET_KEY in Settings > Secrets. Add your Paystack Secret Key (sk_test_... or sk_live_...) or ask an Admin to grant Premium in Admin Console.",
        paystackConfigured: false,
      });
      return;
    }

    const origin = resolveOrigin(req, typeof req.body?.origin === "string" ? req.body.origin : req.get("origin"));
    const reference = `dpx_${user.id.slice(4, 10)}_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const callbackUrl = `${origin}/?paystack_ref=${encodeURIComponent(reference)}`;

    const psResp = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${paystackSecret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: user.email,
        amount: PREMIUM_MONTHLY_KOBO,
        currency: "NGN",
        reference,
        callback_url: callbackUrl,
        metadata: {
          userId: user.id,
          planCode: "dpx_premium_monthly",
          displayName: user.displayName,
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });

    const psJson = (await psResp.json().catch(() => ({}))) as {
      status?: boolean;
      message?: string;
      data?: { authorization_url?: string; access_code?: string; reference?: string };
    };

    if (!psResp.ok || !psJson.status || !psJson.data?.authorization_url) {
      throw new Error(psJson.message || "Paystack failed to initialize transaction.");
    }

    const tx = createPendingPaystackTransaction(
      user,
      psJson.data.reference || reference,
      psJson.data.authorization_url
    );
    await flushIfServerless();
    res.json({
      authorizationUrl: psJson.data.authorization_url,
      accessCode: psJson.data.access_code,
      reference: tx.reference,
      transaction: tx,
    });
  } catch (err) {
    res.status(502).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.get("/api/billing/paystack/verify", async (req: Request, res: Response) => {
  try {
    const user = requireAuth(req, res);
    if (!user) return;
    const reference = String(req.query.reference || "").trim();
    if (!reference) {
      res.status(400).json({ detail: "Paystack transaction reference is required." });
      return;
    }
    const paystackSecret = (process.env.PAYSTACK_SECRET_KEY || "").trim();
    if (!paystackSecret) {
      res.status(503).json({ detail: "PAYSTACK_SECRET_KEY is not configured." });
      return;
    }

    const psResp = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${paystackSecret}` },
      signal: AbortSignal.timeout(10_000),
    });
    const psJson = (await psResp.json().catch(() => ({}))) as {
      status?: boolean;
      message?: string;
      data?: {
        status?: string;
        reference?: string;
        amount?: number;
        currency?: string;
        channel?: string;
        customer?: { customer_code?: string; email?: string };
        metadata?: { userId?: string };
      };
    };

    if (!psResp.ok || !psJson.status || !psJson.data) {
      throw new Error(psJson.message || "Could not verify Paystack transaction.");
    }
    if (psJson.data.status !== "success") {
      res.status(402).json({
        detail: `Paystack payment status is '${psJson.data.status || "unpaid"}'.`,
        verified: false,
      });
      return;
    }

    const metaUserId = psJson.data.metadata?.userId;
    if (metaUserId && metaUserId !== user.id) {
      res.status(403).json({ detail: "This Paystack transaction belongs to another DPX account." });
      return;
    }

    const completed = completePaystackTransaction({
      reference: psJson.data.reference || reference,
      userId: metaUserId || user.id,
      amountKobo: Number(psJson.data.amount || 0),
      currency: String(psJson.data.currency || "NGN"),
      channel: psJson.data.channel,
      customerCode: psJson.data.customer?.customer_code,
    });

    await flushIfServerless();
    res.json({
      verified: true,
      transaction: completed.transaction,
      user: completed.user,
    });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/billing/paystack/webhook", async (req: Request, res: Response) => {
  try {
    const paystackSecret = (process.env.PAYSTACK_SECRET_KEY || "").trim();
    if (!paystackSecret) {
      res.status(503).json({ detail: "Webhook secret unavailable." });
      return;
    }
    const sig = String(req.headers["x-paystack-signature"] || "");
    const rawBody = (req as Request & { rawBody?: string }).rawBody || JSON.stringify(req.body ?? {});
    const expected = crypto.createHmac("sha512", paystackSecret).update(rawBody).digest("hex");
    if (!sig || sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
      res.status(401).json({ detail: "Invalid Paystack webhook signature." });
      return;
    }

    const evt = req.body as {
      event?: string;
      data?: {
        status?: string;
        reference?: string;
        amount?: number;
        currency?: string;
        channel?: string;
        customer?: { customer_code?: string };
        metadata?: { userId?: string };
      };
    };

    if (evt?.event === "charge.success" && evt.data?.status === "success" && evt.data.reference) {
      completePaystackTransaction({
        reference: evt.data.reference,
        userId: evt.data.metadata?.userId,
        amountKobo: Number(evt.data.amount || 0),
        currency: String(evt.data.currency || "NGN"),
        channel: evt.data.channel,
        customerCode: evt.data.customer?.customer_code,
      });
      await flushIfServerless();
    }
    res.json({ received: true });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

// --- Real-Time Platform SSE Stream ---
platformRouter.get("/api/platform/stream", (req: Request, res: Response) => {
  const user = requireAuth(req, res);
  if (!user) return;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const send = (payload: unknown) => {
    try {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    } catch {
      // closed
    }
  };

  send({ type: "connected", connectedAt: new Date().toISOString() });

  const unsubscribe = subscribePlatformEvents((evt) => {
    // Strictly scope DMs & premium spaces per user permissions
    if (evt.type === "dm:message") {
      const canSee =
        evt.thread.participantIds.includes(user.id) ||
        (isStaffRole(user.role) && Boolean(evt.thread.department && evt.thread.department !== "Peer"));
      if (!canSee) return;
    }
    if (
      evt.type === "dm:edit" ||
      evt.type === "dm:reaction" ||
      evt.type === "dm:pin" ||
      evt.type === "dm:delete"
    ) {
      // client checks activeThreadId membership safely
    }
    if (evt.type === "community:message" && evt.spaceId === "spc_premium_community") {
      if (!canAccessPremiumContent(user)) return;
    }
    send(evt);
  });

  const keepAlive = setInterval(() => {
    try {
      res.write(": keepalive\n\n");
    } catch {
      // ignore
    }
  }, 25_000);

  req.on("close", () => {
    clearInterval(keepAlive);
    unsubscribe();
  });
});

// --- Admin Console Endpoints (Staff / Executive Admin) ---
platformRouter.get("/api/admin/signals", (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    res.json({ signals: listAdminSignals(staff) });
  } catch (err) {
    res.status(403).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/admin/signals", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const body = req.body ?? {};
    const publishing =
      String(body.status ?? "").trim().toLowerCase() === "published" ||
      String(body.workflowState ?? "").trim().toUpperCase() === "PUBLISHED";
    if (publishing) {
      const gate = await gateAdminSignalPublication({
        symbol: String(body.symbol ?? ""),
        direction: body.direction === "SELL" ? "SELL" : body.direction === "BUY" ? "BUY" : "NO TRADE",
        entryZone: body.entryZone ?? null,
        stopLoss: body.stopLoss ?? null,
        takeProfit1: body.takeProfit1 ?? null,
        timeframe: body.timeframe ?? null,
        allowUnverifiedLevels: body.allowUnverifiedLevels === true,
      });
      if (!gate.allowed) {
        res.status(422).json({ detail: gate.reason, geometry: gate.geometry });
        return;
      }
    }
    const signal = createOrDraftAdminSignal(staff, body);
    await flushIfServerless();
    res.status(201).json({ signal });
  } catch (err) {
    const status = err instanceof PublicationRestrictionError ? err.statusCode : 400;
    res.status(status).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.get("/api/admin/position-monitor", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const refresh = req.query.refresh === "1" || req.query.refresh === "true";
    const monitor = await assessAllActiveAdminPositions({
      forceRefresh: refresh,
      notifyAdmins: refresh,
    });
    if (refresh) await flushIfServerless();
    res.json({ monitor });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/admin/position-monitor/check", async (_req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const monitor = await assessAllActiveAdminPositions({
      forceRefresh: true,
      notifyAdmins: true,
    });
    await flushIfServerless();
    res.json({ monitor });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/admin/signals/:id/close-and-learn", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const signalId = String(req.params.id);
    const body = req.body ?? {};
    const rawOutcome = String(body.outcomeStatus || "INVALIDATED").toUpperCase();
    const outcomeStatus =
      rawOutcome === "SL_HIT" || rawOutcome === "CLOSED" || rawOutcome === "TP_HIT"
        ? rawOutcome
        : "INVALIDATED";
    const closeReason =
      typeof body.closeReason === "string" && body.closeReason.trim()
        ? body.closeReason.trim().slice(0, 400)
        : "Admin closed deviating position to protect capital before Stop Loss.";
    const livePrice =
      Number.isFinite(Number(body.livePrice)) && Number(body.livePrice) > 0
        ? Number(body.livePrice)
        : null;
    const notifId = typeof body.notifId === "string" ? body.notifId.trim() : "";

    const signal = updateAdminSignal(staff, signalId, { outcomeStatus });
    const memoryCreated = await learnFromClosedSignalOutcome({
      signal,
      outcomeStatus,
      adminUserId: staff.id,
      closeReason,
      livePrice,
    });
    if (notifId) {
      markNotificationRead(notifId, true);
    }
    const monitor = await assessAllActiveAdminPositions({
      forceRefresh: true,
      notifyAdmins: false,
    });
    await flushIfServerless();
    res.json({ signal, memoryCreated, monitor });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/admin/signals/:id/transition", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const rawState = String(req.body?.nextState || "").trim().toUpperCase();
    const validStates = new Set<PublicationWorkflowState>([
      "DRAFT",
      "UNDER_REVIEW",
      "APPROVED",
      "PUBLISHED",
      "INVALIDATED",
      "EXPIRED",
      "ARCHIVED",
    ]);
    if (!validStates.has(rawState as PublicationWorkflowState)) {
      res.status(400).json({ detail: `Unsupported nextState '${rawState}'.` });
      return;
    }
    if (rawState === "PUBLISHED") {
      const target = listAdminSignals(staff).find((item) => item.id === String(req.params.id));
      if (target) {
        const gate = await gateAdminSignalPublication({
          symbol: target.symbol,
          direction: target.direction === "SELL" ? "SELL" : target.direction === "BUY" ? "BUY" : "NO TRADE",
          entryZone: target.entryZone,
          stopLoss: target.stopLoss,
          takeProfit1: target.takeProfit1,
          timeframe: target.timeframe,
          allowUnverifiedLevels: req.body?.allowUnverifiedLevels === true,
        });
        if (!gate.allowed) {
          res.status(422).json({ detail: gate.reason, geometry: gate.geometry });
          return;
        }
      }
    }
    const signal = transitionAdminSignalWorkflow(
      staff,
      String(req.params.id),
      rawState as PublicationWorkflowState,
      typeof req.body?.reason === "string" ? req.body.reason : undefined
    );
    await flushIfServerless();
    res.json({ signal });
  } catch (err) {
    const status = err instanceof PublicationRestrictionError ? err.statusCode : 400;
    res.status(status).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.patch("/api/admin/signals/:id", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const signal = updateAdminSignal(staff, String(req.params.id), req.body ?? {});
    let memoryCreated = null;
    if (
      req.body?.outcomeStatus &&
      ["SL_HIT", "INVALIDATED", "TP_HIT", "CLOSED"].includes(String(req.body.outcomeStatus))
    ) {
      memoryCreated = await learnFromClosedSignalOutcome({
        signal,
        outcomeStatus: signal.outcomeStatus,
        adminUserId: staff.id,
        closeReason: typeof req.body?.closeReason === "string" ? req.body.closeReason.trim() : undefined,
        livePrice:
          Number.isFinite(Number(req.body?.livePrice)) && Number(req.body.livePrice) > 0
            ? Number(req.body.livePrice)
            : null,
      });
    }
    await flushIfServerless();
    res.json({ signal, memoryCreated });
  } catch (err) {
    const status = err instanceof PublicationRestrictionError ? err.statusCode : 400;
    res.status(status).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.delete("/api/admin/signals/:id", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const deleted = deleteAdminSignal(staff, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ detail: "Signal not found." });
      return;
    }
    await flushIfServerless();
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.get("/api/admin/academy/courses", (_req: Request, res: Response) => {
  const staff = requireStaff(res);
  if (!staff) return;
  res.json({ courses: listCoursesForUser(staff, true), classes: listUpcomingClasses(staff) });
});

platformRouter.post("/api/admin/academy/courses", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const course = upsertAcademyCourse(staff, req.body ?? {});
    await flushIfServerless();
    res.status(201).json({ course });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.delete("/api/admin/academy/courses/:id", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const deleted = deleteAcademyCourse(staff, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ detail: "Course not found." });
      return;
    }
    await flushIfServerless();
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/admin/academy/courses/bulk-delete", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const ids = Array.isArray(req.body?.courseIds) ? req.body.courseIds.map((x: unknown) => String(x)) : [];
    let deletedCount = 0;
    for (const id of ids) {
      if (deleteAcademyCourse(staff, id)) deletedCount++;
    }
    await flushIfServerless();
    res.json({ deletedCount });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/admin/academy/modules", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const mod = upsertAcademyModule(staff, req.body ?? {});
    await flushIfServerless();
    res.status(201).json({ module: mod });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/admin/academy/lessons", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const lesson = upsertAcademyLesson(staff, req.body ?? {});
    await flushIfServerless();
    res.status(201).json({ lesson });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.delete("/api/admin/academy/lessons/:id", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const deleted = deleteAcademyLesson(staff, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ detail: "Lesson not found." });
      return;
    }
    await flushIfServerless();
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/admin/academy/questions/:id/answer", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const question = answerLessonQuestion(staff, String(req.params.id), String(req.body?.answer || ""));
    await flushIfServerless();
    res.json({ question });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/admin/academy/classes", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const liveClass = upsertUpcomingClass(staff, req.body ?? {});
    await flushIfServerless();
    res.status(201).json({ liveClass });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.delete("/api/admin/academy/classes/:id", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const deleted = deleteUpcomingClass(staff, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ detail: "Class not found." });
      return;
    }
    await flushIfServerless();
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.get("/api/admin/reports", (_req: Request, res: Response) => {
  const staff = requireStaff(res);
  if (!staff) return;
  res.json({ reports: listContentReports(staff) });
});

platformRouter.patch("/api/admin/reports/:id", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const action = req.body?.status === "dismissed" ? "dismissed" : "resolved";
    const report = resolveContentReport(
      staff,
      String(req.params.id),
      action,
      typeof req.body?.resolutionNote === "string" ? req.body.resolutionNote : undefined
    );
    await flushIfServerless();
    res.json({ report });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/admin/announcements", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const announcement = createAnnouncement(staff, req.body ?? {});
    await flushIfServerless();
    res.status(201).json({ announcement });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.delete("/api/admin/announcements/:id", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const deleted = deleteAnnouncement(staff, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ detail: "Announcement not found." });
      return;
    }
    await flushIfServerless();
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/admin/challenges", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const challenge = upsertChallenge(staff, req.body ?? {});
    await flushIfServerless();
    res.status(201).json({ challenge });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.delete("/api/admin/challenges/:id", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const deleted = deleteChallenge(staff, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ detail: "Challenge not found." });
      return;
    }
    await flushIfServerless();
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/admin/users/:id/verify-email", async (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const user = adminVerifyUserEmail(admin.id, String(req.params.id));
    await flushIfServerless();
    res.json({ user });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/admin/users/:id/membership", async (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const action = req.body?.action === "revoke" ? "revoke" : "grant";
    const targetId = String(req.params.id);
    const user =
      action === "revoke"
        ? revokePremiumForUser(admin.id, targetId)
        : activatePremiumForUser(targetId, Math.max(1, Number(req.body?.months) || 1));
    await flushIfServerless();
    res.json({ user });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.post("/api/admin/users/:id/ban", async (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const targetId = String(req.params.id);
    const banned = req.body?.action !== "unban" && req.body?.banned !== false;
    const reason = typeof req.body?.reason === "string" ? req.body.reason : undefined;
    const user = banUserByAdmin(admin.id, targetId, banned, reason);
    await flushIfServerless();
    res.json({ user });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(/privileges/i.test(msg) ? 403 : 400).json({ detail: msg });
  }
});

platformRouter.post("/api/admin/users/:id/mute", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const targetId = String(req.params.id);
    const muted = req.body?.action !== "unmute" && req.body?.muted !== false;
    const rawHours = req.body?.durationHours;
    const durationHours =
      rawHours === null || rawHours === "permanent"
        ? null
        : Number.isFinite(Number(rawHours))
          ? Number(rawHours)
          : 24;
    const reason = typeof req.body?.reason === "string" ? req.body.reason : undefined;
    const user = muteUserByAdmin(staff.id, targetId, muted, { durationHours, reason });
    await flushIfServerless();
    res.json({ user });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(/privileges/i.test(msg) ? 403 : 400).json({ detail: msg });
  }
});

platformRouter.post("/api/admin/users/:id/xp", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const targetId = String(req.params.id);
    const delta = Number(req.body?.delta || 0);
    const user = adjustUserXpByAdmin(staff.id, targetId, delta);
    await flushIfServerless();
    res.json({ user });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(/privileges/i.test(msg) ? 403 : 400).json({ detail: msg });
  }
});

platformRouter.post("/api/admin/users/bulk-delete", async (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const rawIds: unknown[] = Array.isArray(req.body?.userIds) ? req.body.userIds : [];
    const targetIds = rawIds.map((id) => String(id || "").trim()).filter(Boolean);
    const result = deleteUsersByAdmin(admin.id, targetIds);
    for (const uid of result.deletedUserIds) {
      purgeUserPlatformData(uid);
    }
    await flushIfServerless();
    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(/privileges/i.test(msg) ? 403 : 400).json({ detail: msg });
  }
});

platformRouter.delete("/api/admin/users/:id", async (req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    const targetId = String(req.params.id);
    const deleted = deleteUserByAdmin(admin.id, targetId);
    purgeUserPlatformData(targetId);
    await flushIfServerless();
    res.json({ deleted, deletedUserId: deleted.deletedUserId, overview: deleted.overview });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(/privileges/i.test(msg) ? 403 : 400).json({ detail: msg });
  }
});

platformRouter.get("/api/admin/billing/transactions", (_req: Request, res: Response) => {
  try {
    const admin = requireExecutiveAdmin(res);
    if (!admin) return;
    res.json({ transactions: listAllPaystackTransactionsForAdmin(admin) });
  } catch (err) {
    res.status(403).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.get("/api/admin/analytics", (_req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    res.json({ analytics: getPlatformAnalyticsForAdmin(staff) });
  } catch (err) {
    res.status(403).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.get("/api/admin/media", async (_req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const media = await listAllMediaAssets();
    res.json({ media });
  } catch (err) {
    res.status(403).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.delete("/api/admin/media/:assetId", async (req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    const deleted = await deleteMediaAssetById(String(req.params.assetId || ""));
    await flushIfServerless();
    res.json({ deleted });
  } catch (err) {
    res.status(400).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.get("/api/admin/notes", (_req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    res.json({ notes: listAllNotesForAdmin(staff) });
  } catch (err) {
    res.status(403).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

platformRouter.get("/api/admin/community/messages", (_req: Request, res: Response) => {
  try {
    const staff = requireStaff(res);
    if (!staff) return;
    res.json({ messages: listAllCommunityMessagesForAdmin(staff) });
  } catch (err) {
    res.status(403).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});
