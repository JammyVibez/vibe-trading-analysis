import React from "react";

interface DpxSplashLoaderProps {
  /** Triggers a brief fade-out before unmounting */
  exiting?: boolean;
}

/**
 * Minimal full-screen app splash loader modeled after clean executive mobile launchers:
 * centered DPX rounded-square emblem on deep charcoal slate, with subtle bottom "Vibe trading" lockup.
 */
export const DpxSplashLoader: React.FC<DpxSplashLoaderProps> = ({ exiting = false }) => {
  return (
    <div
      role="status"
      aria-label="Loading DPX Vibe trading"
      className={`fixed inset-0 z-[200] bg-[#1B1F23] text-white flex flex-col items-center justify-between py-12 px-6 select-none transition-opacity duration-300 ${
        exiting ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      {/* Top spacer to keep app icon dead-center */}
      <div className="h-6" aria-hidden="true" />

      {/* Center DPX Rounded-Square App Emblem */}
      <div className="flex flex-col items-center justify-center">
        <div className="w-[88px] h-[88px] sm:w-[96px] sm:h-[96px] rounded-[24px] bg-gradient-to-br from-[#19E2D0] via-[#12B8A9] to-[#0A8479] shadow-[0_14px_40px_rgba(25,226,208,0.18)] flex items-center justify-center p-4 animate-[dpxSplashPulse_1.8s_ease-in-out_infinite]">
          <svg
            viewBox="0 0 48 48"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-full h-full"
            aria-hidden="true"
          >
            {/* Clean bold white candlesticks & rising arrow matching centered monochrome app mark */}
            <rect x="8" y="27" width="5.5" height="12" rx="1.6" fill="#FFFFFF" fillOpacity="0.88" />
            <rect x="17" y="21" width="5.5" height="18" rx="1.6" fill="#FFFFFF" fillOpacity="0.94" />
            <rect x="26" y="15" width="5.5" height="24" rx="1.6" fill="#FFFFFF" />
            <path
              d="M7 28L18 18.5L24.5 22.5L40 8.5"
              stroke="#FFFFFF"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M31 8.5H40V17.5"
              stroke="#FFFFFF"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>

      {/* Bottom Muted Brand Lockup: "Vibe trading" */}
      <div className="pb-[env(safe-area-inset-bottom,0px)] inline-flex items-center gap-1.5 text-[#7A848E]">
        <span className="font-display font-bold text-[19px] tracking-[-0.02em] leading-none">
          Vibe trading
        </span>
        <span className="inline-flex items-center justify-center rounded-[5px] bg-[#7A848E] text-[#1B1F23] font-display font-extrabold text-[11px] px-1.5 py-[3px] leading-none tracking-tight">
          DPX
        </span>
      </div>
    </div>
  );
};
