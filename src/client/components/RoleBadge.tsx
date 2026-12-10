import React from "react";
import { Crown, Gem, ShieldCheck, TrendingUp } from "lucide-react";
import { resolveUserBadgeKind, RoleBadgeKind } from "../apiClient";

export interface RoleBadgeProps {
  role?: string;
  membershipTier?: "free" | "premium" | string;
  premiumExpiresAt?: string;
  /** Force dark overlay styling when placed directly over photography/video */
  onMedia?: boolean;
  className?: string;
}

interface BadgeStyleSpec {
  label: RoleBadgeKind;
  title: string;
  icon: React.ReactNode;
  standardClass: string;
  mediaClass: string;
}

function getBadgeSpec(kind: RoleBadgeKind): BadgeStyleSpec {
  switch (kind) {
    case "CEO":
      return {
        label: "CEO",
        title: "Chief Executive Officer",
        icon: <Crown className="w-2.5 h-2.5 shrink-0" />,
        standardClass:
          "bg-[#D6A63D]/14 text-[#8C6512] dark:text-[#F4D078] border-[#D6A63D]/35 dark:border-[#D6A63D]/40",
        mediaClass:
          "bg-[#D6A63D]/25 text-[#FBE094] border-[#D6A63D]/55 backdrop-blur-xs",
      };
    case "ADMIN":
      return {
        label: "ADMIN",
        title: "DPX Administrator",
        icon: <ShieldCheck className="w-2.5 h-2.5 shrink-0" />,
        standardClass:
          "bg-[#17C6B8]/12 text-[#0D7D74] dark:text-[#6EE7DF] border-[#17C6B8]/30 dark:border-[#17C6B8]/35",
        mediaClass:
          "bg-[#17C6B8]/25 text-[#99F6EE] border-[#17C6B8]/50 backdrop-blur-xs",
      };
    case "INVESTOR":
      return {
        label: "INVESTOR",
        title: "Official DPX Investor",
        icon: <TrendingUp className="w-2.5 h-2.5 shrink-0" />,
        standardClass:
          "bg-emerald-600/12 text-emerald-800 dark:text-emerald-300 border-emerald-600/25 dark:border-emerald-400/30",
        mediaClass:
          "bg-emerald-500/25 text-emerald-200 border-emerald-400/50 backdrop-blur-xs",
      };
    case "VIP":
      return {
        label: "VIP",
        title: "DPX VIP Member",
        icon: <Gem className="w-2.5 h-2.5 shrink-0" />,
        standardClass:
          "bg-amber-500/10 text-amber-800 dark:text-[#E7C26B] border-amber-500/25 dark:border-amber-400/30",
        mediaClass:
          "bg-amber-500/25 text-amber-200 border-amber-400/45 backdrop-blur-xs",
      };
    case "DPX":
    default:
      return {
        label: "DPX",
        title: "DPX Member",
        icon: (
          <span
            aria-hidden="true"
            className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-400/80 shrink-0"
          />
        ),
        standardClass:
          "bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20 dark:border-white/15",
        mediaClass:
          "bg-white/15 text-white/90 border-white/25 backdrop-blur-xs",
      };
  }
}

export const RoleBadge: React.FC<RoleBadgeProps> = ({
  role,
  membershipTier,
  premiumExpiresAt,
  onMedia = false,
  className = "",
}) => {
  const kind = resolveUserBadgeKind({ role, membershipTier, premiumExpiresAt });
  const spec = getBadgeSpec(kind);

  return (
    <span
      title={spec.title}
      aria-label={spec.title}
      className={`inline-flex items-center gap-1 px-1.5 py-[2px] rounded-[5px] border text-[9px] font-semibold uppercase tracking-[0.06em] leading-none shrink-0 whitespace-nowrap select-none align-middle ${
        onMedia ? spec.mediaClass : spec.standardClass
      } ${className}`}
    >
      {spec.icon}
      <span>{spec.label}</span>
    </span>
  );
};
