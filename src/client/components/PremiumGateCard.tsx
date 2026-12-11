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
    <div className="max-w-3xl mx-auto px-4 py-8 sm:py-12">
      <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1E242E] bg-white dark:bg-[#0D1015] overflow-hidden">
        <div className="h-0.5 bg-[#D6A63D]" />
        <div className="p-6 sm:p-9">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="inline-flex items-center gap-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#9A6F10] dark:text-[#D6A63D]">
              <Crown className="w-4 h-4" />
              DPX Premium Access
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5A6270] dark:text-[#8E96A4]">
              <Lock className="w-3.5 h-3.5 text-[#D6A63D]" />
              {featureName}
            </div>
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#111318] dark:text-white leading-tight">
            {headline}
          </h1>
          <p className="mt-3 text-sm text-[#5A6270] dark:text-[#8E96A4] leading-relaxed">
            {description}
          </p>

          <div className="mt-6 rounded-md border border-[#E4E7EC] dark:border-[#1E242E] overflow-hidden grid sm:grid-cols-2 gap-px bg-[#E4E7EC] dark:bg-[#1E242E]">
            {highlights.map((item) => (
              <div
                key={item}
                className="flex items-start gap-2.5 p-3.5 bg-[#F7F8FA] dark:bg-[#11151B]"
              >
                <CheckCircle2 className="w-4 h-4 text-[#0B847A] dark:text-[#17C6B8] shrink-0 mt-0.5" />
                <span className="text-xs sm:text-sm font-medium text-[#111318] dark:text-[#E5E7EB]">
                  {item}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-8 pt-6 border-t border-[#E4E7EC] dark:border-[#1E242E] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#5A6270] dark:text-[#8E96A4]">
                Full Access Membership
              </div>
              <div className="font-display text-2xl font-bold text-[#111318] dark:text-white mt-0.5 tabular-nums">
                ₦5,000{" "}
                <span className="text-sm font-normal text-[#5A6270] dark:text-[#8E96A4]">
                  / month
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onUpgrade}
              className="h-11 inline-flex items-center justify-center gap-2 px-5 rounded-md bg-[#17C6B8] hover:bg-[#1FD4C5] text-[#090B0E] font-bold text-sm transition cursor-pointer"
            >
              <Crown className="w-4 h-4" />
              Upgrade to DPX Premium
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
