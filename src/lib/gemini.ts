import { fetchWithTimeout } from "@/lib/api-clients";

export const GEMINI_MODEL = "gemini-3.5-flash-lite";
export const GEMINI_FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.6-flash",
  "gemini-3.8-flash",
] as const;

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim() || "";
  if (!key || key.length < 20) return false;
  const lower = key.toLowerCase();
  if (lower.includes("your-gemini") || lower.includes("your_gemini") || lower.includes("placeholder")) {
    return false;
  }
  return true;
}

interface InteractionOutputPart {
  type?: string;
  text?: string;
}

interface InteractionStep {
  type?: string;
  content?: InteractionOutputPart[];
}

function extractJsonText(data: {
  output_text?: string;
  steps?: InteractionStep[];
  outputs?: InteractionOutputPart[];
}): string {
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }

  // Raw REST Interactions API returns `steps: [{ type: "model_output", content: [{ type: "text", text }] }]`
  const steps = Array.isArray(data.steps) ? data.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (step?.type !== "model_output" && step?.type === "thought") continue;
    const content = Array.isArray(step?.content) ? step.content : [];
    for (let j = content.length - 1; j >= 0; j--) {
      const part = content[j];
      if (part && typeof part.text === "string" && part.text.trim()) {
        return part.text.trim();
      }
    }
  }

  const outputs = Array.isArray(data.outputs) ? data.outputs : [];
  for (let i = outputs.length - 1; i >= 0; i--) {
    const part = outputs[i];
    if (part && typeof part.text === "string" && part.text.trim()) {
      return part.text.trim();
    }
  }
  return "";
}

/**
 * Calls the Gemini Interactions REST API with structured JSON schema output.
 * Tries fast Flash-Lite first and fails over cleanly on 429/503 spikes.
 * Keeps the API key in the x-goog-api-key header (never in query strings/logs).
 */
export async function callGeminiJson<T>(
  inputPrompt: string,
  schema: Record<string, unknown>,
  timeoutMs = 20000
): Promise<T | null> {
  if (!isGeminiConfigured()) return null;

  const apiKey = process.env.GEMINI_API_KEY!.trim();
  const deadline = Date.now() + timeoutMs;

  for (const model of GEMINI_FALLBACK_MODELS) {
    const remaining = deadline - Date.now();
    if (remaining < 1500) break;

    try {
      const res = await fetchWithTimeout(
        "https://generativelanguage.googleapis.com/v1beta/interactions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            model,
            input: inputPrompt,
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema,
            },
          }),
        },
        remaining
      );

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        console.error("[gemini] Interactions API error:", {
          model,
          status: res.status,
          detail: errText.slice(0, 240),
        });
        // Auth errors won't recover on another model
        if (res.status === 401 || res.status === 403) return null;
        // Retry next model on high-demand / rate-limit / missing model
        if (res.status === 503 || res.status === 429 || res.status === 404 || res.status === 500) {
          continue;
        }
        return null;
      }

      const data = (await res.json()) as {
        output_text?: string;
        steps?: InteractionStep[];
        outputs?: InteractionOutputPart[];
      };

      const rawText = extractJsonText(data);
      if (!rawText) {
        console.error("[gemini] Empty response text for model:", model);
        continue;
      }

      return JSON.parse(rawText) as T;
    } catch (err) {
      console.error("[gemini] Request failed:", {
        model,
        name: err instanceof Error ? err.name : typeof err,
      });
      // Try next fallback if time remains
    }
  }

  return null;
}
