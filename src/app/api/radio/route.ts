import { NextResponse, type NextRequest } from "next/server";
import {
  fetchWithTimeout,
  normalizeRadioStation,
  type RadioStationRaw,
} from "@/lib/api-clients";

const RADIO_MIRRORS = [
  "https://de1.api.radio-browser.info",
  "https://fi1.api.radio-browser.info",
  "https://at1.api.radio-browser.info",
  "https://nl1.api.radio-browser.info",
];

async function fetchFromRadioMirrors(path: string): Promise<RadioStationRaw[]> {
  let lastError: unknown = null;
  for (const base of RADIO_MIRRORS) {
    try {
      const res = await fetchWithTimeout(
        `${base}${path}`,
        {
          headers: {
            Accept: "application/json",
            "User-Agent": "S-Musix/1.0",
          },
          next: { revalidate: 600 },
        },
        7500
      );
      if (!res.ok) {
        lastError = new Error(`Radio mirror ${base} returned ${res.status}`);
        continue;
      }
      const data = (await res.json()) as RadioStationRaw[];
      if (Array.isArray(data)) return data;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("All Radio Browser mirrors failed");
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q")?.trim() || "";
    const tag = searchParams.get("tag")?.trim() || "";
    const countryCode = searchParams.get("country")?.trim().toUpperCase() || "";

    let rawStations: RadioStationRaw[] = [];

    if (query || tag || countryCode) {
      const params = new URLSearchParams({
        order: "votes",
        reverse: "true",
        hidebroken: "true",
        is_https: "true",
        limit: "30",
      });
      if (query) params.set("name", query);
      if (tag && tag.toLowerCase() !== "all") params.set("tag", tag.toLowerCase());
      if (countryCode && countryCode !== "GLOBAL") params.set("countrycode", countryCode);

      rawStations = await fetchFromRadioMirrors(`/json/stations/search?${params.toString()}`);
      if (rawStations.length === 0 && (query || tag)) {
        // Retry without is_https filter in case valid regional stations are non-HTTPS
        params.delete("is_https");
        rawStations = await fetchFromRadioMirrors(`/json/stations/search?${params.toString()}`);
      }
    } else {
      // Default: blend top Indian stations and global top-voted stations
      const [inStations, globalStations] = await Promise.allSettled([
        fetchFromRadioMirrors(
          "/json/stations/search?countrycode=IN&tag=music&order=votes&reverse=true&hidebroken=true&is_https=true&limit=18"
        ),
        fetchFromRadioMirrors("/json/stations/topvote/30"),
      ]);

      const combined: RadioStationRaw[] = [];
      if (inStations.status === "fulfilled") combined.push(...inStations.value);
      if (globalStations.status === "fulfilled") combined.push(...globalStations.value);

      if (combined.length === 0) {
        throw new Error("Unable to reach Radio Browser stations right now");
      }

      const seen = new Set<string>();
      rawStations = combined.filter((st) => {
        if (!st?.stationuuid || seen.has(st.stationuuid)) return false;
        seen.add(st.stationuuid);
        return true;
      });
    }

    const tracks = rawStations
      .filter((st) => st.lastcheckok !== 0)
      .map(normalizeRadioStation)
      .filter((t): t is NonNullable<typeof t> => t !== null)
      // Prioritize HTTPS streams first to prevent mixed-content errors
      .sort((a, b) => {
        const aHttps = a.streamUrl.startsWith("https://") ? 1 : 0;
        const bHttps = b.streamUrl.startsWith("https://") ? 1 : 0;
        if (aHttps !== bHttps) return bHttps - aHttps;
        return (b.favoriteCount || 0) - (a.favoriteCount || 0);
      })
      .slice(0, 36);

    return NextResponse.json({ tracks });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load radio stations";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
