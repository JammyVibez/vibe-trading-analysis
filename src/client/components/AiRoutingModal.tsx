import React, { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Cpu,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { fetchJsonWithWarmup } from "../apiClient";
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
  const [testingId, setTestingId] = useState<AiProviderId | null>(null);
  const [pingResults, setPingResults] = useState<Partial<Record<AiProviderId, PingResult>>>({});
  const [draftModels, setDraftModels] = useState<Partial<Record<AiProviderId, string>>>({});

  if (!open || !status) return null;

  const { providers, routing, configuredCount } = status;

  const persistUpdate = async (patch: {
    priorityOrder?: AiProviderId[];
    enabledProviders?: Partial<Record<AiProviderId, boolean>>;
    modelOverrides?: Partial<Record<AiProviderId, string>>;
    autoFailover?: boolean;
  }) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/ai-providers", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!ok) {
        throw new Error(data.detail || "Failed to update AI provider routing");
      }
      onUpdated(data as AiProviderStatusResponse);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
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

  const handleModelChange = (providerId: AiProviderId, modelId: string) => {
    setDraftModels((prev) => ({ ...prev, [providerId]: modelId }));
    void persistUpdate({
      modelOverrides: { [providerId]: modelId.trim() },
    });
  };

  const handlePing = async (providerId: AiProviderId) => {
    setTestingId(providerId);
    setErrorMsg(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/ai-providers/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId }),
      });
      if (!ok) throw new Error(data.detail || "Connection check failed");
      setPingResults((prev) => ({
        ...prev,
        [providerId]: {
          ok: Boolean(data.ok),
          latencyMs: Number(data.latencyMs) || 0,
          detail: String(data.detail || ""),
        },
      }));
    } catch (err) {
      setPingResults((prev) => ({
        ...prev,
        [providerId]: {
          ok: false,
          latencyMs: 0,
          detail: err instanceof Error ? err.message : String(err),
        },
      }));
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
                    Automatic Quota &amp; Error Failover ({configuredCount} provider{configuredCount === 1 ? "" : "s"} ready)
                  </div>
                  <div className="text-neutral-500 dark:text-neutral-400">
                    If #1 hits rate/token limits, credits run out, or returns 503, execution switches seamlessly to #2.
                  </div>
                </div>
              </div>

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

            <div className="text-[11px] text-neutral-600 dark:text-neutral-400 pt-1 border-t border-neutral-200/80 dark:border-neutral-800">
              API keys are stored exclusively on the server in <strong>Settings &gt; Secrets</strong> (or <code className="font-mono">.env</code>) — never stored in browser storage. Add <code className="font-mono">OPENROUTER_API_KEY</code>, <code className="font-mono">GROQ_API_KEY</code>, <code className="font-mono">OPENAI_API_KEY</code>, <code className="font-mono">XAI_API_KEY</code>, or <code className="font-mono">ANTHROPIC_API_KEY</code> in Secrets to enable additional failover providers.
            </div>
          </div>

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
              const isPreset = provider.presetModels.includes(modelVal);

              return (
                <div
                  key={provider.id}
                  className={`rounded-xl border p-3.5 space-y-2.5 transition ${
                    idx === 0 && provider.enabled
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
                          <span
                            className={`text-[11px] font-mono font-semibold ${
                              provider.configured
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-amber-600 dark:text-amber-400"
                            }`}
                          >
                            {provider.configured
                              ? `${provider.envVar} ready`
                              : `Set ${provider.envVar} in Secrets`}
                          </span>
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                          {provider.notes}
                        </div>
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
                        onChange={(e) => {
                          if (e.target.value !== "__custom__") {
                            handleModelChange(provider.id, e.target.value);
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
                        onBlur={() => {
                          if (modelVal.trim() && modelVal.trim() !== provider.selectedModel) {
                            handleModelChange(provider.id, modelVal);
                          }
                        }}
                        placeholder={provider.defaultModel}
                        aria-label={`${provider.label} model slug`}
                        className="w-full min-h-[38px] px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono text-neutral-900 dark:text-neutral-100"
                      />
                    </div>

                    <div className="sm:col-span-2 flex justify-end">
                      <button
                        type="button"
                        disabled={testingId === provider.id}
                        onClick={() => void handlePing(provider.id)}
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
                      className={`text-[11px] font-mono flex items-center gap-1.5 ${
                        ping.ok
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {ping.ok && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                      <span>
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
