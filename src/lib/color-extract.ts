/**
 * Samples a vibrant dominant accent color from cover art on the client.
 * Safely falls back to a deterministic HSL color derived from the track title/seed
 * whenever CORS blocks canvas readback or no image is present.
 */

const colorCache = new Map<string, string>();

export function fallbackAccentFromSeed(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const palette = [
    "16, 185, 129",  // emerald
    "99, 102, 241",  // indigo
    "14, 165, 233",  // sky
    "236, 72, 153",  // pink
    "168, 85, 247",  // purple
    "245, 158, 11",  // amber
    "20, 184, 166",  // teal
    "244, 63, 94",   // rose
  ];
  return palette[hash % palette.length];
}

export async function extractDominantColor(
  imageUrl: string | null | undefined,
  seed: string
): Promise<string> {
  const cacheKey = imageUrl || `seed:${seed}`;
  const cached = colorCache.get(cacheKey);
  if (cached) return cached;

  if (!imageUrl || typeof window === "undefined") {
    const fallback = fallbackAccentFromSeed(seed);
    colorCache.set(cacheKey, fallback);
    return fallback;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = window.setTimeout(() => {
      const fb = fallbackAccentFromSeed(seed);
      colorCache.set(cacheKey, fb);
      resolve(fb);
    }, 3000);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const size = 24;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw new Error("No 2d context");
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let weightSum = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 180) continue;

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

          // Ignore near-black and near-white pixels; weight vibrant tones higher
          if (lum < 0.12 || lum > 0.92) continue;
          const weight = 0.2 + sat * 1.8;
          rSum += r * weight;
          gSum += g * weight;
          bSum += b * weight;
          weightSum += weight;
        }

        if (weightSum < 1) {
          const fb = fallbackAccentFromSeed(seed);
          colorCache.set(cacheKey, fb);
          resolve(fb);
          return;
        }

        const r = Math.min(235, Math.max(45, Math.round(rSum / weightSum)));
        const g = Math.min(235, Math.max(45, Math.round(gSum / weightSum)));
        const b = Math.min(235, Math.max(45, Math.round(bSum / weightSum)));
        const rgb = `${r}, ${g}, ${b}`;
        colorCache.set(cacheKey, rgb);
        resolve(rgb);
      } catch {
        const fb = fallbackAccentFromSeed(seed);
        colorCache.set(cacheKey, fb);
        resolve(fb);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      const fb = fallbackAccentFromSeed(seed);
      colorCache.set(cacheKey, fb);
      resolve(fb);
    };

    img.src = imageUrl;
  });
}
