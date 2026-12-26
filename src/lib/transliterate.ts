/**
 * Lightweight deterministic Unicode transliteration (romanization) for
 * Devanagari (Hindi/Marathi), Tamil, Telugu, and Kannada scripts.
 * Zero external APIs or rate limits required.
 */

const SCRIPT_MAPS: Array<{
  range: [number, number];
  vowels: Record<string, string>;
  matras: Record<string, string>;
  consonants: Record<string, string>;
  virama: string;
  extras: Record<string, string>;
}> = [
  // Devanagari (U+0900 - U+097F)
  {
    range: [0x0900, 0x097f],
    vowels: {
      अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo", ऋ: "ri",
      ए: "e", ऐ: "ai", ओ: "o", औ: "au",
    },
    matras: {
      "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri",
      "े": "e", "ै": "ai", "ो": "o", "ौ": "au",
    },
    consonants: {
      क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "ng",
      च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "ny",
      ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n",
      त: "t", थ: "th", द: "d", ध: "dh", न: "n",
      प: "p", फ: "ph", ब: "b", भ: "bh", म: "m",
      य: "y", र: "r", ल: "l", व: "v",
      श: "sh", ष: "sh", स: "s", ह: "h", ळ: "l",
      क़: "q", ख़: "kh", ग़: "gh", ज़: "z", ड़: "r", ढ़: "rh", फ़: "f",
    },
    virama: "्",
    extras: { "ं": "n", "ँ": "n", "ः": "h", "़": "", "।": ".", "॥": "." },
  },
  // Tamil (U+0B80 - U+0BFF)
  {
    range: [0x0b80, 0x0bff],
    vowels: {
      அ: "a", ஆ: "aa", இ: "i", ஈ: "ee", உ: "u", ஊ: "oo",
      எ: "e", ஏ: "ae", ஐ: "ai", ஒ: "o", ஓ: "oo", ஔ: "au",
    },
    matras: {
      "ா": "aa", "ி": "i", "ீ": "ee", "ு": "u", "ூ": "oo",
      "ெ": "e", "ே": "ae", "ை": "ai", "ொ": "o", "ோ": "oo", "ௌ": "au",
    },
    consonants: {
      க: "k", ங: "ng", ச: "ch", ஞ: "nj", ட: "t", ண: "n",
      த: "th", ந: "n", ப: "p", ம: "m", ய: "y", ர: "r",
      ல: "l", வ: "v", ழ: "zh", ள: "l", ற: "r", ன: "n",
      ஜ: "j", ஷ: "sh", ஸ: "s", ஹ: "h",
    },
    virama: "்",
    extras: { "ஃ": "h" },
  },
  // Telugu (U+0C00 - U+0C7F)
  {
    range: [0x0c00, 0x0c7f],
    vowels: {
      అ: "a", ఆ: "aa", ఇ: "i", ఈ: "ee", ఉ: "u", ఊ: "oo", ఋ: "ri",
      ఎ: "e", ఏ: "ae", ఐ: "ai", ఒ: "o", ఓ: "oo", ఔ: "au",
    },
    matras: {
      "ా": "aa", "ి": "i", "ీ": "ee", "ు": "u", "ూ": "oo", "ృ": "ri",
      "ె": "e", "ే": "ae", "ై": "ai", "ొ": "o", "ో": "oo", "ౌ": "au",
    },
    consonants: {
      క: "k", ఖ: "kh", గ: "g", ఘ: "gh", ఙ: "ng",
      చ: "ch", ఛ: "chh", జ: "j", ఝ: "jh", ఞ: "ny",
      ట: "t", ఠ: "th", డ: "d", ఢ: "dh", ణ: "n",
      త: "t", థ: "th", ద: "d", ధ: "dh", న: "n",
      ప: "p", ఫ: "ph", బ: "b", భ: "bh", మ: "m",
      య: "y", ర: "r", ల: "l", వ: "v",
      శ: "sh", ష: "sh", స: "s", హ: "h", ళ: "l", ఱ: "r",
    },
    virama: "్",
    extras: { "ం": "n", "ః": "h" },
  },
  // Kannada (U+0C80 - U+0CFF)
  {
    range: [0x0c80, 0x0cff],
    vowels: {
      ಅ: "a", ಆ: "aa", ಇ: "i", ಈ: "ee", ಉ: "u", ಊ: "oo", ಋ: "ri",
      ಎ: "e", ಏ: "ae", ಐ: "ai", ಒ: "o", ಓ: "oo", ಔ: "au",
    },
    matras: {
      "ಾ": "aa", "ಿ": "i", "ೀ": "ee", "ು": "u", "ೂ": "oo", "ೃ": "ri",
      "ೆ": "e", "ೇ": "ae", "ೈ": "ai", "ೊ": "o", "ೋ": "oo", "ೌ": "au",
    },
    consonants: {
      ಕ: "k", ಖ: "kh", ಗ: "g", ಘ: "gh", ಙ: "ng",
      ಚ: "ch", ಛ: "chh", ಜ: "j", ಝ: "jh", ಞ: "ny",
      ಟ: "t", ಠ: "th", ಡ: "d", ಢ: "dh", ಣ: "n",
      ತ: "t", ಥ: "th", ದ: "d", ಧ: "dh", ನ: "n",
      ಪ: "p", ಫ: "ph", ಬ: "b", ಭ: "bh", ಮ: "m",
      ಯ: "y", ರ: "r", ಲ: "l", ವ: "v",
      ಶ: "sh", ಷ: "sh", ಸ: "s", ಹ: "h", ಳ: "l", ಱ: "r",
    },
    virama: "್",
    extras: { "ಂ": "n", "ಃ": "h" },
  },
];

function findScriptMap(char: string) {
  const code = char.codePointAt(0);
  if (!code) return null;
  return SCRIPT_MAPS.find((m) => code >= m.range[0] && code <= m.range[1]) || null;
}

export function hasIndicScript(text: string): boolean {
  return /[\u0900-\u097F\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF]/.test(text);
}

export function hasNonLatinScript(text: string): boolean {
  return /[^\u0000-\u024F\s\d!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~♪’‘“”–—…]/.test(text);
}

export function transliterateToLatin(input: string): string {
  if (!input || !hasIndicScript(input)) return input;

  let out = "";
  const chars = Array.from(input);

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const map = findScriptMap(ch);
    if (!map) {
      out += ch;
      continue;
    }

    if (ch in map.vowels) {
      out += map.vowels[ch];
      continue;
    }

    if (ch in map.consonants) {
      const base = map.consonants[ch];
      const next = chars[i + 1];
      const next2 = chars[i + 2];

      // Handle nukta modifier if followed by combining mark
      if (next === "़" && (ch + next) in map.consonants) {
        out += map.consonants[ch + next];
        i += 1;
        if (next2 && next2 in map.matras) {
          out += map.matras[next2];
          i += 1;
        } else if (next2 === map.virama) {
          i += 1;
        } else {
          out += "a";
        }
        continue;
      }

      if (next === map.virama) {
        out += base;
        i += 1;
      } else if (next && next in map.matras) {
        out += base + map.matras[next];
        i += 1;
      } else {
        // Inherent schwa "a" (omit trailing schwa at word end in Devanagari for natural Hindi spelling)
        const isWordEnd = !next || /\s|[.,!?।॥]/.test(next);
        const isDevanagari = map.range[0] === 0x0900;
        out += isWordEnd && isDevanagari ? base : base + "a";
      }
      continue;
    }

    if (ch in map.matras) {
      out += map.matras[ch];
      continue;
    }

    if (ch in map.extras) {
      out += map.extras[ch];
      continue;
    }

    if (ch === map.virama) continue;
    out += ch;
  }

  return out;
}
