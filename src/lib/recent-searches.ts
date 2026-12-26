export const RECENT_SEARCHES_KEY = "s-musix:recentSearches";
const MAX_RECENT_SEARCHES = 10;

export function readRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

export function writeRecentSearches(list: string[]): string[] {
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
    if (cleaned.length >= MAX_RECENT_SEARCHES) break;
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(cleaned));
      window.dispatchEvent(new CustomEvent("smusix:recent-searches", { detail: cleaned }));
    } catch {
      // ignore storage errors
    }
  }
  return cleaned;
}

export function addRecentSearch(term: string): string[] {
  const clean = term.trim();
  if (!clean) return readRecentSearches();
  return writeRecentSearches([clean, ...readRecentSearches()]);
}

export function removeRecentSearch(term: string): string[] {
  const lower = term.trim().toLowerCase();
  return writeRecentSearches(
    readRecentSearches().filter((item) => item.toLowerCase() !== lower)
  );
}

export function clearAllRecentSearches(): string[] {
  return writeRecentSearches([]);
}
