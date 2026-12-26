import { NextResponse, type NextRequest } from "next/server";
import {
  AUDIUS_APP_NAME,
  fetchAudiusJson,
  normalizeAudiusTrack,
  type AudiusTrackRaw,
} from "@/lib/api-clients";

const ALLOWED_TIMES = new Set(["week", "month", "allTime"]);

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawTime = searchParams.get("time") || "week";
    const time = ALLOWED_TIMES.has(rawTime) ? rawTime : "week";
    const genre = searchParams.get("genre")?.trim() || "";

    const params = new URLSearchParams({
      time,
      limit: "30",
      app_name: AUDIUS_APP_NAME,
    });
    if (genre && genre.toLowerCase() !== "all") {
      params.set("genre", genre);
    }

    const { data: json, host } = await fetchAudiusJson<{ data?: AudiusTrackRaw[] }>(
      `/tracks/trending?${params.toString()}`,
      300
    );

    const tracks = (json.data || [])
      .map((raw) => normalizeAudiusTrack(raw, host))
      .filter((t): t is NonNullable<typeof t> => t !== null);

    return NextResponse.json({ tracks });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load Audius trending tracks";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
