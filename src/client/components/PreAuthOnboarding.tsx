import React, { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Moon, ShieldAlert, Sun } from "lucide-react";
import { UserProfile } from "../types";
import { DpxLogo } from "./DpxLogo";
import {
  GrowTogetherArtwork,
  LearnRightWayArtwork,
  SmartAnalysisArtwork,
  SplashGlobeArtwork,
} from "./DpxArtwork";

export interface PreAuthOnboardingData {
  experienceLevel: UserProfile["experienceLevel"];
  learningInterests: string[];
  learningGoals: string[];
  riskDisclosureAccepted: boolean;
}

interface PreAuthOnboardingProps {
  dark: boolean;
  onToggleTheme: () => void;
  onBackToLanding: () => void;
  onSignIn: () => void;
  onCompletePreAuth: (data: PreAuthOnboardingData) => void;
}

const INTEREST_OPTIONS = [
  "Crypto",
  "Forex",
  "Gold",
  "US Stocks",
  "ICT / SMC",
  "Risk Management",
];

const GOAL_OPTIONS = [
  "Master fundamentals",
  "Understand smart money",
  "Build discipline",
  "Pass evaluations",
  "Long-term consistency",
];

const CAROUSEL_SLIDES = [
  {
    title: "Learn the Right Way",
    body: "Get structured courses, clear market structure lessons, and practical knowledge about trading and finance.",
    Artwork: LearnRightWayArtwork,
  },
  {
    title: "Smart Analysis, Made Simple",
    body: "Access AI-assisted educational explanations, verified market context, and transparent signals with invalidation rules.",
    Artwork: SmartAnalysisArtwork,
  },
  {
    title: "Grow Together",
    body: "Join dedicated DPX community spaces, participate in weekly learning challenges, and track your steady progress.",
    Artwork: GrowTogetherArtwork,
  },
];

export const PreAuthOnboarding: React.FC<PreAuthOnboardingProps> = ({
  dark,
  onToggleTheme,
  onBackToLanding,
  onSignIn,
  onCompletePreAuth,
}) => {
  // Screens 1..7: 1=Welcome/Splash, 2=3-Slide Carousel, 3=Experience, 4=Interests, 5=Goals, 6=Risk Disclosure
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [slideIdx, setSlideIdx] = useState<0 | 1 | 2>(0);
  const [experienceLevel, setExperienceLevel] =
    useState<UserProfile["experienceLevel"]>("Beginner");
  const [learningInterests, setLearningInterests] = useState<string[]>(["Crypto", "ICT / SMC"]);
  const [learningGoals, setLearningGoals] = useState<string[]>([
    "Master fundamentals",
    "Build discipline",
  ]);
  const [riskAccepted, setRiskAccepted] = useState(false);

  const toggleItem = (list: string[], value: string, setter: (next: string[]) => void) => {
    if (list.includes(value)) {
      if (list.length > 1) setter(list.filter((v) => v !== value));
    } else {
      setter([...list, value]);
    }
  };

  const handleFinishPreAuth = () => {
    if (!riskAccepted) return;
    const payload: PreAuthOnboardingData = {
      experienceLevel,
      learningInterests,
      learningGoals,
      riskDisclosureAccepted: true,
    };
    try {
      sessionStorage.setItem("dpx_pre_onboarding", JSON.stringify(payload));
    } catch {
      // ignore storage block
    }
    onCompletePreAuth(payload);
  };

  const activeSlide = CAROUSEL_SLIDES[slideIdx];
  const SlideArtwork = activeSlide.Artwork;

  return (
    <div className="min-h-[100dvh] bg-[#F8F9FB] text-[#0D1016] dark:bg-[#08090B] dark:text-[#F5F5F5] flex flex-col justify-between overflow-x-clip">
      {/* Top Bar */}
      <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 pt-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (step === 1) onBackToLanding();
            else if (step === 2 && slideIdx > 0) setSlideIdx((s) => (s === 2 ? 1 : 0));
            else setStep((s) => (s > 1 ? ((s - 1) as typeof step) : 1));
          }}
          className="min-h-[44px] inline-flex items-center gap-1.5 text-xs font-medium text-[#5C6472] dark:text-[#9299A3] hover:text-[#0D1016] dark:hover:text-[#F5F5F5] transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{step === 1 ? "Overview" : "Back"}</span>
        </button>

        <div className="flex items-center gap-2">
          {step === 2 && (
            <button
              type="button"
              onClick={() => setStep(3)}
              className="min-h-[40px] px-3 text-xs font-medium text-[#5C6472] dark:text-[#9299A3] hover:text-[#C69122] dark:hover:text-[#D6A63D] cursor-pointer"
            >
              Skip
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#15181D] text-[#5C6472] dark:text-[#9299A3] cursor-pointer"
            aria-label="Toggle theme"
          >
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="w-full max-w-lg mx-auto px-4 sm:px-6 py-6 my-auto">
        {step === 1 && (
          <div className="rounded-3xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] overflow-hidden text-center pt-10">
            <div className="px-6 space-y-6">
              <DpxLogo size="xl" stacked showSubtitle subtitle="Trading · Learning · Growth" />

              <div className="space-y-2 pt-2">
                <h1 className="text-2xl font-display font-bold text-[#C69122] dark:text-[#D6A63D]">
                  Learn. Analyse. Grow.
                </h1>
                <p className="text-sm text-[#5C6472] dark:text-[#9299A3] max-w-sm mx-auto leading-relaxed">
                  Your complete financial education, trading intelligence, and community platform.
                </p>
              </div>
            </div>

            <SplashGlobeArtwork className="mt-2" />

            <div className="px-6 pb-8 pt-2 space-y-3 bg-[#FFFFFF] dark:bg-[#111317]">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-sm font-semibold transition cursor-pointer"
              >
                Get Started
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onSignIn}
                className="w-full min-h-[44px] text-xs font-medium text-[#5C6472] dark:text-[#9299A3] hover:text-[#0D1016] dark:hover:text-[#F5F5F5] cursor-pointer"
              >
                Already have an account? <span className="text-[#C69122] dark:text-[#D6A63D] font-semibold">Sign In</span>
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="rounded-3xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] p-6 sm:p-8 text-center space-y-6">
            <SlideArtwork />

            <div className="space-y-2.5">
              <h1 className="text-2xl font-display font-bold text-balance text-[#0D1016] dark:text-[#F5F5F5]">
                {activeSlide.title}
              </h1>
              <p className="text-sm text-[#5C6472] dark:text-[#9299A3] leading-relaxed max-w-sm mx-auto">
                {activeSlide.body}
              </p>
            </div>

            <div className="flex items-center justify-center gap-2">
              {[0, 1, 2].map((idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSlideIdx(idx as 0 | 1 | 2)}
                  aria-label={`Slide ${idx + 1}`}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    slideIdx === idx
                      ? "w-6 bg-[#D6A63D]"
                      : "w-2 bg-[#E3E7EE] dark:bg-[#292D34]"
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                if (slideIdx < 2) setSlideIdx((s) => (s === 0 ? 1 : 2));
                else setStep(3);
              }}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-sm font-semibold transition cursor-pointer"
            >
              {slideIdx < 2 ? "Next" : "Join DPX"}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {step >= 3 && (
          <div className="rounded-3xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#FFFFFF] dark:bg-[#111317] p-6 sm:p-8 space-y-6">
            {/* Step Progress */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[#5C6472] dark:text-[#9299A3]">
                <span>Personalizing your DPX journey</span>
                <span className="font-mono tabular-nums">Step {step - 2} of 4</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[3, 4, 5, 6].map((n) => (
                  <div
                    key={n}
                    className={`h-1.5 rounded-full transition ${
                      step >= n ? "bg-[#D6A63D]" : "bg-[#E3E7EE] dark:bg-[#292D34]"
                    }`}
                  />
                ))}
              </div>
            </div>

            {step === 3 && (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <h1 className="text-2xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                    What is your trading experience?
                  </h1>
                  <p className="text-sm text-[#5C6472] dark:text-[#9299A3]">
                    DPX tailors Academy recommendations and DPX AI explanations to your level.
                  </p>
                </div>

                <div className="space-y-2.5">
                  {[
                    {
                      id: "Beginner" as const,
                      title: "Beginner",
                      desc: "New to trading or building foundational chart reading and risk rules.",
                    },
                    {
                      id: "Intermediate" as const,
                      title: "Intermediate",
                      desc: "Familiar with candlesticks and key levels; refining structure and discipline.",
                    },
                    {
                      id: "Systematic" as const,
                      title: "Systematic / Advanced",
                      desc: "Focused on ICT/SMC confluence, multi-timeframe alignment, and consistency.",
                    },
                  ].map((opt) => {
                    const selected = experienceLevel === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setExperienceLevel(opt.id)}
                        className={`w-full text-left p-4 rounded-2xl border transition cursor-pointer flex items-start justify-between gap-3 ${
                          selected
                            ? "border-[#D6A63D] bg-[#D6A63D]/10"
                            : "border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] hover:border-[#D6A63D]/50"
                        }`}
                      >
                        <div>
                          <div className="text-sm font-semibold text-[#0D1016] dark:text-[#F5F5F5]">
                            {opt.title}
                          </div>
                          <div className="text-xs text-[#5C6472] dark:text-[#9299A3] mt-1">
                            {opt.desc}
                          </div>
                        </div>
                        <div
                          className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                            selected
                              ? "border-[#D6A63D] bg-[#D6A63D] text-[#08090B]"
                              : "border-[#5C6472]/40"
                          }`}
                        >
                          {selected && <Check className="w-3 h-3" />}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-sm font-semibold transition cursor-pointer"
                >
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <h1 className="text-2xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                    Choose your learning interests
                  </h1>
                  <p className="text-sm text-[#5C6472] dark:text-[#9299A3]">
                    Select one or more markets and topics you want to focus on.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {INTEREST_OPTIONS.map((item) => {
                    const active = learningInterests.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleItem(learningInterests, item, setLearningInterests)}
                        className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left text-xs sm:text-sm font-medium flex items-center justify-between gap-2 transition cursor-pointer ${
                          active
                            ? "border-[#D6A63D] bg-[#D6A63D]/12 text-[#0D1016] dark:text-[#F5F5F5]"
                            : "border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] text-[#5C6472] dark:text-[#9299A3]"
                        }`}
                      >
                        <span className="truncate">{item}</span>
                        {active && <Check className="w-4 h-4 text-[#C69122] dark:text-[#D6A63D] shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setStep(5)}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-sm font-semibold transition cursor-pointer"
                >
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {step === 5 && (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <h1 className="text-2xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                    What are your main learning goals?
                  </h1>
                  <p className="text-sm text-[#5C6472] dark:text-[#9299A3]">
                    We use this to highlight relevant courses, weekly challenges, and rooms.
                  </p>
                </div>

                <div className="space-y-2.5">
                  {GOAL_OPTIONS.map((goal) => {
                    const active = learningGoals.includes(goal);
                    return (
                      <button
                        key={goal}
                        type="button"
                        onClick={() => toggleItem(learningGoals, goal, setLearningGoals)}
                        className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl border text-left text-sm font-medium flex items-center justify-between gap-3 transition cursor-pointer ${
                          active
                            ? "border-[#17C6B8] bg-[#17C6B8]/10 text-[#0D1016] dark:text-[#F5F5F5]"
                            : "border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] text-[#5C6472] dark:text-[#9299A3]"
                        }`}
                      >
                        <span>{goal}</span>
                        {active && <Check className="w-4 h-4 text-[#0E9F93] dark:text-[#17C6B8] shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setStep(6)}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] text-[#08090B] text-sm font-semibold transition cursor-pointer"
                >
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {step === 6 && (
              <div className="space-y-5">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#D6A63D]/14 text-[#C69122] dark:text-[#D6A63D] flex items-center justify-center shrink-0">
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <div>
                    <h1 className="text-xl font-display font-bold text-[#0D1016] dark:text-[#F5F5F5]">
                      Educational &amp; Risk Disclosure
                    </h1>
                    <p className="text-xs text-[#5C6472] dark:text-[#9299A3] mt-0.5">
                      Required before creating your DPX account
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#E3E7EE] dark:border-[#292D34] bg-[#F8F9FB] dark:bg-[#15181D] p-4 space-y-2.5 text-xs leading-relaxed text-[#5C6472] dark:text-[#9299A3]">
                  <p>
                    <strong className="text-[#0D1016] dark:text-[#F5F5F5]">1. Educational Purpose Only:</strong>{" "}
                    All DPX Academy courses, community posts, signals, market breakdowns, and DPX AI responses are for educational and analytical study only. They do not constitute personalized financial or investment advice.
                  </p>
                  <p>
                    <strong className="text-[#0D1016] dark:text-[#F5F5F5]">2. Risk of Loss:</strong>{" "}
                    Trading financial markets carries substantial risk and is not suitable for every individual. Past market behavior or backtest results never guarantee future outcomes.
                  </p>
                  <p>
                    <strong className="text-[#0D1016] dark:text-[#F5F5F5]">3. Personal Responsibility:</strong>{" "}
                    You retain full responsibility for any trading or risk decisions you make outside this educational platform.
                  </p>
                </div>

                <label className="flex items-start gap-3 p-3.5 rounded-xl border border-[#E3E7EE] dark:border-[#292D34] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={riskAccepted}
                    onChange={(e) => setRiskAccepted(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#D6A63D] shrink-0"
                  />
                  <span className="text-xs text-[#0D1016] dark:text-[#F5F5F5] leading-relaxed">
                    I understand and accept the DPX Educational Purpose &amp; Financial Risk Disclosure.
                  </span>
                </label>

                <button
                  type="button"
                  disabled={!riskAccepted}
                  onClick={handleFinishPreAuth}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#D6A63D] hover:bg-[#E2B54E] disabled:opacity-45 text-[#08090B] text-sm font-semibold transition cursor-pointer"
                >
                  Create Account
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="pb-6 px-4 text-center text-xs text-[#5C6472] dark:text-[#9299A3]">
        DPX Financial Education &amp; Trading Intelligence
      </div>
    </div>
  );
};
