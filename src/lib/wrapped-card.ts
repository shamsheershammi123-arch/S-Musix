import type { InsightsSummary } from "@/lib/insights";

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let clipped = text;
  while (clipped.length > 0 && ctx.measureText(`${clipped}…`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped}…`;
}

/**
 * Generates a vibrant 1080×1350 shareable PNG summary card directly on HTML5 <canvas>
 * and triggers an instant browser download.
 */
export async function downloadWrappedCard(
  insights: InsightsSummary,
  displayName: string
): Promise<boolean> {
  if (typeof document === "undefined") return false;

  const WIDTH = 1080;
  const HEIGHT = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  // Deep gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  bg.addColorStop(0, "#05070a");
  bg.addColorStop(0.45, "#0d111a");
  bg.addColorStop(1, "#090612");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Vibrant ambient radial orbs
  const orb1 = ctx.createRadialGradient(210, 190, 40, 210, 190, 460);
  orb1.addColorStop(0, "rgba(16, 185, 129, 0.42)");
  orb1.addColorStop(1, "rgba(16, 185, 129, 0)");
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const orb2 = ctx.createRadialGradient(890, 480, 30, 890, 480, 440);
  orb2.addColorStop(0, "rgba(99, 102, 241, 0.36)");
  orb2.addColorStop(1, "rgba(99, 102, 241, 0)");
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const orb3 = ctx.createRadialGradient(540, 1200, 60, 540, 1200, 520);
  orb3.addColorStop(0, "rgba(244, 63, 94, 0.24)");
  orb3.addColorStop(1, "rgba(244, 63, 94, 0)");
  ctx.fillStyle = orb3;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Outer card frame
  drawRoundedRect(ctx, 52, 52, WIDTH - 104, HEIGHT - 104, 48);
  ctx.fillStyle = "rgba(255, 255, 255, 0.035)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.stroke();

  // Brand header
  ctx.font = "800 34px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = "#34d399";
  ctx.fillText("S-MUSIX", 104, 140);

  ctx.font = "600 22px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = "#94a3b8";
  const tfLabel = insights.timeframeLabel.toUpperCase();
  const tfWidth = ctx.measureText(tfLabel).width;
  ctx.fillText(tfLabel, WIDTH - 104 - tfWidth, 138);

  // Display name & title
  ctx.font = "800 62px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.fillText("Your Wrapped", 104, 245);

  ctx.font = "500 30px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = "#cbd5e1";
  ctx.fillText(truncateText(ctx, displayName || "Music Lover", WIDTH - 220), 104, 298);

  // Persona Pill
  const personaText = `★  ${insights.persona.title.toUpperCase()}`;
  ctx.font = "700 22px system-ui, -apple-system, sans-serif";
  const pillW = Math.min(WIDTH - 208, ctx.measureText(personaText).width + 56);
  drawRoundedRect(ctx, 104, 336, pillW, 56, 28);
  const pillGrad = ctx.createLinearGradient(104, 336, 104 + pillW, 392);
  pillGrad.addColorStop(0, "rgba(52, 211, 153, 0.25)");
  pillGrad.addColorStop(1, "rgba(99, 102, 241, 0.25)");
  ctx.fillStyle = pillGrad;
  ctx.fill();
  ctx.strokeStyle = "rgba(52, 211, 153, 0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#a7f3d0";
  ctx.fillText(personaText, 132, 372);

  // Big KPI Grid (Minutes Listened / Plays / Streak)
  const statY = 442;
  const statH = 178;
  const gap = 24;
  const colW = (WIDTH - 208 - gap * 2) / 3;

  const stats = [
    { label: "MINUTES", value: insights.totalMinutes.toLocaleString(), color: "#34d399" },
    { label: "PLAYS", value: insights.totalTracksPlayed.toLocaleString(), color: "#818cf8" },
    { label: "DAY STREAK", value: String(insights.streakDays), color: "#fb7185" },
  ];

  stats.forEach((s, i) => {
    const x = 104 + i * (colW + gap);
    drawRoundedRect(ctx, x, statY, colW, statH, 30);
    ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
    ctx.stroke();

    ctx.font = "700 18px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText(s.label, x + 28, statY + 52);

    ctx.font = "800 62px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = s.color;
    ctx.fillText(truncateText(ctx, s.value, colW - 44), x + 28, statY + 132);
  });

  // Top Artist Spotlight Card
  const artistY = 664;
  drawRoundedRect(ctx, 104, artistY, WIDTH - 208, 160, 32);
  ctx.fillStyle = "rgba(16, 185, 129, 0.1)";
  ctx.fill();
  ctx.strokeStyle = "rgba(52, 211, 153, 0.35)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = "700 19px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = "#6ee7b7";
  ctx.fillText("TOP ARTIST", 140, artistY + 52);

  const topArtist = insights.topArtists[0];
  ctx.font = "800 50px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(
    truncateText(ctx, topArtist ? topArtist.name : "Keep Listening", WIDTH - 280),
    140,
    artistY + 118
  );

  // Top 3 Songs Card
  const songsY = 868;
  drawRoundedRect(ctx, 104, songsY, WIDTH - 208, 320, 32);
  ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = "700 19px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = "#94a3b8";
  ctx.fillText("TOP SONGS", 140, songsY + 54);

  const topThree = insights.topTracks.slice(0, 3);
  if (topThree.length === 0) {
    ctx.font = "500 28px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = "#64748b";
    ctx.fillText("Play tracks in S-Musix to unlock your top 3.", 140, songsY + 148);
  } else {
    topThree.forEach((item, idx) => {
      const rowY = songsY + 118 + idx * 78;
      ctx.font = "800 32px system-ui, -apple-system, sans-serif";
      ctx.fillStyle = idx === 0 ? "#34d399" : "#94a3b8";
      ctx.fillText(`${idx + 1}`, 142, rowY);

      ctx.font = "700 30px system-ui, -apple-system, sans-serif";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(truncateText(ctx, item.title, WIDTH - 380), 196, rowY - 4);

      ctx.font = "500 22px system-ui, -apple-system, sans-serif";
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(
        truncateText(ctx, `${item.artist}  ·  ${item.playCount} plays`, WIDTH - 380),
        196,
        rowY + 26
      );
    });
  }

  // Footer
  ctx.font = "600 22px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = "#64748b";
  ctx.fillText("Stream · Cloud · Live Radio · Jam", 104, 1252);

  const dateTag = new Date().toLocaleDateString([], { month: "short", year: "numeric" });
  const dateW = ctx.measureText(dateTag).width;
  ctx.fillText(dateTag, WIDTH - 104 - dateW, 1252);

  return new Promise<boolean>((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(false);
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `s-musix-wrapped-${insights.timeframe}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      resolve(true);
    }, "image/png");
  });
}
