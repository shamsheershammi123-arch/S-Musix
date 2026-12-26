import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import { cleanTrackSeed } from "@/lib/clean-seed";

export { cleanTrackSeed };

// Force IPv4-first DNS resolution across Windows & dual-stack Node.js runtimes
if (typeof dns?.setDefaultResultOrder === "function") {
  dns.setDefaultResultOrder("ipv4first");
}

const DEFAULT_TIMEOUT_MS = 10000;

function extractErrorDetails(err: unknown): Record<string, unknown> {
  if (!err || typeof err !== "object") return { message: String(err) };
  const e = err as {
    name?: string;
    message?: string;
    code?: string;
    cause?: {
      name?: string;
      message?: string;
      code?: string;
      errno?: number;
      syscall?: string;
      address?: string;
    };
  };
  return {
    name: e.name,
    message: e.message,
    code: e.code,
    cause: e.cause
      ? {
          name: e.cause.name,
          code: e.cause.code,
          errno: e.cause.errno,
          syscall: e.cause.syscall,
          address: e.cause.address,
          message: e.cause.message,
        }
      : undefined,
  };
}

function isTransientNetworkError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as {
    name?: string;
    message?: string;
    code?: string;
    cause?: { code?: string; message?: string };
  };
  const code = e.cause?.code || e.code || "";
  if (
    code === "UND_ERR_CONNECT_TIMEOUT" ||
    code === "ETIMEDOUT" ||
    code === "ECONNRESET" ||
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    code === "EAI_AGAIN" ||
    code === "EPIPE"
  ) {
    return true;
  }
  const msg = (e.message || "").toLowerCase();
  return (
    e.name === "TimeoutError" ||
    e.name === "AbortError" ||
    msg.includes("fetch failed") ||
    msg.includes("timeout") ||
    msg.includes("network")
  );
}

/**
 * Pure IPv4 fallback using node:https / node:http (`family: 4`) for Windows setups
 * where Node undici Happy Eyeballs stalls on IPv6 routes.
 */
function ipv4NodeRequest(
  urlStr: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  return new Promise<Response>((resolve, reject) => {
    let parsed: URL;
    try {
      parsed = new URL(urlStr);
    } catch (err) {
      reject(err);
      return;
    }

    const isHttps = parsed.protocol === "https:";
    const mod = isHttps ? https : http;
    const headersObj: Record<string, string> = {};
    if (init.headers) {
      new Headers(init.headers).forEach((value, key) => {
        headersObj[key] = value;
      });
    }

    const req = mod.request(
      parsed,
      {
        method: init.method || "GET",
        headers: headersObj,
        family: 4,
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode || 500;
        const location = res.headers.location;
        if (location && [301, 302, 303, 307, 308].includes(status)) {
          res.resume();
          const nextUrl = new URL(location, parsed).toString();
          ipv4NodeRequest(nextUrl, { ...init, method: status === 303 ? "GET" : init.method }, timeoutMs)
            .then(resolve)
            .catch(reject);
          return;
        }

        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const bodyBuf = Buffer.concat(chunks);
          const outHeaders = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (Array.isArray(v)) outHeaders.set(k, v.join(", "));
            else if (typeof v === "string") outHeaders.set(k, v);
          }
          resolve(
            new Response(bodyBuf, {
              status,
              statusText: res.statusMessage || "",
              headers: outHeaders,
            })
          );
        });
      }
    );

    req.on("timeout", () => {
      req.destroy(Object.assign(new Error(`IPv4 request timed out after ${timeoutMs}ms`), { code: "ETIMEDOUT" }));
    });
    req.on("error", reject);

    if (init.body && typeof init.body === "string") {
      req.write(init.body);
    }
    req.end();
  });
}

export interface ServerFetchOptions {
  timeoutMs?: number;
  retries?: number;
  label?: string;
}

/**
 * Shared server-side fetch helper for S-Musix API routes:
 * - Forces IPv4-first DNS resolution
 * - Uses AbortSignal.timeout(timeoutMs) (default 10s)
 * - Logs real underlying err.cause (ETIMEDOUT, ENOTFOUND, TLS, etc.)
 * - Retries once on transient errors using pure IPv4 node:https fallback
 */
export async function serverFetch(
  url: string,
  init: RequestInit & { next?: { revalidate?: number } } = {},
  options: ServerFetchOptions = {}
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = options.retries ?? 1;
  const label = options.label || safeUrlLabel(url);

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      if (attempt === 0) {
        const signal = AbortSignal.timeout(timeoutMs);
        return await fetch(url, { ...init, signal });
      }
      // Retry via explicit IPv4-only node:https/http socket to bypass Windows undici IPv6 hangs
      return await ipv4NodeRequest(url, init, timeoutMs);
    } catch (err) {
      lastError = err;
      const details = extractErrorDetails(err);
      console.error(`[serverFetch:${label}] Attempt ${attempt + 1} failed:`, details);

      if (attempt >= maxRetries || !isTransientNetworkError(err)) {
        break;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Request failed for ${label}`);
}

function safeUrlLabel(raw: string): string {
  try {
    const u = new URL(raw);
    return `${u.hostname}${u.pathname}`;
  } catch {
    return "outbound";
  }
}

/**
 * Races an async operation against a hard millisecond cap, returning fallback on timeout/error.
 */
export async function withHardTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise.catch(() => fallback),
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
