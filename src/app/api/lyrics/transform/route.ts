import { NextResponse, type NextRequest } from "next/server";
import { fetchWithTimeout } from "@/lib/api-clients";
import { callGeminiJson, isGeminiConfigured } from "@/lib/gemini";
import { hasIndicScript, hasNonLatinScript, transliterateToLatin } from "@/lib/transliterate";
import type { LyricsTransformResponse } from "@/types/music";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const transformCache = new Map<string, { payload: LyricsTransformResponse; expiresAt: number }>();

function hashLines(lines: string[]): string {
  let h = 2166136261;
  const joined = lines.join("\n");
  for (let i = 0; i < joined.length; i++) {
    h ^= joined.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

async function translateLineMyMemory(
  text: string
): Promise<{ text: string; rateLimited: boolean }> {
  const trimmed = text.trim();
  if (!trimmed || trimmed === "♪") return { text, rateLimited: false };

  try {
    const url = new URL("https://api.mymemory.translated.net/get");
    url.searchParams.set("q", trimmed.slice(0, 450));
    url.searchParams.set("langpair", "autodetect|en");

    const res = await fetchWithTimeout(url.toString(), {}, 6000);
    if (res.status === 429) {
      return { text, rateLimited: true };
    }
    if (!res.ok) return { text, rateLimited: false };

    const json = (await res.json()) as {
      responseStatus?: number;
      quotaFinished?: boolean;
      responseData?: { translatedText?: string };
    };

    if (json.quotaFinished || json.responseStatus === 429) {
      return { text, rateLimited: true };
    }

    const translated = json.responseData?.translatedText?.trim();
    if (!translated || translated.toUpperCase().includes("MYMEMORY WARNING")) {
      return { text, rateLimited: true };
    }

    return { text: translated, rateLimited: false };
  } catch {
    return { text, rateLimited: false };
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      trackKey?: string;
      mode?: "romanized" | "english";
      lines?: string[];
    };

    const mode = body.mode === "romanized" ? "romanized" : "english";
    const lines = Array.isArray(body.lines)
      ? body.lines.map((l) => (typeof l === "string" ? l : "")).slice(0, 180)
      : [];
    const trackKey = (body.trackKey || "unknown").slice(0, 120);

    if (lines.length === 0) {
      return NextResponse.json({
        mode,
        engine: "original",
        lines: [],
      } satisfies LyricsTransformResponse);
    }

    const cacheKey = `${trackKey}:${mode}:${hashLines(lines)}`;
    const cached = transformCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return NextResponse.json(cached.payload);
    }

    // 1. Gemini AI (when GEMINI_API_KEY is configured) — strictly preserves line count & order
    if (isGeminiConfigured()) {
      const instruction =
        mode === "romanized"
          ? "Transliterate every lyric line into natural Latin script (romanized pronunciation). Keep English lines unchanged."
          : "Translate every lyric line into natural English while preserving poetic meaning. Keep lines already in English unchanged.";

      const result = await callGeminiJson<{ lines: string[] }>(
        `${instruction}\nReturn JSON {"lines": [...]} with EXACTLY ${lines.length} strings in the exact same order and 1-to-1 line alignment. Preserve empty strings and "♪" as-is.\nInput lines JSON:\n${JSON.stringify(lines)}`,
        {
          type: "object",
          properties: {
            lines: { type: "array", items: { type: "string" } },
          },
          required: ["lines"],
        },
        20000
      );

      if (result?.lines && Array.isArray(result.lines) && result.lines.length === lines.length) {
        const payload: LyricsTransformResponse = {
          mode,
          engine: "gemini",
          lines: result.lines.map((l, i) => (typeof l === "string" ? l : lines[i])),
        };
        transformCache.set(cacheKey, { payload, expiresAt: Date.now() + CACHE_TTL_MS });
        return NextResponse.json(payload);
      }
    }

    // 2. Free Fallback for Romanized: instant local Indic script-to-Latin transliteration
    if (mode === "romanized") {
      const hasIndic = lines.some(hasIndicScript);
      const out = lines.map((line) => transliterateToLatin(line));
      const payload: LyricsTransformResponse = {
        mode,
        engine: "transliterate",
        lines: out,
        notice: hasIndic
          ? "Local script-to-Latin transliteration"
          : "Already in Latin script — add GEMINI_API_KEY for non-Indic romanization",
      };
      transformCache.set(cacheKey, { payload, expiresAt: Date.now() + CACHE_TTL_MS });
      return NextResponse.json(payload);
    }

    // 3. Free Fallback for English: batched MyMemory translation with rate-limit handling
    const uniqueNonLatin = Array.from(
      new Set(lines.filter((l) => l.trim() && l.trim() !== "♪" && hasNonLatinScript(l)))
    ).slice(0, 35);

    if (uniqueNonLatin.length === 0) {
      const payload: LyricsTransformResponse = {
        mode,
        engine: "original",
        lines,
        notice: "Lyrics appear to already be in English.",
      };
      transformCache.set(cacheKey, { payload, expiresAt: Date.now() + CACHE_TTL_MS });
      return NextResponse.json(payload);
    }

    const translatedMap = new Map<string, string>();
    let hitRateLimit = false;
    const BATCH_SIZE = 4;

    for (let i = 0; i < uniqueNonLatin.length; i += BATCH_SIZE) {
      if (hitRateLimit) break;
      const batch = uniqueNonLatin.slice(i, i + BATCH_SIZE);
      const responses = await Promise.all(batch.map((l) => translateLineMyMemory(l)));
      batch.forEach((orig, idx) => {
        if (responses[idx].rateLimited) {
          hitRateLimit = true;
        } else {
          translatedMap.set(orig, responses[idx].text);
        }
      });
    }

    const out = lines.map((line) => translatedMap.get(line) ?? line);
    const payload: LyricsTransformResponse = {
      mode,
      engine: hitRateLimit && translatedMap.size === 0 ? "original" : "mymemory",
      lines: out,
      rateLimited: hitRateLimit,
      notice: hitRateLimit
        ? "MyMemory free quota rate-limited — showing available lines (add GEMINI_API_KEY for unlimited AI translation)."
        : "Translated via MyMemory (add GEMINI_API_KEY for poetic AI translations).",
    };

    if (!hitRateLimit) {
      transformCache.set(cacheKey, { payload, expiresAt: Date.now() + CACHE_TTL_MS });
    }
    return NextResponse.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Lyrics transform failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
