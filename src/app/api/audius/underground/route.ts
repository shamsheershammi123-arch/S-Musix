import { NextResponse } from "next/server";
import {
  AUDIUS_APP_NAME,
  fetchAudiusJson,
  normalizeAudiusTrack,
  type AudiusTrackRaw,
} from "@/lib/api-clients";

export async function GET() {
  try {
    const params = new URLSearchParams({
      limit: "20",
      app_name: AUDIUS_APP_NAME,
    });
    const { data: json, host } = await fetchAudiusJson<{ data?: AudiusTrackRaw[] }>(
      `/tracks/trending/underground?${params.toString()}`,
      300
    );

    const tracks = (json.data || [])
      .map((raw) => normalizeAudiusTrack(raw, host))
      .filter((t): t is NonNullable<typeof t> => t !== null);

    return NextResponse.json({ tracks });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load underground tracks";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
