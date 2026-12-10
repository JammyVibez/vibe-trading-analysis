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

const ALLOWED_AUDIO_MIME = new Map<string, string>([
  ["audio/webm", "weba"],
  ["audio/mp4", "m4a"],
  ["audio/mpeg", "mp3"],
  ["audio/mp3", "mp3"],
  ["audio/ogg", "ogg"],
  ["audio/wav", "wav"],
  ["audio/x-wav", "wav"],
  ["audio/aac", "aac"],
]);

const ALLOWED_DOC_MIME = new Map<string, string>([
  ["application/pdf", "pdf"],
  ["text/plain", "txt"],
  ["text/csv", "csv"],
  ["application/json", "json"],
  ["application/msword", "doc"],
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"],
  ["application/zip", "zip"],
]);

export const MAX_MEDIA_BYTES = 24 * 1024 * 1024; // 24 MB cap

export interface SavedMediaAsset {
  assetId: string;
  url: string;
  mimeType: string;
  mediaType: "image" | "video" | "audio" | "file";
  sizeBytes: number;
  fileName: string;
}

export interface AdminMediaAssetRecord {
  assetId: string;
  uploaderId: string;
  mimeType: string;
  mediaType: "image" | "video" | "audio" | "file";
  fileName: string;
  sizeBytes: number;
  publicUrl: string;
  createdAt: string;
}

export function getMediaDir(): string {
  const { dataDir } = getPlatformConvexSync();
  return path.join(dataDir, "media");
}

function inferMimeFromExt(ext: string): { mimeType: string; mediaType: "image" | "video" | "audio" | "file" } {
  const clean = ext.toLowerCase().replace(/^\./, "");
  if (clean === "png") return { mimeType: "image/png", mediaType: "image" };
  if (clean === "gif") return { mimeType: "image/gif", mediaType: "image" };
  if (clean === "webp") return { mimeType: "image/webp", mediaType: "image" };
  if (clean === "jpg" || clean === "jpeg") return { mimeType: "image/jpeg", mediaType: "image" };
  if (clean === "mp4" || clean === "m4v") return { mimeType: "video/mp4", mediaType: "video" };
  if (clean === "webm") return { mimeType: "video/webm", mediaType: "video" };
  if (clean === "mov") return { mimeType: "video/quicktime", mediaType: "video" };
  if (clean === "weba") return { mimeType: "audio/webm", mediaType: "audio" };
  if (clean === "m4a") return { mimeType: "audio/mp4", mediaType: "audio" };
  if (clean === "mp3") return { mimeType: "audio/mpeg", mediaType: "audio" };
  if (clean === "ogg") return { mimeType: "audio/ogg", mediaType: "audio" };
  if (clean === "wav") return { mimeType: "audio/wav", mediaType: "audio" };
  if (clean === "aac") return { mimeType: "audio/aac", mediaType: "audio" };
  if (clean === "pdf") return { mimeType: "application/pdf", mediaType: "file" };
  if (clean === "csv") return { mimeType: "text/csv", mediaType: "file" };
  if (clean === "txt") return { mimeType: "text/plain", mediaType: "file" };
  if (clean === "json") return { mimeType: "application/json", mediaType: "file" };
  if (clean === "doc") return { mimeType: "application/msword", mediaType: "file" };
  if (clean === "docx") {
    return {
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      mediaType: "file",
    };
  }
  if (clean === "zip") return { mimeType: "application/zip", mediaType: "file" };
  return { mimeType: "application/octet-stream", mediaType: "file" };
}

function sanitizeExtension(mimeType: string, originalName?: string): {
  ext: string;
  mediaType: "image" | "video" | "audio" | "file";
  normalizedMime: string;
} {
  const cleanMime = mimeType.split(";")[0].trim().toLowerCase();
  const nameExt = path.extname(originalName || "").toLowerCase().replace(/^\./, "");

  if (ALLOWED_IMAGE_MIME.has(cleanMime)) {
    return {
      ext: ALLOWED_IMAGE_MIME.get(cleanMime)!,
      mediaType: "image",
      normalizedMime: cleanMime === "image/jpg" ? "image/jpeg" : cleanMime,
    };
  }
  if (ALLOWED_AUDIO_MIME.has(cleanMime)) {
    return {
      ext: ALLOWED_AUDIO_MIME.get(cleanMime)!,
      mediaType: "audio",
      normalizedMime: cleanMime,
    };
  }
  if (ALLOWED_VIDEO_MIME.has(cleanMime)) {
    // Some browsers record audio/webm as video/webm if filename ends in .weba or .ogg
    if (nameExt === "weba" || nameExt === "ogg") {
      return { ext: nameExt, mediaType: "audio", normalizedMime: `audio/${nameExt === "weba" ? "webm" : "ogg"}` };
    }
    return {
      ext: ALLOWED_VIDEO_MIME.get(cleanMime)!,
      mediaType: "video",
      normalizedMime: cleanMime,
    };
  }
  if (ALLOWED_DOC_MIME.has(cleanMime)) {
    return {
      ext: ALLOWED_DOC_MIME.get(cleanMime)!,
      mediaType: "file",
      normalizedMime: cleanMime,
    };
  }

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
  if (["weba", "m4a", "mp3", "ogg", "wav", "aac"].includes(nameExt)) {
    const inferred = inferMimeFromExt(nameExt);
    return {
      ext: nameExt,
      mediaType: "audio",
      normalizedMime: inferred.mimeType,
    };
  }
  if (["pdf", "txt", "csv", "json", "doc", "docx", "zip"].includes(nameExt)) {
    const inferred = inferMimeFromExt(nameExt);
    return {
      ext: nameExt,
      mediaType: "file",
      normalizedMime: inferred.mimeType,
    };
  }
  throw new Error(
    "Unsupported file format. Upload PNG, JPG, WEBP, GIF, MP4, WEBM, MOV, voice audio (MP3/WAV/M4A/WEBM), or PDF/CSV/DOCX documents."
  );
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
    throw new Error("File exceeds the 24 MB upload limit. Please select a smaller file.");
  }

  const assetId = `med_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  const storedName = `${assetId}.${ext}`;
  const createdAt = new Date().toISOString();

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
  return { filePath: resolved, mimeType: inferMimeFromExt(ext).mimeType };
}

export async function listAllMediaAssets(): Promise<AdminMediaAssetRecord[]> {
  const map = new Map<string, AdminMediaAssetRecord>();

  // 1. Scan local disk uploads
  try {
    const dir = getMediaDir();
    if (fs.existsSync(dir)) {
      const entries = fs.readdirSync(dir);
      for (const file of entries) {
        if (!/^med_[a-zA-Z0-9_-]+\.[a-z0-9]{2,5}$/.test(file)) continue;
        const fullPath = path.join(dir, file);
        const stat = fs.statSync(fullPath);
        if (!stat.isFile()) continue;
        const assetId = file.split(".")[0];
        const ext = path.extname(file);
        const inferred = inferMimeFromExt(ext);
        map.set(assetId, {
          assetId,
          uploaderId: "local",
          mimeType: inferred.mimeType,
          mediaType: inferred.mediaType,
          fileName: file,
          sizeBytes: stat.size,
          publicUrl: `/api/media/${file}`,
          createdAt: stat.mtime.toISOString(),
        });
      }
    }
  } catch {
    // non-fatal
  }

  // 2. Merge Convex mediaAssets if available
  const { convexClient } = getPlatformConvexSync();
  if (convexClient) {
    try {
      const rows = (await convexClient.query(anyApi.platformTables.listMediaAssets, {})) as Array<{
        assetId: string;
        uploaderId: string;
        mimeType: string;
        fileName: string;
        sizeBytes: number;
        publicUrl: string;
        createdAt: string;
      }>;
      if (Array.isArray(rows)) {
        for (const r of rows) {
          const mediaType: AdminMediaAssetRecord["mediaType"] = r.mimeType.startsWith("video/")
            ? "video"
            : r.mimeType.startsWith("audio/")
              ? "audio"
              : r.mimeType.startsWith("image/")
                ? "image"
                : "file";
          map.set(r.assetId, {
            assetId: r.assetId,
            uploaderId: r.uploaderId,
            mimeType: r.mimeType,
            mediaType,
            fileName: r.fileName,
            sizeBytes: r.sizeBytes,
            publicUrl: r.publicUrl,
            createdAt: r.createdAt,
          });
        }
      }
    } catch {
      // ignore remote error
    }
  }

  return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteMediaAssetById(assetIdOrFile: string): Promise<boolean> {
  const cleanId = path.basename(assetIdOrFile || "").split(".")[0].trim();
  if (!cleanId) return false;
  let removed = false;

  try {
    const dir = getMediaDir();
    if (fs.existsSync(dir)) {
      for (const file of fs.readdirSync(dir)) {
        if (file === assetIdOrFile || file.startsWith(`${cleanId}.`)) {
          fs.unlinkSync(path.join(dir, file));
          removed = true;
        }
      }
    }
  } catch {
    // ignore
  }

  const { convexClient } = getPlatformConvexSync();
  if (convexClient) {
    try {
      const ok = (await convexClient.mutation(anyApi.platformTables.deleteMediaAsset, {
        assetId: cleanId,
      })) as boolean;
      if (ok) removed = true;
    } catch {
      // ignore
    }
  }

  return removed;
}
