import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { apiRequest, isClientPremium } from "../apiClient";
import {
  PaystackTransactionView,
  PlatformViewTab,
  UserProfile,
} from "../types";
import { PremiumCrownArtwork } from "./DpxArtwork";

interface MembershipViewProps {
  user: UserProfile;
  pendingPaystackRef?: string;
  onConsumePaystackRef?: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onNavigate: (tab: PlatformViewTab) => void;
}

const BENEFITS = [
  "Access all signals (Crypto, Forex, Gold, Stocks, Indices)",
  "Unlock all Premium DPX Academy courses & modules",
  "Exclusive weekly challenges & mastery badges",
  "Priority access to DPX Premium Community lounge",
  "Full educational breakdowns, invalidation levels & ICT/SMC evidence",
];

export const MembershipView: React.FC<MembershipViewProps> = ({
  user,
  pendingPaystackRef,
  onConsumePaystackRef,
  onUserUpdated,
  onNavigate,
}) => {
  const isPremium = isClientPremium(user);

  const [paystackConfigured, setPaystackConfigured] = useState(true);
  const [transactions, setTransactions] = useState<PaystackTransactionView[]>([]);
  const [busyCheckout, setBusyCheckout] = useState(false);
  const [verifyingRef, setVerifyingRef] = useState(false);
  const [justUnlocked, setJustUnlocked] = useState(false);
  const [authUrlFallback, setAuthUrlFallback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSubscription = async () => {
    try {
      const data = await apiRequest<{
        paystackConfigured: boolean;
        transactions: PaystackTransactionView[];
      }>("/api/billing/subscription");
      setPaystackConfigured(Boolean(data.paystackConfigured));
      setTransactions(data.transactions || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    void loadSubscription();
  }, []);

  useEffect(() => {
    if (!pendingPaystackRef) return;
    let cancelled = false;
    setVerifyingRef(true);
    setError(null);
    apiRequest<{ verified: boolean; user?: UserProfile }>(
      `/api/billing/paystack/verify?reference=${encodeURIComponent(pendingPaystackRef)}`
    )
      .then((res) => {
        if (cancelled) return;
        if (res.verified && res.user) {
          onUserUpdated(res.user);
          setJustUnlocked(true);
          void loadSubscription();
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) {
          setVerifyingRef(false);
          onConsumePaystackRef?.();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pendingPaystackRef]);

  const handleSubscribe = async () => {
    setError(null);
    setAuthUrlFallback(null);
    setBusyCheckout(true);
    try {
      const data = await apiRequest<{ authorizationUrl: string; reference: string }>(
        "/api/billing/paystack/initialize",
        "POST",
        { origin: window.location.origin }
      );
      if (data.authorizationUrl) {
        setAuthUrlFallback(data.authorizationUrl);
        window.location.assign(data.authorizationUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyCheckout(false);
    }
  };

  // Screen 30: Welcome to DPX Premium Celebration!
  if (justUnlocked) {
    return (
      <div className="max-w-lg mx-auto py-8 pb-20">
        <div className="rounded-3xl border border-[#D6A63D]/40 bg-[#111317] text-[#F5F5F5] p-8 text-center space-y-6">
          <div className="flex justify-center">
            <PremiumCrownArtwork size="lg" />
          </div>
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-[#D6A63D]">
              Paystack Payment Verified
            </div>
            <h1 className="text-3xl font-display font-bold">Welcome to DPX Premium!</h1>
            <p className="text-sm text-[#9299A3] leading-relaxed">
              You now have full access to all premium signals, DPX Academy courses, exclusive
              challenges, and the Premium Community lounge.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("home")}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-sm font-semibold cursor-pointer"
          >
            Let&apos;s Go
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-20 lg:pb-6">
      {verifyingRef && (
        <div className="rounded-2xl border border-[#17C6B8]/40 bg-[#17C6B8]/10 p-4 flex items-center gap-3 text-xs text-[#0E9F93] dark:text-[#17C6B8]">
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          Verifying your Paystack payment on the server...
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-[#E05C65]/40 bg-[#E05C65]/10 p-4 flex items-start gap-2.5 text-xs text-[#CF444E] dark:text-[#E05C65]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {authUrlFallback && (
        <div className="rounded-2xl border border-[#D6A63D]/40 bg-[#D6A63D]/10 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span>Paystack checkout initialized. If redirect did not open automatically:</span>
          <a
            href={authUrlFallback}
            target="_top"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D6A63D] text-[#08090B] font-semibold"
          >
            Open Paystack Checkout
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {/* Main Upgrade Card */}
      <div className="rounded-3xl border border-[#D6A63D]/35 bg-[#FFFFFF] dark:bg-[#111317] p-6 sm:p-10 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
        <div className="md:col-span-7 space-y-5">
          <div className="flex items-center gap-3">
            <PremiumCrownArtwork size="md" />
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#C69122] dark:text-[#D6A63D]">
                {isPremium ? "Active Subscription" : "DPX Membership"}
              </div>
              <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                {isPremium ? "DPX Premium Active" : "Upgrade to Premium"}
              </h1>
            </div>
          </div>

          <p className="text-sm text-[#5C6472] dark:text-[#9299A3]">
            Unlock the full DPX financial education, signals, and community experience.
          </p>

          <ul className="space-y-2.5">
            {BENEFITS.map((b) => (
              <li
                key={b}
                className="flex items-start gap-2.5 text-xs sm:text-sm text-[#0D1016] dark:text-[#F5F5F5]"
              >
                <Check className="w-4 h-4 text-[#20B879] shrink-0 mt-0.5" />
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="md:col-span-5 rounded-2xl border border-[#D6A63D]/50 bg-[#F8F9FB] dark:bg-[#15181D] p-6 space-y-5 text-center">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-[#C69122] dark:text-[#D6A63D]">Monthly</div>
            <div className="text-3xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5] tabular-nums">
              ₦5,000 <span className="text-sm font-normal text-[#5C6472] dark:text-[#9299A3]">/ month</span>
            </div>
            {isPremium && user.premiumExpiresAt && (
              <div className="text-xs text-[#169C65] dark:text-[#20B879] pt-1">
                Valid until {new Date(user.premiumExpiresAt).toLocaleDateString()}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={busyCheckout}
            onClick={() => void handleSubscribe()}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] disabled:opacity-50 text-[#08090B] text-sm font-semibold transition cursor-pointer"
          >
            {busyCheckout ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Preparing Paystack...
              </>
            ) : isPremium ? (
              <>
                Renew 30 Days
                <ArrowRight className="w-4 h-4" />
              </>
            ) : (
              <>
                Subscribe Now
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#5C6472] dark:text-[#9299A3]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#17C6B8]" />
            <span>Secure &amp; Encrypted Paystack Verification</span>
          </div>

          {!paystackConfigured && (
            <div className="rounded-xl border border-[#E6AD43]/40 bg-[#E6AD43]/10 p-3 text-[11px] text-[#C88D1D] dark:text-[#E6AD43] text-left leading-relaxed">
              Paystack keys (<span className="font-mono">PAYSTACK_SECRET_KEY</span>) are not set in
              Settings &rarr; Secrets yet. Executive Admins can also grant Premium access directly
              from the Admin Console.
            </div>
          )}
        </div>
      </div>

      {/* Billing History */}
      <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] p-6 space-y-4">
        <h2 className="text-base font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
          Billing History
        </h2>
        {transactions.length === 0 ? (
          <p className="text-xs text-[#5C6472] dark:text-[#9299A3]">
            No Paystack transactions recorded on this account yet.
          </p>
        ) : (
          <div className="space-y-2 text-xs font-mono tabular-nums">
            {transactions.map((tx) => (
              <div
                key={tx.id}
                className="rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] p-3.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <div className="font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                    {tx.reference}
                  </div>
                  <div className="text-[11px] font-sans text-[#5C6472] dark:text-[#9299A3]">
                    {new Date(tx.createdAt).toLocaleString()} {tx.channel ? `· ${tx.channel}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold">₦{tx.amountNgn.toLocaleString()}</span>
                  <span
                    className={`inline-flex items-center gap-1 font-sans font-semibold ${
                      tx.status === "success"
                        ? "text-[#169C65] dark:text-[#20B879]"
                        : tx.status === "failed"
                          ? "text-[#CF444E] dark:text-[#E05C65]"
                          : "text-[#C88D1D] dark:text-[#E6AD43]"
                    }`}
                  >
                    {tx.status === "success" && <CheckCircle2 className="w-3.5 h-3.5" />}
                    {tx.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
