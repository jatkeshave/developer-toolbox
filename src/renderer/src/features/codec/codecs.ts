export type CodecCategory = 'bases' | 'web' | 'ciphers' | 'case-text' | 'unicode-styles'

export interface CodecOptions {
  caesarShift?: number
}

export interface CodecMethod {
  id: string
  order: number
  name: string
  description: string
  example: string
  category: CodecCategory
  encode: (input: string, options?: CodecOptions) => string
  decode: (input: string, options?: CodecOptions) => string
}

export const CODEC_CATEGORIES: ReadonlyArray<{ id: CodecCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'bases', label: 'Bases' },
  { id: 'web', label: 'Web & Data' },
  { id: 'ciphers', label: 'Ciphers & Codes' },
  { id: 'case-text', label: 'Case & Text' },
  { id: 'unicode-styles', label: 'Unicode & Styles' }
]

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder('utf-8', { fatal: false })

function encodeUtf8Bytes(input: string): Uint8Array {
  return textEncoder.encode(input)
}

function decodeUtf8Bytes(bytes: Uint8Array): string {
  return textDecoder.decode(bytes)
}

function rotateAsciiLetter(char: string, shift: number): string {
  const code = char.charCodeAt(0)
  const normalized = ((shift % 26) + 26) % 26
  if (code >= 65 && code <= 90) {
    return String.fromCharCode(((code - 65 + normalized) % 26) + 65)
  }
  if (code >= 97 && code <= 122) {
    return String.fromCharCode(((code - 97 + normalized) % 26) + 97)
  }
  return char
}

function rotateText(input: string, shift: number): string {
  let out = ''
  for (let i = 0; i < input.length; i += 1) {
    out += rotateAsciiLetter(input[i], shift)
  }
  return out
}

// Character translation tables matching APK j6.l (Upside down, Superscript, Subscript)
const NORMAL_CHARS = "abcdefghijklmnopqrstuvwxyz_,;.?!/\\'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
const FLIPPED_CHARS =
  "\u0250q\u0254p\u01dd\u025fb\u0265\u0131\u027e\u029el\u026fuodb\u0279s\u0287n\u028c\u028dx\u028ez\u203e'\u061b\u02d9\u00bf\u00a1/\\,\u2200q\u03fd\u15e1\u018e\u2132\u0183HI\u017f\u029e\u02e5WNO\u0500\u1f49\u1d1aS\u22a5\u2229\u039bMX\u028eZ0\u0196\u1105\u0190\u3123\u03db9\u312586"
const SUPER_CHARS =
  "\u1d43\u1d47\u1d9c\u1d48\u1d49\u1da0\u1d4d\u02b0\u2071\u02b2\u1d4f\u02e1\u1d50\u207f\u1d52\u1d56q\u02b3\u02e2\u1d57\u1d58\u1d5b\u02b7\u02e3\u02b8\u1dbb_,;.?!/\\'\u1d2c\u1d2e\u1d9c\u1d30\u1d31\u1da0\u1d33\u1d34\u1d35\u1d36\u1d37\u1d38\u1d39\u1d3a\u1d3c\u1d3eQ\u1d3f\u02e2\u1d40\u1d41\u2c7d\u1d42\u02e3\u02b8\u1dbb\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079"
const SUB_CHARS =
  "\u2090bcd\u2091fg\u2095\u1d62\u2c7c\u2096\u2097\u2098\u2099\u2092\u209aq\u1d63\u209b\u209c\u1d64\u1d65w\u2093yz_,;.?!/\\'\u2090BCD\u2091FG\u2095\u1d62\u2c7c\u2096\u2097\u2098\u2099\u2092\u209aQ\u1d63\u209b\u209c\u1d64\u1d65W\u2093YZ\u2080\u2081\u2082\u2083\u2084\u2085\u2086\u2087\u2088\u2089"

function translateChars(input: string, fromTable: string, toTable: string): string {
  const fromList = Array.from(fromTable)
  const toList = Array.from(toTable)
  const map = new Map<string, string>()
  for (let i = 0; i < fromList.length && i < toList.length; i += 1) {
    if (!map.has(fromList[i])) {
      map.set(fromList[i], toList[i])
    }
  }
  return Array.from(input)
    .map((ch) => map.get(ch) ?? ch)
    .join('')
}

// International Morse Code (j6.f)
const MORSE_ENCODE_MAP: Record<string, string> = {
  a: '.-',
  b: '-...',
  c: '-.-.',
  d: '-..',
  e: '.',
  f: '..-.',
  g: '--.',
  h: '....',
  i: '..',
  j: '.---',
  k: '-.-',
  l: '.-..',
  m: '--',
  n: '-.',
  o: '---',
  p: '.--.',
  q: '--.-',
  r: '.-.',
  s: '...',
  t: '-',
  u: '..-',
  v: '...-',
  w: '.--',
  x: '-..-',
  y: '-.--',
  z: '--..',
  ' ': '/',
  '0': '-----',
  '1': '.----',
  '2': '..---',
  '3': '...--',
  '4': '....-',
  '5': '.....',
  '6': '-....',
  '7': '--...',
  '8': '---..',
  '9': '----.'
}

const MORSE_DECODE_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(MORSE_ENCODE_MAP).map(([char, code]) => [code, char])
)

// Zalgo combining diacritics (j6.l)
const ZALGO_UP = [
  781, 782, 772, 773, 831, 785, 774, 784, 850, 855, 849, 775, 776, 778, 834, 835, 836, 842, 843,
  844, 771, 770, 780, 848, 768, 769, 779, 783, 786, 787, 788, 829, 777, 867, 868, 869, 870, 871,
  872, 873, 874, 875, 876, 877, 878, 879, 830, 859, 838, 794
]
const ZALGO_DOWN = [
  790, 791, 792, 793, 796, 797, 798, 799, 800, 804, 805, 806, 809, 810, 811, 812, 813, 814, 815,
  816, 817, 818, 819, 825, 826, 827, 828, 837, 839, 840, 841, 845, 846, 851, 852, 853, 854, 857,
  858, 803
]
const ZALGO_MID = [
  789, 795, 832, 833, 856, 801, 802, 807, 808, 820, 821, 822, 847, 860, 861, 862, 863, 864, 866,
  824, 823, 865, 1161
]
const ZALGO_ALL_SET = new Set<number>([...ZALGO_UP, ...ZALGO_DOWN, ...ZALGO_MID])

function nextSeed(state: number): number {
  return (Math.imul(state, 1664525) + 1013904223) >>> 0
}

function encodeZalgo(input: string, level: 'mini' | 'normal' | 'big'): string {
  if (!input) return ''
  let seed = level === 'mini' ? 101 : level === 'normal' ? 202 : 303
  const chars = Array.from(input)
  let out = ''

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i]
    const cp = ch.codePointAt(0) ?? 0
    if (ZALGO_ALL_SET.has(cp)) continue
    out += ch
    if (/\s/.test(ch)) continue

    seed = nextSeed(seed ^ ((i + 1) * 31) ^ cp)
    const upCount =
      level === 'mini' ? seed % 3 : level === 'normal' ? (seed % 4) + 1 : (seed % 7) + 3
    seed = nextSeed(seed)
    const midCount = level === 'mini' ? seed % 2 : level === 'normal' ? seed % 3 : (seed % 3) + 1
    seed = nextSeed(seed)
    const downCount =
      level === 'mini' ? seed % 3 : level === 'normal' ? (seed % 4) + 1 : (seed % 7) + 3

    for (let j = 0; j < upCount; j += 1) {
      seed = nextSeed(seed)
      out += String.fromCharCode(ZALGO_UP[seed % ZALGO_UP.length])
    }
    for (let j = 0; j < midCount; j += 1) {
      seed = nextSeed(seed)
      out += String.fromCharCode(ZALGO_MID[seed % ZALGO_MID.length])
    }
    for (let j = 0; j < downCount; j += 1) {
      seed = nextSeed(seed)
      out += String.fromCharCode(ZALGO_DOWN[seed % ZALGO_DOWN.length])
    }
  }
  return out
}

function decodeZalgo(input: string): string {
  return Array.from(input)
    .filter((ch) => {
      const cp = ch.codePointAt(0) ?? 0
      return !ZALGO_ALL_SET.has(cp)
    })
    .join('')
    .replace(/\p{Mn}/gu, '')
}

// Base32 (RFC 4648)
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function encodeBase32(input: string): string {
  if (!input) return ''
  const bytes = encodeUtf8Bytes(input)
  let bits = 0
  let value = 0
  let out = ''

  for (let i = 0; i < bytes.length; i += 1) {
    value = (value << 8) | bytes[i]
    bits += 8
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31]
  }
  while (out.length % 8 !== 0) {
    out += '='
  }
  return out
}

function decodeBase32(input: string): string {
  const cleaned = input.replace(/[\s=]+/g, '').toUpperCase()
  if (!cleaned) return ''
  let bits = 0
  let value = 0
  const bytes: number[] = []

  for (let i = 0; i < cleaned.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i])
    if (idx === -1) return input
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return decodeUtf8Bytes(new Uint8Array(bytes))
}

// Base64 (UTF-8 safe)
function encodeBase64(input: string): string {
  if (!input) return ''
  const bytes = encodeUtf8Bytes(input)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

function decodeBase64(input: string): string {
  const trimmed = input.trim().replace(/\s+/g, '')
  if (!trimmed) return ''
  try {
    const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/')
    const padLen = (4 - (normalized.length % 4)) % 4
    const padded = normalized + '='.repeat(padLen)
    const binary = atob(padded)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i)
    }
    return decodeUtf8Bytes(bytes)
  } catch {
    return input
  }
}

// Base85 / Ascii85 (j6.l case 4)
function encodeBase85(input: string): string {
  if (!input) return ''
  const bytes = encodeUtf8Bytes(input)
  let out = ''

  for (let i = 0; i < bytes.length; i += 4) {
    const chunkLen = Math.min(4, bytes.length - i)
    let val = 0n
    for (let j = 0; j < chunkLen; j += 1) {
      val = (val << 8n) | BigInt(bytes[i + j])
    }
    for (let j = chunkLen; j < 4; j += 1) {
      val <<= 8n
    }
    if (val === 0n && chunkLen === 4) {
      out += 'z'
    } else {
      const chars = new Array<string>(5)
      for (let k = 4; k >= 0; k -= 1) {
        chars[k] = String.fromCharCode(Number(val % 85n) + 33)
        val /= 85n
      }
      out += chars.slice(0, chunkLen + 1).join('')
    }
  }
  return out
}

function decodeBase85(input: string): string {
  let body = input.trim()
  if (body.startsWith('<~') && body.endsWith('~>') && body.length >= 4) {
    body = body.slice(2, -2)
  }
  if (!body) return ''

  const bytes: number[] = []
  let i = 0
  while (i < body.length) {
    if (body[i] === 'z') {
      bytes.push(0, 0, 0, 0)
      i += 1
      continue
    }

    let val = 0n
    let count = 0
    while (count < 5 && i < body.length) {
      const ch = body[i]
      if (ch === 'z') break
      const code = ch.charCodeAt(0)
      if (code >= 33 && code <= 117) {
        val = val * 85n + BigInt(code - 33)
        count += 1
      }
      i += 1
    }

    if (count > 1) {
      const outLen = count - 1
      for (let j = count; j < 5; j += 1) {
        val = val * 85n + 84n
      }
      const block = [
        Number((val >> 24n) & 255n),
        Number((val >> 16n) & 255n),
        Number((val >> 8n) & 255n),
        Number(val & 255n)
      ]
      for (let j = 0; j < outLen; j += 1) {
        bytes.push(block[j])
      }
    }
  }
  return decodeUtf8Bytes(new Uint8Array(bytes))
}

// NATO Phonetic Alphabet (j6.h)
const NATO_ENCODE_MAP: Record<string, string> = {
  A: 'Alpha',
  B: 'Bravo',
  C: 'Charlie',
  D: 'Delta',
  E: 'Echo',
  F: 'Foxtrot',
  G: 'Golf',
  H: 'Hotel',
  I: 'India',
  J: 'Juliet',
  K: 'Kilo',
  L: 'Lima',
  M: 'Mike',
  N: 'November',
  O: 'Oscar',
  P: 'Papa',
  Q: 'Quebec',
  R: 'Romeo',
  S: 'Sierra',
  T: 'Tango',
  U: 'Uniform',
  V: 'Victor',
  W: 'Whiskey',
  X: 'X-ray',
  Y: 'Yankee',
  Z: 'Zulu',
  '0': 'Zero',
  '1': 'One',
  '2': 'Two',
  '3': 'Three',
  '4': 'Four',
  '5': 'Five',
  '6': 'Six',
  '7': 'Seven',
  '8': 'Eight',
  '9': 'Nine',
  '-': 'Dash',
  '.': 'Period'
}

const NATO_DECODE_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(NATO_ENCODE_MAP).map(([char, word]) => [word.toLowerCase(), char])
)

// Wingdings symbol map (exact 68-entry table from j6.k)
const WINGDING_KEYS = [
  '!',
  '"',
  '#',
  '$',
  '%',
  '&',
  "'",
  '(',
  ')',
  '*',
  '+',
  ',',
  '-',
  '.',
  '/',
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  ':',
  ';',
  '<',
  '=',
  '>',
  '?',
  '@',
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
  '[',
  ']',
  '^',
  '_',
  '`',
  '{',
  '|',
  '}',
  '~',
  ' '
] as const

const WINGDING_CODEPOINTS = [
  9999, 9986, 9985, 128083, 128365, 128366, 128367, 9742, 9990, 128386, 128387, 128234, 128235,
  128236, 128237, 128193, 128194, 128196, 128463, 128464, 128452, 8987, 128430, 128432, 128434,
  128435, 128436, 128427, 128428, 9991, 9997, 128398, 9996, 128076, 128077, 128078, 9756, 9758,
  9757, 9759, 9995, 9786, 128528, 9785, 128163, 9760, 9872, 127985, 9992, 9788, 128167, 10052,
  128326, 10014, 128328, 10016, 10017, 9770, 9775, 9784, 9800, 9801, 9802, 10048, 10047, 10077,
  10078, 32
] as const

const WINGDING_ENCODE_MAP = new Map<string, string>()
const WINGDING_DECODE_MAP = new Map<string, string>()
for (let i = 0; i < WINGDING_KEYS.length; i += 1) {
  const sym = String.fromCodePoint(WINGDING_CODEPOINTS[i])
  WINGDING_ENCODE_MAP.set(WINGDING_KEYS[i], sym)
  WINGDING_DECODE_MAP.set(sym, WINGDING_KEYS[i])
}
// Secondary aliases for the APK display example (✌📁🗏)
WINGDING_DECODE_MAP.set(String.fromCodePoint(0x1f4c1), 'B')
WINGDING_DECODE_MAP.set(String.fromCodePoint(0x1f5cf), 'C')

// HTML Entity (exact 24 named entities from j6.d)
const HTML_ENCODE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '\u00a0': '&nbsp;',
  '©': '&copy;',
  '®': '&reg;',
  '™': '&trade;',
  '€': '&euro;',
  '£': '&pound;',
  '¥': '&yen;',
  '¢': '&cent;',
  '§': '&sect;',
  '°': '&deg;',
  '±': '&plusmn;',
  '×': '&times;',
  '÷': '&divide;',
  '«': '&laquo;',
  '»': '&raquo;',
  '–': '&ndash;',
  '—': '&mdash;',
  '•': '&bull;',
  '…': '&hellip;'
}

const HTML_DECODE_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(HTML_ENCODE_MAP).map(([char, entity]) => [entity.slice(1, -1), char])
)

// Braille (j6.l case 6)
const BRAILLE_LETTERS =
  '\u2801\u2803\u2809\u2819\u2811\u280b\u281b\u2813\u280a\u281a\u2805\u2807\u280d\u281d\u2815\u280f\u281f\u2817\u280e\u281e\u2825\u2827\u283a\u282d\u283d\u2835'
const BRAILLE_DIGITS = '\u281a\u2801\u2803\u2809\u2819\u2811\u280b\u281b\u2813\u280a'
const BRAILLE_CAP_SIGN = '\u2820'
const BRAILLE_NUM_SIGN = '\u283c'

// Leetspeak (j6.e)
const LEET_ENCODE_MAP: Record<string, string> = {
  a: '4',
  b: '8',
  e: '3',
  g: '9',
  i: '1',
  o: '0',
  s: '5',
  t: '7',
  z: '2'
}

const LEET_DECODE_ENTRIES: ReadonlyArray<readonly [string, string]> = [
  ['\\/\\/', 'w'],
  ['|\\/|', 'm'],
  ['/\\/\\', 'm'],
  ['|-|', 'h'],
  ['|\\|', 'n'],
  ['/\\/', 'n'],
  ['(_)', 'u'],
  ['|_|', 'u'],
  ['vv', 'w'],
  ['\\/', 'v'],
  ['|/', 'v'],
  ['><', 'x'],
  [')(', 'x'],
  ['4', 'a'],
  ['@', 'a'],
  ['8', 'b'],
  ['3', 'e'],
  ['9', 'g'],
  ['6', 'g'],
  ['#', 'h'],
  ['1', 'i'],
  ['!', 'i'],
  ['0', 'o'],
  ['5', 's'],
  ['$', 's'],
  ['7', 't'],
  ['+', 't'],
  ['2', 'z']
]

// Pig Latin (j6.i)
function applyPigLatinCase(word: string, wasCapFirst: boolean, wasAllCaps: boolean): string {
  if (!word) return word
  if (wasAllCaps) return word.toUpperCase()
  if (wasCapFirst) return word[0].toUpperCase() + word.slice(1)
  return word
}

export const CODEC_METHODS: readonly CodecMethod[] = [
  {
    id: 'ascii',
    order: 1,
    name: 'Ascii',
    description: 'Converts characters to/from ASCII decimal codes (0–127)',
    example: 'H → 72, i → 105',
    category: 'bases',
    encode: (input: string): string => {
      if (!input) return ''
      return Array.from(input)
        .map((ch) => String(ch.codePointAt(0) ?? 0))
        .join(' ')
    },
    decode: (input: string): string => {
      const trimmed = input.trim()
      if (!trimmed) return ''
      return trimmed
        .split(/\s+/)
        .map((token) => {
          const clean = token.replace(/,$/, '')
          if (/^\d+$/.test(clean)) {
            const code = Number.parseInt(clean, 10)
            if (code >= 0 && code <= 0x10ffff) {
              return String.fromCodePoint(code)
            }
          }
          return token
        })
        .join('')
    }
  },
  {
    id: 'binary',
    order: 2,
    name: 'Binary',
    description: 'Converts text to 8-bit binary representation (base-2)',
    example: 'Hi → 01001000 01101001',
    category: 'bases',
    encode: (input: string): string => {
      if (!input) return ''
      return Array.from(encodeUtf8Bytes(input))
        .map((byte) => byte.toString(2).padStart(8, '0'))
        .join(' ')
    },
    decode: (input: string): string => {
      const trimmed = input.trim()
      if (!trimmed) return ''
      const tokens = trimmed.split(/\s+/)
      const allBytes = tokens.every((t) => /^[01]+$/.test(t) && Number.parseInt(t, 2) <= 255)
      if (allBytes) {
        return decodeUtf8Bytes(Uint8Array.from(tokens.map((t) => Number.parseInt(t, 2))))
      }
      return tokens
        .map((t) => {
          if (/^[01]+$/.test(t)) {
            const code = Number.parseInt(t, 2)
            if (code >= 0 && code <= 0x10ffff) return String.fromCodePoint(code)
          }
          return t
        })
        .join('')
    }
  },
  {
    id: 'hex',
    order: 3,
    name: 'Hex',
    description: 'Converts bytes to hexadecimal notation (base-16, 0–9A–F)',
    example: 'Hi → 48 69',
    category: 'bases',
    encode: (input: string): string => {
      if (!input) return ''
      return Array.from(encodeUtf8Bytes(input))
        .map((byte) => byte.toString(16).toUpperCase().padStart(2, '0'))
        .join(' ')
    },
    decode: (input: string): string => {
      const trimmed = input.trim()
      if (!trimmed) return ''
      const tokens = trimmed.split(/\s+/)
      if (tokens.length === 1 && /^(?:0x)?[0-9a-fA-F]+$/.test(tokens[0])) {
        const raw = tokens[0].replace(/^0x/i, '')
        if (raw.length > 2 && raw.length % 2 === 0) {
          const bytes = new Uint8Array(raw.length / 2)
          for (let i = 0; i < raw.length; i += 2) {
            bytes[i / 2] = Number.parseInt(raw.slice(i, i + 2), 16)
          }
          return decodeUtf8Bytes(bytes)
        }
      }
      const parsedBytes = tokens.map((t) => {
        const clean = t.replace(/^0x/i, '')
        return /^[0-9a-fA-F]{1,2}$/.test(clean) ? Number.parseInt(clean, 16) : null
      })
      if (parsedBytes.every((b): b is number => b !== null)) {
        return decodeUtf8Bytes(Uint8Array.from(parsedBytes))
      }
      return tokens
        .map((t) => {
          const clean = t.replace(/^0x/i, '')
          if (/^[0-9a-fA-F]+$/.test(clean)) {
            const cp = Number.parseInt(clean, 16)
            if (cp >= 0 && cp <= 0x10ffff) return String.fromCodePoint(cp)
          }
          return t
        })
        .join('')
    }
  },
  {
    id: 'octal',
    order: 4,
    name: 'Octal',
    description: 'Converts bytes to octal notation (base-8, 0–7)',
    example: 'Hi → 110 151',
    category: 'bases',
    encode: (input: string): string => {
      if (!input) return ''
      return Array.from(encodeUtf8Bytes(input))
        .map((byte) => byte.toString(8))
        .join(' ')
    },
    decode: (input: string): string => {
      const trimmed = input.trim()
      if (!trimmed) return ''
      const tokens = trimmed.split(/\s+/)
      const allBytes = tokens.every((t) => /^[0-7]+$/.test(t) && Number.parseInt(t, 8) <= 255)
      if (allBytes) {
        return decodeUtf8Bytes(Uint8Array.from(tokens.map((t) => Number.parseInt(t, 8))))
      }
      return tokens
        .map((t) => {
          if (/^[0-7]+$/.test(t)) {
            const cp = Number.parseInt(t, 8)
            if (cp >= 0 && cp <= 0x10ffff) return String.fromCodePoint(cp)
          }
          return t
        })
        .join('')
    }
  },
  {
    id: 'reverser',
    order: 5,
    name: 'Reverser',
    description: 'Reverses character order (mirror text)',
    example: 'Hello → olleH',
    category: 'case-text',
    encode: (input: string): string => Array.from(input).reverse().join(''),
    decode: (input: string): string => Array.from(input).reverse().join('')
  },
  {
    id: 'upper-case',
    order: 6,
    name: 'Upper case',
    description: 'Converts all letters to UPPERCASE',
    example: 'hello → HELLO',
    category: 'case-text',
    encode: (input: string): string => input.toUpperCase(),
    decode: (input: string): string => input.toLowerCase()
  },
  {
    id: 'lower-case',
    order: 7,
    name: 'Lower Case',
    description: 'Converts all letters to lowercase',
    example: 'HELLO → hello',
    category: 'case-text',
    encode: (input: string): string => input.toLowerCase(),
    decode: (input: string): string => input.toUpperCase()
  },
  {
    id: 'upside-down',
    order: 8,
    name: 'Upside down',
    description: 'Flips text using Unicode rotated characters',
    example: 'Hello → oןןǝH',
    category: 'unicode-styles',
    encode: (input: string): string =>
      Array.from(translateChars(input, NORMAL_CHARS, FLIPPED_CHARS))
        .reverse()
        .join(''),
    decode: (input: string): string =>
      translateChars(
        Array.from(input)
          .reverse()
          .join('')
          .replace(/\u05df/g, 'l'),
        FLIPPED_CHARS,
        NORMAL_CHARS
      )
  },
  {
    id: 'superscript',
    order: 9,
    name: 'Superscript',
    description: 'Converts digits to superscript Unicode characters',
    example: '123 → ¹²³',
    category: 'unicode-styles',
    encode: (input: string): string => translateChars(input, NORMAL_CHARS, SUPER_CHARS),
    decode: (input: string): string => translateChars(input, SUPER_CHARS, NORMAL_CHARS)
  },
  {
    id: 'subscript',
    order: 10,
    name: 'Subscript',
    description: 'Converts digits to subscript Unicode characters',
    example: '123 → ₁₂₃',
    category: 'unicode-styles',
    encode: (input: string): string => translateChars(input, NORMAL_CHARS, SUB_CHARS),
    decode: (input: string): string => translateChars(input, SUB_CHARS, NORMAL_CHARS)
  },
  {
    id: 'morse',
    order: 11,
    name: 'International morse code',
    description: 'Telegraph code using dots (·) and dashes (−)',
    example: 'SOS → ··· −−− ···',
    category: 'ciphers',
    encode: (input: string): string => {
      if (!input) return ''
      return Array.from(input.toLowerCase())
        .map((ch) => MORSE_ENCODE_MAP[ch] ?? ch)
        .join(' ')
    },
    decode: (input: string): string => {
      const trimmed = input.trim()
      if (!trimmed) return ''
      return trimmed
        .replace(/·/g, '.')
        .replace(/[−–—]/g, '-')
        .split(/\s+/)
        .map((token) => MORSE_DECODE_MAP[token] ?? token)
        .join('')
    }
  },
  {
    id: 'zalgo-mini',
    order: 12,
    name: 'Zalgo Mini',
    description: 'Adds subtle combining diacritical marks (glitch text)',
    example: 'Hello → H̃ẽl̃l̃õ',
    category: 'unicode-styles',
    encode: (input: string): string => encodeZalgo(input, 'mini'),
    decode: decodeZalgo
  },
  {
    id: 'zalgo-normal',
    order: 13,
    name: 'Zalgo Normal',
    description: 'Adds moderate combining diacritical marks (glitch text)',
    example: 'Hello → H̸e̶l̷l̷o̶',
    category: 'unicode-styles',
    encode: (input: string): string => encodeZalgo(input, 'normal'),
    decode: decodeZalgo
  },
  {
    id: 'zalgo-big',
    order: 14,
    name: 'Zalgo Big',
    description: 'Adds heavy combining diacritical marks (glitch text)',
    example: 'Hello → H̷̢̛̗͍e̶͔͖l̷͎̻l̷̢̛o̶͔͖',
    category: 'unicode-styles',
    encode: (input: string): string => encodeZalgo(input, 'big'),
    decode: decodeZalgo
  },
  {
    id: 'base32',
    order: 15,
    name: 'Base 32',
    description: 'Encodes data using 32 characters (A–Z, 2–7)',
    example: 'Hello → JBSWY3DP',
    category: 'bases',
    encode: encodeBase32,
    decode: decodeBase32
  },
  {
    id: 'base64',
    order: 16,
    name: 'Base64',
    description: 'Encodes binary data as printable ASCII text (RFC 4648)',
    example: 'Hello → SGVsbG8=',
    category: 'bases',
    encode: encodeBase64,
    decode: decodeBase64
  },
  {
    id: 'base85',
    order: 17,
    name: 'Base85 (Ascii85)',
    description: 'High-density encoding using 85 printable ASCII characters',
    example: 'Hello → BOu!rDZ',
    category: 'bases',
    encode: encodeBase85,
    decode: decodeBase85
  },
  {
    id: 'url',
    order: 18,
    name: 'URL (Percent Coding)',
    description: 'Percent-encodes special characters for URLs (RFC 3986)',
    example: 'Hello World! → Hello%20World%21',
    category: 'web',
    encode: (input: string): string =>
      encodeURIComponent(input).replace(
        /[!'()*]/g,
        (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
      ),
    decode: (input: string): string => {
      try {
        return decodeURIComponent(input)
      } catch {
        return input.replace(/%[0-9A-Fa-f]{2}/g, (match) => {
          try {
            return decodeURIComponent(match)
          } catch {
            return match
          }
        })
      }
    }
  },
  {
    id: 'random-case',
    order: 19,
    name: 'Random Case',
    description: 'Randomly capitalizes letters (SpOnGeBoB mocking text)',
    example: 'Hello → HeLLo',
    category: 'case-text',
    encode: (input: string): string => {
      let seed = 7919
      return Array.from(input)
        .map((ch, idx) => {
          seed = nextSeed(seed ^ ((idx + 1) * 17) ^ (ch.codePointAt(0) ?? 0))
          return seed % 2 === 0 ? ch.toUpperCase() : ch.toLowerCase()
        })
        .join('')
    },
    decode: (input: string): string => input.toLowerCase()
  },
  {
    id: 'caesar',
    order: 20,
    name: 'Caesar',
    description: 'Ancient shift cipher, rotates alphabet by N positions',
    example: 'ABC → DEF (shift 3)',
    category: 'ciphers',
    encode: (input: string, options?: CodecOptions): string =>
      rotateText(input, options?.caesarShift ?? 3),
    decode: (input: string, options?: CodecOptions): string =>
      rotateText(input, -(options?.caesarShift ?? 3))
  },
  {
    id: 'atbash',
    order: 21,
    name: 'Atbash',
    description: 'Hebrew cipher reversing alphabet (A↔Z, B↔Y, etc.)',
    example: 'ABC → ZYX',
    category: 'ciphers',
    encode: (input: string): string => {
      let out = ''
      for (let i = 0; i < input.length; i += 1) {
        const code = input.charCodeAt(i)
        if (code >= 65 && code <= 90) {
          out += String.fromCharCode(90 - (code - 65))
        } else if (code >= 97 && code <= 122) {
          out += String.fromCharCode(122 - (code - 97))
        } else {
          out += input[i]
        }
      }
      return out
    },
    decode: (input: string): string => {
      let out = ''
      for (let i = 0; i < input.length; i += 1) {
        const code = input.charCodeAt(i)
        if (code >= 65 && code <= 90) {
          out += String.fromCharCode(90 - (code - 65))
        } else if (code >= 97 && code <= 122) {
          out += String.fromCharCode(122 - (code - 97))
        } else {
          out += input[i]
        }
      }
      return out
    }
  },
  {
    id: 'rot13',
    order: 22,
    name: 'ROT-13',
    description: 'Caesar cipher with 13-position rotation (symmetric)',
    example: 'HELLO → URYYB',
    category: 'ciphers',
    encode: (input: string): string => rotateText(input, 13),
    decode: (input: string): string => rotateText(input, 13)
  },
  {
    id: 'nato',
    order: 23,
    name: 'Nato',
    description: 'NATO phonetic alphabet for voice communication',
    example: 'SOS → Sierra Oscar Sierra',
    category: 'ciphers',
    encode: (input: string): string => {
      if (!input) return ''
      return Array.from(input.toUpperCase())
        .map((ch) => {
          if (ch === ' ') return '/'
          return NATO_ENCODE_MAP[ch] ?? ch
        })
        .join(' ')
    },
    decode: (input: string): string => {
      const trimmed = input.trim()
      if (!trimmed) return ''
      return trimmed
        .split(/\s+/)
        .map((token) => {
          if (token === '/') return ' '
          return NATO_DECODE_MAP[token.toLowerCase()] ?? token
        })
        .join('')
    }
  },
  {
    id: 'unicode',
    order: 24,
    name: 'Unicode',
    description: 'Displays Unicode code points (U+XXXX format)',
    example: 'A → U+0041',
    category: 'unicode-styles',
    encode: (input: string): string => {
      if (!input) return ''
      return Array.from(input)
        .map((ch) => {
          const hex = (ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')
          return `U+${hex}`
        })
        .join(' ')
    },
    decode: (input: string): string => {
      if (!input) return ''
      return input
        .replace(/U\+([0-9a-fA-F]{4,6})\s?/g, (match, hex: string) => {
          const cp = Number.parseInt(hex, 16)
          return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match
        })
        .replace(/\\u\{([0-9a-fA-F]+)\}/g, (match, hex: string) => {
          const cp = Number.parseInt(hex, 16)
          return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match
        })
        .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) =>
          String.fromCharCode(Number.parseInt(hex, 16))
        )
    }
  },
  {
    id: 'wingding',
    order: 25,
    name: 'Wingding',
    description: 'Symbol font replacing letters with icons',
    example: 'ABC → ✌📁🗏',
    category: 'unicode-styles',
    encode: (input: string): string =>
      Array.from(input.toUpperCase())
        .map((ch) => WINGDING_ENCODE_MAP.get(ch) ?? ch)
        .join(''),
    decode: (input: string): string =>
      Array.from(input)
        .map((ch) => WINGDING_DECODE_MAP.get(ch) ?? ch)
        .join('')
  },
  {
    id: 'html-entity',
    order: 26,
    name: 'HTML Entity',
    description: 'Encodes special characters as HTML entities (&lt;, &gt;)',
    example: '<Hi> → &lt;Hi&gt;',
    category: 'web',
    encode: (input: string): string =>
      Array.from(input)
        .map((ch) => HTML_ENCODE_MAP[ch] ?? ch)
        .join(''),
    decode: (input: string): string =>
      input.replace(/&(#x?)?([a-zA-Z0-9]+);/g, (full, prefix: string | undefined, body: string) => {
        if (!prefix) {
          return HTML_DECODE_MAP[body] ?? full
        }
        const cp = prefix === '#x' ? Number.parseInt(body, 16) : Number.parseInt(body, 10)
        if (!Number.isNaN(cp) && cp >= 0 && cp <= 0x10ffff) {
          return String.fromCodePoint(cp)
        }
        return full
      })
  },
  {
    id: 'braille',
    order: 27,
    name: 'Braille',
    description: 'Tactile reading system using raised dots (⠃⠗⠇)',
    example: 'Hi → ⠓⠊',
    category: 'ciphers',
    encode: (input: string): string => {
      if (!input) return ''
      let out = ''
      let inNumber = false
      for (const ch of input) {
        if (ch >= '0' && ch <= '9') {
          if (!inNumber) {
            out += BRAILLE_NUM_SIGN
            inNumber = true
          }
          out += BRAILLE_DIGITS[ch.charCodeAt(0) - 48]
        } else {
          inNumber = false
          if (ch >= 'A' && ch <= 'Z') {
            out += BRAILLE_CAP_SIGN
            out += BRAILLE_LETTERS[ch.charCodeAt(0) - 65]
          } else if (ch >= 'a' && ch <= 'z') {
            out += BRAILLE_LETTERS[ch.charCodeAt(0) - 97]
          } else {
            out += ch
          }
        }
      }
      return out
    },
    decode: (input: string): string => {
      if (!input) return ''
      let out = ''
      let nextCap = false
      let inNumber = false
      for (const ch of input) {
        if (ch === BRAILLE_CAP_SIGN) {
          nextCap = true
          continue
        }
        if (ch === BRAILLE_NUM_SIGN) {
          inNumber = true
          continue
        }
        if (inNumber) {
          const digitIdx = BRAILLE_DIGITS.indexOf(ch)
          if (digitIdx >= 0) {
            out += String.fromCharCode(48 + digitIdx)
            continue
          }
          inNumber = false
        }
        const letterIdx = BRAILLE_LETTERS.indexOf(ch)
        if (letterIdx >= 0) {
          const letter = String.fromCharCode(97 + letterIdx)
          out += nextCap ? letter.toUpperCase() : letter
          nextCap = false
        } else {
          nextCap = false
          out += ch
        }
      }
      return out
    }
  },
  {
    id: 'leetspeak',
    order: 28,
    name: 'Leetspeak (1337)',
    description: 'Internet slang replacing letters with numbers/symbols',
    example: 'Hello → H3ll0',
    category: 'case-text',
    encode: (input: string): string => {
      let out = ''
      for (const ch of input) {
        const lower = ch.toLowerCase()
        const mapped = LEET_ENCODE_MAP[lower]
        out += mapped ?? ch
      }
      return out
    },
    decode: (input: string): string => {
      if (!input) return ''
      let out = ''
      let i = 0
      while (i < input.length) {
        let matched = false
        for (const [token, letter] of LEET_DECODE_ENTRIES) {
          if (input.startsWith(token, i)) {
            out += letter
            i += token.length
            matched = true
            break
          }
        }
        if (!matched) {
          out += input[i]
          i += 1
        }
      }
      return out
    }
  },
  {
    id: 'pig-latin',
    order: 29,
    name: 'Pig Latin',
    description: 'Language game moving consonants to end + "ay"',
    example: 'Hello → Ellohay',
    category: 'case-text',
    encode: (input: string): string =>
      input.replace(/\b([a-zA-Z]+)\b/g, (word: string) => {
        const wasCapFirst = word[0] >= 'A' && word[0] <= 'Z'
        const wasAllCaps = word === word.toUpperCase()
        const lower = word.toLowerCase()
        const vowels = 'aeiou'
        if (vowels.includes(lower[0])) {
          return applyPigLatinCase(`${lower}way`, wasCapFirst, wasAllCaps)
        }
        const firstVowel = Array.from(lower).findIndex((c) => vowels.includes(c))
        if (firstVowel > 0) {
          const transformed = `${lower.slice(firstVowel)}${lower.slice(0, firstVowel)}ay`
          return applyPigLatinCase(transformed, wasCapFirst, wasAllCaps)
        }
        return applyPigLatinCase(`${lower}ay`, wasCapFirst, wasAllCaps)
      }),
    decode: (input: string): string =>
      input.replace(/\b([a-zA-Z]+)\b/g, (word: string) => {
        const wasCapFirst = word[0] >= 'A' && word[0] <= 'Z'
        const wasAllCaps = word === word.toUpperCase()
        const lower = word.toLowerCase()
        if (lower.endsWith('way') && lower.length > 3) {
          return applyPigLatinCase(lower.slice(0, -3), wasCapFirst, wasAllCaps)
        }
        if (lower.endsWith('ay') && lower.length > 2) {
          const stem = lower.slice(0, -2)
          const vowels = 'aeiou'
          let splitAt = stem.length
          for (let i = stem.length - 1; i >= 0; i -= 1) {
            if (vowels.includes(stem[i])) {
              splitAt = i + 1
              break
            }
          }
          const restored =
            splitAt < stem.length ? `${stem.slice(splitAt)}${stem.slice(0, splitAt)}` : stem
          return applyPigLatinCase(restored, wasCapFirst, wasAllCaps)
        }
        return word
      })
  }
]

export function getCodecMethodById(id: string): CodecMethod {
  return CODEC_METHODS.find((m) => m.id === id) ?? CODEC_METHODS[0]
}
