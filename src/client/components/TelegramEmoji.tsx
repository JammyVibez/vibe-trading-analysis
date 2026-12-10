import React, { useEffect, useRef, useState } from "react";
import { Pause, Play, X } from "lucide-react";

export const TELEGRAM_QUICK_REACTIONS: string[] = [
  "👍",
  "❤️",
  "🔥",
  "🚀",
  "🎯",
  "👏",
  "😂",
  "💯",
];

const PICKER_CATEGORIES: Array<{ label: string; emojis: string[] }> = [
  {
    label: "Animated Popular",
    emojis: ["👍", "❤️", "🔥", "🚀", "🎯", "💯", "👏", "🙌", "🤝", "⚡", "💎", "🏆"],
  },
  {
    label: "Expressions",
    emojis: ["😀", "😂", "🥹", "😎", "🤩", "🤔", "😮", "😢", "😤", "🙏", "🫡", "🤯"],
  },
  {
    label: "Trading & Signals",
    emojis: ["📈", "📉", "💰", "💵", "🪙", "🏦", "📊", "🕯️", "🟢", "🔴", "⏰", "🔔"],
  },
  {
    label: "Wins & Status",
    emojis: ["✨", "🎉", "🥂", "👑", "🛡️", "🧠", "✅", "❌", "⚠️", "👀", "💬", "📌"],
  },
];

const EMOJI_SEGMENT_RE = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu;

export function extractStandaloneEmojis(text: string): string[] | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const compact = trimmed.replace(/\s+/g, "");
  const matches = compact.match(EMOJI_SEGMENT_RE);
  if (!matches || matches.length === 0 || matches.length > 3) return null;
  if (matches.join("") !== compact) return null;
  return matches;
}

function emojiToNotoHexCandidates(emoji: string): string[] {
  const codepoints = Array.from(emoji).map((ch) => (ch.codePointAt(0) ?? 0).toString(16).toLowerCase());
  const fullHex = codepoints.join("_");
  const strippedHex = codepoints.filter((cp) => cp !== "fe0f").join("_");
  const candidates = [fullHex];
  if (strippedHex && strippedHex !== fullHex) {
    candidates.push(strippedHex);
  }
  return candidates.filter(Boolean);
}

export const TelegramEmoji: React.FC<{
  emoji: string;
  size?: number;
  animated?: boolean;
  className?: string;
}> = ({ emoji, size = 20, animated = true, className = "" }) => {
  const candidates = emojiToNotoHexCandidates(emoji);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [fallbackText, setFallbackText] = useState(!animated || candidates.length === 0);

  useEffect(() => {
    setCandidateIdx(0);
    setFallbackText(!animated || candidates.length === 0);
  }, [emoji, animated]);

  if (fallbackText || candidateIdx >= candidates.length) {
    return (
      <span
        role="img"
        aria-label={emoji}
        style={{ fontSize: `${size}px`, lineHeight: 1 }}
        className={`inline-flex items-center justify-center select-none ${
          animated && size >= 32 ? "animate-pulse" : ""
        } ${className}`}
      >
        {emoji}
      </span>
    );
  }

  const hex = candidates[candidateIdx];
  const src = `https://fonts.gstatic.com/s/e/notoemoji/latest/${hex}/512.webp`;

  return (
    <img
      src={src}
      alt={emoji}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (candidateIdx + 1 < candidates.length) {
          setCandidateIdx(candidateIdx + 1);
        } else {
          setFallbackText(true);
        }
      }}
      style={{ width: `${size}px`, height: `${size}px` }}
      className={`inline-block object-contain select-none align-middle ${className}`}
    />
  );
};

export const TelegramEmojiPicker: React.FC<{
  onSelect: (emoji: string) => void;
  onClose?: () => void;
}> = ({ onSelect, onClose }) => {
  return (
    <div className="w-72 sm:w-80 rounded-2xl bg-white dark:bg-[#17212B] border border-black/10 dark:border-white/15 shadow-2xl p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#5C6472] dark:text-[#8B93A1]">
          Animated Telegram Emoji
        </span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close emoji picker"
            className="p-1 rounded-lg text-[#5C6472] hover:text-[#0D1016] dark:hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <div className="space-y-2.5 max-h-60 overflow-y-auto pr-0.5">
        {PICKER_CATEGORIES.map((cat) => (
          <div key={cat.label}>
            <div className="text-[10px] font-semibold text-[#7B8B9A] mb-1">{cat.label}</div>
            <div className="grid grid-cols-6 gap-1">
              {cat.emojis.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => onSelect(em)}
                  className="h-9 rounded-xl hover:bg-[#2AABEE]/15 flex items-center justify-center transition hover:scale-110 cursor-pointer"
                >
                  <TelegramEmoji emoji={em} size={22} />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const SpoilerSpan: React.FC<{ content: string }> = ({ content }) => {
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      role="button"
      tabIndex={0}
      onClick={() => setRevealed((r) => !r)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setRevealed((r) => !r);
        }
      }}
      title={revealed ? "Click to hide spoiler" : "Click to reveal spoiler"}
      className={`px-1 rounded transition cursor-pointer ${
        revealed
          ? "bg-black/5 dark:bg-white/10"
          : "bg-slate-400/70 dark:bg-white/25 text-transparent blur-[4px] select-none hover:blur-[3px]"
      }`}
    >
      {content}
    </span>
  );
};

export const TelegramMessageText: React.FC<{
  text: string;
  className?: string;
}> = ({ text, className = "" }) => {
  const tokens = text.split(/(\|\|[^|]+\|\||https?:\/\/[^\s]+)/g);
  return (
    <p className={`whitespace-pre-wrap break-words ${className}`}>
      {tokens.map((part, idx) => {
        if (part.startsWith("||") && part.endsWith("||") && part.length > 4) {
          return <SpoilerSpan key={idx} content={part.slice(2, -2)} />;
        }
        if (/^https?:\/\//i.test(part)) {
          return (
            <a
              key={idx}
              href={part}
              target="_blank"
              rel="noreferrer"
              className="underline text-[#2AABEE] hover:opacity-80 break-all"
            >
              {part}
            </a>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </p>
  );
};

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export const TelegramVoicePlayer: React.FC<{
  src: string;
  durationSec?: number;
  isOwn?: boolean;
}> = ({ src, durationSec, isOwn = false }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [totalSec, setTotalSec] = useState(durationSec || 0);

  useEffect(() => {
    setPlaying(false);
    setProgress(0);
    setTotalSec(durationSec || 0);
  }, [src, durationSec]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      void el
        .play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false));
    }
  };

  return (
    <div className="flex items-center gap-2.5 py-1 min-w-[185px] max-w-[260px]">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setTotalSec(Math.round(d));
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (el.duration > 0) {
            setProgress(Math.min(100, (el.currentTime / el.duration) * 100));
          }
        }}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
        }}
      />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? "Pause voice note" : "Play voice note"}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition ${
          isOwn
            ? "bg-[#389B38] dark:bg-[#64B5F6] text-white"
            : "bg-[#2AABEE] text-white"
        }`}
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>
      <div className="flex-1 min-w-0 space-y-1">
        <div className="h-1.5 rounded-full bg-black/15 dark:bg-white/15 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              isOwn ? "bg-[#389B38] dark:bg-[#64B5F6]" : "bg-[#2AABEE]"
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="text-[10px] opacity-75 tabular-nums font-mono">
          {formatDuration(totalSec)}
        </div>
      </div>
    </div>
  );
};
