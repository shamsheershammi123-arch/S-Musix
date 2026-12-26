import { NextResponse, type NextRequest } from "next/server";
import {
  AUDIUS_APP_NAME,
  fetchAudiusJson,
  normalizeAudiusTrack,
  type AudiusTrackRaw,
} from "@/lib/api-clients";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("query")?.trim() || "";

  if (!query) {
    return NextResponse.json({ tracks: [] });
  }

  try {
    const params = new URLSearchParams({
      query,
      limit: "25",
      app_name: AUDIUS_APP_NAME,
    });
    const { data: json, host } = await fetchAudiusJson<{ data?: AudiusTrackRaw[] }>(
      `/tracks/search?${params.toString()}`,
      120
    );

    const tracks = (json.data || [])
      .map((raw) => normalizeAudiusTrack(raw, host))
      .filter((t): t is NonNullable<typeof t> => t !== null);

    return NextResponse.json({ tracks });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to search Audius tracks";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
