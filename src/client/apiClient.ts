const AUTH_TOKEN_KEY = "dpx_auth_token";
const AI_ROUTING_KEY = "dpx_ai_routing";

export function getAuthToken(): string {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setAuthToken(token: string): void {
  try {
    if (token) localStorage.setItem(AUTH_TOKEN_KEY, token);
    else localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export function clearAuthToken(): void {
  setAuthToken("");
}

export function getStoredAiRoutingRaw(): string {
  try {
    return localStorage.getItem(AI_ROUTING_KEY) || "";
  } catch {
    return "";
  }
}

export function setStoredAiRouting(routing: unknown): void {
  try {
    if (!routing || typeof routing !== "object") return;
    const obj = routing as { updatedAt?: string };
    if (typeof obj.updatedAt !== "string" || !obj.updatedAt.trim()) return;
    localStorage.setItem(AI_ROUTING_KEY, JSON.stringify(routing));
  } catch {
    // ignore storage errors
  }
}

export interface FetchJsonOptions extends RequestInit {
  maxWarmupRetries?: number;
  retryDelayMs?: number;
  onWarmupRetry?: (attempt: number, maxRetries: number) => void;
}

function isServerStartingResponse(status: number, rawText: string, contentType: string | null): boolean {
  const lower = rawText.toLowerCase();
  if (lower.includes("starting server...") || lower.includes("starting server")) {
    return true;
  }
  const looksHtml =
    (contentType && contentType.includes("text/html")) ||
    lower.trimStart().startsWith("<!doctype") ||
    lower.trimStart().startsWith("<html");
  if (looksHtml && (status === 200 || status === 502 || status === 503 || status === 504)) {
    return true;
  }
  return false;
}

async function waitForHealthReady(
  maxWaitAttempts: number,
  delayMs: number,
  onWarmupRetry?: (attempt: number, maxRetries: number) => void
): Promise<boolean> {
  for (let i = 1; i <= maxWaitAttempts; i++) {
    onWarmupRetry?.(i, maxWaitAttempts);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    try {
      const resp = await fetch("/health", { cache: "no-store" });
      const raw = await resp.text();
      const ct = resp.headers.get("content-type");
      if (resp.ok && !isServerStartingResponse(resp.status, raw, ct)) {
        const parsed = JSON.parse(raw) as { status?: string };
        if (parsed && parsed.status === "healthy") {
          return true;
        }
      }
    } catch {
      // keep polling until server binds port 3000
    }
  }
  return false;
}

export async function fetchJsonWithWarmup<T = Record<string, any>>(
  url: string,
  options: FetchJsonOptions = {}
): Promise<{ status: number; ok: boolean; data: T }> {
  const { maxWarmupRetries = 36, retryDelayMs = 1500, onWarmupRetry, headers, ...init } = options;

  const mergedHeaders = new Headers(headers || {});
  const token = getAuthToken();
  if (token && !mergedHeaders.has("X-DPX-Session")) {
    mergedHeaders.set("X-DPX-Session", token);
  }
  if (url.startsWith("/api/") && !mergedHeaders.has("X-DPX-AI-Routing")) {
    const storedRouting = getStoredAiRoutingRaw();
    if (storedRouting) {
      mergedHeaders.set("X-DPX-AI-Routing", storedRouting);
    }
  }

  let waitedForHealth = false;

  for (let attempt = 0; attempt <= 2; attempt++) {
    let resp: Response;
    try {
      resp = await fetch(url, {
        cache: url.startsWith("/api/") ? "no-store" : init.cache,
        ...init,
        headers: mergedHeaders,
      });
    } catch (err) {
      if (!waitedForHealth) {
        waitedForHealth = true;
        const ready = await waitForHealthReady(maxWarmupRetries, retryDelayMs, onWarmupRetry);
        if (ready) continue;
      }
      throw err;
    }

    const raw = await resp.text();
    const contentType = resp.headers.get("content-type");

    if (isServerStartingResponse(resp.status, raw, contentType)) {
      if (!waitedForHealth) {
        waitedForHealth = true;
        const ready = await waitForHealthReady(maxWarmupRetries, retryDelayMs, onWarmupRetry);
        if (ready) continue;
      } else if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        continue;
      }
      throw new Error(
        "The app server is still finishing startup. Please wait a few seconds and try again."
      );
    }

    let parsed: T;
    try {
      parsed = (raw ? JSON.parse(raw) : {}) as T;
    } catch {
      const snippet = raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
      throw new Error(
        `Server returned a non-JSON response (HTTP ${resp.status})${snippet ? `: ${snippet}` : ""}`
      );
    }

    return { status: resp.status, ok: resp.ok, data: parsed };
  }

  throw new Error("The app server is still finishing startup. Please wait a few seconds and try again.");
}

export async function apiRequest<T = Record<string, any>>(
  url: string,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" = "GET",
  body?: unknown
): Promise<T> {
  const init: FetchJsonOptions = {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  };
  const { ok, data } = await fetchJsonWithWarmup<T & { detail?: string }>(url, init);
  if (!ok) {
    throw new Error(data?.detail || `Request failed (${method} ${url})`);
  }
  return data;
}

export function isClientStaffRole(role?: string): boolean {
  return role === "super_admin" || role === "admin" || role === "ceo" || role === "instructor";
}

export function isClientExecutiveAdmin(role?: string): boolean {
  return role === "super_admin" || role === "admin" || role === "ceo";
}

export function isClientPremium(user?: {
  role?: string;
  membershipTier?: string;
  premiumExpiresAt?: string;
} | null): boolean {
  if (!user) return false;
  if (isClientStaffRole(user.role) || user.role === "investor") return true;
  if (user.role === "premium_student" || user.membershipTier === "premium") {
    if (!user.premiumExpiresAt) return user.role === "premium_student";
    const exp = Date.parse(user.premiumExpiresAt);
    return Number.isFinite(exp) ? exp > Date.now() : false;
  }
  return false;
}

export function formatRoleLabel(role?: string): string {
  switch (role) {
    case "super_admin":
      return "Super Admin";
    case "admin":
      return "Admin";
    case "ceo":
      return "CEO";
    case "instructor":
      return "Instructor";
    case "investor":
      return "Investor";
    case "premium_student":
      return "VIP";
    default:
      return "DPX";
  }
}

export type RoleBadgeKind = "DPX" | "VIP" | "INVESTOR" | "CEO" | "ADMIN";

export function resolveUserBadgeKind(input?: {
  role?: string;
  membershipTier?: "free" | "premium" | string;
  premiumExpiresAt?: string;
} | null): RoleBadgeKind {
  const role = input?.role;
  if (role === "ceo") return "CEO";
  if (role === "super_admin" || role === "admin" || role === "instructor") return "ADMIN";
  if (role === "investor") return "INVESTOR";
  if (isClientPremium(input)) return "VIP";
  return "DPX";
}

export function isClientSuperAdmin(role?: string): boolean {
  return role === "super_admin";
}

export function isClientDirectMessageExec(role?: string): boolean {
  return role === "ceo" || role === "super_admin";
}

export function canClientMessageMember(myRole?: string, targetRole?: string): boolean {
  return isClientDirectMessageExec(myRole) || isClientDirectMessageExec(targetRole);
}

export interface UploadedDeviceMedia {
  assetId: string;
  url: string;
  mimeType: string;
  mediaType: "image" | "video" | "audio" | "file";
  sizeBytes: number;
  fileName: string;
}

const MAX_DEVICE_MEDIA_BYTES = 24 * 1024 * 1024;

export async function uploadMediaFromDevice(
  file: File,
  allowedKind: "image" | "video" | "audio" | "file" | "any" = "any"
): Promise<UploadedDeviceMedia> {
  if (!file) {
    throw new Error("Please select a file from your device.");
  }
  const mime = (file.type || "").toLowerCase();
  const isImage = mime.startsWith("image/");
  const isVideo = mime.startsWith("video/");
  const isAudio = mime.startsWith("audio/");
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  const audioExt = ["webm", "weba", "ogg", "mp3", "wav", "m4a", "aac"].includes(ext);

  if (allowedKind === "image" && !isImage) {
    throw new Error("Please choose an image file (PNG, JPG, WEBP, or GIF) from your device.");
  }
  if (allowedKind === "video" && !isVideo) {
    throw new Error("Please choose a video file (MP4, WEBM, or MOV) from your device.");
  }
  if (allowedKind === "audio" && !isAudio && !audioExt) {
    throw new Error("Please choose an audio file (WEBM, MP3, WAV, or OGG) from your device.");
  }
  if (allowedKind === "any" && !isImage && !isVideo) {
    throw new Error("Unsupported file type. Select an image or video from your device.");
  }
  if (file.size > MAX_DEVICE_MEDIA_BYTES) {
    throw new Error("File exceeds the 24 MB device upload limit.");
  }

  const dataBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read file from your device."));
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Could not encode selected file."));
        return;
      }
      resolve(reader.result);
    };
    reader.readAsDataURL(file);
  });

  const fallbackMime = isVideo && allowedKind !== "audio"
    ? "video/mp4"
    : isAudio || allowedKind === "audio"
      ? "audio/webm"
      : allowedKind === "file"
        ? mime || "application/octet-stream"
        : "image/png";

  const data = await apiRequest<{ asset: UploadedDeviceMedia }>("/api/media/upload", "POST", {
    dataBase64,
    mimeType: allowedKind === "audio" && mime.startsWith("video/webm") ? "audio/webm" : mime || fallbackMime,
    fileName: file.name,
  });

  if (!data?.asset?.url) {
    throw new Error("Media upload did not return an asset URL.");
  }
  return data.asset;
}


