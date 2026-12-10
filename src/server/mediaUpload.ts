import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { anyApi } from "convex/server";
import { getPlatformConvexSync } from "./journalStore.js";

const ALLOWED_IMAGE_MIME = new Map<string, string>([
  ["image/jpeg", "jpg"],
  ["image/jpg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
]);

const ALLOWED_VIDEO_MIME = new Map<string, string>([
  ["video/mp4", "mp4"],
  ["video/webm", "webm"],
  ["video/quicktime", "mov"],
  ["video/x-m4v", "m4v"],
]);

export const MAX_MEDIA_BYTES = 24 * 1024 * 1024; // 24 MB cap

export interface SavedMediaAsset {
  assetId: string;
  url: string;
  mimeType: string;
  mediaType: "image" | "video";
  sizeBytes: number;
  fileName: string;
}

export function getMediaDir(): string {
  const { dataDir } = getPlatformConvexSync();
  return path.join(dataDir, "media");
}

function sanitizeExtension(mimeType: string, originalName?: string): {
  ext: string;
  mediaType: "image" | "video";
  normalizedMime: string;
} {
  const cleanMime = mimeType.split(";")[0].trim().toLowerCase();
  if (ALLOWED_IMAGE_MIME.has(cleanMime)) {
    return {
      ext: ALLOWED_IMAGE_MIME.get(cleanMime)!,
      mediaType: "image",
      normalizedMime: cleanMime === "image/jpg" ? "image/jpeg" : cleanMime,
    };
  }
  if (ALLOWED_VIDEO_MIME.has(cleanMime)) {
    return {
      ext: ALLOWED_VIDEO_MIME.get(cleanMime)!,
      mediaType: "video",
      normalizedMime: cleanMime,
    };
  }
  const nameExt = path.extname(originalName || "").toLowerCase().replace(/^\./, "");
  if (["jpg", "jpeg", "png", "webp", "gif"].includes(nameExt)) {
    return {
      ext: nameExt === "jpeg" ? "jpg" : nameExt,
      mediaType: "image",
      normalizedMime: nameExt === "jpg" || nameExt === "jpeg" ? "image/jpeg" : `image/${nameExt}`,
    };
  }
  if (["mp4", "webm", "mov", "m4v"].includes(nameExt)) {
    return {
      ext: nameExt,
      mediaType: "video",
      normalizedMime: nameExt === "mov" ? "video/quicktime" : nameExt === "webm" ? "video/webm" : "video/mp4",
    };
  }
  throw new Error("Unsupported media format. Upload a PNG, JPG, WEBP, GIF, MP4, WEBM, or MOV file from your device.");
}

export async function saveUploadedMediaFromDevice(params: {
  uploaderId: string;
  dataBase64: string;
  mimeType: string;
  fileName?: string;
}): Promise<SavedMediaAsset> {
  const { ext, mediaType, normalizedMime } = sanitizeExtension(params.mimeType, params.fileName);
  const rawB64 = params.dataBase64.includes(";base64,")
    ? params.dataBase64.split(";base64,").pop() || ""
    : params.dataBase64;
  if (!rawB64.trim()) {
    throw new Error("Empty file payload.");
  }
  const buf = Buffer.from(rawB64.trim(), "base64");
  if (buf.length === 0) {
    throw new Error("Could not decode uploaded media file.");
  }
  if (buf.length > MAX_MEDIA_BYTES) {
    throw new Error("File exceeds the 24 MB upload limit. Please select a smaller image or clip.");
  }

  const assetId = `med_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  const storedName = `${assetId}.${ext}`;
  const createdAt = new Date().toISOString();

  // Always write local copy for instant low-latency preview & offline fallback
  try {
    const dir = getMediaDir();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, storedName), buf);
  } catch {
    // non-fatal on read-only serverless FS if Convex storage succeeds
  }

  let publicUrl = `/api/media/${storedName}`;
  const { convexClient } = getPlatformConvexSync();
  if (convexClient) {
    try {
      const uploadUrl = (await convexClient.mutation(anyApi.platformTables.generateUploadUrl, {})) as string;
      if (uploadUrl) {
        const upRes = await fetch(uploadUrl, {
          method: "POST",
          headers: { "Content-Type": normalizedMime },
          body: new Uint8Array(buf),
          signal: AbortSignal.timeout(25_000),
        });
        if (upRes.ok) {
          const { storageId } = (await upRes.json()) as { storageId?: string };
          if (storageId) {
            const registered = (await convexClient.mutation(anyApi.platformTables.registerMediaAsset, {
              assetId,
              uploaderId: params.uploaderId,
              mimeType: normalizedMime,
              fileName: params.fileName?.slice(0, 120) || storedName,
              sizeBytes: buf.length,
              storageId,
              createdAt,
            })) as { publicUrl?: string };
            if (registered?.publicUrl) {
              publicUrl = registered.publicUrl;
            }
          }
        }
      }
    } catch {
      // keep local /api/media/ path fallback
    }
  }

  return {
    assetId,
    url: publicUrl,
    mimeType: normalizedMime,
    mediaType,
    sizeBytes: buf.length,
    fileName: storedName,
  };
}

export function resolveLocalMediaFilePath(rawFileName: string): { filePath: string; mimeType: string } | null {
  const cleanBase = path.basename(rawFileName || "").trim();
  if (!cleanBase || !/^med_[a-zA-Z0-9_-]+\.[a-z0-9]{2,5}$/.test(cleanBase)) {
    return null;
  }
  const mediaRoot = path.resolve(getMediaDir());
  const resolved = path.resolve(mediaRoot, cleanBase);
  if (!resolved.startsWith(mediaRoot + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved)) {
    return null;
  }
  const ext = path.extname(cleanBase).toLowerCase().replace(/^\./, "");
  const mimeType =
    ext === "png"
      ? "image/png"
      : ext === "gif"
        ? "image/gif"
        : ext === "webp"
          ? "image/webp"
          : ext === "mp4" || ext === "m4v"
            ? "video/mp4"
            : ext === "webm"
              ? "video/webm"
              : ext === "mov"
                ? "video/quicktime"
                : "image/jpeg";
  return { filePath: resolved, mimeType };
}
