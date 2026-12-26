import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: claimsData, error: authErr } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;

    if (authErr || !userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as { paths?: string[]; expiresIn?: number };
    const paths = Array.isArray(body.paths) ? body.paths : [];
    const expiresIn = Math.min(3600, Math.max(60, Number(body.expiresIn) || 3600));

    // Only allow minting signed URLs for paths inside the authenticated user's own folder
    const safePaths = paths
      .map((p) => (typeof p === "string" ? p.trim() : ""))
      .filter((p) => p.length > 0 && p.startsWith(`${userId}/`) && !p.includes(".."));

    if (safePaths.length === 0) {
      return NextResponse.json({ urls: {} });
    }

    const { data, error } = await supabase.storage
      .from("user-tracks")
      .createSignedUrls(safePaths, expiresIn);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const urls: Record<string, string> = {};
    for (const item of data || []) {
      if (item.path && item.signedUrl) {
        urls[item.path] = item.signedUrl;
      }
    }

    return NextResponse.json({ urls });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create signed URLs";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
