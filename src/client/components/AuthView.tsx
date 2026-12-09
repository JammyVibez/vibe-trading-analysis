import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  User,
  Wallet,
} from "lucide-react";
import { fetchJsonWithWarmup, setAuthToken } from "../apiClient";
import { AuthResponse } from "../types";
import { DpxLogo } from "./DpxLogo";
import heroTerminalImg from "../../assets/images/hero_dpx_terminal_1796772164141.jpg";

interface AuthViewProps {
  initialMode: "login" | "register";
  initialResetToken?: string;
  onConsumeResetToken?: () => void;
  initialOAuthError?: string | null;
  onConsumeOAuthError?: () => void;
  dark: boolean;
  onToggleTheme: () => void;
  onBackToLanding: () => void;
  onAuthenticated: (payload: AuthResponse) => void;
}

const DEFAULT_REDIRECT_URIS = [
  "https://dpx-trading-signals.vercel.app/auth/google/callback",
  typeof window !== "undefined" ? `${window.location.origin}/auth/google/callback` : "",
].filter(Boolean);

const GoogleMark: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

export const AuthView: React.FC<AuthViewProps> = ({
  initialMode,
  initialResetToken,
  onConsumeResetToken,
  initialOAuthError,
  onConsumeOAuthError,
  dark,
  onToggleTheme,
  onBackToLanding,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<"login" | "register" | "forgot" | "reset">(
    initialResetToken ? "reset" : initialMode
  );
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetToken, setResetToken] = useState(initialResetToken || "");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [oauthHelpOpen, setOauthHelpOpen] = useState(false);
  const [copiedUri, setCopiedUri] = useState<string | null>(null);
  const [googleStatus, setGoogleStatus] = useState<{
    configured: boolean;
    callbackUrl?: string;
    redirectUris?: string[];
    missingEnvVars?: string[];
    hasResendEmail?: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(initialOAuthError || null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (initialResetToken) {
      setResetToken(initialResetToken);
      setMode("reset");
      setError(null);
      setStatusMessage("Enter your new password below to complete your reset.");
      onConsumeResetToken?.();
    }
  }, [initialResetToken, onConsumeResetToken]);

  useEffect(() => {
    if (initialOAuthError) {
      setError(initialOAuthError);
      onConsumeOAuthError?.();
    }
  }, [initialOAuthError, onConsumeOAuthError]);

  useEffect(() => {
    let cancelled = false;
    const origin = encodeURIComponent(window.location.origin);
    fetchJsonWithWarmup<{
      configured: boolean;
      callbackUrl?: string;
      redirectUris?: string[];
      missingEnvVars?: string[];
      hasResendEmail?: boolean;
    }>(`/api/auth/google/status?origin=${origin}`)
      .then(({ ok, data }) => {
        if (!cancelled && ok) setGoogleStatus(data);
      })
      .catch(() => {
        // non-fatal status check
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "DPX_GOOGLE_AUTH_SUCCESS" && data.payload) {
        setGoogleBusy(false);
        const payload = data.payload as AuthResponse;
        if (payload.token) {
          setAuthToken(payload.token);
        }
        onAuthenticated(payload);
      } else if (data.type === "DPX_GOOGLE_AUTH_ERROR") {
        setGoogleBusy(false);
        setError(String(data.error || "Google Sign-In failed."));
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onAuthenticated]);

  const activePassword = mode === "reset" ? newPassword : password;
  const passwordScore = useMemo(() => {
    let s = 0;
    if (activePassword.length >= 6) s++;
    if (activePassword.length >= 10) s++;
    if (/[A-Z]/.test(activePassword) && /[0-9]/.test(activePassword)) s++;
    if (/[^A-Za-z0-9]/.test(activePassword)) s++;
    return s;
  }, [activePassword]);

  const redirectUris = useMemo(() => {
    const list = googleStatus?.redirectUris?.length ? googleStatus.redirectUris : DEFAULT_REDIRECT_URIS;
    return Array.from(new Set(list));
  }, [googleStatus]);

  const copyRedirectUri = async (uri: string) => {
    try {
      await navigator.clipboard.writeText(uri);
      setCopiedUri(uri);
      window.setTimeout(() => setCopiedUri((prev) => (prev === uri ? null : prev)), 2000);
    } catch {
      // clipboard blocked fallback
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    setSubmitting(true);
    try {
      if (mode === "forgot") {
        const { ok, data } = await fetchJsonWithWarmup<{
          accepted?: boolean;
          emailSent?: boolean;
          requiresEmailProvider?: boolean;
          detail?: string;
        }>("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, origin: window.location.origin }),
        });
        if (!ok) {
          throw new Error(data.detail || "Could not process password reset request.");
        }
        setStatusMessage(data.detail || "Reset instructions processed.");
        return;
      }

      if (mode === "reset") {
        if (newPassword !== confirmPassword) {
          throw new Error("Passwords do not match.");
        }
        const { ok, data } = await fetchJsonWithWarmup<{
          updated?: boolean;
          email?: string;
          detail?: string;
        }>("/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: resetToken, newPassword }),
        });
        if (!ok) {
          throw new Error(data.detail || "Failed to reset password.");
        }
        setResetToken("");
        setNewPassword("");
        setConfirmPassword("");
        setPassword("");
        if (data.email) setEmail(data.email);
        setMode("login");
        setStatusMessage("Password updated. Sign in with your new password.");
        return;
      }

      const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const { ok, data } = await fetchJsonWithWarmup<AuthResponse & { detail?: string }>(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "register"
            ? { displayName, email, password }
            : { email, password }
        ),
      });
      if (!ok) {
        throw new Error(data.detail || "Authentication failed.");
      }
      if (data.token) {
        setAuthToken(data.token);
      }
      onAuthenticated(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setStatusMessage(null);
    setGoogleBusy(true);
    try {
      const origin = encodeURIComponent(window.location.origin);
      const oauthMode = mode === "register" ? "register" : "login";
      const { ok, data } = await fetchJsonWithWarmup<{
        url?: string;
        detail?: string;
        callbackUrl?: string;
      }>(`/api/auth/google/url?mode=${oauthMode}&origin=${origin}`);

      if (!ok || !data.url) {
        setOauthHelpOpen(true);
        throw new Error(
          data.detail ||
            "Google OAuth credentials (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET) are not configured yet."
        );
      }

      const w = 520;
      const h = 650;
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - w) / 2));
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - h) / 2));
      const isCompactViewport = window.innerWidth < 768;
      const inIframe = (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();

      if (isCompactViewport && !inIframe) {
        window.location.assign(data.url);
        return;
      }

      const popup = window.open(
        data.url,
        "dpx_google_oauth",
        `width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes`
      );
      if (!popup) {
        if (!inIframe) {
          window.location.assign(data.url);
          return;
        }
        setGoogleBusy(false);
        setError("Browser blocked the Google Sign-In popup. Please allow popups for this site and try again.");
        return;
      }

      const poll = window.setInterval(() => {
        if (popup.closed) {
          window.clearInterval(poll);
          setGoogleBusy(false);
        }
      }, 500);
    } catch (err) {
      setGoogleBusy(false);
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const isAuthMode = mode === "login" || mode === "register";

  return (
    <div className="min-h-[100dvh] bg-neutral-50 text-neutral-950 dark:bg-black dark:text-neutral-100 grid grid-cols-1 lg:grid-cols-12 overflow-x-clip">
      {/* Left Institutional Context Panel */}
      <div className="hidden lg:flex lg:col-span-5 relative bg-black border-r border-neutral-900 flex-col justify-between p-10 overflow-hidden">
        <img
          src={heroTerminalImg}
          alt="DPX Trading Signals workstation"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/80 via-black/75 to-black" />

        <div className="relative z-10 flex items-center justify-between">
          <DpxLogo size="md" showSubtitle subtitle="Signal Terminal" />
        </div>

        <div className="relative z-10 space-y-6 max-w-md">
          <div className="text-xs font-mono uppercase tracking-[0.18em] text-emerald-400">
            DPX Private Trader Workspace
          </div>
          <h2 className="text-3xl font-display font-bold text-white leading-tight text-balance">
            Built for traders who demand live verification before risking a single dollar.
          </h2>

          <div className="space-y-3.5 pt-2 border-t border-neutral-800/90 text-xs text-neutral-300">
            <div className="flex items-start gap-3">
              <Compass className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Unified Signal Studio &amp; Vision Canvas</div>
                <div className="text-neutral-400 mt-0.5">
                  Upload chart screenshots or query live pairs—cross-checked against Binance, Bybit, OANDA, Finnhub, TwelveData, and Yahoo OHLCV bars.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Wallet className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Wallet-Exact Position Sizing ($15+)</div>
                <div className="text-neutral-400 mt-0.5">
                  Set your real capital and risk percentage. Every Buy or Sell signal adapts lot/coin quantity automatically.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Isolated Convex Persistence</div>
                <div className="text-neutral-400 mt-0.5">
                  Your sessions, wallet ledger, backtests, and AI mistake lessons remain strictly scoped to your account.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 pt-6 border-t border-neutral-900 flex items-center justify-between text-[11px] font-mono text-neutral-500">
          <span>ICT · SMC · QUANT CONFLUENCE</span>
          <span className="text-emerald-400">GOOGLE &amp; CONVEX AUTH</span>
        </div>
      </div>

      {/* Right Authentication Workspace */}
      <div className="lg:col-span-7 min-w-0 flex flex-col justify-between p-4 sm:p-10">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <button
            type="button"
            onClick={onBackToLanding}
            className="min-h-[40px] inline-flex items-center gap-2 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white transition cursor-pointer truncate"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="truncate">Back to platform overview</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="min-h-[40px] min-w-[40px] shrink-0 inline-flex items-center justify-center p-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white transition cursor-pointer"
            aria-label="Toggle theme"
          >
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="w-full max-w-md mx-auto my-auto py-4 sm:py-6 min-w-0">
          <div className="lg:hidden mb-5">
            <DpxLogo size="md" showSubtitle />
          </div>

          <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] p-5 sm:p-8 space-y-5 sm:space-y-6 shadow-xs min-w-0">
            <div className="space-y-1.5">
              <h1 className="text-2xl font-display font-bold tracking-tight text-neutral-950 dark:text-white">
                {mode === "register"
                  ? "Create your DPX account"
                  : mode === "forgot"
                    ? "Recover workspace access"
                    : mode === "reset"
                      ? "Set a new password"
                      : "Sign in to DPX Terminal"}
              </h1>
              <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400">
                {mode === "register"
                  ? "Configure your starting wallet from $15+ with private Convex storage."
                  : mode === "forgot"
                    ? "Request a secure single-use password reset link via email."
                    : mode === "reset"
                      ? "Enter your single-use reset token and choose a new password."
                      : "Access your saved signals, annotated charts, and personal portfolio."}
              </p>
            </div>

            {isAuthMode ? (
              <>
                {/* Segmented Mode Selector */}
                <div className="grid grid-cols-2 p-1 rounded-lg bg-neutral-100 dark:bg-black border border-neutral-200 dark:border-neutral-800">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("login");
                      setError(null);
                      setStatusMessage(null);
                    }}
                    className={`min-h-[38px] rounded-md text-xs font-semibold transition cursor-pointer ${
                      mode === "login"
                        ? "bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white shadow-xs"
                        : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white"
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("register");
                      setError(null);
                      setStatusMessage(null);
                    }}
                    className={`min-h-[38px] rounded-md text-xs font-semibold transition cursor-pointer ${
                      mode === "register"
                        ? "bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white shadow-xs"
                        : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white"
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                {/* Primary Google OAuth Button */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={googleBusy || submitting}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 hover:bg-neutral-50 dark:hover:bg-neutral-900 text-sm font-semibold text-neutral-950 dark:text-white transition cursor-pointer disabled:opacity-50"
                  >
                    {googleBusy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                        Connecting to Google...
                      </>
                    ) : (
                      <>
                        <GoogleMark />
                        {mode === "register" ? "Sign up with Google" : "Continue with Google"}
                      </>
                    )}
                  </button>

                  {googleStatus && !googleStatus.configured && (
                    <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-black/60 px-3 py-2 text-[11px] text-neutral-600 dark:text-neutral-400">
                      <button
                        type="button"
                        onClick={() => setOauthHelpOpen((v) => !v)}
                        className="w-full flex items-center justify-between gap-2 text-left font-medium text-neutral-700 dark:text-neutral-300 cursor-pointer"
                      >
                        <span>
                          Configure Google OAuth (<span className="font-mono">GOOGLE_CLIENT_ID</span> &amp;{" "}
                          <span className="font-mono">SECRET</span>)
                        </span>
                        {oauthHelpOpen ? (
                          <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                        )}
                      </button>

                      {oauthHelpOpen && (
                        <div className="mt-2.5 pt-2.5 border-t border-neutral-200 dark:border-neutral-800 space-y-2 leading-relaxed">
                          <div>
                            1. In Google Cloud Console &rarr; APIs &amp; Services &rarr; Credentials, open your{" "}
                            <span className="font-semibold text-neutral-900 dark:text-neutral-200">
                              Web application
                            </span>{" "}
                            OAuth Client and add Authorized JavaScript origins (<span className="font-mono">https://dpx-trading-signals.vercel.app</span>) plus these Authorized redirect URIs:
                          </div>
                          <div className="space-y-1.5">
                            {redirectUris.map((uri) => (
                              <div
                                key={uri}
                                className="flex items-center justify-between gap-2 min-w-0 rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] px-2 py-1.5"
                              >
                                <span className="flex-1 min-w-0 font-mono text-[10px] text-neutral-800 dark:text-emerald-400 truncate select-all">
                                  {uri}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void copyRedirectUri(uri)}
                                  className="shrink-0 inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-900 hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-200 cursor-pointer"
                                >
                                  {copiedUri === uri ? (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-500" />
                                      Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      Copy
                                    </>
                                  )}
                                </button>
                              </div>
                            ))}
                          </div>
                          <div>
                            2. Save <span className="font-mono">GOOGLE_CLIENT_ID</span> and{" "}
                            <span className="font-mono">GOOGLE_CLIENT_SECRET</span> inside AI Studio{" "}
                            <span className="font-semibold">Settings &rarr; Secrets</span>, then restart.
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="relative flex items-center py-0.5">
                  <div className="flex-1 border-t border-neutral-200 dark:border-neutral-800" />
                  <span className="px-3 text-[11px] font-mono uppercase tracking-wider text-neutral-400">
                    or with email
                  </span>
                  <div className="flex-1 border-t border-neutral-200 dark:border-neutral-800" />
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError(null);
                    setStatusMessage(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Sign In
                </button>
                {mode === "forgot" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMode("reset");
                      setError(null);
                      setStatusMessage(null);
                    }}
                    className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    Already have a reset token?
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMode("forgot");
                      setError(null);
                      setStatusMessage(null);
                    }}
                    className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    Request new token
                  </button>
                )}
              </div>
            )}

            {statusMessage && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
                <span className="leading-relaxed break-words">{statusMessage}</span>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed break-words">{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "register" && (
                <div>
                  <label
                    htmlFor="dpx-display-name"
                    className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5"
                  >
                    Trader Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="dpx-display-name"
                      type="text"
                      required
                      autoComplete="name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Daniel Vance"
                      className="w-full min-h-[44px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black pl-9 pr-3 py-2.5 text-sm text-neutral-950 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              )}

              {(mode === "login" || mode === "register" || mode === "forgot") && (
                <div>
                  <label
                    htmlFor="dpx-email"
                    className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5"
                  >
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="dpx-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="trader@example.com"
                      className="w-full min-h-[44px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black pl-9 pr-3 py-2.5 text-sm text-neutral-950 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              )}

              {(mode === "login" || mode === "register") && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="dpx-password"
                      className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                    >
                      Password
                    </label>
                    {mode === "login" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMode("forgot");
                          setError(null);
                          setStatusMessage(null);
                        }}
                        className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    ) : (
                      password.length > 0 && (
                        <span
                          className={`text-[11px] font-mono ${
                            passwordScore >= 3
                              ? "text-emerald-600 dark:text-emerald-400"
                              : passwordScore >= 2
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-rose-500"
                          }`}
                        >
                          {passwordScore >= 3 ? "Strong" : passwordScore >= 2 ? "Fair" : "Weak"}
                        </span>
                      )
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="dpx-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={6}
                      autoComplete={mode === "register" ? "new-password" : "current-password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full min-h-[44px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black pl-9 pr-10 py-2.5 text-sm text-neutral-950 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {mode === "register" && (
                    <div className="mt-2 space-y-1.5">
                      <div className="grid grid-cols-4 gap-1">
                        {[1, 2, 3, 4].map((bar) => (
                          <div
                            key={bar}
                            className={`h-1 rounded-full transition ${
                              passwordScore >= bar
                                ? passwordScore >= 3
                                  ? "bg-emerald-500"
                                  : "bg-amber-500"
                                : "bg-neutral-200 dark:bg-neutral-800"
                            }`}
                          />
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-neutral-500">
                        <Check
                          className={`w-3 h-3 ${
                            password.length >= 6 ? "text-emerald-500" : "text-neutral-400"
                          }`}
                        />
                        <span>At least 6 characters · Scrypt encrypted</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {mode === "reset" && (
                <>
                  <div>
                    <label
                      htmlFor="dpx-reset-token"
                      className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5"
                    >
                      Reset Token
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="dpx-reset-token"
                        type="text"
                        required
                        value={resetToken}
                        onChange={(e) => setResetToken(e.target.value)}
                        placeholder="rst_..."
                        className="w-full min-h-[44px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black pl-9 pr-3 py-2.5 text-sm font-mono text-neutral-950 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="dpx-new-password"
                        className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                      >
                        New Password
                      </label>
                      {newPassword.length > 0 && (
                        <span
                          className={`text-[11px] font-mono ${
                            passwordScore >= 3
                              ? "text-emerald-600 dark:text-emerald-400"
                              : passwordScore >= 2
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-rose-500"
                          }`}
                        >
                          {passwordScore >= 3 ? "Strong" : passwordScore >= 2 ? "Fair" : "Weak"}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="dpx-new-password"
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full min-h-[44px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black pl-9 pr-10 py-2.5 text-sm text-neutral-950 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
                        aria-label="Toggle password visibility"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="dpx-confirm-password"
                      className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5"
                    >
                      Confirm New Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="dpx-confirm-password"
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repeat new password"
                        className="w-full min-h-[44px] rounded-lg border border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-black pl-9 pr-3 py-2.5 text-sm text-neutral-950 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={submitting || googleBusy}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-neutral-950 dark:bg-emerald-500 text-white dark:text-black font-semibold py-2.5 text-sm hover:bg-neutral-800 dark:hover:bg-emerald-400 disabled:opacity-50 transition cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {mode === "register"
                      ? "Creating Workspace..."
                      : mode === "forgot"
                        ? "Dispatching Reset Link..."
                        : mode === "reset"
                          ? "Updating Password..."
                          : "Signing In..."}
                  </>
                ) : (
                  <>
                    {mode === "register"
                      ? "Continue to $15+ Wallet Setup"
                      : mode === "forgot"
                        ? "Send Password Reset Email"
                        : mode === "reset"
                          ? "Update Password"
                          : "Sign In to DPX"}
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>

        <div className="text-center text-xs text-neutral-500">
          Convex-backed personal storage · Isolated chats, journal &amp; portfolio per trader
        </div>
      </div>
    </div>
  );
};

