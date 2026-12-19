import React, { useId } from "react";

interface DpxLogoProps {
  size?: "sm" | "md" | "lg" | "xl";
  showSubtitle?: boolean;
  subtitle?: string;
  compact?: boolean;
  stacked?: boolean;
}

export const DpxLogo: React.FC<DpxLogoProps> = ({
  size = "md",
  showSubtitle = false,
  subtitle = "Trading · Learning · Growth",
  compact = false,
  stacked = false,
}) => {
  const uniqueId = useId().replace(/:/g, "");
  const gradId = `dpxBrandGrad-${uniqueId}`;

  const boxSize =
    size === "xl"
      ? "w-16 h-16"
      : size === "lg"
        ? "w-11 h-11"
        : size === "sm"
          ? "w-7 h-7"
          : "w-9 h-9";

  const textSize =
    size === "xl"
      ? "text-4xl tracking-tight"
      : size === "lg"
        ? "text-2xl tracking-tight"
        : size === "sm"
          ? "text-sm"
          : "text-base sm:text-lg";

  const svgIcon = (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full h-full"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="6" y1="38" x2="42" y2="8" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0B847A" />
          <stop offset="50%" stopColor="#17C6B8" />
          <stop offset="100%" stopColor="#5EEAD4" />
        </linearGradient>
      </defs>
      {/* Rising candlesticks / bars */}
      <rect x="8" y="27" width="5" height="11" rx="1.2" fill={`url(#${gradId})`} fillOpacity="0.82" />
      <rect x="16" y="22" width="5" height="16" rx="1.2" fill={`url(#${gradId})`} fillOpacity="0.92" />
      <rect x="24" y="16" width="5" height="22" rx="1.2" fill={`url(#${gradId})`} />
      {/* Bold sweeping arrow */}
      <path
        d="M7 28L18 19L24 23L39 9"
        stroke={`url(#${gradId})`}
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M30 9H39V18"
        stroke={`url(#${gradId})`}
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );

  if (stacked) {
    return (
      <div className="inline-flex flex-col items-center text-center select-none">
        <div className={`${boxSize} flex items-center justify-center mb-1.5`}>{svgIcon}</div>
        <div className={`${textSize} font-display font-bold text-[#0A7E74] dark:text-[#17C6B8]`}>
          DPX
        </div>
        {showSubtitle && (
          <div className="mt-1 text-xs sm:text-sm font-medium text-[#5A6270] dark:text-[#8D95A3]">
            {subtitle}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0 select-none min-w-0">
      <div
        className={`${boxSize} rounded-lg bg-[#0D1015] border border-[#1E242E] flex items-center justify-center p-1.5 shrink-0`}
      >
        {svgIcon}
      </div>

      {!compact && (
        <div className="leading-tight min-w-0">
          <div
            className={`${textSize} font-display font-extrabold text-[#0D1016] dark:text-[#F3F5F8] flex items-center gap-1.5 whitespace-nowrap`}
          >
            <span className="text-[#0A7E74] dark:text-[#17C6B8]">DPX</span>
            <span className="font-semibold text-[#4B5563] dark:text-[#9BA3B0] text-xs sm:text-sm hidden min-[420px]:inline">
              Academy &amp; Signals
            </span>
          </div>
          {showSubtitle && (
            <div className="text-[11px] font-medium text-[#4B5563] dark:text-[#9BA3B0] whitespace-nowrap truncate">
              {subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
