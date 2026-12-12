import type {
  CheatSheetCategory,
  CheatSheetItem,
  RegexLibraryCategory,
  RegexLibraryEntry
} from './types'

export const REGEX_LIBRARY_CATEGORIES: ReadonlyArray<{
  id: 'all' | RegexLibraryCategory
  label: string
}> = [
  { id: 'all', label: 'All' },
  { id: 'web', label: 'Web & Network' },
  { id: 'formats', label: 'Formats & IDs' },
  { id: 'datetime', label: 'Dates & Time' },
  { id: 'logs', label: 'Logs & Code' }
]

export const REGEX_LIBRARY: readonly RegexLibraryEntry[] = [
  {
    id: 'url',
    label: 'URL',
    category: 'web',
    description: 'Matches HTTP/HTTPS URLs with protocol, domain, and optional path.',
    pattern: '(?<protocol>https?):\\/\\/(?<domain>[a-zA-Z0-9.-]+)(?<path>\\/[^\\s]*)?',
    flags: ['g'],
    sample: [
      'https://api.devtoolbox.io/v2/regex/debug',
      '# Fallback staging endpoint for local runs',
      'http://localhost.local/inspect?mode=trace',
      'https://docs.regexstudio.com/guide/railroad'
    ].join('\n'),
    replacement: '$<protocol>://$<domain>/v3$<path>',
    testCases: [
      {
        id: 'url-1',
        label: 'Matches HTTPS URL',
        input: 'https://api.devtoolbox.io/v2/regex',
        expectation: 'matches'
      },
      {
        id: 'url-2',
        label: 'Ignores FTP scheme',
        input: 'ftp://files.example.com/archive.zip',
        expectation: 'noMatch'
      },
      {
        id: 'url-3',
        label: 'Rewrites to v3 path',
        input: 'https://api.devtoolbox.io/docs',
        expectation: 'replacement',
        expectedText: 'https://api.devtoolbox.io/v3/docs'
      }
    ]
  },
  {
    id: 'email',
    label: 'Email Address',
    category: 'web',
    description: 'Captures local user part and domain host for standard email addresses.',
    pattern: '(?<user>[a-zA-Z0-9._%+-]+)@(?<host>[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})',
    flags: ['g'],
    sample: [
      'alex.rivera@devtoolbox.io',
      '# Ignore invalid: missing-domain@',
      'security-alerts@regexstudio.org',
      'ops.team+prod@cloud.example.net'
    ].join('\n'),
    replacement: '$<user> [at] $<host>',
    testCases: [
      {
        id: 'email-1',
        label: 'Matches tagged email',
        input: 'ops.team+prod@cloud.example.net',
        expectation: 'matches'
      },
      {
        id: 'email-2',
        label: 'Rejects missing TLD',
        input: 'user@localhost',
        expectation: 'noMatch'
      },
      {
        id: 'email-3',
        label: 'Obfuscates @ symbol',
        input: 'alex@devtoolbox.io',
        expectation: 'replacement',
        expectedText: 'alex [at] devtoolbox.io'
      }
    ]
  },
  {
    id: 'ipv4',
    label: 'IPv4 Address',
    category: 'web',
    description: 'Validates dotted-quad IPv4 addresses (0-255 per octet).',
    pattern:
      '\\b(?<o1>25[0-5]|2[0-4]\\d|1\\d{2}|[1-9]?\\d)\\.(?<o2>25[0-5]|2[0-4]\\d|1\\d{2}|[1-9]?\\d)\\.(?<o3>25[0-5]|2[0-4]\\d|1\\d{2}|[1-9]?\\d)\\.(?<o4>25[0-5]|2[0-4]\\d|1\\d{2}|[1-9]?\\d)\\b',
    flags: ['g'],
    sample: ['192.168.1.1', '10.0.0.254', '999.10.1.1 (invalid)', '127.0.0.1'].join('\n'),
    replacement: '$<o1>.$<o2>.$<o3>.0/24',
    testCases: [
      {
        id: 'ipv4-1',
        label: 'Matches loopback IP',
        input: '127.0.0.1',
        expectation: 'firstMatch',
        expectedText: '127.0.0.1'
      },
      {
        id: 'ipv4-2',
        label: 'Rejects octet > 255',
        input: '256.100.1.1',
        expectation: 'noMatch'
      }
    ]
  },
  {
    id: 'ipv6',
    label: 'IPv6 Address',
    category: 'web',
    description: 'Matches full and compressed IPv6 hexadecimal addresses.',
    pattern:
      '(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,7}:|::(?:[0-9a-fA-F]{1,4}:){0,6}[0-9a-fA-F]{1,4}|[0-9a-fA-F]{1,4}::(?:[0-9a-fA-F]{1,4}:){0,5}[0-9a-fA-F]{1,4}',
    flags: ['g', 'i'],
    sample: [
      '2001:0db8:85a3:0000:0000:8a2e:0370:7334',
      'fe80::1ff:fe23:4567:890a',
      '::1',
      'not-an-ip'
    ].join('\n'),
    replacement: '[$&]',
    testCases: [
      {
        id: 'ipv6-1',
        label: 'Matches full IPv6',
        input: '2001:0db8:85a3:0000:0000:8a2e:0370:7334',
        expectation: 'matches'
      },
      {
        id: 'ipv6-2',
        label: 'Matches loopback ::1',
        input: '::1',
        expectation: 'firstMatch',
        expectedText: '::1'
      }
    ]
  },
  {
    id: 'jwt',
    label: 'JWT Token',
    category: 'web',
    description: 'Extracts header, payload, and signature segments of a JSON Web Token.',
    pattern:
      '(?<header>eyJ[A-Za-z0-9_-]+)\\.(?<payload>eyJ[A-Za-z0-9_-]+)\\.(?<signature>[A-Za-z0-9_-]+)',
    flags: ['g'],
    sample: [
      'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFkYSJ9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
      'Invalid: abc.def.ghi'
    ].join('\n'),
    replacement: '$<header>.<redacted>.$<signature>',
    testCases: [
      {
        id: 'jwt-1',
        label: 'Matches valid JWT',
        input: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig_123',
        expectation: 'matches'
      },
      {
        id: 'jwt-2',
        label: 'Ignores non-JWT dotted string',
        input: 'foo.bar.baz',
        expectation: 'noMatch'
      }
    ]
  },
  {
    id: 'html-tag',
    label: 'HTML Tag',
    category: 'web',
    description: 'Captures HTML/XML tag names, attributes, and inner content.',
    pattern: '<(?<tag>[a-zA-Z][a-zA-Z0-9-]*)\\b(?<attrs>[^>]*)>(?<inner>.*?)<\\/\\k<tag>>',
    flags: ['g', 's'],
    sample: [
      '<div class="card">Hello</div>',
      '<span data-id="42">World</span>',
      '<p>Unclosed paragraph'
    ].join('\n'),
    replacement: '[$<tag>]: $<inner>',
    testCases: [
      {
        id: 'html-1',
        label: 'Matches balanced tag',
        input: '<div class="box">Text</div>',
        expectation: 'matches'
      },
      {
        id: 'html-2',
        label: 'Rejects mismatched closing tag',
        input: '<div>Text</span>',
        expectation: 'noMatch'
      }
    ]
  },
  {
    id: 'semver',
    label: 'SemVer',
    category: 'formats',
    description: 'Matches Semantic Versioning 2.0.0 strings with optional prerelease tag.',
    pattern:
      '^(?<major>0|[1-9]\\d*)\\.(?<minor>0|[1-9]\\d*)\\.(?<patch>0|[1-9]\\d*)(?:-(?<prerelease>[0-9A-Za-z.-]+))?$',
    flags: ['g', 'm'],
    sample: ['1.0.0', '2.14.3-beta.1', '# invalid: 01.2.3', '10.4.0-rc.2'].join('\n'),
    replacement: 'v$<major>.$<minor>.$<patch>',
    testCases: [
      {
        id: 'semver-1',
        label: 'Matches prerelease version',
        input: '2.14.3-beta.1',
        expectation: 'matches'
      },
      {
        id: 'semver-2',
        label: 'Rejects leading zero',
        input: '01.2.3',
        expectation: 'noMatch'
      },
      {
        id: 'semver-3',
        label: 'Formats v-prefixed version',
        input: '1.2.3-alpha',
        expectation: 'replacement',
        expectedText: 'v1.2.3'
      }
    ]
  },
  {
    id: 'uuid',
    label: 'UUID v4',
    category: 'formats',
    description: 'Validates RFC 4122 version 4 UUIDs with variant bits.',
    pattern:
      '\\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}\\b',
    flags: ['g'],
    sample: [
      'id=550e8400-e29b-41d4-a716-446655440000',
      'bad=550e8400-e29b-11d4-a716-446655440000',
      'ok=f47ac10b-58cc-4372-a567-0e02b2c3d479'
    ].join('\n'),
    replacement: '<uuid>',
    testCases: [
      {
        id: 'uuid-1',
        label: 'Matches valid v4 UUID',
        input: '550e8400-e29b-41d4-a716-446655440000',
        expectation: 'matches'
      },
      {
        id: 'uuid-2',
        label: 'Rejects v1 UUID',
        input: '550e8400-e29b-11d4-a716-446655440000',
        expectation: 'noMatch'
      }
    ]
  },
  {
    id: 'slug',
    label: 'URL Slug',
    category: 'formats',
    description: 'Matches lowercase kebab-case URL slugs without leading/trailing hyphens.',
    pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
    flags: ['g', 'm'],
    sample: ['developer-toolbox', 'regex-debugger-v2', '-invalid-slug', 'Invalid_Slug'].join('\n'),
    replacement: '/posts/$&',
    testCases: [
      {
        id: 'slug-1',
        label: 'Matches valid slug',
        input: 'regex-debugger-v2',
        expectation: 'matches'
      },
      {
        id: 'slug-2',
        label: 'Rejects double hyphen',
        input: 'bad--slug',
        expectation: 'noMatch'
      }
    ]
  },
  {
    id: 'hex-color',
    label: 'Hex Color',
    category: 'formats',
    description: 'Matches 3, 4, 6, or 8-digit CSS hexadecimal color codes.',
    pattern: '#(?<hex>(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3}))\\b',
    flags: ['g'],
    sample: ['--primary: #3b82f6;', '--accent: #f59e0b;', '--short: #fff;', 'invalid: #12345'].join(
      '\n'
    ),
    replacement: 'hex($<hex>)',
    testCases: [
      {
        id: 'hex-1',
        label: 'Matches 6-digit hex',
        input: '#3b82f6',
        expectation: 'firstMatch',
        expectedText: '#3b82f6'
      },
      {
        id: 'hex-2',
        label: 'Rejects 5-digit hex',
        input: '#12345',
        expectation: 'noMatch'
      }
    ]
  },
  {
    id: 'credit-card',
    label: 'Credit Card Format',
    category: 'formats',
    description:
      'Matches 16-digit payment card numbers grouped by 4 digits with optional spaces or dashes.',
    pattern: '\\b(?<g1>\\d{4})[- ]?(?<g2>\\d{4})[- ]?(?<g3>\\d{4})[- ]?(?<g4>\\d{4})\\b',
    flags: ['g'],
    sample: ['4111-1111-1111-1234', '5500 0000 0000 5678', '1234-5678-90'].join('\n'),
    replacement: '****-****-****-$<g4>',
    testCases: [
      {
        id: 'cc-1',
        label: 'Masks card digits',
        input: '4111-1111-1111-1234',
        expectation: 'replacement',
        expectedText: '****-****-****-1234'
      },
      {
        id: 'cc-2',
        label: 'Rejects short number',
        input: '1234-5678-90',
        expectation: 'noMatch'
      }
    ]
  },
  {
    id: 'iso-date',
    label: 'ISO-8601 Date',
    category: 'datetime',
    description: 'Captures YYYY-MM-DD calendar dates with basic month and day bounds.',
    pattern: '(?<year>\\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\\d|3[01])',
    flags: ['g'],
    sample: [
      'Release window: 2026-12-06',
      'Audit checkpoint: 2025-04-18',
      '# Invalid month: 2026-13-01',
      'Target cutoff: 2027-01-31'
    ].join('\n'),
    replacement: '$<day>/$<month>/$<year>',
    testCases: [
      {
        id: 'iso-1',
        label: 'Counts valid dates in sample',
        input: '2026-12-06 and 2025-04-18',
        expectation: 'matchCount',
        expectedCount: 2
      },
      {
        id: 'iso-2',
        label: 'Rejects month 13',
        input: '2026-13-01',
        expectation: 'noMatch'
      }
    ]
  },
  {
    id: 'time-24h',
    label: '24h Time',
    category: 'datetime',
    description: 'Matches 24-hour HH:MM or HH:MM:SS timestamps.',
    pattern: '\\b(?<hour>[01]\\d|2[0-3]):(?<minute>[0-5]\\d)(?::(?<second>[0-5]\\d))?\\b',
    flags: ['g'],
    sample: ['09:30:00', '23:59', '24:00 (invalid)', '14:05:42'].join('\n'),
    replacement: '$<hour>h $<minute>m',
    testCases: [
      {
        id: 'time-1',
        label: 'Matches 23:59',
        input: '23:59',
        expectation: 'matches'
      },
      {
        id: 'time-2',
        label: 'Rejects 24:00',
        input: '24:00',
        expectation: 'noMatch'
      }
    ]
  },
  {
    id: 'access-log',
    label: 'Nginx / Apache Access Log',
    category: 'logs',
    description:
      'Parses IP, HTTP method, path, status code, and byte size from common access logs.',
    pattern:
      '^(?<ip>\\S+) \\S+ \\S+ \\[(?<time>[^\\]]+)\\] "(?<method>[A-Z]+) (?<path>\\S+) [^"]+" (?<status>\\d{3}) (?<bytes>\\d+|-)',
    flags: ['g', 'm'],
    sample: [
      '192.168.1.42 - - [12/Dec/2026:10:15:02 +0000] "GET /api/v2/health HTTP/1.1" 200 512',
      '10.0.0.8 - - [12/Dec/2026:10:15:05 +0000] "POST /api/v2/login HTTP/1.1" 401 128'
    ].join('\n'),
    replacement: '[$<status>] $<method> $<path> ($<ip>)',
    testCases: [
      {
        id: 'log-1',
        label: 'Parses GET 200 line',
        input:
          '192.168.1.42 - - [12/Dec/2026:10:15:02 +0000] "GET /api/v2/health HTTP/1.1" 200 512',
        expectation: 'matches'
      },
      {
        id: 'log-2',
        label: 'Formats summary line',
        input: '10.0.0.8 - - [12/Dec/2026:10:15:05 +0000] "POST /login HTTP/1.1" 401 128',
        expectation: 'replacement',
        expectedText: '[401] POST /login (10.0.0.8)'
      }
    ]
  }
]

export const REGEX_CHEAT_SHEET_CATEGORIES: ReadonlyArray<{
  id: 'all' | CheatSheetCategory
  label: string
}> = [
  { id: 'all', label: 'All' },
  { id: 'classes', label: 'Classes' },
  { id: 'anchors', label: 'Anchors' },
  { id: 'quantifiers', label: 'Quantifiers' },
  { id: 'groups', label: 'Groups' },
  { id: 'escapes', label: 'Escapes' },
  { id: 'flags', label: 'Flags' },
  { id: 'replacement', label: 'Replace' }
]

export const REGEX_CHEAT_SHEET: readonly CheatSheetItem[] = [
  {
    id: 'cs-dot',
    category: 'classes',
    token: '.',
    insertText: '.',
    label: 'Any character',
    description: 'Matches any character except newline (unless s flag is active).'
  },
  {
    id: 'cs-charclass',
    category: 'classes',
    token: '[abc]',
    insertText: '[a-z]',
    label: 'Character class',
    description: 'Matches any single character in the specified set or range.'
  },
  {
    id: 'cs-neg-charclass',
    category: 'classes',
    token: '[^abc]',
    insertText: '[^\\s]',
    label: 'Negated class',
    description: 'Matches any single character NOT in the specified set.'
  },
  {
    id: 'cs-digit',
    category: 'classes',
    token: '\\d',
    insertText: '\\d',
    label: 'Digit (0-9)',
    description: 'Matches any ASCII digit character.'
  },
  {
    id: 'cs-word',
    category: 'classes',
    token: '\\w',
    insertText: '\\w',
    label: 'Word char',
    description: 'Matches letters, digits, and underscore [a-zA-Z0-9_].'
  },
  {
    id: 'cs-space',
    category: 'classes',
    token: '\\s',
    insertText: '\\s',
    label: 'Whitespace',
    description: 'Matches spaces, tabs, and line breaks.'
  },
  {
    id: 'cs-start',
    category: 'anchors',
    token: '^',
    insertText: '^',
    label: 'Start of string/line',
    description: 'Asserts start of input, or start of line with m flag.'
  },
  {
    id: 'cs-end',
    category: 'anchors',
    token: '$',
    insertText: '$',
    label: 'End of string/line',
    description: 'Asserts end of input, or end of line with m flag.'
  },
  {
    id: 'cs-word-bound',
    category: 'anchors',
    token: '\\b',
    insertText: '\\b',
    label: 'Word boundary',
    description: 'Matches position between a word char and a non-word char.'
  },
  {
    id: 'cs-non-word-bound',
    category: 'anchors',
    token: '\\B',
    insertText: '\\B',
    label: 'Non-word boundary',
    description: 'Matches position that is not a word boundary.'
  },
  {
    id: 'cs-star',
    category: 'quantifiers',
    token: '*',
    insertText: '*',
    label: '0 or more',
    description: 'Greedy: matches previous token zero or more times.'
  },
  {
    id: 'cs-plus',
    category: 'quantifiers',
    token: '+',
    insertText: '+',
    label: '1 or more',
    description: 'Greedy: matches previous token one or more times.'
  },
  {
    id: 'cs-opt',
    category: 'quantifiers',
    token: '?',
    insertText: '?',
    label: '0 or 1 (optional)',
    description: 'Makes the preceding token optional.'
  },
  {
    id: 'cs-range',
    category: 'quantifiers',
    token: '{m,n}',
    insertText: '{2,4}',
    label: 'Bounded repeat',
    description: 'Matches between m and n repetitions.'
  },
  {
    id: 'cs-lazy',
    category: 'quantifiers',
    token: '+?',
    insertText: '+?',
    label: 'Lazy quantifier',
    description: 'Matches as few repetitions as possible.'
  },
  {
    id: 'cs-possessive',
    category: 'quantifiers',
    token: '++',
    insertText: '++',
    label: 'Possessive (PCRE2)',
    description: 'Matches greedily without backtracking (PCRE2).'
  },
  {
    id: 'cs-capture',
    category: 'groups',
    token: '(...)',
    insertText: '()',
    label: 'Capture group',
    description: 'Groups tokens and captures matched text by index.'
  },
  {
    id: 'cs-named',
    category: 'groups',
    token: '(?<name>...)',
    insertText: '(?<name>)',
    label: 'Named capture',
    description: 'Captures matched text under a named key.'
  },
  {
    id: 'cs-noncap',
    category: 'groups',
    token: '(?:...)',
    insertText: '(?:)',
    label: 'Non-capturing group',
    description: 'Groups tokens without recording a capture.'
  },
  {
    id: 'cs-lookahead',
    category: 'groups',
    token: '(?=...)',
    insertText: '(?=)',
    label: 'Positive lookahead',
    description: 'Asserts subpattern matches ahead without consuming.'
  },
  {
    id: 'cs-neg-lookahead',
    category: 'groups',
    token: '(?!...)',
    insertText: '(?!)',
    label: 'Negative lookahead',
    description: 'Asserts subpattern does NOT match ahead.'
  },
  {
    id: 'cs-lookbehind',
    category: 'groups',
    token: '(?<=...)',
    insertText: '(?<=)',
    label: 'Positive lookbehind',
    description: 'Asserts subpattern matches immediately before.'
  },
  {
    id: 'cs-atomic',
    category: 'groups',
    token: '(?>...)',
    insertText: '(?>)',
    label: 'Atomic group (PCRE2)',
    description: 'Commits match without backtracking inside group.'
  },
  {
    id: 'cs-unicode-prop',
    category: 'escapes',
    token: '\\p{L}',
    insertText: '\\p{L}',
    label: 'Unicode letter',
    description: 'Matches any Unicode letter (requires u flag or PCRE2).'
  },
  {
    id: 'cs-backref-num',
    category: 'escapes',
    token: '\\1',
    insertText: '\\1',
    label: 'Numbered backreference',
    description: 'Matches the exact text captured by group #1.'
  },
  {
    id: 'cs-backref-name',
    category: 'escapes',
    token: '\\k<name>',
    insertText: '\\k<name>',
    label: 'Named backreference',
    description: 'Matches the exact text captured by named group.'
  },
  {
    id: 'cs-inline-i',
    category: 'flags',
    token: '(?i)',
    insertText: '(?i)',
    label: 'Inline case-insensitive',
    description: 'Enables case-insensitive matching from this point (PCRE2).'
  },
  {
    id: 'cs-inline-scoped',
    category: 'flags',
    token: '(?im:...)',
    insertText: '(?i:)',
    label: 'Scoped inline flags',
    description: 'Applies flags only inside the group (PCRE2).'
  },
  {
    id: 'cs-repl-full',
    category: 'replacement',
    token: '$&',
    insertText: '$&',
    label: 'Full match',
    description: 'Inserts the entire matched substring in replacement.'
  },
  {
    id: 'cs-repl-group',
    category: 'replacement',
    token: '$1',
    insertText: '$1',
    label: 'Capture #1',
    description: 'Inserts text captured by group #1 in replacement.'
  },
  {
    id: 'cs-repl-named',
    category: 'replacement',
    token: '$<name>',
    insertText: '$<name>',
    label: 'Named capture',
    description: 'Inserts text captured by named group in replacement.'
  }
]
