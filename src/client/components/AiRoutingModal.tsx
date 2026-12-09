import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Cpu,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { fetchJsonWithWarmup, setStoredAiRouting } from "../apiClient";
import { AiProviderId, AiProviderPublicStatus, AiProviderStatusResponse } from "../types";

interface AiRoutingModalProps {
  open: boolean;
  status: AiProviderStatusResponse | null;
  onClose: () => void;
  onUpdated: (next: AiProviderStatusResponse) => void;
}

interface PingResult {
  ok: boolean;
  latencyMs: number;
  detail: string;
}

export const AiRoutingModal: React.FC<AiRoutingModalProps> = ({
  open,
  status,
  onClose,
  onUpdated,
}) => {
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<AiProviderId | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [pingResults, setPingResults] = useState<Partial<Record<AiProviderId, PingResult>>>({});
  const [draftModels, setDraftModels] = useState<Partial<Record<AiProviderId, string>>>({});

  useEffect(() => {
    if (!open) {
      setSavedNotice(null);
      setErrorMsg(null);
      setDraftModels({});
    }
  }, [open]);

  if (!open || !status) return null;

  const { providers, routing, configuredCount } = status;
  const activePrimary =
    providers.find((p) => p.enabled && p.configured && (p.cooldownRemainingSec ?? 0) === 0) ??
    providers.find((p) => p.enabled && p.configured) ??
    null;
  const topEnabled = providers.find((p) => p.enabled) ?? null;
  const topSkippedReason =
    topEnabled && !topEnabled.configured
      ? `${topEnabled.label} is #1 in priority, but ${topEnabled.envVar} is not configured in Vercel/Settings Secrets — requests fall through to ${
          activePrimary ? `${activePrimary.label} (${activePrimary.selectedModel})` : "no ready provider"
        }.`
      : topEnabled && topEnabled.configured && (topEnabled.cooldownRemainingSec ?? 0) > 0
        ? `${topEnabled.label} is temporarily on cooldown (${topEnabled.cooldownRemainingSec}s remaining · ${topEnabled.cooldownReason || "rate limit"}) — requests skip directly to ${
            activePrimary && activePrimary.id !== topEnabled.id
              ? `${activePrimary.label} (${activePrimary.selectedModel})`
              : "next available provider"
          }.`
        : null;

  const refreshStatus = async () => {
    setRefreshing(true);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/ai-providers");
      if (ok && data?.providers) {
        onUpdated(data as AiProviderStatusResponse);
      }
    } catch {
      // ignore transient refresh failure
    } finally {
      setRefreshing(false);
    }
  };

  const persistUpdate = async (patch: {
    priorityOrder?: AiProviderId[];
    enabledProviders?: Partial<Record<AiProviderId, boolean>>;
    modelOverrides?: Partial<Record<AiProviderId, string>>;
    autoFailover?: boolean;
  }): Promise<AiProviderStatusResponse | null> => {
    setSaving(true);
    setErrorMsg(null);
    setSavedNotice(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/ai-providers", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!ok) {
        throw new Error(data.detail || "Failed to update AI provider routing");
      }
      const next = data as AiProviderStatusResponse;
      if (next.routing) {
        setStoredAiRouting(next.routing);
      }
      if (patch.modelOverrides) {
        setDraftModels((prev) => {
          const copy = { ...prev };
          for (const key of Object.keys(patch.modelOverrides || {}) as AiProviderId[]) {
            delete copy[key];
          }
          return copy;
        });
      }
      onUpdated(next);
      setSavedNotice("Routing preference saved & synced");
      return next;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleUseFirst = (id: AiProviderId) => {
    const rest = routing.priorityOrder.filter((p) => p !== id);
    void persistUpdate({
      priorityOrder: [id, ...rest],
      enabledProviders: { [id]: true },
    });
  };

  const handleMove = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= routing.priorityOrder.length) return;
    const nextOrder = [...routing.priorityOrder];
    const [moved] = nextOrder.splice(idx, 1);
    nextOrder.splice(target, 0, moved);
    void persistUpdate({ priorityOrder: nextOrder });
  };

  const handleToggleEnabled = (provider: AiProviderPublicStatus) => {
    void persistUpdate({
      enabledProviders: { [provider.id]: !provider.enabled },
    });
  };

  const handleModelChange = async (providerId: AiProviderId, modelId: string) => {
    const trimmed = modelId.trim();
    setDraftModels((prev) => ({ ...prev, [providerId]: trimmed }));
    await persistUpdate({
      modelOverrides: { [providerId]: trimmed },
    });
  };

  const handlePing = async (provider: AiProviderPublicStatus) => {
    setTestingId(provider.id);
    setErrorMsg(null);
    const pendingModel = (draftModels[provider.id] ?? provider.selectedModel).trim();
    if (pendingModel && pendingModel !== provider.selectedModel) {
      await persistUpdate({ modelOverrides: { [provider.id]: pendingModel } });
    }
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/ai-providers/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId: provider.id, model: pendingModel }),
      });
      if (!ok) throw new Error(data.detail || "Connection check failed");
      setPingResults((prev) => ({
        ...prev,
        [provider.id]: {
          ok: Boolean(data.ok),
          latencyMs: Number(data.latencyMs) || 0,
          detail: String(data.detail || ""),
        },
      }));
      void refreshStatus();
    } catch (err) {
      setPingResults((prev) => ({
        ...prev,
        [provider.id]: {
          ok: false,
          latencyMs: 0,
          detail: err instanceof Error ? err.message : String(err),
        },
      }));
      void refreshStatus();
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-routing-title"
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A] shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="ai-routing-title"
              className="text-sm sm:text-base font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2"
            >
              <Cpu className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>AI Provider Priority &amp; Auto-Failover</span>
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Choose which AI runs first. When tokens/quota run out (429/402/503), the server continues with the next ready provider.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI provider routing"
            className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] inline-flex items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Auto-Failover Banner & Server Secret Note */}
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-black p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div className="text-xs">
                  <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                    Active Route:{" "}
                    <span className="font-mono text-emerald-600 dark:text-emerald-400">
                      {activePrimary
                        ? `${activePrimary.label} · ${activePrimary.selectedModel}`
                        : "None configured"}
                    </span>{" "}
                    ({configuredCount} provider{configuredCount === 1 ? "" : "s"} ready)
                  </div>
                  <div className="text-neutral-500 dark:text-neutral-400">
                    If #1 hits rate/token limits, credits run out, or returns 503, execution switches seamlessly to #2.
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={() => void refreshStatus()}
                  className="min-h-[32px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-[11px] font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${refreshing ? "animate-spin" : ""}`} />
                  <span>Refresh Quotas</span>
                </button>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-800 dark:text-neutral-200 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={routing.autoFailover}
                    disabled={saving}
                    onChange={(e) => void persistUpdate({ autoFailover: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600 cursor-pointer"
                  />
                  <span>Auto-Failover Enabled</span>
                </label>
              </div>
            </div>

            {topSkippedReason && (
              <div className="px-3 py-2 rounded-lg border border-amber-400/50 bg-amber-50 dark:bg-amber-950/30 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
                <span>{topSkippedReason}</span>
              </div>
            )}

            <div className="text-[11px] text-neutral-600 dark:text-neutral-400 pt-1 border-t border-neutral-200/80 dark:border-neutral-800">
              API keys are stored exclusively on the server in <strong>Settings &gt; Secrets</strong> (or Vercel Environment Variables). You can supply multiple keys per provider via comma-separated values or <code className="font-mono">*_KEYS</code> / <code className="font-mono">*_KEY_2</code> (e.g. <code className="font-mono">GEMINI_API_KEYS</code>, <code className="font-mono">GROQ_API_KEYS</code>) for automatic key rotation when limits hit.
            </div>
          </div>

          {savedNotice && (
            <div className="px-3.5 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}

          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-xl border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Ordered Provider Cards */}
          <div className="space-y-2.5">
            {providers.map((provider, idx) => {
              const ping = pingResults[provider.id];
              const modelVal = draftModels[provider.id] ?? provider.selectedModel;
              const hasUnsavedModelDraft =
                draftModels[provider.id] !== undefined &&
                modelVal.trim() !== "" &&
                modelVal.trim() !== provider.selectedModel;
              const isPreset = provider.presetModels.includes(modelVal);
              const isActivePrimary = activePrimary?.id === provider.id;

              return (
                <div
                  key={provider.id}
                  className={`rounded-xl border p-3.5 space-y-2.5 transition ${
                    isActivePrimary
                      ? "border-emerald-500/60 bg-emerald-50/40 dark:bg-emerald-950/15"
                      : "border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0A0A0A]"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-neutral-900 text-white dark:bg-neutral-800 dark:text-emerald-300 shrink-0">
                        #{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                            {provider.label}
                          </span>
                          {isActivePrimary && (
                            <span className="text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                              Active Primary
                            </span>
                          )}
                          <span
                            className={`text-[11px] font-mono font-semibold ${
                              provider.configured
                                ? (provider.cooldownRemainingSec ?? 0) > 0
                                  ? "text-amber-600 dark:text-amber-400"
                                  : "text-emerald-600 dark:text-emerald-400"
                                : "text-amber-600 dark:text-amber-400"
                            }`}
                          >
                            {provider.configured
                              ? `${provider.envVar} ready${
                                  (provider.keyCount ?? 1) > 1
                                    ? ` (${provider.healthyKeyCount ?? provider.keyCount}/${provider.keyCount} keys healthy)`
                                    : ""
                                }`
                              : `Set ${provider.envVar} in Secrets`}
                          </span>
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                          {provider.notes}
                        </div>
                        {((provider.cooldownRemainingSec ?? 0) > 0 ||
                          (provider.tokenUsage && provider.tokenUsage.requests > 0) ||
                          provider.rateLimits) && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-neutral-600 dark:text-neutral-400">
                            {(provider.cooldownRemainingSec ?? 0) > 0 && (
                              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                Cooldown {provider.cooldownRemainingSec}s ({provider.cooldownReason || "rate limit"})
                              </span>
                            )}
                            {provider.tokenUsage && provider.tokenUsage.requests > 0 && (
                              <span>
                                Session: {provider.tokenUsage.requests} req ·{" "}
                                {provider.tokenUsage.totalTokens.toLocaleString()} tok
                              </span>
                            )}
                            {provider.rateLimits?.remainingRequests !== undefined && (
                              <span>
                                RPM rem: {provider.rateLimits.remainingRequests}
                                {provider.rateLimits.limitRequests !== undefined
                                  ? `/${provider.rateLimits.limitRequests}`
                                  : ""}
                              </span>
                            )}
                            {provider.rateLimits?.remainingTokens !== undefined && (
                              <span>
                                TPM rem: {provider.rateLimits.remainingTokens.toLocaleString()}
                                {provider.rateLimits.limitTokens !== undefined
                                  ? `/${provider.rateLimits.limitTokens.toLocaleString()}`
                                  : ""}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {idx > 0 && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleUseFirst(provider.id)}
                          className="min-h-[36px] px-2.5 py-1 rounded-lg bg-neutral-900 dark:bg-emerald-500 text-white dark:text-neutral-950 text-xs font-semibold hover:opacity-90 cursor-pointer disabled:opacity-50"
                        >
                          Use First
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={saving || idx === 0}
                        onClick={() => handleMove(idx, -1)}
                        aria-label={`Move ${provider.label} up`}
                        className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer disabled:opacity-35"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={saving || idx === providers.length - 1}
                        onClick={() => handleMove(idx, 1)}
                        aria-label={`Move ${provider.label} down`}
                        className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer disabled:opacity-35"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <label className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={provider.enabled}
                          disabled={saving}
                          onChange={() => handleToggleEnabled(provider)}
                          className="accent-emerald-600 cursor-pointer"
                        />
                        <span>Active</span>
                      </label>
                    </div>
                  </div>

                  {/* Model Selection + Live Connection Test */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1 items-center">
                    <div className="sm:col-span-5">
                      <select
                        value={isPreset ? modelVal : "__custom__"}
                        disabled={saving}
                        onChange={(e) => {
                          if (e.target.value !== "__custom__") {
                            void handleModelChange(provider.id, e.target.value);
                          }
                        }}
                        aria-label={`${provider.label} preset model`}
                        className="w-full min-h-[38px] px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-mono text-neutral-900 dark:text-neutral-100"
                      >
                        {provider.presetModels.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                        {!isPreset && <option value="__custom__">Custom: {modelVal}</option>}
                      </select>
                    </div>

                    <div className="sm:col-span-5 flex items-center gap-1.5">
                      <input
                        type="text"
                        value={modelVal}
                        onChange={(e) =>
                          setDraftModels((prev) => ({ ...prev, [provider.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && modelVal.trim()) {
                            e.preventDefault();
                            void handleModelChange(provider.id, modelVal);
                          }
                        }}
                        onBlur={() => {
                          if (modelVal.trim() && modelVal.trim() !== provider.selectedModel) {
                            void handleModelChange(provider.id, modelVal);
                          }
                        }}
                        placeholder={provider.defaultModel}
                        aria-label={`${provider.label} model slug`}
                        className="w-full min-h-[38px] px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono text-neutral-900 dark:text-neutral-100"
                      />
                      {hasUnsavedModelDraft && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleModelChange(provider.id, modelVal)}
                          className="min-h-[38px] px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:opacity-90 cursor-pointer shrink-0"
                        >
                          Apply
                        </button>
                      )}
                    </div>

                    <div className="sm:col-span-2 flex justify-end">
                      <button
                        type="button"
                        disabled={testingId === provider.id}
                        onClick={() => void handlePing(provider)}
                        className="w-full sm:w-auto min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer disabled:opacity-50"
                      >
                        {testingId === provider.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>Test</span>
                      </button>
                    </div>
                  </div>

                  {ping && (
                    <div
                      className={`text-[11px] font-mono flex items-start gap-1.5 ${
                        ping.ok
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {ping.ok && <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />}
                      <span className="break-words">
                        {ping.detail}
                        {ping.latencyMs > 0 ? ` · ${ping.latencyMs}ms` : ""}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
