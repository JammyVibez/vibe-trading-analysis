import React from "react";
import type { LucideIcon } from "lucide-react";

/**
 * Shared dashboard surface. Every page had its own border, radius and shadow combination, which is
 * why the app read as a collection of screens rather than one product. These primitives are the
 * single source of truth for panels, section headings and metrics.
 */

export const Panel: React.FC<{
  children: React.ReactNode;
  className?: string;
  as?: "div" | "section" | "article";
  interactive?: boolean;
}> = ({ children, className = "", as: Tag = "div", interactive = false }) => (
  <Tag
    className={`rounded-2xl border border-[#E2E6EC] dark:border-[#1E242E] bg-white dark:bg-[#11151B] shadow-[0_1px_3px_rgba(13,16,22,0.04)] dark:shadow-none ${
      interactive
        ? "transition duration-150 hover:border-[#0A7E74]/45 dark:hover:border-[#17C6B8]/45 hover:shadow-[0_6px_18px_rgba(10,126,116,0.08)]"
        : ""
    } ${className}`}
  >
    {children}
  </Tag>
);

export const SectionHeading: React.FC<{
  title: string;
  hint?: string;
  action?: React.ReactNode;
  icon?: LucideIcon;
}> = ({ title, hint, action, icon: Icon }) => (
  <div className="flex items-end justify-between gap-3">
    <div className="min-w-0">
      <h2 className="flex items-center gap-2 text-base sm:text-lg font-display font-bold tracking-tight text-[#0D1016] dark:text-white">
        {Icon ? <Icon className="w-4 h-4 text-[#0A7E74] dark:text-[#17C6B8] shrink-0" /> : null}
        <span className="truncate">{title}</span>
      </h2>
      {hint ? (
        <p className="mt-0.5 text-[12px] text-[#4B5563] dark:text-[#9BA3B0] truncate">{hint}</p>
      ) : null}
    </div>
    {action ? <div className="shrink-0">{action}</div> : null}
  </div>
);

export type Tone = "neutral" | "teal" | "success" | "warning" | "error";

const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-[#0D1016] dark:text-white",
  teal: "text-[#0A7E74] dark:text-[#17C6B8]",
  success: "text-[#15803D] dark:text-[#22C55E]",
  warning: "text-[#B45309] dark:text-[#E6AD43]",
  error: "text-[#B91C1C] dark:text-[#EF4444]",
};

const TONE_CHIP: Record<Tone, string> = {
  neutral:
    "border-[#E2E6EC] dark:border-[#1E242E] bg-[#F6F7F9] dark:bg-[#171C24] text-[#4B5563] dark:text-[#9BA3B0]",
  teal: "border-[#17C6B8]/25 bg-[#17C6B8]/10 text-[#0A7E74] dark:text-[#17C6B8]",
  success: "border-[#22C55E]/25 bg-[#22C55E]/10 text-[#15803D] dark:text-[#22C55E]",
  warning: "border-[#E6AD43]/25 bg-[#E6AD43]/10 text-[#B45309] dark:text-[#E6AD43]",
  error: "border-[#EF4444]/25 bg-[#EF4444]/10 text-[#B91C1C] dark:text-[#EF4444]",
};

/**
 * One number, its label and where it came from. The trend line is an inline SVG path so a metric
 * costs no chart library and no layout work.
 */
export const StatTile: React.FC<{
  label: string;
  value: React.ReactNode;
  sub?: string;
  tone?: Tone;
  icon?: LucideIcon;
  spark?: number[];
  onClick?: () => void;
}> = ({ label, value, sub, tone = "neutral", icon: Icon, spark, onClick }) => {
  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#6B7280] dark:text-[#8E96A4]">
          {label}
        </div>
        {Icon ? (
          <span
            className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${TONE_CHIP[tone]}`}
          >
            <Icon className="w-3.5 h-3.5" />
          </span>
        ) : null}
      </div>
      <div
        className={`mt-1.5 font-mono text-[19px] sm:text-[21px] font-bold tabular-nums leading-none ${TONE_TEXT[tone]}`}
      >
        {value}
      </div>
      {sub ? (
        <div className="mt-1 text-[11.5px] text-[#4B5563] dark:text-[#9BA3B0] truncate">{sub}</div>
      ) : null}
      {spark && spark.length > 1 ? <Sparkline points={spark} tone={tone} /> : null}
    </>
  );

  if (!onClick) {
    return <Panel className="p-3.5 sm:p-4">{content}</Panel>;
  }
  return (
    <button type="button" onClick={onClick} className="text-left w-full cursor-pointer">
      <Panel interactive className="p-3.5 sm:p-4 h-full">
        {content}
      </Panel>
    </button>
  );
};

const SPARK_STROKE: Record<Tone, string> = {
  neutral: "#8E96A4",
  teal: "#17C6B8",
  success: "#22C55E",
  warning: "#E6AD43",
  error: "#EF4444",
};

export const Sparkline: React.FC<{ points: number[]; tone?: Tone; height?: number }> = ({
  points,
  tone = "teal",
  height = 22,
}) => {
  const width = 100;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const step = points.length > 1 ? width / (points.length - 1) : width;
  const path = points
    .map((p, i) => {
      const x = (i * step).toFixed(2);
      const y = (height - ((p - min) / span) * height).toFixed(2);
      return `${i === 0 ? "M" : "L"}${x},${y}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="mt-2 w-full"
      style={{ height }}
      aria-hidden="true"
    >
      <path d={path} fill="none" stroke={SPARK_STROKE[tone]} strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
};

export const Skeleton: React.FC<{ className?: string }> = ({ className = "h-4 w-full" }) => (
  <div className={`animate-pulse rounded-md bg-neutral-200/70 dark:bg-[#1B222C] ${className}`} />
);

export const EmptyState: React.FC<{
  title: string;
  body?: string;
  icon?: LucideIcon;
  action?: React.ReactNode;
}> = ({ title, body, icon: Icon, action }) => (
  <Panel className="p-5 flex flex-col items-center text-center gap-2">
    {Icon ? (
      <span className="w-9 h-9 rounded-xl border border-[#E2E6EC] dark:border-[#1E242E] bg-[#F6F7F9] dark:bg-[#171C24] flex items-center justify-center text-[#4B5563] dark:text-[#9BA3B0]">
        <Icon className="w-4 h-4" />
      </span>
    ) : null}
    <div className="text-[13.5px] font-display font-semibold text-[#0D1016] dark:text-white">{title}</div>
    {body ? (
      <p className="max-w-sm text-[12.5px] leading-relaxed text-[#4B5563] dark:text-[#9BA3B0]">{body}</p>
    ) : null}
    {action}
  </Panel>
);

export const Badge: React.FC<{ children: React.ReactNode; tone?: Tone }> = ({
  children,
  tone = "neutral",
}) => (
  <span
    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide ${TONE_CHIP[tone]}`}
  >
    {children}
  </span>
);

const TONE_FILL: Record<Tone, string> = {
  neutral: "bg-[#8E96A4]",
  teal: "bg-[#17C6B8]",
  success: "bg-[#22C55E]",
  warning: "bg-[#E6AD43]",
  error: "bg-[#EF4444]",
};

export const ProgressBar: React.FC<{ pct: number; tone?: Tone; label?: string }> = ({
  pct,
  tone = "teal",
  label,
}) => {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EEF0F3] dark:bg-[#1B222C]">
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${TONE_FILL[tone]}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      {label ? (
        <div className="mt-1 text-[11px] font-mono tabular-nums text-[#4B5563] dark:text-[#9BA3B0]">
          {label}
        </div>
      ) : null}
    </div>
  );
};
