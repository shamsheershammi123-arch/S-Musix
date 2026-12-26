const PROTECTED_SINGLE_NAMES = [
  "A.R. Rahman",
  "A. R. Rahman",
  "R&B",
  "R & B",
  "D. Imman",
  "S.P. Balasubrahmanyam",
  "K.S. Chithra",
  "M.M. Keeravani",
];

/**
 * Splits multi-artist credit strings (e.g. "Jakes Bejoy, Armaan Malik & Shreya Ghoshal")
 * into individual clickable artist names while preserving initials like "A.R. Rahman".
 */
export function splitArtistCredits(raw: string | null | undefined): string[] {
  const input = (raw || "").trim();
  if (!input) return [];

  // Avoid splitting Audius / Radio / Generic labels
  if (
    input.toLowerCase() === "unknown artist" ||
    input.toLowerCase() === "live radio" ||
    input.toLowerCase() === "various artists"
  ) {
    return [input];
  }

  // Protect well-known names containing "&" or "."
  let working = input;
  const placeholders = new Map<string, string>();
  PROTECTED_SINGLE_NAMES.forEach((name, idx) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "gi");
    working = working.replace(regex, (match) => {
      const token = `__PROT_${idx}__`;
      placeholders.set(token, match);
      return token;
    });
  });

  // Remove trailing "- Topic" (YouTube Music art tracks)
  working = working.replace(/\s*-\s*topic$/i, "").trim();

  // Split on commas, ampersands, semicolons, slashes (spaced), feat./ft., with, and spaced "x"
  const parts = working
    .split(/\s*(?:,|;|&|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\bwith\b|\s+\/\s+|\s+x\s+|\s+×\s+)\s*/i)
    .map((p) => {
      let restored = p.trim();
      placeholders.forEach((orig, token) => {
        restored = restored.replace(token, orig);
      });
      return restored.replace(/^[(\[]+|[)\]]+$/g, "").trim();
    })
    .filter((p) => p.length > 0);

  // Deduplicate case-insensitively while preserving display casing
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const name of parts) {
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(name);
  }

  return unique.length > 0 ? unique : [input];
}

export function getArtistHref(name: string): string {
  return `/artist/${encodeURIComponent(name.trim())}`;
}

export function getAlbumHref(albumId: string): string {
  return `/album/${encodeURIComponent(albumId.trim())}`;
}
