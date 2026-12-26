import { cleanTrackSeed } from "@/lib/clean-seed";
import { splitArtistCredits } from "@/lib/artists";

export type TasteLanguage =
  | "tamil"
  | "telugu"
  | "hindi"
  | "malayalam"
  | "kannada"
  | "punjabi"
  | "english"
  | "lofi";

export interface TasteChannelInfo {
  channelId: string;
  channelTitle: string;
  language?: TasteLanguage;
}

export interface TasteTrackSignal {
  id?: string;
  source?: string;
  externalId?: string;
  title?: string;
  artist?: string;
  channelId?: string;
  genre?: string;
  playedAt?: string;
}

export interface TasteChannelSignal {
  channelId: string;
  channelTitle?: string;
  playCount?: number;
  lastPlayedAt?: string;
}

export interface TasteBadge {
  type: "language" | "artist" | "channel";
  label: string;
  value: string;
}

export interface TasteProfile {
  languages: Array<{ language: TasteLanguage; weight: number }>;
  topArtists: string[];
  topChannels: TasteChannelSignal[];
  badges: TasteBadge[];
  devotionalOptIn: boolean;
  signature: string;
}

export const LANGUAGE_LABELS: Record<TasteLanguage, string> = {
  tamil: "Tamil",
  telugu: "Telugu",
  hindi: "Hindi",
  malayalam: "Malayalam",
  kannada: "Kannada",
  punjabi: "Punjabi",
  english: "English / Pop",
  lofi: "Indie / Lo-Fi",
};

/**
 * Live-verified official YouTube Music label / artist channel IDs.
 * Every UC... ID below was verified via YouTube Data API v3 (`channels.list?forHandle=` / `videos.list`).
 */
export const LANGUAGE_CHANNEL_MAP: Record<TasteLanguage, TasteChannelInfo[]> = {
  tamil: [
    { channelId: "UCLbdVvreihwZRL6kwuEUYsA", channelTitle: "Think Music India", language: "tamil" },
    { channelId: "UCTNtRdBAiZtHP9w7JinzfUg", channelTitle: "SonyMusicSouthVEVO", language: "tamil" },
    { channelId: "UC5rGGthSt-CQue8V0bj1bWg", channelTitle: "Divo Music", language: "tamil" },
    { channelId: "UCzee67JnEcuvjErRyWP3GpQ", channelTitle: "Saregama Tamil", language: "tamil" },
  ],
  telugu: [
    { channelId: "UCNApqoVYJbYSrni4YsbXzyQ", channelTitle: "Aditya Music", language: "telugu" },
    { channelId: "UCnJjcn5FrgrOEp5_N45ZLEQ", channelTitle: "T-Series Telugu", language: "telugu" },
    { channelId: "UCSXwEK86-OWEn_QF65X7c7Q", channelTitle: "Junglee Music Telugu", language: "telugu" },
    { channelId: "UCyhgNoFwssv3hG-gc29sEnw", channelTitle: "Lahari Music Telugu", language: "telugu" },
    { channelId: "UCWqyzn3cDkRDh3kRGWrIQwA", channelTitle: "Mango Music", language: "telugu" },
  ],
  hindi: [
    { channelId: "UCq-Fj5jknLsUf-MWSy4_brA", channelTitle: "T-Series", language: "hindi" },
    { channelId: "UC56gTxNs4f9xZ7Pa2i5xNzg", channelTitle: "Sony Music India", language: "hindi" },
    { channelId: "UCFFbwnve3yF62-tVXkTyHqg", channelTitle: "Zee Music Company", language: "hindi" },
    { channelId: "UCbTLwN10NoCU4WDzLf1JMOA", channelTitle: "YRF", language: "hindi" },
  ],
  malayalam: [
    { channelId: "UChRi1dpwnsZcIo1LSwzY0Iw", channelTitle: "Muzik247", language: "malayalam" },
    { channelId: "UCoRF8GByEjmM_yHwUGIDGyQ", channelTitle: "Saregama Malayalam", language: "malayalam" },
    { channelId: "UCyx6Udkt-zEqwEaoq-uWubQ", channelTitle: "Manorama Music", language: "malayalam" },
    { channelId: "UCAtehwA95bgdVT4c4Ukdbow", channelTitle: "Think Music Malayalam", language: "malayalam" },
  ],
  kannada: [
    { channelId: "UCLtCejNl8eAg4PO_9lf2TIg", channelTitle: "Anand Audio", language: "kannada" },
    { channelId: "UCGV2iOO3Rgw4we2lEekICjA", channelTitle: "Lahari Music Kannada", language: "kannada" },
    { channelId: "UCqCZrmMRMzOxMwdKtzeCNrw", channelTitle: "Paramvah Music", language: "kannada" },
  ],
  punjabi: [
    { channelId: "UCcvNYxWXR_5TjVK7cSCdW-g", channelTitle: "T-Series Apna Punjab", language: "punjabi" },
    { channelId: "UCOsyDsO5tIt-VZ1iwjdQmew", channelTitle: "Speed Records", language: "punjabi" },
    { channelId: "UC783dnzJqf2ghHp_pFLYbGA", channelTitle: "DM - Desi Melodies", language: "punjabi" },
    { channelId: "UCxQRUQmsAHA5GMAI4nddx_w", channelTitle: "White Hill Music", language: "punjabi" },
  ],
  english: [
    { channelId: "UCE4pdOAge35Ylr-DJgvllbQ", channelTitle: "Republic Records", language: "english" },
    { channelId: "UCe4LM_eKc9ywRmVuBm5pjQg", channelTitle: "Atlantic Records", language: "english" },
    { channelId: "UCaDg-AzpO2nKcCQ5ZaxHGSg", channelTitle: "Columbia Records", language: "english" },
    { channelId: "UCDj64sior23IP_7xLe8R7sg", channelTitle: "Warner Records", language: "english" },
    { channelId: "UC0WP5P-ufpRfjbNrmOWwLBQ", channelTitle: "The Weeknd", language: "english" },
    { channelId: "UC0C-w0YjGpqDXGB8IHb662A", channelTitle: "Ed Sheeran", language: "english" },
    { channelId: "UCPKWE1H6xhxwPlqUlKgHb_w", channelTitle: "Sabrina Carpenter", language: "english" },
  ],
  lofi: [
    { channelId: "UCSJ4gkVC6NrvII8umztf0Ow", channelTitle: "Lofi Girl", language: "lofi" },
    { channelId: "UCOxqgCwgOqC2lMqC5PYz_Dg", channelTitle: "Chillhop Music", language: "lofi" },
    { channelId: "UCXIyz409s7bNWVcM-vjfdVA", channelTitle: "Majestic Casual", language: "lofi" },
  ],
};

export const DEVOTIONAL_NOISE_REGEX =
  /\b(bhajan|aarti|arti|chalisa|mantra|stotra|stotram|suprabhatam|kirtan|devotional|bhakti|pravachan|namaz|naat|gospel\s+choir|hanuman|shiva\s+tandav|gayatri|sai\s+baba|nursery\s+rhyme|kids\s+song|cocomelon)\b/i;

export const NON_MUSIC_CLIP_REGEX =
  /\b(shorts|#shorts|teaser|trailer|promo|making\s+of|interview|reaction|behind\s+the\s+scenes|press\s+meet|audio\s+launch|event\s+highlights|glimpse|first\s+look|dialogue\s+promo|podcast|unboxing)\b/i;

// Channel names that represent record labels rather than individual performing artists
const LABEL_NAME_REGEX =
  /^(think music(?: india| malayalam)?|divo music|sony ?music(?: india| south| southvevo)?|t-series(?: telugu| apna punjab)?|zee music(?: company)?|aditya music|lahari music(?: telugu| kannada)?|saregama(?: tamil| telugu| malayalam| music)?|yrf|yash raj films|junglee music(?: telugu)?|mango music|anand audio|paramvah music|muzik247|manorama music|speed records|white hill music|dm\s*-\s*desi melodies|republic records|atlantic records|columbia records|warner records|interscope records|vevo|sun tv|lofi girl|chillhop music|majestic casual|various artists|unknown artist|youtube artist)$/i;

const LANGUAGE_PATTERNS: Array<{ language: TasteLanguage; pattern: RegExp; weight: number }> = [
  {
    language: "tamil",
    weight: 1.5,
    pattern:
      /\b(tamil|kollywood|think music|think indie|sonymusicsouth|sony music south|divo music|saregama tamil|sun tv|sai ?abhyankkar|anirudh|gv prakash|yuvan|harris jayaraj|hiphop tamizha|d\.?\s*imman|santhosh narayanan|paal dabba|oorum blood|pavazha malli|katchi sera|aasa kooda|dhanush|pradeep ranganathan|mamitha|ilayaraja|vijay antony|leon james|sam cs)\b/i,
  },
  {
    language: "telugu",
    weight: 1.5,
    pattern:
      /\b(telugu|tollywood|aditya music|t-series telugu|junglee music|lahari music telugu|mango music|saregama telugu|devi sri prasad|dsp|thaman|mm keeravani|m\.m\. keeravani|sid sriram|chuttamalle|devara|pushpa|kalki|hesam abdul wahab|bheems|ram miriyala|mangli|allu arjun|mahesh babu|prabhas)\b/i,
  },
  {
    language: "hindi",
    weight: 1.35,
    pattern:
      /\b(hindi|bollywood|t-series|zee music|sony music india|yrf|arijit|shreya ghoshal|pritam|vishal[- ]shekhar|amit trivedi|sachin[- ]jigar|jubin nautiyal|atif aslam|sunidhi|sonu nigam|badshah|armaan malik|a\.?\s*r\.?\s*rahman|darshan raval|vishal mishra|sachet|parampara|tanishk|neha kakkar|kesariya|tum hi ho)\b/i,
  },
  {
    language: "malayalam",
    weight: 1.5,
    pattern:
      /\b(malayalam|mollywood|muzik247|saregama malayalam|manorama music|think music malayalam|sushin shyam|vineeth sreenivasan|jakes bejoy|hesham|govind vasantha|shaan rahman|dabzee|illuminati|aavesham|manjummel|premam|mohanlal|mammootty|dulquer|fahadh)\b/i,
  },
  {
    language: "kannada",
    weight: 1.5,
    pattern:
      /\b(kannada|sandalwood|anand audio|lahari music kannada|paramvah|ravi basrur|charan raj|ajaneesh|arjun janya|vijay prakash|sanjith hegde|kgf|kantara|sapta sagaradaache)\b/i,
  },
  {
    language: "punjabi",
    weight: 1.4,
    pattern:
      /\b(punjabi|apna punjab|speed records|desi melodies|white hill|jass records|diljit|ap dhillon|karan aujla|sidhu moose|shubh|b praak|jaani|harrdy sandhu|guru randhawa|ammy virk|brown munde|excuses|softly)\b/i,
  },
  {
    language: "english",
    weight: 1.35,
    pattern:
      /\b(english|pop|r&b|hip[- ]hop|rap|ed sheeran|the weeknd|weeknd|sabrina carpenter|billie eilish|taylor swift|dua lipa|drake|kendrick|travis scott|post malone|bruno mars|coldplay|justin bieber|ariana grande|stormzy|charlie puth|olivia rodrigo|republic records|atlantic records|columbia records|warner records|interscope|vevo|shape of you|blinding lights|espresso)\b/i,
  },
  {
    language: "lofi",
    weight: 1.3,
    pattern:
      /\b(lo[- ]?fi|lofi|chillhop|indie chill|study beats|ambient|instrumental|sleep beats|cafe jazz|majestic casual|synthwave|vaporwave|downtempo|acoustic chill)\b/i,
  },
];

// Also map well-known verified channel IDs back to their language
const CHANNEL_ID_TO_LANGUAGE = new Map<string, TasteLanguage>();
for (const [lang, list] of Object.entries(LANGUAGE_CHANNEL_MAP) as Array<
  [TasteLanguage, TasteChannelInfo[]]
>) {
  for (const ch of list) {
    CHANNEL_ID_TO_LANGUAGE.set(ch.channelId, lang);
  }
}

export function isLabelChannelName(name: string): boolean {
  const clean = name.replace(/\s*-\s*topic$/i, "").replace(/vevo$/i, "").trim();
  return LABEL_NAME_REGEX.test(clean);
}

/**
 * Extracts likely performing artist names from a track title/artist pair,
 * skipping record-label channel names like "Think Music India" or "T-Series".
 */
export function extractArtistSignals(title: string, artist: string): string[] {
  const out: string[] = [];
  const push = (val: string) => {
    const clean = cleanTrackSeed(val, 28)
      .replace(/\s*-\s*topic$/i, "")
      .trim();
    if (clean.length < 2) return;
    if (isLabelChannelName(clean)) return;
    if (out.some((x) => x.toLowerCase() === clean.toLowerCase())) return;
    out.push(clean);
  };

  // Explicit @handles in YouTube titles (e.g. "@SaiAbhyankkar - Pavazha Malli")
  const handles = (title || "").match(/@([A-Za-z0-9._-]{3,30})/g) || [];
  for (const h of handles) {
    const stripped = h.slice(1).replace(/([a-z])([A-Z])/g, "$1 $2");
    push(stripped);
  }

  // Artist field if it is not a label channel
  for (const part of splitArtistCredits(artist)) {
    if (!isLabelChannelName(part)) push(part);
  }

  // Pipe-delimited credits in South Indian YouTube titles (e.g. "| Sai Abhyankkar | ...")
  if (title.includes("|")) {
    const segments = title.split("|").slice(1, 5);
    for (const seg of segments) {
      const cleaned = seg.replace(/@/g, "").trim();
      if (
        cleaned.length <= 36 &&
        /\b(sai ?abhyankkar|anirudh|gv prakash|yuvan|harris|santhosh narayanan|ar rahman|a\.r\. rahman|arijit|shreya|pritam|dsp|devi sri prasad|thaman|sushin shyam|diljit|karan aujla|ap dhillon|ed sheeran|the weeknd)\b/i.test(
          cleaned
        )
      ) {
        push(cleaned);
      }
    }
  }

  return out;
}

export function detectLanguagesInText(
  text: string,
  channelId?: string
): TasteLanguage[] {
  const hits = new Set<TasteLanguage>();
  if (channelId) {
    const mapped = CHANNEL_ID_TO_LANGUAGE.get(channelId);
    if (mapped) hits.add(mapped);
  }
  const haystack = text || "";
  for (const rule of LANGUAGE_PATTERNS) {
    if (rule.pattern.test(haystack)) {
      hits.add(rule.language);
    }
  }
  return Array.from(hits);
}

export function getRegionDefaultLanguages(region: string): TasteLanguage[] {
  switch ((region || "IN").toUpperCase()) {
    case "IN":
      return ["hindi", "telugu", "tamil"];
    case "US":
    case "GB":
      return ["english", "lofi"];
    case "KR":
    case "JP":
    case "GLOBAL":
    default:
      return ["english", "lofi"];
  }
}

export function buildTasteProfile(input: {
  recentTracks?: TasteTrackSignal[];
  recentSearches?: string[];
  topChannels?: TasteChannelSignal[];
  browsedLanguages?: string[];
  inferredLanguages?: string[];
  region?: string;
}): TasteProfile {
  const langWeights = new Map<TasteLanguage, number>();
  const artistScores = new Map<string, { label: string; score: number }>();
  const channelScores = new Map<string, TasteChannelSignal & { score: number }>();

  let devotionalHits = 0;

  const addLang = (lang: TasteLanguage, weight: number) => {
    langWeights.set(lang, (langWeights.get(lang) || 0) + weight);
  };

  const addArtist = (raw: string, weight: number) => {
    const clean = raw.trim();
    if (clean.length < 2 || isLabelChannelName(clean)) return;
    const key = clean.toLowerCase();
    const prev = artistScores.get(key);
    artistScores.set(key, {
      label: prev?.label || clean,
      score: (prev?.score || 0) + weight,
    });
  };

  const addChannel = (sig: TasteChannelSignal, weight: number) => {
    if (!sig.channelId || !/^UC[A-Za-z0-9_-]{18,}$/.test(sig.channelId)) return;
    const prev = channelScores.get(sig.channelId);
    channelScores.set(sig.channelId, {
      channelId: sig.channelId,
      channelTitle: sig.channelTitle || prev?.channelTitle || "YouTube Channel",
      playCount: Math.max(sig.playCount || 1, prev?.playCount || 0),
      lastPlayedAt: sig.lastPlayedAt || prev?.lastPlayedAt,
      score: (prev?.score || 0) + weight,
    });
    const mapped = CHANNEL_ID_TO_LANGUAGE.get(sig.channelId);
    if (mapped) addLang(mapped, weight * 0.7);
  };

  // 1. Recent tracks (weighted by recency)
  const tracks = (input.recentTracks || []).slice(0, 30);
  tracks.forEach((tr, idx) => {
    const recencyWeight = Math.max(0.45, 2.2 - idx * 0.08);
    const combined = `${tr.title || ""} ${tr.artist || ""} ${tr.genre || ""}`;
    if (DEVOTIONAL_NOISE_REGEX.test(combined)) devotionalHits += 1;

    const detected = detectLanguagesInText(combined, tr.channelId);
    for (const lang of detected) {
      addLang(lang, recencyWeight * 1.4);
    }

    for (const art of extractArtistSignals(tr.title || "", tr.artist || "")) {
      addArtist(art, recencyWeight * 1.3);
    }

    if (tr.channelId) {
      addChannel(
        { channelId: tr.channelId, channelTitle: tr.artist || "", lastPlayedAt: tr.playedAt },
        recencyWeight * 1.6
      );
    }
  });

  // 2. Recent searches
  const searches = (input.recentSearches || []).slice(0, 12);
  searches.forEach((q, idx) => {
    const weight = Math.max(0.4, 1.8 - idx * 0.12);
    if (DEVOTIONAL_NOISE_REGEX.test(q)) devotionalHits += 1;
    for (const lang of detectLanguagesInText(q)) {
      addLang(lang, weight * 1.2);
    }
    const cleaned = cleanTrackSeed(q, 28);
    if (
      cleaned.length >= 3 &&
      !isLabelChannelName(cleaned) &&
      !/\b(songs?|hits?|latest|music|video|audio|top|best|playlist|official|remix)\b/i.test(cleaned)
    ) {
      // Soft boost if search looks like an artist or song query
      addArtist(cleaned, weight * 0.55);
    }
  });

  // 3. Previously learned YouTube channels
  for (const ch of (input.topChannels || []).slice(0, 15)) {
    addChannel(ch, Math.min(4, 1 + (ch.playCount || 1) * 0.45));
  }

  // 4. Browsed regional languages from Discover
  for (const langStr of (input.browsedLanguages || []).slice(0, 6)) {
    const lower = langStr.toLowerCase();
    if (lower === "bollywood" || lower === "hindi") addLang("hindi", 0.9);
    else if (lower === "pop") addLang("english", 0.9);
    else if (
      lower === "tamil" ||
      lower === "telugu" ||
      lower === "malayalam" ||
      lower === "kannada" ||
      lower === "punjabi" ||
      lower === "lofi"
    ) {
      addLang(lower, 1.1);
    }
  }

  // 5. Explicit inferredLanguages hints (e.g. from API request overrides/tests)
  for (const langStr of input.inferredLanguages || []) {
    const norm = langStr.toLowerCase().trim() as TasteLanguage;
    if (norm in LANGUAGE_CHANNEL_MAP) {
      addLang(norm, 2.2);
    }
  }

  const sortedLanguages = Array.from(langWeights.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([language, weight]) => ({ language, weight: Number(weight.toFixed(2)) }));

  const finalLanguages =
    sortedLanguages.length > 0
      ? sortedLanguages.slice(0, 4)
      : getRegionDefaultLanguages(input.region || "IN").map((language, i) => ({
          language,
          weight: Number((1 - i * 0.2).toFixed(2)),
        }));

  const topArtists = Array.from(artistScores.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((x) => x.label);

  const topChannels = Array.from(channelScores.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map(({ channelId, channelTitle, playCount, lastPlayedAt }) => ({
      channelId,
      channelTitle,
      playCount,
      lastPlayedAt,
    }));

  // Build crisp tappable UI badges: up to 2 languages + up to 2 top artists
  const badges: TasteBadge[] = [];
  for (const item of finalLanguages.slice(0, 2)) {
    badges.push({
      type: "language",
      label: LANGUAGE_LABELS[item.language],
      value: item.language,
    });
  }
  for (const artist of topArtists.slice(0, 2)) {
    if (badges.some((b) => b.label.toLowerCase() === artist.toLowerCase())) continue;
    badges.push({
      type: "artist",
      label: artist,
      value: artist,
    });
  }

  const signature = [
    finalLanguages.map((l) => l.language).join(","),
    topArtists.slice(0, 3).join(",").toLowerCase(),
  ].join("|");

  return {
    languages: finalLanguages,
    topArtists,
    topChannels,
    badges,
    devotionalOptIn: devotionalHits >= 2,
    signature,
  };
}

/**
 * Picks up to `maxChannels` official + learned YouTube channels matched strictly to the taste profile.
 */
export function selectChannelsForProfile(
  profile: TasteProfile,
  filterTag?: string | null,
  maxChannels = 6
): TasteChannelInfo[] {
  const chosen: TasteChannelInfo[] = [];
  const seen = new Set<string>();

  const push = (ch: TasteChannelInfo) => {
    if (!ch.channelId || seen.has(ch.channelId) || chosen.length >= maxChannels) return;
    seen.add(ch.channelId);
    chosen.push(ch);
  };

  const normalizedFilter = (filterTag || "").trim().toLowerCase();
  if (normalizedFilter && normalizedFilter in LANGUAGE_CHANNEL_MAP) {
    const lang = normalizedFilter as TasteLanguage;
    for (const ch of LANGUAGE_CHANNEL_MAP[lang]) {
      push(ch);
    }
    // Also add any learned channels belonging to this language
    for (const ch of profile.topChannels) {
      if (CHANNEL_ID_TO_LANGUAGE.get(ch.channelId) === lang) {
        push({ channelId: ch.channelId, channelTitle: ch.channelTitle || "Channel", language: lang });
      }
    }
    return chosen;
  }

  // First include user's top learned channels (skip auto-generated "- Topic" only if we have label channels, keep max 2)
  const learnedNonTopic = profile.topChannels.filter(
    (c) => !/-\s*topic$/i.test(c.channelTitle || "")
  );
  for (const ch of learnedNonTopic.slice(0, 2)) {
    push({
      channelId: ch.channelId,
      channelTitle: ch.channelTitle || "Your Channel",
      language: CHANNEL_ID_TO_LANGUAGE.get(ch.channelId),
    });
  }

  // Then distribute official label channels across the user's weighted languages
  const langs = profile.languages.slice(0, 3);
  if (langs.length === 1) {
    for (const ch of LANGUAGE_CHANNEL_MAP[langs[0].language].slice(0, maxChannels)) {
      push(ch);
    }
  } else {
    // Round-robin across top languages, prioritizing the highest-weighted language first
    for (let round = 0; round < 3 && chosen.length < maxChannels; round++) {
      for (const item of langs) {
        const list = LANGUAGE_CHANNEL_MAP[item.language];
        if (list[round]) push(list[round]);
      }
    }
  }

  return chosen;
}

/**
 * Scores a candidate video against the user's taste profile & optional filter tag.
 * Used to filter generic trending charts and rank RSS/cache videos.
 */
export function scoreVideoForTaste(
  video: { title: string; artist: string; channelId?: string; durationSec?: number },
  profile: TasteProfile,
  filterTag?: string | null
): number {
  const combined = `${video.title} ${video.artist}`.toLowerCase();
  const haystack = `${video.title} ${video.artist}`;

  if (!profile.devotionalOptIn && DEVOTIONAL_NOISE_REGEX.test(haystack)) {
    return -100;
  }

  if (NON_MUSIC_CLIP_REGEX.test(haystack)) {
    return -50;
  }

  let score = 0;

  const langWeights = new Map(profile.languages.map((l) => [l.language, l.weight]));
  const detected = detectLanguagesInText(haystack, video.channelId);
  for (const lang of detected) {
    const w = langWeights.get(lang);
    if (w) score += 4 * Math.min(w, 3);
  }

  if (video.channelId) {
    if (profile.topChannels.some((c) => c.channelId === video.channelId)) {
      score += 8;
    }
    const chLang = CHANNEL_ID_TO_LANGUAGE.get(video.channelId);
    if (chLang && langWeights.has(chLang)) {
      score += 6;
    }
  }

  for (let i = 0; i < profile.topArtists.length; i++) {
    const artist = profile.topArtists[i].toLowerCase();
    if (artist.length >= 3 && combined.includes(artist)) {
      score += Math.max(4, 10 - i * 1.5);
    }
  }

  // Slight boost for full music videos & official audio
  if (/\b(official\s+(music\s+)?video|official\s+audio|video\s+song|lyric(?:al)?\s+video|music\s+video)\b/i.test(haystack)) {
    score += 2;
  }
  if (/\b(full\s+song|4k)\b/i.test(haystack)) {
    score += 1;
  }

  // Apply explicit tappable filterTag if user selected a taste badge
  const normFilter = (filterTag || "").trim().toLowerCase();
  if (normFilter) {
    if (normFilter in LANGUAGE_CHANNEL_MAP) {
      const fLang = normFilter as TasteLanguage;
      if (detected.includes(fLang)) score += 15;
      else score -= 12;
    } else if (combined.includes(normFilter)) {
      score += 18;
    } else {
      score -= 10;
    }
  }

  return score;
}
