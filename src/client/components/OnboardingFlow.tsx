import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  MailCheck,
  RefreshCw,
  Upload,
  Wallet,
} from "lucide-react";
import { fetchJsonWithWarmup, formatRoleLabel, setAuthToken } from "../apiClient";
import { AuthResponse, UserProfile } from "../types";
import { DpxLogo } from "./DpxLogo";
import { PremiumCrownArtwork } from "./DpxArtwork";
import { PreAuthOnboardingData } from "./PreAuthOnboarding";

interface OnboardingFlowProps {
  user: UserProfile;
  verificationNotice?: AuthResponse["verification"] | null;
  onUserUpdated: (user: UserProfile) => void;
  onCompleted: (payload: AuthResponse) => void;
  onLogout: () => void;
}

const AVATAR_COLORS = [
  "#17C6B8",
  "#0B847A",
  "#20B879",
  "#4F7BF5",
  "#E05C65",
  "#A86CF5",
];

const MARKET_OPTIONS = ["Crypto", "Forex", "Gold", "US Stocks", "ICT / SMC", "Risk Management"];
const GOAL_OPTIONS = [
  "Master fundamentals",
  "Understand smart money",
  "Build discipline",
  "Pass evaluations",
  "Long-term consistency",
];

function readPreAuthSession(): PreAuthOnboardingData | null {
  try {
    const raw = sessionStorage.getItem("dpx_pre_onboarding");
    if (!raw) return null;
    return JSON.parse(raw) as PreAuthOnboardingData;
  } catch {
    return null;
  }
}

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  user,
  verificationNotice,
  onUserUpdated,
  onCompleted,
  onLogout,
}) => {
  const preAuth = useMemo(() => readPreAuthSession(), []);

  // Screen 9 = Email Verification (if !user.emailVerified), Screen 10 = Profile Setup, Screen 11 = Welcome to DPX!
  const [completedPayload, setCompletedPayload] = useState<AuthResponse | null>(null);
  const [code, setCode] = useState("");
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [verifyInfo, setVerifyInfo] = useState<string | null>(verificationNotice?.detail || null);
  const [requiresProviderFallback, setRequiresProviderFallback] = useState<boolean>(
    Boolean(verificationNotice?.requiresEmailProviderOrAdminVerify)
  );

  const [displayName, setDisplayName] = useState(user.displayName || "");
  const [handle, setHandle] = useState(user.handle || "");
  const [bio, setBio] = useState(user.bio || "");
  const [avatarColor, setAvatarColor] = useState(user.avatarColor || "#17C6B8");
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || "");
  const [experienceLevel, setExperienceLevel] = useState<UserProfile["experienceLevel"]>(
    preAuth?.experienceLevel || user.experienceLevel || "Beginner"
  );
  const [learningInterests, setLearningInterests] = useState<string[]>(
    user.learningInterests?.length
      ? user.learningInterests
      : preAuth?.learningInterests?.length
        ? preAuth.learningInterests
        : ["Crypto", "ICT / SMC"]
  );
  const [learningGoals, setLearningGoals] = useState<string[]>(
    user.learningGoals?.length
      ? user.learningGoals
      : preAuth?.learningGoals?.length
        ? preAuth.learningGoals
        : ["Master fundamentals", "Build discipline"]
  );
  const [startingCapitalInput, setStartingCapitalInput] = useState<string>(
    String(Math.max(15, user.startingCapitalUsd || 100))
  );
  const [preferredPlatform, setPreferredPlatform] = useState<UserProfile["preferredPlatform"]>(
    user.preferredPlatform || "TradingView"
  );
  const [riskAccepted, setRiskAccepted] = useState<boolean>(
    Boolean(user.riskDisclosureAcceptedAt || preAuth?.riskDisclosureAccepted)
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isVerified = Boolean(user.emailVerified);
  const initials = (displayName || user.email || "DP")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const toggleItem = (list: string[], value: string, setter: (next: string[]) => void) => {
    if (list.includes(value)) {
      if (list.length > 1) setter(list.filter((v) => v !== value));
    } else {
      setter([...list, value]);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setVerifyBusy(true);
    try {
      const { ok, data } = await fetchJsonWithWarmup<{ user?: UserProfile; detail?: string }>(
        "/api/auth/verify-email",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: code.trim() }),
        }
      );
      if (!ok || !data.user) {
        throw new Error(data.detail || "Invalid verification code.");
      }
      onUserUpdated(data.user);
      setVerifyInfo(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleResendCode = async () => {
    setError(null);
    setResendBusy(true);
    try {
      const { ok, data } = await fetchJsonWithWarmup<{
        emailSent?: boolean;
        requiresEmailProviderOrAdminVerify?: boolean;
        detail?: string;
      }>("/api/auth/resend-verification", { method: "POST" });
      if (!ok) {
        throw new Error(data.detail || "Could not resend verification code.");
      }
      setVerifyInfo(data.detail || "A fresh 6-digit verification code has been dispatched.");
      setRequiresProviderFallback(Boolean(data.requiresEmailProviderOrAdminVerify));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setResendBusy(false);
    }
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const size = 256;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        setAvatarUrl(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!riskAccepted) {
      setError("Please accept the DPX Educational & Risk Disclosure to continue.");
      return;
    }
    const parsedCapital = Number(startingCapitalInput);
    const startingCapitalUsd =
      Number.isFinite(parsedCapital) && parsedCapital >= 15 ? parsedCapital : 100;

    setSubmitting(true);
    try {
      const { ok, data } = await fetchJsonWithWarmup<AuthResponse & { detail?: string }>(
        "/api/auth/onboarding",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            displayName: displayName.trim() || user.displayName,
            handle: handle.trim() || user.handle,
            bio: bio.trim(),
            avatarColor,
            avatarUrl: avatarUrl.trim() || undefined,
            experienceLevel,
            learningInterests,
            learningGoals,
            preferredMarkets: learningInterests,
            preferredPlatform,
            startingCapitalUsd,
            riskDisclosureAccepted: true,
          }),
        }
      );
      if (!ok || !data.user) {
        throw new Error(data.detail || "Could not save profile setup.");
      }
      if (data.token) {
        setAuthToken(data.token);
      }
      try {
        sessionStorage.removeItem("dpx_pre_onboarding");
      } catch {
        // ignore
      }
      setCompletedPayload(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  // Screen 11: Welcome to DPX!
  if (completedPayload) {
    return (
      <div className="min-h-[100dvh] bg-[#F8F9FB] text-[#0D1016] dark:bg-[#000000] dark:text-[#F5F5F5] flex flex-col justify-between p-4 sm:p-10">
        <div className="max-w-lg w-full mx-auto my-auto rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] p-6 sm:p-10 text-center space-y-6">
          <div className="flex justify-center">
            <PremiumCrownArtwork size="lg" />
          </div>
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#0B847A] dark:text-[#17C6B8]">
              Account Ready · {formatRoleLabel(completedPayload.user.role)}
            </div>
            <h1 className="text-3xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
              Welcome to DPX!
            </h1>
            <p className="text-sm text-[#5C6472] dark:text-[#8B93A1] leading-relaxed">
              Your profile, DPX Academy track, 7 Community Spaces, Signals hub, and DPX AI Assistant
              are ready for you, {completedPayload.user.displayName}.
            </p>
          </div>

          <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] p-4 text-left text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[#5C6472] dark:text-[#8B93A1]">Experience Level</span>
              <span className="font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                {completedPayload.user.experienceLevel}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#5C6472] dark:text-[#8B93A1]">Focus Topics</span>
              <span className="font-semibold text-[#0D1016] dark:text-[#F5F5F5] truncate max-w-[60%]">
                {(completedPayload.user.learningInterests || completedPayload.user.preferredMarkets).join(", ")}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#5C6472] dark:text-[#8B93A1]">Practice Journal Capital</span>
              <span className="font-mono font-semibold text-[#0B847A] dark:text-[#17C6B8] tabular-nums">
                ${completedPayload.wallet.balance.toFixed(2)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onCompleted(completedPayload)}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#17C6B8] hover:bg-[#22D7C8] text-[#08090B] text-sm font-semibold transition cursor-pointer"
          >
            Go to Dashboard
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#F8F9FB] text-[#0D1016] dark:bg-[#000000] dark:text-[#F5F5F5] flex flex-col justify-between p-4 sm:p-8 overflow-x-clip">
      <div className="max-w-3xl w-full mx-auto flex items-center justify-between gap-3">
        <DpxLogo size="md" showSubtitle subtitle="Trading · Learning · Growth" />
        <button
          type="button"
          onClick={onLogout}
          className="min-h-[40px] px-3 text-xs font-medium text-[#5C6472] dark:text-[#8B93A1] hover:text-[#0D1016] dark:hover:text-[#F5F5F5] transition cursor-pointer whitespace-nowrap shrink-0"
        >
          Sign out
        </button>
      </div>

      <div className="max-w-xl w-full mx-auto my-auto py-6">
        {/* Screen 9: Email Verification Gate */}
        {!isVerified ? (
          <div className="rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] p-6 sm:p-8 space-y-6">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-[#17C6B8]/14 text-[#0B847A] dark:text-[#17C6B8] flex items-center justify-center shrink-0">
                <MailCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8]">
                  Step 1 of 2 · Verify Email
                </div>
                <h1 className="text-2xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] mt-0.5">
                  Enter your 6-digit verification code
                </h1>
                <p className="text-xs sm:text-sm text-[#5C6472] dark:text-[#8B93A1] mt-1">
                  We sent a verification code to <strong className="text-[#0D1016] dark:text-[#F5F5F5]">{user.email}</strong>.
                </p>
              </div>
            </div>

            {verifyInfo && (
              <div className="rounded-xl border border-[#17C6B8]/35 bg-[#17C6B8]/10 px-4 py-3 text-xs text-[#0B847A] dark:text-[#17C6B8] leading-relaxed">
                {verifyInfo}
              </div>
            )}

            {requiresProviderFallback && (
              <div className="rounded-xl border border-[#E6AD43]/40 bg-[#E6AD43]/10 px-4 py-3 text-xs text-[#C88D1D] dark:text-[#E6AD43] leading-relaxed">
                Email delivery is currently waiting for <span className="font-mono">RESEND_API_KEY</span> in Settings &rarr; Secrets. An executive Admin can also verify your account manually inside the Admin Console, or you can sign in with Google for instant verification.
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-[#E05C65]/40 bg-[#E05C65]/10 px-3.5 py-2.5 text-xs text-[#CF444E] dark:text-[#E05C65] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleVerifyCode} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#5C6472] dark:text-[#8B93A1] mb-1.5">
                  6-Digit Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                  className="w-full min-h-[52px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] px-4 text-center text-2xl font-mono font-bold tracking-[0.4em] text-[#0D1016] dark:text-[#F5F5F5] focus:outline-none focus:border-[#17C6B8] tabular-nums"
                />
              </div>

              <button
                type="submit"
                disabled={verifyBusy || code.length !== 6}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#17C6B8] hover:bg-[#22D7C8] disabled:opacity-45 text-[#08090B] text-sm font-semibold transition cursor-pointer"
              >
                {verifyBusy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  <>
                    Verify Email
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            <div className="flex items-center justify-between pt-2 border-t border-[#E3E7EE] dark:border-[#20242C] text-xs">
              <span className="text-[#5C6472] dark:text-[#8B93A1]">Didn&apos;t receive the code?</span>
              <button
                type="button"
                disabled={resendBusy}
                onClick={handleResendCode}
                className="inline-flex items-center gap-1.5 font-semibold text-[#0B847A] dark:text-[#17C6B8] hover:underline cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${resendBusy ? "animate-spin" : ""}`} />
                {resendBusy ? "Sending..." : "Resend Code"}
              </button>
            </div>
          </div>
        ) : (
          /* Screen 10: Profile Setup */
          <form
            onSubmit={handleProfileSubmit}
            className="rounded-3xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] p-6 sm:p-8 space-y-6"
          >
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[#0B847A] dark:text-[#17C6B8]">
                Final Step · Complete Your Profile
              </div>
              <h1 className="text-2xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                Set up your DPX member profile
              </h1>
              <p className="text-xs sm:text-sm text-[#5C6472] dark:text-[#8B93A1]">
                Customize how you appear in Community Spaces, Leaderboards, and Academy Q&amp;A.
              </p>
            </div>

            {error && (
              <div className="rounded-xl border border-[#E05C65]/40 bg-[#E05C65]/10 px-3.5 py-2.5 text-xs text-[#CF444E] dark:text-[#E05C65]">
                {error}
              </div>
            )}

            {/* Avatar & Color Picker */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-2xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014]">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-full object-cover border border-[#17C6B8]/40 shrink-0"
                />
              ) : (
                <div
                  className="w-16 h-16 rounded-full flex items-center justify-center text-lg font-bold text-[#08090B] shrink-0"
                  style={{ backgroundColor: avatarColor }}
                >
                  {initials}
                </div>
              )}
              <div className="flex-1 min-w-0 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {AVATAR_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => {
                        setAvatarColor(hex);
                        setAvatarUrl("");
                      }}
                      className={`w-7 h-7 rounded-full border-2 transition cursor-pointer ${
                        !avatarUrl && avatarColor === hex
                          ? "border-[#0D1016] dark:border-[#F5F5F5] scale-110"
                          : "border-transparent"
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Select color ${hex}`}
                    />
                  ))}
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#E3E7EE] dark:border-[#20242C] bg-[#FFFFFF] dark:bg-[#0E1014] text-xs font-medium cursor-pointer hover:border-[#17C6B8]">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Photo
                    <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                  </label>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#5C6472] dark:text-[#8B93A1] mb-1.5">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] px-3.5 text-sm text-[#0D1016] dark:text-[#F5F5F5] focus:outline-none focus:border-[#17C6B8]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C6472] dark:text-[#8B93A1] mb-1.5">
                  Community Handle
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-[#5C6472]">@</span>
                  <input
                    type="text"
                    required
                    value={handle}
                    onChange={(e) => setHandle(e.target.value.replace(/[^a-zA-Z0-9_]/g, "").toLowerCase())}
                    className="w-full min-h-[44px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] pl-8 pr-3.5 text-sm text-[#0D1016] dark:text-[#F5F5F5] focus:outline-none focus:border-[#17C6B8]"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5C6472] dark:text-[#8B93A1] mb-1.5">
                Short Bio (optional)
              </label>
              <textarea
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Share what markets you are studying or your trading focus..."
                className="w-full rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] px-3.5 py-2.5 text-sm text-[#0D1016] dark:text-[#F5F5F5] focus:outline-none focus:border-[#17C6B8]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5C6472] dark:text-[#8B93A1] mb-1.5">
                Experience Level
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(["Beginner", "Intermediate", "Systematic"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setExperienceLevel(lvl)}
                    className={`min-h-[42px] px-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                      experienceLevel === lvl
                        ? "border-[#17C6B8] bg-[#17C6B8] text-[#08090B]"
                        : "border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] text-[#5C6472] dark:text-[#8B93A1]"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5C6472] dark:text-[#8B93A1] mb-1.5">
                Learning Interests
              </label>
              <div className="flex flex-wrap gap-2">
                {MARKET_OPTIONS.map((item) => {
                  const active = learningInterests.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleItem(learningInterests, item, setLearningInterests)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition cursor-pointer ${
                        active
                          ? "border-[#17C6B8] bg-[#17C6B8]/14 text-[#0D1016] dark:text-[#F5F5F5]"
                          : "border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] text-[#5C6472] dark:text-[#8B93A1]"
                      }`}
                    >
                      {active && <Check className="w-3 h-3 text-[#17C6B8]" />}
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5C6472] dark:text-[#8B93A1] mb-1.5">
                Learning Goals
              </label>
              <div className="flex flex-wrap gap-2">
                {GOAL_OPTIONS.map((goal) => {
                  const active = learningGoals.includes(goal);
                  return (
                    <button
                      key={goal}
                      type="button"
                      onClick={() => toggleItem(learningGoals, goal, setLearningGoals)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition cursor-pointer ${
                        active
                          ? "border-[#17C6B8] bg-[#17C6B8]/12 text-[#0D1016] dark:text-[#F5F5F5]"
                          : "border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] text-[#5C6472] dark:text-[#8B93A1]"
                      }`}
                    >
                      {active && <Check className="w-3 h-3 text-[#17C6B8]" />}
                      {goal}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E3E7EE] dark:border-[#20242C]">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-[#5C6472] dark:text-[#8B93A1] mb-1.5">
                  <Wallet className="w-3.5 h-3.5 text-[#17C6B8]" />
                  Practice Journal Capital ($15+)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={15}
                    step="1"
                    value={startingCapitalInput}
                    onChange={(e) => setStartingCapitalInput(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] px-3 text-sm font-mono tabular-nums text-[#0D1016] dark:text-[#F5F5F5] focus:outline-none focus:border-[#17C6B8]"
                  />
                  <button
                    type="button"
                    onClick={() => setStartingCapitalInput("100")}
                    className="min-h-[42px] px-3 rounded-xl border border-[#E3E7EE] dark:border-[#20242C] text-xs font-medium text-[#5C6472] dark:text-[#8B93A1] hover:text-[#0D1016] dark:hover:text-[#F5F5F5] whitespace-nowrap cursor-pointer"
                  >
                    Use $100
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C6472] dark:text-[#8B93A1] mb-1.5">
                  Chart Platform
                </label>
                <select
                  value={preferredPlatform}
                  onChange={(e) =>
                    setPreferredPlatform(e.target.value as UserProfile["preferredPlatform"])
                  }
                  className="w-full min-h-[42px] rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] px-3 text-sm text-[#0D1016] dark:text-[#F5F5F5] focus:outline-none focus:border-[#17C6B8]"
                >
                  {(["TradingView", "Bybit", "Binance", "Exness", "MetaTrader"] as const).map(
                    (p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            {!user.riskDisclosureAcceptedAt && (
              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-[#E3E7EE] dark:border-[#20242C] bg-[#F8F9FB] dark:bg-[#0E1014] cursor-pointer">
                <input
                  type="checkbox"
                  checked={riskAccepted}
                  onChange={(e) => setRiskAccepted(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#17C6B8] shrink-0"
                />
                <span className="text-xs text-[#0D1016] dark:text-[#F5F5F5] leading-relaxed">
                  I acknowledge that DPX courses, signals, community chats, and AI responses are strictly for educational purposes and do not guarantee trading profits.
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#17C6B8] hover:bg-[#22D7C8] disabled:opacity-50 text-[#08090B] text-sm font-semibold transition cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Completing Setup...
                </>
              ) : (
                <>
                  Complete Profile &amp; Continue
                  <CheckCircle2 className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}
      </div>

      <div className="text-center text-xs text-[#5C6472] dark:text-[#8B93A1]">
        Your DPX profile and progress stay synced across sessions.
      </div>
    </div>
  );
};
