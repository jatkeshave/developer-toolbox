/* eslint-disable @typescript-eslint/explicit-function-return-type */
import fs from 'node:fs'
import { builtinModules } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUTPUT_PATH = path.join(ROOT_DIR, 'THIRD_PARTY_NOTICES.md')

const ALIAS_PREFIXES = ['@renderer', '@shared', '@main', '@preload']
const BUILTIN_MODULE_SET = new Set(
  builtinModules.flatMap((mod) => (mod.startsWith('node:') ? [mod, mod.slice(5)] : [mod]))
)

export const ALLOWED_LICENSES = new Set([
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  '0BSD',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'CC-BY-4.0',
  'Unlicense',
  'Python-2.0',
  'MPL-2.0',
  'Zlib',
  'OFL-1.1'
])

/**
 * Strip block comments and line comments outside string/template literals.
 * @param {string} source
 * @returns {string}
 */
function stripComments(source) {
  return source.replace(
    /("(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`)|\/\*[\s\S]*?\*\/|(?:^|\s)\/\/[^\n]*/gm,
    (match, stringLiteral) => (stringLiteral ? stringLiteral : ' ')
  )
}

/**
 * Strip query/hash suffixes (e.g. ?url, ?worker, ?asset) from a specifier.
 * @param {string} specifier
 * @returns {string}
 */
function stripQuerySuffix(specifier) {
  return specifier.split(/[?#]/)[0]
}

/**
 * Determine whether a raw specifier should be ignored as non-package.
 * @param {string} specifier
 * @returns {boolean}
 */
function isIgnoredSpecifier(specifier) {
  if (!specifier) return true
  if (specifier.startsWith('.') || specifier.startsWith('/')) return true
  if (specifier.startsWith('node:')) return true
  if (/^(?:https?|data|virtual):/i.test(specifier)) return true
  return ALIAS_PREFIXES.some((alias) => specifier === alias || specifier.startsWith(`${alias}/`))
}

/**
 * Extract bare package specifiers from JS/TS/CSS source text.
 * Skips type-only imports/exports, relative paths, workspace aliases,
 * `node:` builtins, and strips query suffixes (`?url`, `?worker`, `?asset`).
 * @param {string} source
 * @returns {string[]}
 */
export function extractSpecifiers(source) {
  const cleaned = stripComments(source)
  const specifiers = new Set()

  const addRaw = (raw) => {
    const trimmed = raw.trim()
    if (isIgnoredSpecifier(trimmed)) return
    const clean = stripQuerySuffix(trimmed)
    if (!clean || isIgnoredSpecifier(clean)) return
    specifiers.add(clean)
  }

  // Single-pass token scanner so string/template literals are skipped and never misparsed as imports.
  const tokenRe = new RegExp(
    [
      // 1: dynamic import('...')
      /(?<!\.)\bimport\s*\(\s*(?<q1>['"])(?<dyn>[^'"\n]+)\k<q1>(?=\s*[,)])/.source,
      // 2: static import ... from '...'
      /(?<!\.)\bimport\s+(?<impType>type\b)?(?<impClause>[^;'"`]*?)\bfrom\s*(?<q2>['"])(?<imp>[^'"\n]+)\k<q2>/
        .source,
      // 3: side-effect import '...'
      /(?<!\.)\bimport\s+(?<sideType>type\s+)?(?<q3>['"])(?<side>[^'"\n]+)\k<q3>/.source,
      // 4: export ... from '...'
      /(?<!\.)\bexport\s+(?<expType>type\b)?\s*(?:\*(?:\s+as\s+[A-Za-z_$][\w$]*)?|\{[^}]*\})\s*from\s*(?<q4>['"])(?<exp>[^'"\n]+)\k<q4>/
        .source,
      // 5: CSS @import '...' or @import url('...')
      /@import\s+(?:url\(\s*)?(?<q5>['"])(?<css>[^'"\n]+)\k<q5>/.source,
      // 6: skip plain string and template literals
      /"(?:\\[\s\S]|[^"\\])*"/.source,
      /'(?:\\[\s\S]|[^'\\])*'/.source,
      /`(?:\\[\s\S]|[^`\\])*`/.source
    ].join('|'),
    'g'
  )

  for (const match of cleaned.matchAll(tokenRe)) {
    const groups = match.groups ?? {}
    if (groups.dyn) {
      addRaw(groups.dyn)
    } else if (groups.imp) {
      if (!(groups.impType && (groups.impClause ?? '').trim().length > 0)) {
        addRaw(groups.imp)
      }
    } else if (groups.side) {
      if (!groups.sideType) {
        addRaw(groups.side)
      }
    } else if (groups.exp) {
      if (!groups.expType) {
        addRaw(groups.exp)
      }
    } else if (groups.css) {
      addRaw(groups.css)
    }
  }

  return [...specifiers]
}

/**
 * Convert a bare specifier into its npm package name (`@scope/name` or first segment).
 * @param {string} specifier
 * @returns {string | null}
 */
export function toPackageName(specifier) {
  if (typeof specifier !== 'string') return null
  const clean = stripQuerySuffix(specifier.trim())
  if (!clean || clean.startsWith('.') || clean.startsWith('/')) return null
  if (clean.startsWith('@')) {
    const parts = clean.split('/')
    if (parts.length < 2 || !parts[0] || !parts[1]) return null
    return `${parts[0]}/${parts[1]}`
  }
  const [first] = clean.split('/')
  return first || null
}

/**
 * Check whether an SPDX license expression is satisfied by the allowlist.
 * Supports parenthesized expressions, `OR` (any allowed), and `AND` (all allowed).
 * @param {string | undefined | null} license
 * @param {Set<string>} [allowlist]
 * @returns {boolean}
 */
export function isLicenseAllowed(license, allowlist = ALLOWED_LICENSES) {
  if (typeof license !== 'string') return false
  const trimmed = license.trim()
  if (!trimmed) return false

  const tokens = []
  let i = 0
  while (i < trimmed.length) {
    const ch = trimmed[i]
    if (/\s/.test(ch)) {
      i += 1
      continue
    }
    if (ch === '(' || ch === ')') {
      tokens.push(ch)
      i += 1
      continue
    }
    let j = i
    while (j < trimmed.length && !/[\s()]/.test(trimmed[j])) {
      j += 1
    }
    tokens.push(trimmed.slice(i, j))
    i = j
  }

  if (tokens.length === 0) return false

  let pos = 0
  let valid = true

  const parsePrimary = () => {
    const token = tokens[pos]
    if (!token || token === ')' || token === 'OR' || token === 'AND' || token === 'WITH') {
      valid = false
      return false
    }
    if (token === '(') {
      pos += 1
      const inner = parseOr()
      if (tokens[pos] !== ')') {
        valid = false
        return false
      }
      pos += 1
      return inner
    }
    pos += 1
    if (tokens[pos] === 'WITH') {
      pos += 1
      if (!tokens[pos] || tokens[pos] === '(' || tokens[pos] === ')') {
        valid = false
        return false
      }
      pos += 1
      return false
    }
    return allowlist.has(token)
  }

  const parseAnd = () => {
    let result = parsePrimary()
    while (tokens[pos] === 'AND') {
      pos += 1
      const rhs = parsePrimary()
      result = result && rhs
    }
    return result
  }

  const parseOr = () => {
    let result = parseAnd()
    while (tokens[pos] === 'OR') {
      pos += 1
      const rhs = parseAnd()
      result = result || rhs
    }
    return result
  }

  const result = parseOr()
  if (!valid || pos !== tokens.length) return false
  return result
}

/**
 * Deterministic UTF-16 code-unit string comparison.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function compareStrings(a, b) {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}

/**
 * Recursively list `src` files matching `{ts,tsx,css}`, skipping `*.test.*`
 * and `src/renderer/src/test/**`.
 * @param {string} rootDir
 * @param {string} srcDir
 * @returns {string[]}
 */
function collectSourceFiles(rootDir, srcDir) {
  if (!fs.existsSync(srcDir)) return []
  const files = []

  function walk(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true })
    entries.sort((a, b) => compareStrings(a.name, b.name))

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name)
      const relPosix = path.relative(rootDir, fullPath).split(path.sep).join('/')

      if (entry.isDirectory()) {
        if (relPosix === 'src/renderer/src/test') continue
        walk(fullPath)
      } else if (entry.isFile()) {
        if (!/\.(?:ts|tsx|css)$/.test(entry.name)) continue
        if (/\.test\.[^.]+$/.test(entry.name)) continue
        files.push(fullPath)
      }
    }
  }

  walk(srcDir)
  return files
}

/**
 * Resolve `node_modules/<dep>/package.json` by walking up from `startDir`.
 * @param {string} depName
 * @param {string} startDir
 * @returns {string | null}
 */
function resolvePackageDir(depName, startDir) {
  let current = startDir
  while (true) {
    const candidate = path.join(current, 'node_modules', ...depName.split('/'))
    const pkgJsonPath = path.join(candidate, 'package.json')
    if (fs.existsSync(pkgJsonPath)) {
      return fs.realpathSync(candidate)
    }
    const parent = path.dirname(current)
    if (parent === current) break
    current = parent
  }
  return null
}

/**
 * Normalize package.json `license` or legacy `licenses` into an SPDX-like string.
 * @param {Record<string, unknown>} pkg
 * @returns {string}
 */
function normalizeLicense(pkg) {
  if (typeof pkg.license === 'string' && pkg.license.trim()) {
    return pkg.license.trim()
  }
  if (
    pkg.license &&
    typeof pkg.license === 'object' &&
    'type' in pkg.license &&
    typeof pkg.license.type === 'string'
  ) {
    return pkg.license.type.trim() || 'UNKNOWN'
  }
  if (Array.isArray(pkg.licenses)) {
    const types = pkg.licenses
      .map((entry) => {
        if (typeof entry === 'string') return entry.trim()
        if (entry && typeof entry === 'object' && typeof entry.type === 'string') {
          return entry.type.trim()
        }
        return ''
      })
      .filter(Boolean)
    if (types.length === 1) return types[0]
    if (types.length > 1) return `(${types.join(' OR ')})`
  }
  return 'UNKNOWN'
}

/**
 * Normalize package.json `repository` (or fallback `homepage`) to a readable URL.
 * @param {Record<string, unknown>} pkg
 * @returns {string}
 */
function normalizeRepository(pkg) {
  let raw = ''
  if (typeof pkg.repository === 'string') {
    raw = pkg.repository.trim()
  } else if (
    pkg.repository &&
    typeof pkg.repository === 'object' &&
    'url' in pkg.repository &&
    typeof pkg.repository.url === 'string'
  ) {
    raw = pkg.repository.url.trim()
  } else if (typeof pkg.homepage === 'string') {
    raw = pkg.homepage.trim()
  }

  if (!raw) return ''

  let url = raw
    .replace(/^git\+/, '')
    .replace(/^git:\/\//, 'https://')
    .replace(/^ssh:\/\/git@github\.com\//, 'https://github.com/')
    .replace(/^git@github\.com:/, 'https://github.com/')
    .replace(/\.git$/, '')

  if (/^github:[^/]+\/[^/]+$/.test(url)) {
    url = `https://github.com/${url.slice('github:'.length)}`
  } else if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(url)) {
    url = `https://github.com/${url}`
  }

  return url
}

/**
 * Read LICENSE* / LICENCE* / COPYING* and NOTICE* files in a package directory.
 * @param {string} pkgDir
 * @returns {{ licenseFiles: Array<{ name: string, content: string }>, noticeFiles: Array<{ name: string, content: string }> }}
 */
function readPackageLegalFiles(pkgDir) {
  const entries = fs.readdirSync(pkgDir, { withFileTypes: true })
  const licenseFiles = []
  const noticeFiles = []

  const sortedFiles = entries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort(compareStrings)

  for (const name of sortedFiles) {
    if (/^(?:licen[cs]e|copying)/i.test(name)) {
      const content = fs
        .readFileSync(path.join(pkgDir, name), 'utf8')
        .replace(/\r\n/g, '\n')
        .trimEnd()
      licenseFiles.push({ name, content })
    } else if (/^notice/i.test(name)) {
      const content = fs
        .readFileSync(path.join(pkgDir, name), 'utf8')
        .replace(/\r\n/g, '\n')
        .trimEnd()
      noticeFiles.push({ name, content })
    }
  }

  return { licenseFiles, noticeFiles }
}

/**
 * Collect the transitive runtime dependency closure for the app.
 * @param {string} [rootDir]
 * @returns {Array<{
 *   name: string,
 *   version: string,
 *   license: string,
 *   repository: string,
 *   licenseFiles: Array<{ name: string, content: string }>,
 *   noticeFiles: Array<{ name: string, content: string }>
 * }>}
 */
export function collectShippedPackages(rootDir = ROOT_DIR) {
  const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'))
  const srcFiles = collectSourceFiles(rootDir, path.join(rootDir, 'src'))

  const rootPackages = new Set([...Object.keys(rootPkg.dependencies ?? {}), 'electron'])
  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8')
    for (const spec of extractSpecifiers(content)) {
      const pkgName = toPackageName(spec)
      if (pkgName) rootPackages.add(pkgName)
    }
  }

  /** @type {Array<{ name: string, startDir: string, optional: boolean, isRoot: boolean }>} */
  const queue = [...rootPackages]
    .sort(compareStrings)
    .map((name) => ({ name, startDir: rootDir, optional: false, isRoot: true }))

  const visitedDirs = new Set()
  const byKey = new Map()

  while (queue.length > 0) {
    const item = queue.shift()
    if (!item) continue

    const resolvedDir =
      resolvePackageDir(item.name, item.startDir) ??
      (item.startDir !== rootDir ? resolvePackageDir(item.name, rootDir) : null)

    if (!resolvedDir) {
      if (item.optional) continue
      if (item.isRoot && BUILTIN_MODULE_SET.has(item.name)) continue
      throw new Error(`Unable to resolve package "${item.name}" from ${item.startDir}`)
    }

    if (visitedDirs.has(resolvedDir)) continue
    visitedDirs.add(resolvedDir)

    const pkgJson = JSON.parse(fs.readFileSync(path.join(resolvedDir, 'package.json'), 'utf8'))
    const name = typeof pkgJson.name === 'string' ? pkgJson.name : item.name
    const version = typeof pkgJson.version === 'string' ? pkgJson.version : 'unknown'
    const key = `${name}@${version}`

    if (!byKey.has(key)) {
      const { licenseFiles, noticeFiles } = readPackageLegalFiles(resolvedDir)
      byKey.set(key, {
        name,
        version,
        license: normalizeLicense(pkgJson),
        repository: normalizeRepository(pkgJson),
        licenseFiles,
        noticeFiles
      })
    }

    const deps =
      pkgJson.dependencies && typeof pkgJson.dependencies === 'object' ? pkgJson.dependencies : {}
    const optDeps =
      pkgJson.optionalDependencies && typeof pkgJson.optionalDependencies === 'object'
        ? pkgJson.optionalDependencies
        : {}

    const childNames = new Set([...Object.keys(deps), ...Object.keys(optDeps)])
    for (const childName of [...childNames].sort(compareStrings)) {
      const isOptional = !(childName in deps) && childName in optDeps
      queue.push({
        name: childName,
        startDir: resolvedDir,
        optional: isOptional,
        isRoot: false
      })
    }
  }

  return [...byKey.values()].sort((a, b) => {
    const byName = compareStrings(a.name, b.name)
    return byName !== 0 ? byName : compareStrings(a.version, b.version)
  })
}

/**
 * Create a Markdown fence longer than any backtick run inside `text`.
 * @param {string} text
 * @returns {string}
 */
function makeFence(text) {
  let maxRun = 2
  for (const match of text.matchAll(/`+/g)) {
    if (match[0].length > maxRun) {
      maxRun = match[0].length
    }
  }
  return '`'.repeat(maxRun + 1)
}

/**
 * Escape Markdown table cell separators.
 * @param {string} value
 * @returns {string}
 */
function escapeTableCell(value) {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
}

/**
 * Render `THIRD_PARTY_NOTICES.md` contents from collected packages.
 * @param {ReturnType<typeof collectShippedPackages>} packages
 * @returns {string}
 */
export function renderNoticesMarkdown(packages) {
  const lines = [
    '# Third-Party Notices',
    '',
    'This document contains the licenses and notices for third-party packages shipped with Developer Toolbox.',
    '',
    'Generated by `pnpm run licenses:generate`. Do not edit manually.',
    '',
    '## Summary',
    '',
    '| Package | Version | License | Repository |',
    '| --- | --- | --- | --- |'
  ]

  for (const pkg of packages) {
    const repo = pkg.repository || 'N/A'
    lines.push(
      `| ${escapeTableCell(pkg.name)} | ${escapeTableCell(pkg.version)} | ${escapeTableCell(pkg.license)} | ${escapeTableCell(repo)} |`
    )
  }

  const missingLicenseText = []

  for (const pkg of packages) {
    if (pkg.licenseFiles.length === 0) {
      missingLicenseText.push(pkg)
    }

    const legalFiles = [...pkg.licenseFiles, ...pkg.noticeFiles]
    if (legalFiles.length === 0) continue

    lines.push('', `## ${pkg.name}@${pkg.version}`, '')
    lines.push(`- **License:** \`${pkg.license}\``)
    lines.push(`- **Repository:** ${pkg.repository || 'N/A'}`)

    for (const file of legalFiles) {
      const fence = makeFence(file.content)
      lines.push('', `### ${file.name}`, '', `${fence}text`, file.content, fence)
    }
  }

  lines.push('', '## Missing license text', '')
  if (missingLicenseText.length === 0) {
    lines.push('None.')
  } else {
    for (const pkg of missingLicenseText) {
      lines.push(`- ${pkg.name}@${pkg.version} (${pkg.license})`)
    }
  }

  lines.push('')
  return lines.join('\n')
}

/**
 * CLI entry point.
 * @param {string[]} [argv]
 * @returns {number}
 */
export function main(argv = process.argv.slice(2)) {
  const checkOnly = argv.includes('--check')
  const packages = collectShippedPackages(ROOT_DIR)

  if (checkOnly) {
    const disallowed = packages.filter((pkg) => !isLicenseAllowed(pkg.license))
    if (disallowed.length > 0) {
      console.error('Disallowed third-party licenses found:')
      for (const pkg of disallowed) {
        console.error(`  - ${pkg.name}@${pkg.version}: ${pkg.license}`)
      }
      return 1
    }

    const missing = packages.filter((pkg) => pkg.licenseFiles.length === 0)
    console.log(
      `License check passed for ${packages.length} shipped package(s)` +
        (missing.length > 0 ? ` (${missing.length} without license file).` : '.')
    )
    return 0
  }

  const markdown = renderNoticesMarkdown(packages)
  fs.writeFileSync(OUTPUT_PATH, markdown, 'utf8')
  const missing = packages.filter((pkg) => pkg.licenseFiles.length === 0)
  console.log(
    `Generated ${path.relative(ROOT_DIR, OUTPUT_PATH)} for ${packages.length} shipped package(s)` +
      (missing.length > 0 ? ` (${missing.length} missing license text).` : '.')
  )
  return 0
}

function isExecutedAsEntryPoint() {
  if (!process.argv[1]) return false
  try {
    return (
      fs.realpathSync(fileURLToPath(import.meta.url)) ===
      fs.realpathSync(path.resolve(process.argv[1]))
    )
  } catch {
    return false
  }
}

if (isExecutedAsEntryPoint()) {
  const exitCode = main()
  if (exitCode !== 0) {
    process.exit(exitCode)
  }
}
