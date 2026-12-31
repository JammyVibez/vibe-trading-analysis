import fs from "node:fs";
import path from "node:path";
import type { NextFunction, Request, Response } from "express";

const MIME: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".xml": "application/xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

/** Content types that are worth compressing, and therefore worth precompressing at build time. */
const COMPRESSIBLE = new Set([".js", ".mjs", ".css", ".html", ".json", ".svg", ".txt", ".webmanifest", ".xml"]);

function preferredEncoding(header: string | undefined): "br" | "gzip" | null {
  if (!header) return null;
  if (/\bbr\b/.test(header)) return "br";
  if (/\bgzip\b/.test(header)) return "gzip";
  return null;
}

function cacheControlFor(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  if (normalized.endsWith("index.html") || normalized.endsWith("sw.js") || normalized.endsWith(".webmanifest")) {
    return "no-cache, must-revalidate";
  }
  // Vite hashes the filename, so the bytes behind a URL can never change.
  if (/\/assets\/.+-[A-Za-z0-9_-]{8}\.\w+$/.test(normalized)) {
    return "public, max-age=31536000, immutable";
  }
  if (/\.(jpg|jpeg|png|svg|webp|avif|ico|woff2?)$/i.test(normalized)) {
    return "public, max-age=604800";
  }
  return "public, max-age=3600";
}

/**
 * Serve the precompressed sibling of a static file when the client accepts it.
 *
 * The whole point is that the request path does no compression work: brotli quality 11 already
 * happened at build time, so a 200 KB bundle costs a read and a pipe. Falls through to the normal
 * static handler when no variant exists.
 */
export function servePrecompressed(distDir: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();

    const ext = path.extname(req.path).toLowerCase();
    if (!COMPRESSIBLE.has(ext)) return next();

    const encoding = preferredEncoding(req.headers["accept-encoding"] as string | undefined);
    if (!encoding) return next();

    const resolved = path.resolve(distDir, `.${req.path}`);
    // Never let a crafted path escape the build directory.
    if (!resolved.startsWith(distDir + path.sep)) return next();

    const variant = `${resolved}.${encoding === "br" ? "br" : "gz"}`;
    let size: number;
    try {
      size = fs.statSync(variant).size;
    } catch {
      return next();
    }

    res.setHeader("Content-Type", MIME[ext] ?? "application/octet-stream");
    res.setHeader("Content-Encoding", encoding);
    res.setHeader("Content-Length", String(size));
    res.setHeader("Cache-Control", cacheControlFor(resolved));
    // The body differs by encoding, so caches must key on it.
    res.setHeader("Vary", "Accept-Encoding");
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    const stream = fs.createReadStream(variant);
    stream.on("error", () => next());
    stream.pipe(res);
  };
}

/**
 * The hashed entry chunks worth fetching before the HTML parser reaches them. Reading them from the
 * built shell means the hints can never point at a stale filename.
 */
export function readShellPreloads(distDir: string): string[] {
  try {
    const html = fs.readFileSync(path.join(distDir, "index.html"), "utf8");
    const matches = html.match(/\/assets\/[A-Za-z0-9_.-]+\.(?:js|css)/g) ?? [];
    return Array.from(new Set(matches)).slice(0, 6);
  } catch {
    return [];
  }
}

/**
 * Send 103 Early Hints so the browser starts fetching CSS and JS while the HTML is still streaming.
 * Clients that do not understand 103 simply ignore it, and the Link header covers the rest.
 */
export function earlyHints(preloads: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method !== "GET" || preloads.length === 0) return next();
    const accept = String(req.headers.accept ?? "");
    if (!accept.includes("text/html")) return next();
    const links = preloads.map((href) =>
      href.endsWith(".css") ? `<${href}>; rel=preload; as=style` : `<${href}>; rel=modulepreload`
    );
    try {
      res.writeEarlyHints?.({ link: links });
      res.setHeader("Link", links.join(", "));
    } catch {
      // Hints are an optimisation; never let them break a response.
    }
    next();
  };
}
