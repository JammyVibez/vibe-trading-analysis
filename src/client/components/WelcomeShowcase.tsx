import React, { useCallback, useEffect, useRef, useState } from "react";
import slideAcademyImg from "../../assets/images/welcome_slide_academy_1798561689897-full.webp";
import slideAcademyImgSm from "../../assets/images/welcome_slide_academy_1798561689897-640.webp";
import slideCommunityImg from "../../assets/images/welcome_slide_community_1798561691520-full.webp";
import slideCommunityImgSm from "../../assets/images/welcome_slide_community_1798561691520-640.webp";
import slideConfidenceImg from "../../assets/images/welcome_slide_confidence_1798561689848-full.webp";
import slideConfidenceImgSm from "../../assets/images/welcome_slide_confidence_1798561689848-640.webp";

export const WELCOME_SEEN_STORAGE_KEY = "dpx_welcome_seen_v1";

interface WelcomeSlide {
  id: string;
  tagline: string;
  accentLine: string;
  whiteLine1: string;
  whiteLine2: string;
  subtitle: string;
  image: string;
  imageSmall: string;
  imageAlt: string;
  imagePosition: string;
}

const WELCOME_SLIDES: WelcomeSlide[] = [
  {
    id: "confidence",
    tagline: "TRADE  |  LEARN  |  GROW  |  BELONG",
    accentLine: "BE AUDACIOUS",
    whiteLine1: "TRADE WITH",
    whiteLine2: "CONFIDENCE",
    subtitle: "Making market structure clear, disciplined, and simple.",
    image: slideConfidenceImg,
    imageSmall: slideConfidenceImgSm,
    imageAlt: "Confident trader portrait framed with glowing cyan and gold geometry",
    imagePosition: "object-[50%_22%]",
  },
  {
    id: "academy",
    tagline: "LEARN  |  ANALYSE  |  PRACTICE  |  MASTER",
    accentLine: "LEARN FASTER",
    whiteLine1: "MASTER THE",
    whiteLine2: "MARKETS",
    subtitle: "Structured Academy courses, ICT & SMC walkthroughs, and desk reviews.",
    image: slideAcademyImg,
    imageSmall: slideAcademyImgSm,
    imageAlt: "Focused market analyst portrait with glowing cyan curve and gold chart lines",
    imagePosition: "object-[50%_30%]",
  },
  {
    id: "community",
    tagline: "SIGNALS  |  ROOMS  |  MENTORS  |  RESULTS",
    accentLine: "BUILT TOGETHER",
    whiteLine1: "SIGNALS &",
    whiteLine2: "COMMUNITY",
    subtitle: "Transparent setups, live rooms, and a desk built around repeatable process.",
    image: slideCommunityImg,
    imageSmall: slideCommunityImgSm,
    imageAlt: "Two confident DPX traders framed against electric cyan crescent and gold geometry",
    imagePosition: "object-[50%_24%]",
  },
];

interface WelcomeShowcaseProps {
  onSkip: () => void;
  onSignIn: () => void;
  onCreateAccount: () => void;
}

/**
 * Full-bleed 3-screen welcome onboarding showcase with Skip, Next, Back, swipe,
 * keyboard arrows, tappable segment indicators, and Sign In / Create Account actions.
 */
export const WelcomeShowcase: React.FC<WelcomeShowcaseProps> = ({
  onSkip,
  onSignIn,
  onCreateAccount,
}) => {
  const [index, setIndex] = useState<number>(0);
  const pointerStartXRef = useRef<number | null>(null);
  const isLast = index === WELCOME_SLIDES.length - 1;
  const active = WELCOME_SLIDES[index];

  const markSeen = useCallback(() => {
    try {
      window.localStorage.setItem(WELCOME_SEEN_STORAGE_KEY, "1");
    } catch {
      // ignore storage restrictions
    }
  }, []);

  const handleSkip = useCallback(() => {
    markSeen();
    onSkip();
  }, [markSeen, onSkip]);

  const handleSignIn = useCallback(() => {
    markSeen();
    onSignIn();
  }, [markSeen, onSignIn]);

  const handleCreateAccount = useCallback(() => {
    markSeen();
    onCreateAccount();
  }, [markSeen, onCreateAccount]);

  const goNext = useCallback(() => {
    setIndex((curr) => Math.min(WELCOME_SLIDES.length - 1, curr + 1));
  }, []);

  const goPrev = useCallback(() => {
    setIndex((curr) => Math.max(0, curr - 1));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") goNext();
      else if (e.key === "ArrowLeft") goPrev();
      else if (e.key === "Escape") handleSkip();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goNext, goPrev, handleSkip]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartXRef.current = e.clientX;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartXRef.current === null) return;
    const dx = e.clientX - pointerStartXRef.current;
    pointerStartXRef.current = null;
    if (Math.abs(dx) < 42) return;
    if (dx < 0) goNext();
    else goPrev();
  };

  return (
    <div
      className="fixed inset-0 z-[150] bg-[#000000] text-white overflow-hidden select-none flex items-center justify-center"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      role="region"
      aria-label="DPX Welcome Onboarding"
    >
      {/* Full-bleed portrait canvas on mobile; balanced wide editorial frame on desktop */}
      <div className="relative w-full h-full max-w-[520px] lg:max-w-[100%] flex flex-col justify-between">
        {/* Background artwork layer with smooth pure-black edge masking */}
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center bg-[#000000]">
          {WELCOME_SLIDES.map((slide, i) => {
            const visible = i === index;
            return (
              <div
                key={slide.id}
                className={`absolute inset-0 flex items-center justify-center transition-opacity duration-500 ${
                  visible ? "opacity-100" : "opacity-0"
                }`}
              >
                <div className="relative w-full h-full lg:w-[540px] lg:h-[94%] lg:max-w-[92vw]">
                  <img
                    src={slide.image}
                    srcSet={`${slide.imageSmall} 640w, ${slide.image} 1280w`}
                    sizes="(max-width: 1024px) 100vw, 58vw"
                    alt={slide.imageAlt}
                    className={`w-full h-full object-cover ${slide.imagePosition}`}
                    draggable={false}
                    decoding="async"
                    fetchPriority={i === 0 ? "high" : "low"}
                  />
                  {/* Desktop side & top edge feathering so artwork melts seamlessly into #000000 */}
                  <div
                    className="hidden lg:block absolute inset-0"
                    style={{
                      background:
                        "linear-gradient(90deg, #000000 0%, rgba(0,0,0,0.65) 7%, rgba(0,0,0,0) 20%, rgba(0,0,0,0) 80%, rgba(0,0,0,0.65) 93%, #000000 100%)",
                    }}
                  />
                  <div
                    className="hidden lg:block absolute inset-0"
                    style={{
                      background:
                        "linear-gradient(180deg, #000000 0%, rgba(0,0,0,0.5) 10%, rgba(0,0,0,0) 24%, rgba(0,0,0,0) 100%)",
                    }}
                  />
                </div>
              </div>
            );
          })}

          {/* Seamless top and bottom fades into pure #000000 */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, #000000 0%, rgba(0,0,0,0.65) 14%, rgba(0,0,0,0) 30%, rgba(0,0,0,0) 50%, rgba(0,0,0,0.82) 72%, #000000 88%, #000000 100%)",
            }}
          />
        </div>

        {/* Top Bar: Micro tagline + Skip button */}
        <header className="relative z-10 w-full max-w-[520px] mx-auto px-5 pt-[max(1.25rem,env(safe-area-inset-top))] flex items-center justify-between gap-3">
          <div className="w-12" aria-hidden="true" />
          <p className="text-[10px] sm:text-[11px] font-semibold tracking-[0.22em] text-white/85 uppercase text-center whitespace-nowrap">
            {active.tagline}
          </p>
          <button
            type="button"
            onClick={handleSkip}
            className="min-h-[40px] min-w-[48px] text-right text-xs font-semibold text-white/80 hover:text-[#19E2D0] transition cursor-pointer"
          >
            Skip
          </button>
        </header>

        {/* Bottom Copy, Progress & Action Buttons */}
        <footer className="relative z-10 w-full max-w-[520px] mx-auto px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-8 flex flex-col items-center text-center">
          {/* Headline Lockup matching reference typography */}
          <div key={active.id} className="space-y-0.5 mb-3">
            <h1 className="font-display font-black uppercase tracking-[-0.005em] leading-[0.98] text-[clamp(2.2rem,8.8vw,3.25rem)] text-[#19E2D0]">
              {active.accentLine}
            </h1>
            <div className="font-display font-black uppercase tracking-[-0.005em] leading-[0.98] text-[clamp(2.2rem,8.8vw,3.25rem)] text-white">
              {active.whiteLine1}
            </div>
            <div className="font-display font-black uppercase tracking-[-0.005em] leading-[0.98] text-[clamp(2.2rem,8.8vw,3.25rem)] text-white">
              {active.whiteLine2}
            </div>
          </div>

          <p className="text-[13px] sm:text-sm font-medium text-white/85 max-w-[38ch] leading-snug mb-5">
            {active.subtitle}
          </p>

          {/* 3-Step Tappable Progress Segments */}
          <div
            className="flex items-center justify-center gap-2 mb-6"
            role="tablist"
            aria-label="Welcome slides"
          >
            {WELCOME_SLIDES.map((slide, i) => {
              const current = i === index;
              return (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={current}
                  aria-label={`Slide ${i + 1} of ${WELCOME_SLIDES.length}`}
                  onClick={() => setIndex(i)}
                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    current ? "w-8 bg-[#19E2D0]" : "w-2.5 bg-white/30 hover:bg-white/55"
                  }`}
                />
              );
            })}
          </div>

          {/* Primary Action Buttons (Reference Dual-Button Layout) */}
          {isLast ? (
            <div className="w-full grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleSignIn}
                className="min-h-[54px] rounded-[16px] bg-[#19E2D0] text-[#050809] font-display font-bold text-[15px] hover:brightness-105 active:scale-[0.99] transition cursor-pointer"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={handleCreateAccount}
                className="min-h-[54px] rounded-[16px] bg-[#FFFFFF] text-[#050809] font-display font-bold text-[15px] hover:bg-white/90 active:scale-[0.99] transition cursor-pointer"
              >
                Create account
              </button>
            </div>
          ) : (
            <div className="w-full grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={goNext}
                className="min-h-[54px] rounded-[16px] bg-[#19E2D0] text-[#050809] font-display font-bold text-[15px] hover:brightness-105 active:scale-[0.99] transition cursor-pointer"
              >
                Next
              </button>
              <button
                type="button"
                onClick={handleSignIn}
                className="min-h-[54px] rounded-[16px] bg-[#FFFFFF] text-[#050809] font-display font-bold text-[15px] hover:bg-white/90 active:scale-[0.99] transition cursor-pointer"
              >
                Sign in
              </button>
            </div>
          )}
        </footer>
      </div>
    </div>
  );
};
