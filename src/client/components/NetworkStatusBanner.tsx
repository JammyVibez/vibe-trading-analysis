import React, { useEffect, useState } from "react";
import { Download, WifiOff, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  return isOnline;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return { isInstallable: Boolean(deferredPrompt), isInstalled, isIOS, install };
}

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [slowNotice, setSlowNotice] = useState(false);

  useEffect(() => {
    const conn = (navigator as unknown as {
      connection?: {
        effectiveType?: string;
        saveData?: boolean;
        addEventListener?: (t: string, cb: () => void) => void;
        removeEventListener?: (t: string, cb: () => void) => void;
      };
    }).connection;
    if (!conn) return;
    const check = () => {
      const slow =
        Boolean(conn.saveData) ||
        conn.effectiveType === "slow-2g" ||
        conn.effectiveType === "2g";
      setSlowNotice(slow);
    };
    check();
    conn.addEventListener?.("change", check);
    return () => conn.removeEventListener?.("change", check);
  }, []);

  if (isOnline && !slowNotice) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-20 lg:bottom-4 left-3 right-3 sm:left-auto sm:right-4 z-50 flex items-center gap-2 rounded-lg border px-3 py-2 text-[11px] font-semibold shadow-lg backdrop-blur ${
        !isOnline
          ? "border-amber-500/50 bg-amber-500 text-neutral-950"
          : "border-dpx-teal/40 bg-white/95 dark:bg-[#11151B]/95 text-neutral-800 dark:text-neutral-100"
      }`}
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {!isOnline
          ? "Offline — Showing cached app shell. Data syncs when connection returns."
          : "Weak connection detected — Lite cached loading active."}
      </span>
    </div>
  );
};

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-dpx-teal text-black font-semibold cursor-pointer transition hover:opacity-90 ${
          compact ? "min-h-[34px] px-2.5 text-[11px]" : "min-h-[38px] px-3.5 text-xs w-full"
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-dpx-border text-neutral-800 dark:text-neutral-100 font-semibold cursor-pointer transition hover:border-dpx-teal ${
            compact ? "min-h-[34px] px-2.5 text-[11px]" : "min-h-[38px] px-3.5 text-xs w-full"
          }`}
        >
          <Download className="w-3.5 h-3.5 shrink-0 text-dpx-teal" />
          <span>Install on iPhone</span>
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4">
            <div className="w-full max-w-sm rounded-xl border border-dpx-border bg-white dark:bg-[#111419] p-5 space-y-3 shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-display font-bold text-neutral-950 dark:text-white">
                  Install DPX for Faster Weak-Network Launch
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-neutral-500 cursor-pointer"
                  aria-label="Close install guide"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari.
                <br />
                2. Tap <strong>Add to Home Screen</strong>.
                <br />
                DPX saves its app shell on your phone so it opens instantly even with weak signal.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[38px] rounded-lg bg-dpx-teal text-black text-xs font-bold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
