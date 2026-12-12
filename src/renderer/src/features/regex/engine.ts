import { extractGroupDefs, tokenizeRegexPattern } from './parser'
import type {
  CodeLanguage,
  RegexCaptureGroup,
  RegexEngine,
  RegexExecutionResult,
  RegexFlag,
  RegexMatch,
  RegexPreset,
  RegexTestCase,
  RegexTestCaseResult,
  ReplaceDiffLine,
  ReplacePreviewResult
} from './types'

export const REGEX_FLAGS: ReadonlyArray<{ flag: RegexFlag; label: string; title: string }> = [
  { flag: 'g', label: 'g', title: 'Global match' },
  { flag: 'i', label: 'i', title: 'Case insensitive' },
  { flag: 'm', label: 'm', title: 'Multiline (^ and $ match line boundaries)' },
  { flag: 's', label: 's', title: 'DotAll (. matches newlines)' },
  { flag: 'u', label: 'u', title: 'Unicode mode' },
  { flag: 'y', label: 'y', title: 'Sticky (matches from lastIndex only)' }
]

export const REGEX_PRESETS: readonly RegexPreset[] = [
  {
    id: 'url',
    label: 'URL',
    pattern: '(?<protocol>https?):\\/\\/(?<domain>[a-zA-Z0-9.-]+)(?<path>\\/[^\\s]*)?',
    flags: ['g'],
    sample: [
      'https://api.devtoolbox.io/v2/regex/debug',
      '# Fallback staging endpoint for local runs',
      'http://localhost.local/inspect?mode=trace',
      'https://docs.regexstudio.com/guide/railroad'
    ].join('\n'),
    replacement: '$<protocol>://$<domain>/v3$<path>'
  },
  {
    id: 'email',
    label: 'Email',
    pattern: '(?<user>[a-zA-Z0-9._%+-]+)@(?<host>[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})',
    flags: ['g'],
    sample: [
      'alex.rivera@devtoolbox.io',
      '# Ignore invalid: missing-domain@',
      'security-alerts@regexstudio.org',
      'ops.team+prod@cloud.example.net'
    ].join('\n'),
    replacement: '$<user> [at] $<host>'
  },
  {
    id: 'semver',
    label: 'SemVer',
    pattern:
      '^(?<major>0|[1-9]\\d*)\\.(?<minor>0|[1-9]\\d*)\\.(?<patch>0|[1-9]\\d*)(?:-(?<prerelease>[0-9A-Za-z.-]+))?$',
    flags: ['g', 'm'],
    sample: ['1.0.0', '2.14.3-beta.1', '# invalid: 01.2.3', '10.4.0-rc.2'].join('\n'),
    replacement: 'v$<major>.$<minor>.$<patch>'
  },
  {
    id: 'iso',
    label: 'ISO Date',
    pattern: '(?<year>\\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\\d|3[01])',
    flags: ['g'],
    sample: [
      'Release window: 2026-12-06',
      'Audit checkpoint: 2025-04-18',
      '# Invalid month: 2026-13-01',
      'Target cutoff: 2027-01-31'
    ].join('\n'),
    replacement: '$<day>/$<month>/$<year>'
  }
]

const MAX_MATCHES = 500

function collectCompatibilityWarnings(pattern: string, engine: RegexEngine): string[] {
  const warnings: string[] = []
  if (/(?:\*|\+|\?|\{\d+,?\d*\})\+/.test(pattern)) {
    warnings.push(
      engine === 'js'
        ? 'Possessive quantifiers (*+, ++, ?+) are PCRE2 syntax and not supported in JavaScript RegExp.'
        : 'Possessive quantifier detected; emulated via JS RegExp without atomic backtracking.'
    )
  }
  if (/\(\?>/.test(pattern)) {
    warnings.push(
      engine === 'js'
        ? 'Atomic groups (?>...) are PCRE2 syntax and not supported in JavaScript RegExp.'
        : 'Atomic group (?>...) detected; JS RegExp fallback does not suppress backtracking.'
    )
  }
  if (engine === 'js' && /\(\?P</.test(pattern)) {
    warnings.push(
      'Python/PCRE2 named group (?P<name>...) detected; switch to PCRE2 or use (?<name>...).'
    )
  }
  return warnings
}

function normalizePatternForEngine(pattern: string, engine: RegexEngine): string {
  if (engine === 'pcre2') {
    return pattern.replace(/\(\?P<([a-zA-Z_][a-zA-Z0-9_]*)>/g, '(?<$1>')
  }
  return pattern
}

function extractRegexErrorOffset(pattern: string, errorMessage: string): number | undefined {
  const posMatch = /position\s+(\d+)/i.exec(errorMessage)
  if (posMatch) {
    const parsed = Number.parseInt(posMatch[1], 10)
    if (!Number.isNaN(parsed)) return parsed
  }
  const errTok = tokenizeRegexPattern(pattern).find((tok) => tok.kind === 'error')
  return errTok ? errTok.start : undefined
}

export interface ExecuteRegexOptions {
  pattern: string
  flags: string
  input: string
  engine: RegexEngine
}

export function executeRegex({
  pattern,
  flags,
  input,
  engine
}: ExecuteRegexOptions): RegexExecutionResult {
  const startedAt = performance.now()
  const groupDefs = extractGroupDefs(pattern)
  const warnings = collectCompatibilityWarnings(pattern, engine)

  if (!pattern) {
    return {
      ok: true,
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
      matches: [],
      groupDefs,
      warnings,
      engineUsed: 'js'
    }
  }

  const execPattern = normalizePatternForEngine(pattern, engine)
  const uniqueFlags = Array.from(new Set(flags.split(''))).join('')
  const flagsWithD = uniqueFlags.includes('d') ? uniqueFlags : `${uniqueFlags}d`

  let regex: RegExp
  try {
    regex = new RegExp(execPattern, flagsWithD)
  } catch (err) {
    const error = err instanceof Error ? err.message : 'Invalid regular expression'
    return {
      ok: false,
      error,
      errorOffset: extractRegexErrorOffset(pattern, error),
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
      matches: [],
      groupDefs,
      warnings,
      engineUsed: 'js'
    }
  }

  const matches: RegexMatch[] = []
  const isGlobal = uniqueFlags.includes('g')

  while (matches.length < MAX_MATCHES) {
    const rawMatch = regex.exec(input)
    if (!rawMatch) break

    const matchStart = rawMatch.indices?.[0]?.[0] ?? rawMatch.index
    const matchEnd = rawMatch.indices?.[0]?.[1] ?? rawMatch.index + rawMatch[0].length

    const groups: RegexCaptureGroup[] = []
    for (let i = 1; i < rawMatch.length; i += 1) {
      const def = groupDefs.find((g) => g.index === i)
      const span = rawMatch.indices?.[i]
      groups.push({
        index: i,
        name: def?.name,
        value: rawMatch[i],
        start: span ? span[0] : -1,
        end: span ? span[1] : -1
      })
    }

    matches.push({
      index: matches.length + 1,
      value: rawMatch[0],
      start: matchStart,
      end: matchEnd,
      groups
    })

    if (!isGlobal) break
    if (rawMatch[0].length === 0) {
      regex.lastIndex += 1
      if (regex.lastIndex > input.length) break
    }
  }

  return {
    ok: true,
    durationMs: Number(Math.max(0.1, performance.now() - startedAt).toFixed(2)),
    matches,
    groupDefs,
    warnings,
    engineUsed: 'js'
  }
}

export interface ComputeReplaceOptions {
  pattern: string
  flags: string
  input: string
  replacement: string
  engine: RegexEngine
}

export function computeReplacePreview({
  pattern,
  flags,
  input,
  replacement,
  engine
}: ComputeReplaceOptions): ReplacePreviewResult {
  if (!pattern) {
    return {
      ok: true,
      output: input,
      diffLines: []
    }
  }

  const execPattern = normalizePatternForEngine(pattern, engine)
  try {
    const regex = new RegExp(execPattern, flags)
    const output = input.replace(regex, replacement)
    const beforeLines = input.split('\n')
    const afterLines = output.split('\n')
    const count = Math.max(beforeLines.length, afterLines.length)
    const diffLines: ReplaceDiffLine[] = []

    for (let i = 0; i < count; i += 1) {
      const before = beforeLines[i] ?? ''
      const after = afterLines[i] ?? ''
      diffLines.push({
        lineNumber: i + 1,
        before,
        after,
        changed: before !== after
      })
    }

    return {
      ok: true,
      output,
      diffLines
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid pattern',
      output: input,
      diffLines: []
    }
  }
}

export interface CodeLanguageMeta {
  title: string
  subtitle: string
}

const CODE_LANGUAGE_META: Record<CodeLanguage, CodeLanguageMeta> = {
  javascript: { title: 'JavaScript Snippet', subtitle: 'ES2018+ Named Groups' },
  typescript: { title: 'TypeScript Snippet', subtitle: 'Typed RegExp.matchAll' },
  python: { title: 'Python Snippet', subtitle: 're.compile & finditer' },
  go: { title: 'Go Snippet', subtitle: 'regexp.MustCompile' },
  rust: { title: 'Rust Snippet', subtitle: 'regex::Regex captures' },
  java: { title: 'Java Snippet', subtitle: 'java.util.regex.Pattern' },
  csharp: { title: 'C# Snippet', subtitle: 'System.Text.RegularExpressions' },
  php: { title: 'PHP Snippet', subtitle: 'PCRE preg_match_all' },
  ruby: { title: 'Ruby Snippet', subtitle: 'Regexp.scan & gsub' },
  swift: { title: 'Swift Snippet', subtitle: 'Swift 5.7+ Regex / NSRegularExpression' },
  kotlin: { title: 'Kotlin Snippet', subtitle: 'kotlin.text.Regex' }
}

export function getCodeLanguageMeta(language: CodeLanguage): CodeLanguageMeta {
  return CODE_LANGUAGE_META[language]
}

export interface GenerateCodeOptions {
  pattern: string
  flags: string
  replacement: string
  language: CodeLanguage
  tabWidth?: 2 | 4
}

export function generateCodeSnippet({
  pattern,
  flags,
  replacement,
  language,
  tabWidth = 2
}: GenerateCodeOptions): string {
  const indent = ' '.repeat(tabWidth)
  const safePattern = pattern || '.*'
  const escapedPatternSlash = safePattern.replace(/(?<!\\)\//g, '\\/')
  const escapedDoubleQuotes = safePattern.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  const pythonPattern = safePattern.replace(/\(\?<([a-zA-Z_][a-zA-Z0-9_]*)>/g, '(?P<$1>')
  const hasReplacement = replacement.trim().length > 0
  const escapedReplDouble = replacement.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  const escapedReplSingle = replacement.replace(/'/g, "\\'")

  switch (language) {
    case 'javascript': {
      const lines = [
        `const re = /${escapedPatternSlash}/${flags};`,
        `for (const m of input.matchAll(re)) {`,
        `${indent}console.log(m[0], m.groups);`,
        `}`
      ]
      if (hasReplacement) {
        lines.push(`const replaced = input.replace(re, "${escapedReplDouble}");`)
      }
      return lines.join('\n')
    }

    case 'typescript': {
      const lines = [
        `const re = new RegExp("${escapedDoubleQuotes}", "${flags}");`,
        `const matches: RegExpMatchArray[] = Array.from(input.matchAll(re));`,
        `for (const match of matches) {`,
        `${indent}console.log({ match: match[0], groups: match.groups });`,
        `}`
      ]
      if (hasReplacement) {
        lines.push(`const replaced: string = input.replace(re, "${escapedReplDouble}");`)
      }
      return lines.join('\n')
    }

    case 'python': {
      const pyFlags: string[] = []
      if (flags.includes('i')) pyFlags.push('re.IGNORECASE')
      if (flags.includes('m')) pyFlags.push('re.MULTILINE')
      if (flags.includes('s')) pyFlags.push('re.DOTALL')
      const flagArg = pyFlags.length > 0 ? `, ${pyFlags.join(' | ')}` : ''
      const lines = [
        `import re`,
        ``,
        `pattern = re.compile(r"${pythonPattern.replace(/"/g, '\\"')}"${flagArg})`,
        `for m in pattern.finditer(text):`,
        `${indent}print(m.group(0), m.groupdict())`
      ]
      if (hasReplacement) {
        lines.push(`replaced = pattern.sub("${escapedReplDouble}", text)`)
      }
      return lines.join('\n')
    }

    case 'go': {
      let prefix = ''
      if (flags.includes('i')) prefix += 'i'
      if (flags.includes('m')) prefix += 'm'
      if (flags.includes('s')) prefix += 's'
      const flagPrefix = prefix ? `(?${prefix})` : ''
      const lines = [
        `package main`,
        ``,
        `import ("fmt"; "regexp")`,
        ``,
        `func main() {`,
        `${indent}re := regexp.MustCompile(\`${flagPrefix}${pythonPattern}\`)`,
        `${indent}for _, m := range re.FindAllStringSubmatch(input, -1) {`,
        `${indent}${indent}fmt.Println(m)`,
        `${indent}}`
      ]
      if (hasReplacement) {
        lines.push(`${indent}replaced := re.ReplaceAllString(input, "${escapedReplDouble}")`)
        lines.push(`${indent}fmt.Println(replaced)`)
      }
      lines.push(`}`)
      return lines.join('\n')
    }

    case 'rust': {
      const lines = [
        `use regex::Regex;`,
        ``,
        `let re = Regex::new(r#"${pythonPattern}"#).unwrap();`,
        `for caps in re.captures_iter(input) {`,
        `${indent}println!("{:?}", &caps[0]);`,
        `}`
      ]
      if (hasReplacement) {
        lines.push(`let replaced = re.replace_all(input, "${escapedReplDouble}");`)
      }
      return lines.join('\n')
    }

    case 'java': {
      const javaFlags: string[] = []
      if (flags.includes('i')) javaFlags.push('Pattern.CASE_INSENSITIVE')
      if (flags.includes('m')) javaFlags.push('Pattern.MULTILINE')
      if (flags.includes('s')) javaFlags.push('Pattern.DOTALL')
      const flagArg = javaFlags.length > 0 ? `, ${javaFlags.join(' | ')}` : ''
      const lines = [
        `import java.util.regex.*;`,
        ``,
        `Pattern p = Pattern.compile("${escapedDoubleQuotes}"${flagArg});`,
        `Matcher m = p.matcher(input);`,
        `while (m.find()) {`,
        `${indent}System.out.println(m.group());`,
        `}`
      ]
      if (hasReplacement) {
        lines.push(`String replaced = m.replaceAll("${escapedReplDouble}");`)
      }
      return lines.join('\n')
    }

    case 'csharp': {
      const csFlags: string[] = []
      if (flags.includes('i')) csFlags.push('RegexOptions.IgnoreCase')
      if (flags.includes('m')) csFlags.push('RegexOptions.Multiline')
      if (flags.includes('s')) csFlags.push('RegexOptions.Singleline')
      const flagArg = csFlags.length > 0 ? `, ${csFlags.join(' | ')}` : ''
      const lines = [
        `using System.Text.RegularExpressions;`,
        ``,
        `var regex = new Regex(@"${safePattern.replace(/"/g, '""')}"${flagArg});`,
        `foreach (Match match in regex.Matches(input)) {`,
        `${indent}Console.WriteLine(match.Value);`,
        `}`
      ]
      if (hasReplacement) {
        lines.push(`var replaced = regex.Replace(input, "${escapedReplDouble}");`)
      }
      return lines.join('\n')
    }

    case 'php': {
      const phpFlags = flags.replace('g', '')
      const lines = [
        `<?php`,
        `$pattern = '/${escapedPatternSlash}/${phpFlags}';`,
        `preg_match_all($pattern, $input, $matches, PREG_SET_ORDER);`,
        `foreach ($matches as $m) {`,
        `${indent}echo $m[0] . PHP_EOL;`,
        `}`
      ]
      if (hasReplacement) {
        lines.push(`$replaced = preg_replace($pattern, '${escapedReplSingle}', $input);`)
      }
      return lines.join('\n')
    }

    case 'ruby': {
      let rbFlags = ''
      if (flags.includes('i')) rbFlags += 'i'
      if (flags.includes('m') || flags.includes('s')) rbFlags += 'm'
      const lines = [
        `re = /${escapedPatternSlash}/${rbFlags}`,
        `input.scan(re) do |match|`,
        `${indent}p match`,
        `end`
      ]
      if (hasReplacement) {
        lines.push(`replaced = input.gsub(re, '${escapedReplSingle}')`)
      }
      return lines.join('\n')
    }

    case 'swift': {
      const swiftOpts: string[] = []
      if (flags.includes('i')) swiftOpts.push('.caseInsensitive')
      if (flags.includes('m')) swiftOpts.push('.anchorsMatchLineEndings')
      if (flags.includes('s')) swiftOpts.push('.dotMatchesLineSeparators')
      const optsArg = swiftOpts.length > 0 ? `[${swiftOpts.join(', ')}]` : '[]'
      const lines = [
        `import Foundation`,
        ``,
        `let regex = try NSRegularExpression(pattern: "${escapedDoubleQuotes}", options: ${optsArg})`,
        `let range = NSRange(input.startIndex..., in: input)`,
        `for match in regex.matches(in: input, range: range) {`,
        `${indent}print(Range(match.range, in: input).map { String(input[$0]) } ?? "")`,
        `}`
      ]
      if (hasReplacement) {
        lines.push(
          `let replaced = regex.stringByReplacingMatches(in: input, range: range, withTemplate: "${escapedReplDouble}")`
        )
      }
      return lines.join('\n')
    }

    case 'kotlin': {
      const ktOpts: string[] = []
      if (flags.includes('i')) ktOpts.push('RegexOption.IGNORE_CASE')
      if (flags.includes('m')) ktOpts.push('RegexOption.MULTILINE')
      if (flags.includes('s')) ktOpts.push('RegexOption.DOT_MATCHES_ALL')
      const optsArg = ktOpts.length > 0 ? `, setOf(${ktOpts.join(', ')})` : ''
      const lines = [
        `val regex = Regex("${escapedDoubleQuotes}"${optsArg})`,
        `for (match in regex.findAll(input)) {`,
        `${indent}println(match.value)`,
        `}`
      ]
      if (hasReplacement) {
        lines.push(`val replaced = regex.replace(input, "${escapedReplDouble}")`)
      }
      return lines.join('\n')
    }
  }
}

export interface EvaluateTestCasesOptions {
  pattern: string
  flags: string
  replacement: string
  engine: RegexEngine
  cases: RegexTestCase[]
}

export function evaluateTestCases({
  pattern,
  flags,
  replacement,
  engine,
  cases
}: EvaluateTestCasesOptions): RegexTestCaseResult[] {
  return cases.map((tc) => {
    const execResult = executeRegex({
      pattern,
      flags,
      input: tc.input,
      engine
    })

    if (!execResult.ok) {
      return {
        id: tc.id,
        passed: false,
        actualSummary: `Pattern error: ${execResult.error ?? 'Invalid regex'}`,
        actualMatchCount: 0,
        error: execResult.error
      }
    }

    const matchCount = execResult.matches.length
    const firstMatch = execResult.matches[0]?.value

    switch (tc.expectation) {
      case 'matches': {
        const passed = matchCount > 0
        return {
          id: tc.id,
          passed,
          actualSummary: passed
            ? `Matched ${matchCount} time${matchCount === 1 ? '' : 's'} ("${firstMatch ?? ''}")`
            : 'No matches found',
          actualMatchCount: matchCount,
          actualFirstMatch: firstMatch
        }
      }

      case 'noMatch': {
        const passed = matchCount === 0
        return {
          id: tc.id,
          passed,
          actualSummary: passed
            ? 'No matches (as expected)'
            : `Unexpectedly matched ${matchCount} time${matchCount === 1 ? '' : 's'} ("${firstMatch ?? ''}")`,
          actualMatchCount: matchCount,
          actualFirstMatch: firstMatch
        }
      }

      case 'matchCount': {
        const expected = tc.expectedCount ?? 0
        const passed = matchCount === expected
        return {
          id: tc.id,
          passed,
          actualSummary: `Got ${matchCount} match${matchCount === 1 ? '' : 'es'} (expected ${expected})`,
          actualMatchCount: matchCount,
          actualFirstMatch: firstMatch
        }
      }

      case 'firstMatch': {
        const expected = tc.expectedText ?? ''
        const passed = matchCount > 0 && firstMatch === expected
        return {
          id: tc.id,
          passed,
          actualSummary:
            matchCount > 0
              ? `First match: "${firstMatch ?? ''}" (expected "${expected}")`
              : `No match (expected "${expected}")`,
          actualMatchCount: matchCount,
          actualFirstMatch: firstMatch
        }
      }

      case 'replacement': {
        const preview = computeReplacePreview({
          pattern,
          flags,
          input: tc.input,
          replacement,
          engine
        })
        if (!preview.ok) {
          return {
            id: tc.id,
            passed: false,
            actualSummary: `Replace error: ${preview.error ?? 'Invalid regex'}`,
            actualMatchCount: matchCount,
            actualFirstMatch: firstMatch,
            error: preview.error
          }
        }
        const expected = tc.expectedText ?? ''
        const passed = preview.output === expected
        return {
          id: tc.id,
          passed,
          actualSummary: passed
            ? `Replacement matched "${preview.output}"`
            : `Got "${preview.output}" (expected "${expected}")`,
          actualMatchCount: matchCount,
          actualFirstMatch: firstMatch,
          actualReplacement: preview.output
        }
      }
    }
  })
}
