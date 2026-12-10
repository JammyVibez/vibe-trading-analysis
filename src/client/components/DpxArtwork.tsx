import React from "react";

export const SplashGlobeArtwork: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div className={`relative w-full h-36 sm:h-44 overflow-hidden select-none pointer-events-none ${className}`}>
    <svg
      viewBox="0 0 420 180"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full h-full"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="dpxGlobeGlow" cx="50%" cy="100%" r="72%">
          <stop offset="0%" stopColor="#D6A63D" stopOpacity="0.45" />
          <stop offset="55%" stopColor="#D6A63D" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#08090B" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="dpxGlobeArc" x1="40" y1="150" x2="380" y2="150" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#D6A63D" stopOpacity="0" />
          <stop offset="30%" stopColor="#E6B951" stopOpacity="0.85" />
          <stop offset="50%" stopColor="#FFF0BA" stopOpacity="1" />
          <stop offset="70%" stopColor="#E6B951" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#D6A63D" stopOpacity="0" />
        </linearGradient>
      </defs>
      <ellipse cx="210" cy="180" rx="220" ry="120" fill="url(#dpxGlobeGlow)" />
      {/* Subtle orbital grid meridians */}
      <path d="M55 178 C 120 105, 300 105, 365 178" stroke="url(#dpxGlobeArc)" strokeWidth="2.2" />
      <path d="M90 178 C 145 125, 275 125, 330 178" stroke="#D6A63D" strokeOpacity="0.32" strokeWidth="1" />
      <path d="M135 178 C 175 142, 245 142, 285 178" stroke="#D6A63D" strokeOpacity="0.22" strokeWidth="1" />
      <line x1="210" y1="115" x2="210" y2="178" stroke="#D6A63D" strokeOpacity="0.28" strokeWidth="1" />
      <line x1="160" y1="124" x2="140" y2="178" stroke="#D6A63D" strokeOpacity="0.22" strokeWidth="1" />
      <line x1="260" y1="124" x2="280" y2="178" stroke="#D6A63D" strokeOpacity="0.22" strokeWidth="1" />
    </svg>
  </div>
);

export const LearnRightWayArtwork: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div className={`relative w-52 h-48 mx-auto flex items-center justify-center select-none ${className}`}>
    <svg viewBox="0 0 220 200" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full" aria-hidden="true">
      <defs>
        <radialGradient id="learnAura" cx="50%" cy="48%" r="50%">
          <stop offset="0%" stopColor="#D6A63D" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#D6A63D" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="bookGold" x1="40" y1="90" x2="180" y2="160" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F5D37A" />
          <stop offset="50%" stopColor="#D6A63D" />
          <stop offset="100%" stopColor="#8E6414" />
        </linearGradient>
      </defs>
      <circle cx="110" cy="100" r="85" fill="url(#learnAura)" />
      {/* Bottom book */}
      <path d="M44 136 L110 156 L176 136 L110 116 Z" fill="#1C2026" stroke="#D6A63D" strokeOpacity="0.4" strokeWidth="1.2" />
      <path d="M44 136 V154 L110 174 V156 Z" fill="#111317" stroke="url(#bookGold)" strokeWidth="1.2" />
      <path d="M176 136 V154 L110 174 V156 Z" fill="#232830" stroke="#D6A63D" strokeOpacity="0.4" strokeWidth="1.2" />
      {/* Middle book */}
      <path d="M50 110 L110 128 L170 110 L110 92 Z" fill="#232830" stroke="url(#bookGold)" strokeWidth="1.3" />
      <path d="M50 110 V126 L110 144 V128 Z" fill="#15181D" stroke="url(#bookGold)" strokeWidth="1.2" />
      <path d="M170 110 V126 L110 144 V128 Z" fill="#292D34" stroke="#D6A63D" strokeOpacity="0.45" strokeWidth="1.2" />
      {/* Top graduation cap */}
      <path d="M54 68 L110 46 L166 68 L110 90 Z" fill="#15181D" stroke="url(#bookGold)" strokeWidth="1.8" />
      <path d="M78 78 V94 C78 102 142 102 142 94 V78" fill="#111317" stroke="url(#bookGold)" strokeWidth="1.5" />
      <circle cx="110" cy="67" r="3.5" fill="#F5D37A" />
      <path d="M110 67 L154 78 V102" stroke="url(#bookGold)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="154" cy="105" r="4" fill="#E6B951" />
    </svg>
  </div>
);

export const SmartAnalysisArtwork: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div className={`relative w-52 h-48 mx-auto flex items-center justify-center select-none ${className}`}>
    <svg viewBox="0 0 220 200" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full" aria-hidden="true">
      <defs>
        <radialGradient id="aiAura" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#17C6B8" stopOpacity="0.32" />
          <stop offset="60%" stopColor="#D6A63D" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#08090B" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="chipEdge" x1="65" y1="45" x2="155" y2="155" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#17C6B8" />
          <stop offset="100%" stopColor="#D6A63D" />
        </linearGradient>
      </defs>
      <circle cx="110" cy="100" r="88" fill="url(#aiAura)" />
      {/* Circuit traces */}
      {[56, 80, 100, 120, 144].map((y, idx) => (
        <React.Fragment key={y}>
          <path
            d={`M${idx % 2 === 0 ? 22 : 34} ${y} H64`}
            stroke={idx === 2 ? "#17C6B8" : "#D6A63D"}
            strokeOpacity={idx === 2 ? 0.9 : 0.45}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d={`M156 ${y} H${idx % 2 === 0 ? 198 : 186}`}
            stroke={idx === 2 ? "#17C6B8" : "#D6A63D"}
            strokeOpacity={idx === 2 ? 0.9 : 0.45}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </React.Fragment>
      ))}
      {[84, 110, 136].map((x) => (
        <React.Fragment key={x}>
          <path d={`M${x} 24 V52`} stroke="#17C6B8" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" />
          <path d={`M${x} 148 V176`} stroke="#D6A63D" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" />
        </React.Fragment>
      ))}
      {/* Chip body */}
      <rect x="64" y="52" width="92" height="96" rx="18" fill="#111317" stroke="url(#chipEdge)" strokeWidth="2.2" />
      <rect x="74" y="62" width="72" height="76" rx="12" fill="#15181D" stroke="#292D34" strokeWidth="1.2" />
      <text
        x="110"
        y="112"
        textAnchor="middle"
        fill="#17C6B8"
        fontSize="36"
        fontWeight="700"
        fontFamily="Plus Jakarta Sans, sans-serif"
      >
        AI
      </text>
    </svg>
  </div>
);

export const GrowTogetherArtwork: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div className={`relative w-52 h-48 mx-auto flex items-center justify-center select-none ${className}`}>
    <svg viewBox="0 0 220 200" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full" aria-hidden="true">
      <defs>
        <radialGradient id="trophyAura" cx="50%" cy="44%" r="50%">
          <stop offset="0%" stopColor="#D6A63D" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#D6A63D" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="trophyGold" x1="72" y1="36" x2="148" y2="140" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF0BA" />
          <stop offset="45%" stopColor="#D6A63D" />
          <stop offset="100%" stopColor="#8E6414" />
        </linearGradient>
      </defs>
      <circle cx="110" cy="92" r="82" fill="url(#trophyAura)" />
      {/* Pedestal */}
      <rect x="44" y="152" width="132" height="16" rx="4" fill="#15181D" stroke="#292D34" strokeWidth="1.2" />
      <rect x="64" y="136" width="92" height="16" rx="4" fill="#1C2026" stroke="#D6A63D" strokeOpacity="0.4" strokeWidth="1.2" />
      {/* Trophy Base & Stem */}
      <rect x="86" y="122" width="48" height="14" rx="3" fill="url(#trophyGold)" />
      <rect x="103" y="96" width="14" height="28" fill="url(#trophyGold)" />
      {/* Trophy Cup */}
      <path
        d="M74 42 H146 V68 C146 88 130 100 110 100 C90 100 74 88 74 68 V42 Z"
        fill="url(#trophyGold)"
      />
      {/* Handles */}
      <path d="M74 50 H58 C56 70 64 80 78 82" stroke="url(#trophyGold)" strokeWidth="4" strokeLinecap="round" />
      <path d="M146 50 H162 C164 70 156 80 142 82" stroke="url(#trophyGold)" strokeWidth="4" strokeLinecap="round" />
      <path d="M98 62 L106 54 L112 60 L122 50" stroke="#111317" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </div>
);

export const DpxAiEmblem: React.FC<{ size?: "md" | "lg"; className?: string }> = ({
  size = "lg",
  className = "",
}) => {
  const dim = size === "md" ? "w-14 h-14" : "w-24 h-24";
  return (
    <div className={`relative ${dim} mx-auto flex items-center justify-center select-none ${className}`}>
      <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full" aria-hidden="true">
        <defs>
          <radialGradient id="dpxAiHalo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#17C6B8" stopOpacity="0.35" />
            <stop offset="60%" stopColor="#D6A63D" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#08090B" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="60" cy="60" r="56" fill="url(#dpxAiHalo)" />
        <circle cx="60" cy="60" r="38" fill="#111317" stroke="#17C6B8" strokeOpacity="0.6" strokeWidth="2" />
        <circle cx="60" cy="60" r="30" fill="#15181D" stroke="#D6A63D" strokeOpacity="0.4" strokeWidth="1.2" />
        {/* Core neural nodes */}
        <path d="M44 64 L54 50 L64 60 L77 45" stroke="#17C6B8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="44" cy="64" r="3.5" fill="#D6A63D" />
        <circle cx="54" cy="50" r="3.5" fill="#17C6B8" />
        <circle cx="64" cy="60" r="3.5" fill="#D6A63D" />
        <circle cx="77" cy="45" r="4" fill="#17C6B8" />
        <path d="M42 74 H78" stroke="#D6A63D" strokeOpacity="0.7" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </div>
  );
};

export const PremiumCrownArtwork: React.FC<{ size?: "sm" | "md" | "lg"; className?: string }> = ({
  size = "lg",
  className = "",
}) => {
  const dim = size === "sm" ? "w-10 h-10" : size === "md" ? "w-16 h-16" : "w-28 h-24";
  return (
    <div className={`relative ${dim} flex items-center justify-center select-none ${className}`}>
      <svg viewBox="0 0 120 96" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full" aria-hidden="true">
        <defs>
          <radialGradient id="crownHalo" cx="50%" cy="55%" r="50%">
            <stop offset="0%" stopColor="#F5D37A" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#D6A63D" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="crownGold" x1="20" y1="22" x2="100" y2="82" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFF0BA" />
            <stop offset="50%" stopColor="#D6A63D" />
            <stop offset="100%" stopColor="#8A5F12" />
          </linearGradient>
        </defs>
        <circle cx="60" cy="50" r="46" fill="url(#crownHalo)" />
        <path
          d="M22 68 L18 32 L44 50 L60 20 L76 50 L102 32 L98 68 H22 Z"
          fill="url(#crownGold)"
          stroke="#FFF0BA"
          strokeOpacity="0.6"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <rect x="22" y="71" width="76" height="9" rx="3" fill="url(#crownGold)" />
        <circle cx="18" cy="29" r="4" fill="#F5D37A" />
        <circle cx="60" cy="17" r="4.5" fill="#FFF0BA" />
        <circle cx="102" cy="29" r="4" fill="#F5D37A" />
        <circle cx="60" cy="56" r="4" fill="#17C6B8" />
      </svg>
    </div>
  );
};
