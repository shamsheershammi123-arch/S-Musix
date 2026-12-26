const NOISE_PHRASES = [
  /\bfull\s+video\s+song\b/gi,
  /\bofficial\s+music\s+video\b/gi,
  /\bofficial\s+lyric(?:al)?\s+video\b/gi,
  /\bofficial\s+video\b/gi,
  /\bofficial\s+audio\b/gi,
  /\bmovie\s+version\b/gi,
  /\blyrical\s+video\b/gi,
  /\bvideo\s+song\b/gi,
  /\bfull\s+song\b/gi,
  /\bfull\s+audio\b/gi,
  /\blyrical\b/gi,
  /\blyrics\b/gi,
  /\bthink\s+music\s+india\b/gi,
  /\bthink\s+music\b/gi,
  /\bdivo\s+music\b/gi,
  /\bt-series\b/gi,
  /\bsony\s+music(?:\s+india|\s+south)?\b/gi,
  /\blahari\s+music\b/gi,
  /\baditya\s+music\b/gi,
  /\bsaregama(?:\s+music)?\b/gi,
  /\b4k\s+video\b/gi,
  /\b4k\b/gi,
  /\bhd\b/gi,
  /\b-\s*topic\b/gi,
];

/**
 * Strips YouTube title noise, pipe suffixes, @handles, brackets like (From "...")
 * / [Official Video], label names, and trims cleanly to <= 40 chars.
 */
export function cleanTrackSeed(text: string | null | undefined, maxLen = 40): string {
  const raw = (text || "").trim();
  if (!raw) return "";

  // Drop everything after the first pipe "|"
  let working = raw.split("|")[0] || raw;

  // Strip @handles
  working = working.replace(/@[a-zA-Z0-9._-]+/g, " ");

  // Strip bracketed/parenthesized metadata such as (From "..."), [Official Video], etc.
  working = working.replace(/\([^)]*\)/g, " ").replace(/\[[^\]]*\]/g, " ");

  // Remove trailing/inline channel & version noise
  for (const pattern of NOISE_PHRASES) {
    working = working.replace(pattern, " ");
  }

  // Collapse punctuation separators & whitespace
  working = working
    .replace(/["""'•·_]+/g, " ")
    .replace(/\s*[-–—:]\s*$/g, "")
    .replace(/^\s*[-–—:]\s*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (!working) {
    // Fallback if entire string was inside brackets/pipes
    working = raw.split("|")[0].replace(/\s{2,}/g, " ").trim();
  }

  if (working.length <= maxLen) return working;

  const sliced = working.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace >= Math.floor(maxLen * 0.55) ? sliced.slice(0, lastSpace) : sliced).trim();
}
