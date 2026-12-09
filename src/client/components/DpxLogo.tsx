import React from "react";

interface DpxLogoProps {
  size?: "sm" | "md" | "lg";
  showSubtitle?: boolean;
  subtitle?: string;
  compact?: boolean;
}

export const DpxLogo: React.FC<DpxLogoProps> = ({
  size = "md",
  showSubtitle = false,
  subtitle = "Institutional Signal Studio",
  compact = false,
}) => {
  const boxSize =
    size === "lg" ? "w-11 h-11" : size === "sm" ? "w-7 h-7" : "w-8 h-8 sm:w-9 sm:h-9";
  const textSize =
    size === "lg" ? "text-lg" : size === "sm" ? "text-sm" : "text-sm sm:text-base";

  return (
    <div className="inline-flex items-center gap-2 sm:gap-2.5 shrink-0 select-none min-w-0">
      <div
        className={`${boxSize} rounded-lg bg-neutral-950 dark:bg-black border border-neutral-800 flex items-center justify-center shadow-xs relative overflow-hidden shrink-0`}
      >
        <svg
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full p-1.5"
          aria-hidden="true"
        >
          <path
            d="M7 9H15.5C20.7467 9 24.5 12.6 24.5 18C24.5 23.4 20.7467 27 15.5 27H7V9Z"
            stroke="currentColor"
            strokeWidth="2.2"
            className="text-white"
          />
          <path
            d="M12.5 22L17.5 16.5L21 19.5L28.5 11.5"
            stroke="#10B981"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M24.5 11.5H28.5V15.5"
            stroke="#10B981"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line
            x1="12.5"
            y1="13"
            x2="12.5"
            y2="23"
            stroke="#10B981"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeOpacity="0.65"
          />
        </svg>
      </div>

      {!compact && (
        <div className="leading-tight min-w-0">
          <div className={`${textSize} font-display font-bold tracking-tight text-neutral-950 dark:text-white flex items-center gap-1 sm:gap-1.5 whitespace-nowrap`}>
            <span>DPX</span>
            <span className="font-medium text-neutral-500 dark:text-neutral-400">
              <span className="hidden min-[400px]:inline">Trading </span>Signals
            </span>
          </div>
          {showSubtitle && (
            <div className="text-[11px] font-medium tracking-wide text-emerald-600 dark:text-emerald-400 whitespace-nowrap truncate">
              {subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
