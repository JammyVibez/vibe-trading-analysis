import React from "react";
import { ArrowRight, CheckCircle2, Crown, Lock } from "lucide-react";

interface PremiumGateCardProps {
  featureName: string;
  headline: string;
  description: string;
  highlights: string[];
  onUpgrade: () => void;
}

export const PremiumGateCard: React.FC<PremiumGateCardProps> = ({
  featureName,
  headline,
  description,
  highlights,
  onUpgrade,
}) => {
  return (
    <div className="max-w-3xl mx-auto px-4 py-8 sm:py-14">
      <div className="rounded-3xl border border-[#D6A63D]/35 bg-white dark:bg-[#0D1016] shadow-2xl overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-[#17C6B8] via-[#D6A63D] to-[#20B879]" />
        <div className="p-6 sm:p-10">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-xl bg-[#D6A63D]/12 border border-[#D6A63D]/30 text-[#9A6F10] dark:text-[#F4CA64] text-xs font-bold uppercase tracking-wider">
              <Crown className="w-4 h-4" />
              DPX Premium Exclusive
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5C6472] dark:text-[#8B93A1]">
              <Lock className="w-4 h-4 text-[#D6A63D]" />
              {featureName}
            </div>
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0D1016] dark:text-[#F5F5F5] leading-tight">
            {headline}
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#5C6472] dark:text-[#9CA5B4] leading-relaxed">
            {description}
          </p>

          <div className="mt-6 grid sm:grid-cols-2 gap-3">
            {highlights.map((item) => (
              <div
                key={item}
                className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[#F4F6F9] dark:bg-[#141923] border border-black/5 dark:border-white/5"
              >
                <CheckCircle2 className="w-4.5 h-4.5 text-[#17C6B8] shrink-0 mt-0.5" />
                <span className="text-xs sm:text-sm font-medium text-[#0D1016] dark:text-[#E5E8EE]">
                  {item}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-8 pt-6 border-t border-black/10 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-xs uppercase tracking-wider font-semibold text-[#5C6472] dark:text-[#8B93A1]">
                Full Access Membership
              </div>
              <div className="font-display text-2xl font-bold text-[#0D1016] dark:text-[#F5F5F5] mt-0.5">
                ₦5,000{" "}
                <span className="text-sm font-normal text-[#5C6472] dark:text-[#8B93A1]">
                  / month
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onUpgrade}
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-[#D6A63D] to-[#B8841F] hover:brightness-105 text-[#08090B] font-bold text-sm shadow-lg shadow-[#D6A63D]/20 transition cursor-pointer"
            >
              <Crown className="w-4.5 h-4.5" />
              Upgrade to DPX Premium
              <ArrowRight className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
