import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function sdRoundedBox(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - (hw - r);
  const dy = Math.abs(py - cy) - (hh - r);
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - r;
}

function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function renderIcon(size, maskable = false) {
  const rgba = Buffer.alloc(size * size * 4);
  const pad = maskable ? 0.14 : 0.0;
  const bars = [
    { x: 0.25, h: 0.17, w: 0.064 },
    { x: 0.36, h: 0.40, w: 0.064 },
    { x: 0.47, h: 0.56, w: 0.064 },
    { x: 0.58, h: 0.35, w: 0.064 },
    { x: 0.69, h: 0.24, w: 0.064 },
    { x: 0.79, h: 0.10, w: 0.048 },
  ];

  const cornerR = maskable ? 0 : size * 0.22;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;

      let alpha = 1;
      if (!maskable) {
        const bgDist = sdRoundedBox(x + 0.5, y + 0.5, size / 2, size / 2, size / 2, size / 2, cornerR);
        alpha = clamp(0.5 - bgDist);
      }
      if (alpha <= 0) continue;

      // Obsidian gradient background
      const diag = (nx + ny) * 0.5;
      let r = lerp(17, 9, diag);
      let g = lerp(17, 9, diag);
      let b = lerp(24, 11, diag);

      // Ambient emerald + indigo radial glow
      const gd = Math.hypot(nx - 0.5, ny - 0.44);
      const emGlow = Math.exp(-gd * gd * 5.5) * 0.42;
      const inGlow = Math.exp(-(Math.hypot(nx - 0.65, ny - 0.62) ** 2) * 6.0) * 0.26;
      r = clamp(r / 255 + emGlow * (16 / 255) + inGlow * (99 / 255)) * 255;
      g = clamp(g / 255 + emGlow * (185 / 255) + inGlow * (102 / 255)) * 255;
      b = clamp(b / 255 + emGlow * (129 / 255) + inGlow * (241 / 255)) * 255;

      // Subtle inner ring border for non-maskable icons
      if (!maskable) {
        const ringDist = Math.abs(sdRoundedBox(x + 0.5, y + 0.5, size / 2, size / 2, size / 2 - size * 0.02, size / 2 - size * 0.02, cornerR * 0.92));
        const ringAlpha = clamp(1 - ringDist / (size * 0.012)) * 0.14;
        r = lerp(r, 255, ringAlpha);
        g = lerp(g, 255, ringAlpha);
        b = lerp(b, 255, ringAlpha);
      }

      // Soundwave bars (scaled inside safe zone if maskable)
      const sx = (nx - 0.5) / (1 - pad * 2) + 0.5;
      const sy = (ny - 0.5) / (1 - pad * 2) + 0.5;
      let barCoverage = 0;
      for (const bar of bars) {
        const d = sdRoundedBox(
          sx,
          sy,
          bar.x,
          0.5,
          bar.w / 2,
          bar.h / 2,
          bar.w / 2
        );
        const cov = clamp(0.5 - d * size * (1 - pad * 2));
        if (cov > barCoverage) barCoverage = cov;
      }

      if (barCoverage > 0) {
        const t = clamp((sx - 0.22) / 0.6);
        let br, bg, bb;
        if (t < 0.5) {
          const u = t * 2;
          br = lerp(52, 34, u);
          bg = lerp(211, 211, u);
          bb = lerp(153, 238, u);
        } else {
          const u = (t - 0.5) * 2;
          br = lerp(34, 129, u);
          bg = lerp(211, 140, u);
          bb = lerp(238, 248, u);
        }
        r = lerp(r, br, barCoverage);
        g = lerp(g, bg, barCoverage);
        b = lerp(b, bb, barCoverage);
      }

      rgba[idx] = Math.round(clamp(r, 0, 255));
      rgba[idx + 1] = Math.round(clamp(g, 0, 255));
      rgba[idx + 2] = Math.round(clamp(b, 0, 255));
      rgba[idx + 3] = Math.round(alpha * 255);
    }
  }

  return encodePng(size, size, rgba);
}

const outDir = path.resolve(process.cwd(), "public", "icons");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "icon-192.png"), renderIcon(192, false));
fs.writeFileSync(path.join(outDir, "icon-512.png"), renderIcon(512, false));
fs.writeFileSync(path.join(outDir, "icon-512-maskable.png"), renderIcon(512, true));
console.log("Generated PWA icons in", outDir);
