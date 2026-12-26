/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_REPO = 'jatkeshave/developer-toolbox'
const TAG_RE = /^v(\d+\.\d+\.\d+)(?:-(alpha|beta|rc)\.(\d+))?$/
const CONVENTIONAL_RE = /^(?<type>[a-z]+)(?:\((?<scope>[^)]+)\))?(?<bang>!)?:\s*(?<description>.+)$/
const BREAKING_FOOTER_RE = /^BREAKING[ -]CHANGE:\s*(.+)$/m

const RELEASE_SECTIONS = [
  { key: 'breaking', title: 'Breaking Changes' },
  { key: 'feat', title: 'Features' },
  { key: 'fix', title: 'Bug Fixes' },
  { key: 'perf', title: 'Performance' },
  { key: 'revert', title: 'Reverts' },
  { key: 'refactor', title: 'Refactoring' }
]

/**
 * Parse and strictly validate a release tag (`vX.Y.Z` or `vX.Y.Z-(alpha|beta|rc).N`).
 * @param {string} tag
 */
export function parseTag(tag) {
  if (typeof tag !== 'string') {
    throw new Error(`Invalid release tag: expected string, got ${typeof tag}.`)
  }

  const match = TAG_RE.exec(tag)
  if (!match) {
    throw new Error(
      `Invalid release tag "${tag}". Expected format vX.Y.Z or vX.Y.Z-(alpha|beta|rc).N.`
    )
  }

  const [, baseVersion, prereleaseChannel, prereleaseNum] = match
  const isPrerelease = Boolean(prereleaseChannel)
  const channel = prereleaseChannel ?? 'stable'
  const version = isPrerelease
    ? `${baseVersion}-${prereleaseChannel}.${prereleaseNum}`
    : baseVersion

  return {
    tag,
    version,
    baseVersion,
    channel,
    isPrerelease,
    prereleaseNumber: prereleaseNum ? Number.parseInt(prereleaseNum, 10) : null,
    makeLatest: !isPrerelease
  }
}

/**
 * Return expected release artifacts using exact electron-builder arch naming.
 * @param {string} version
 * @param {{ includeNotices?: boolean }} [options]
 */
export function getExpectedArtifacts(version, options = {}) {
  const { includeNotices = true } = options
  const v = version

  const installers = [
    // Linux x64 (snap is x64 only)
    {
      filename: `developer-toolbox-${v}-linux-x86_64.AppImage`,
      platform: 'Linux',
      arch: 'x64',
      format: 'AppImage',
      autoUpdate: true
    },
    {
      filename: `developer-toolbox-${v}-linux-amd64.deb`,
      platform: 'Linux',
      arch: 'x64',
      format: 'deb',
      autoUpdate: true
    },
    {
      filename: `developer-toolbox-${v}-linux-x86_64.rpm`,
      platform: 'Linux',
      arch: 'x64',
      format: 'rpm',
      autoUpdate: true
    },
    {
      filename: `developer-toolbox-${v}-linux-x64.pacman`,
      platform: 'Linux',
      arch: 'x64',
      format: 'pacman',
      autoUpdate: true
    },
    {
      filename: `developer-toolbox-${v}-linux-x64.tar.gz`,
      platform: 'Linux',
      arch: 'x64',
      format: 'tar.gz',
      autoUpdate: false
    },
    {
      filename: `developer-toolbox-${v}-linux-amd64.snap`,
      platform: 'Linux',
      arch: 'x64',
      format: 'snap',
      autoUpdate: false
    },
    // Linux arm64
    {
      filename: `developer-toolbox-${v}-linux-arm64.AppImage`,
      platform: 'Linux',
      arch: 'arm64',
      format: 'AppImage',
      autoUpdate: true
    },
    {
      filename: `developer-toolbox-${v}-linux-arm64.deb`,
      platform: 'Linux',
      arch: 'arm64',
      format: 'deb',
      autoUpdate: true
    },
    {
      filename: `developer-toolbox-${v}-linux-aarch64.rpm`,
      platform: 'Linux',
      arch: 'arm64',
      format: 'rpm',
      autoUpdate: true
    },
    {
      filename: `developer-toolbox-${v}-linux-aarch64.pacman`,
      platform: 'Linux',
      arch: 'arm64',
      format: 'pacman',
      autoUpdate: true
    },
    {
      filename: `developer-toolbox-${v}-linux-arm64.tar.gz`,
      platform: 'Linux',
      arch: 'arm64',
      format: 'tar.gz',
      autoUpdate: false
    }
  ]

  const updaterFiles = ['latest-linux.yml', 'latest-linux-arm64.yml']
  const noticesFiles = includeNotices ? ['THIRD_PARTY_NOTICES.md'] : []
  const requiredFiles = [
    ...installers.map((item) => item.filename),
    ...updaterFiles,
    ...noticesFiles
  ]

  return {
    installers,
    updaterFiles,
    noticesFiles,
    requiredFiles
  }
}

/**
 * Strip single, double, or unquoted YAML scalar value.
 * @param {string} raw
 * @returns {string}
 */
function parseYamlScalar(raw) {
  const trimmed = raw.trim()
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'")
  }
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/\\(["\\])/g, '$1')
  }
  return trimmed.replace(/\s+#.*$/, '').trim()
}

/**
 * Parse electron-updater YAML metadata without external dependencies.
 * Extracts top-level `version:` and all `url:` entries.
 * @param {string} content
 * @returns {{ version: string | null, urls: string[] }}
 */
export function parseUpdaterYaml(content) {
  const normalized = content.replace(/\r\n/g, '\n')
  const lines = normalized.split('\n')

  let version = null
  const urls = []

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue

    const versionMatch = /^version:\s*(.+)$/.exec(line)
    if (versionMatch && version === null) {
      version = parseYamlScalar(versionMatch[1])
      continue
    }

    const urlMatch = /^\s*(?:-\s*)?url:\s*(.+)$/.exec(line)
    if (urlMatch) {
      const value = parseYamlScalar(urlMatch[1])
      if (value) urls.push(value)
    }
  }

  return { version, urls }
}

/**
 * Validate staging directory completeness and auto-updater YAML cross-references.
 * @param {string} stagingDir
 * @param {string} version
 * @param {{ includeNotices?: boolean }} [options]
 */
export function validateStagingArtifacts(stagingDir, version, options = {}) {
  const expected = getExpectedArtifacts(version, options)
  const errors = []
  const sizes = {}

  for (const filename of expected.requiredFiles) {
    const fullPath = path.join(stagingDir, filename)
    if (!fs.existsSync(fullPath)) {
      errors.push(`Missing required artifact: ${filename}`)
      continue
    }
    const stat = fs.statSync(fullPath)
    if (!stat.isFile() || stat.size === 0) {
      errors.push(`Empty or invalid artifact: ${filename}`)
      continue
    }
    sizes[filename] = stat.size
  }

  const blockmaps = fs
    .readdirSync(stagingDir)
    .filter((name) => name.endsWith('.blockmap'))
    .sort()

  for (const blockmap of blockmaps) {
    const stat = fs.statSync(path.join(stagingDir, blockmap))
    if (!stat.isFile() || stat.size === 0) {
      errors.push(`Empty or invalid blockmap: ${blockmap}`)
      continue
    }
    sizes[blockmap] = stat.size
  }

  if (errors.length > 0) {
    throw new Error(`Staging artifact validation failed:\n- ${errors.join('\n- ')}`)
  }

  const updaterResults = {}
  const updaterErrors = []

  for (const ymlFile of expected.updaterFiles) {
    const content = fs.readFileSync(path.join(stagingDir, ymlFile), 'utf8')
    const parsed = parseUpdaterYaml(content)
    updaterResults[ymlFile] = parsed

    if (parsed.version !== version) {
      updaterErrors.push(
        `${ymlFile}: expected version "${version}", found "${parsed.version ?? '(missing)'}"`
      )
    }

    if (parsed.urls.length === 0) {
      updaterErrors.push(`${ymlFile}: no "url:" entries found`)
    }

    for (const url of parsed.urls) {
      if (url.includes('/') || url.includes('\\') || path.basename(url) !== url) {
        updaterErrors.push(`${ymlFile}: invalid artifact url "${url}"`)
        continue
      }
      const targetPath = path.join(stagingDir, url)
      if (!fs.existsSync(targetPath)) {
        updaterErrors.push(
          `${ymlFile}: referenced artifact "${url}" is missing in staging directory`
        )
        continue
      }
      const stat = fs.statSync(targetPath)
      if (!stat.isFile() || stat.size === 0) {
        updaterErrors.push(`${ymlFile}: referenced artifact "${url}" is empty`)
      }
    }
  }

  if (updaterErrors.length > 0) {
    throw new Error(`Auto-updater metadata validation failed:\n- ${updaterErrors.join('\n- ')}`)
  }

  const checksumFiles = [
    ...new Set([
      ...expected.installers.map((item) => item.filename),
      ...expected.updaterFiles,
      ...blockmaps
    ])
  ].sort()

  return {
    expected,
    blockmaps,
    checksumFiles,
    sizes,
    updaterResults
  }
}

/**
 * Compute sorted GNU-format SHA256SUMS.txt for the specified files in stagingDir.
 * @param {string} stagingDir
 * @param {string[]} filenames
 */
export function generateSha256Sums(stagingDir, filenames) {
  const sorted = [...new Set(filenames)].sort()
  const entries = []

  for (const filename of sorted) {
    const filePath = path.join(stagingDir, filename)
    const buffer = fs.readFileSync(filePath)
    const hash = createHash('sha256').update(buffer).digest('hex')
    entries.push({ filename, hash })
  }

  const content = `${entries.map(({ hash, filename }) => `${hash}  ${filename}`).join('\n')}\n`
  const outputPath = path.join(stagingDir, 'SHA256SUMS.txt')
  fs.writeFileSync(outputPath, content, 'utf8')

  return { outputPath, content, entries }
}

/**
 * Parse a conventional commit subject and optional body.
 * @param {string} subject
 * @param {string} [body]
 */
export function parseConventionalCommit(subject, body = '') {
  if (typeof subject !== 'string') return null
  const trimmed = subject.trim()
  if (!trimmed) return null

  const match = CONVENTIONAL_RE.exec(trimmed)
  if (!match || !match.groups) return null

  const type = match.groups.type.toLowerCase()
  const scope = match.groups.scope ? match.groups.scope.trim() : null
  const description = match.groups.description.trim()
  const hasBang = Boolean(match.groups.bang)
  const footerMatch = typeof body === 'string' ? BREAKING_FOOTER_RE.exec(body) : null
  const breakingNote = footerMatch ? footerMatch[1].trim() : hasBang ? description : null

  return {
    raw: trimmed,
    type,
    scope,
    description,
    breaking: Boolean(hasBang || footerMatch),
    breakingNote,
    body: typeof body === 'string' ? body : ''
  }
}

/**
 * Group parsed commits into release-note sections.
 * @param {Array<object | string>} commits
 */
export function groupReleaseCommits(commits) {
  const groups = {
    breaking: [],
    feat: [],
    fix: [],
    perf: [],
    revert: [],
    refactor: []
  }

  for (const item of commits) {
    const isString = typeof item === 'string'
    const parsed =
      !isString && item && typeof item.type === 'string' && typeof item.description === 'string'
        ? item
        : parseConventionalCommit(isString ? item : item?.subject, isString ? '' : item?.body)

    if (!parsed) continue
    if (parsed.type === 'chore' && parsed.scope === 'release') continue

    const hash = !isString && item && typeof item.hash === 'string' ? item.hash : null

    if (parsed.breaking) {
      groups.breaking.push({
        scope: parsed.scope,
        text: parsed.breakingNote || parsed.description,
        hash
      })
    }

    if (parsed.type in groups && parsed.type !== 'breaking') {
      groups[parsed.type].push({
        scope: parsed.scope,
        text: parsed.description,
        hash
      })
    }
  }

  return groups
}

/**
 * Format byte count into a human-readable size (`MB` / `KB`).
 * @param {number} bytes
 * @returns {string}
 */
function formatBytes(bytes) {
  if (bytes <= 0) return '0 B'
  const mb = bytes / (1024 * 1024)
  if (mb >= 1) {
    return `${mb.toFixed(1)} MB`
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/**
 * Format a single changelog bullet line.
 * @param {{ scope: string | null, text: string, hash: string | null }} entry
 * @returns {string}
 */
function formatCommitBullet(entry) {
  const prefix = entry.scope ? `**${entry.scope}:** ` : ''
  const suffix = entry.hash ? ` (${entry.hash})` : ''
  return `- ${prefix}${entry.text}${suffix}`
}

/**
 * Format structured Markdown release notes.
 * @param {object} params
 * @param {string} params.tag
 * @param {object} [params.parsedTag]
 * @param {string} [params.repo]
 * @param {string | null} [params.prevTag]
 * @param {Array<object | string>} [params.commits]
 * @param {Array<{ filename: string, platform: string, arch: string, format: string, autoUpdate: boolean, sizeBytes: number }>} [params.artifacts]
 * @param {boolean} [params.notesOnly]
 * @returns {string}
 */
export function formatReleaseNotes(params) {
  const {
    tag,
    parsedTag = parseTag(tag),
    repo = DEFAULT_REPO,
    prevTag = null,
    commits = [],
    artifacts = [],
    notesOnly = false
  } = params

  const v = parsedTag.version
  const owner = repo.split('/')[0]
  const releaseBaseUrl = `https://github.com/${repo}/releases/download/${tag}`
  const lines = []

  if (parsedTag.isPrerelease) {
    lines.push(
      '> [!WARNING]',
      `> This is a **${parsedTag.channel}** prerelease (\`${tag}\`).`,
      '> `electron-updater` note: `alpha` and `beta` installs auto-promote to newer stable releases, while `rc` installs stay pinned to the `rc` channel.',
      ''
    )
  }

  lines.push('## What Changed', '')

  const groups = groupReleaseCommits(commits)
  let hasEntries = false

  for (const { key, title } of RELEASE_SECTIONS) {
    const entries = groups[key]
    if (!entries || entries.length === 0) continue
    hasEntries = true
    lines.push(`### ${title}`, '')
    for (const entry of entries) {
      lines.push(formatCommitBullet(entry))
    }
    lines.push('')
  }

  if (!hasEntries) {
    lines.push('No user-facing changes recorded for this release.', '')
  }

  if (prevTag) {
    lines.push(`**Full Changelog**: https://github.com/${repo}/compare/${prevTag}...${tag}`, '')
  }

  if (!notesOnly && artifacts.length > 0) {
    lines.push(
      '## Downloads',
      '',
      '| Platform | Arch | Format | Download | Size | Auto-Update |',
      '| --- | --- | --- | --- | ---: | :---: |'
    )
    for (const item of artifacts) {
      const url = `${releaseBaseUrl}/${item.filename}`
      const autoUpdateLabel = item.autoUpdate ? 'Yes' : 'No'
      lines.push(
        `| ${item.platform} | ${item.arch} | ${item.format} | [${item.filename}](${url}) | ${formatBytes(item.sizeBytes)} | ${autoUpdateLabel} |`
      )
    }
    lines.push('')
  }

  const appImage = `developer-toolbox-${v}-linux-x86_64.AppImage`
  const deb = `developer-toolbox-${v}-linux-amd64.deb`
  const rpm = `developer-toolbox-${v}-linux-x86_64.rpm`

  lines.push(
    '## Verification & Quick Install',
    '',
    `- Checksums: [SHA256SUMS.txt](${releaseBaseUrl}/SHA256SUMS.txt)`,
    `- Third-party notices: [THIRD_PARTY_NOTICES.md](${releaseBaseUrl}/THIRD_PARTY_NOTICES.md)`,
    '',
    '```bash',
    '# Verify checksums',
    'sha256sum -c --ignore-missing SHA256SUMS.txt',
    '',
    '# Verify SLSA build provenance',
    `gh attestation verify ${appImage} --owner ${owner}`,
    '',
    '# Run AppImage',
    `chmod +x ./${appImage}`,
    `./${appImage}`,
    '',
    '# Install on Debian / Ubuntu',
    `sudo apt install ./${deb}`,
    '',
    '# Install on Fedora / RHEL',
    `sudo dnf install ./${rpm}`,
    '```'
  )

  return `${lines.join('\n')}\n`
}

/**
 * Compare two parsed release tags by SemVer precedence (stable > rc > beta > alpha).
 * @param {ReturnType<typeof parseTag>} a
 * @param {ReturnType<typeof parseTag>} b
 * @returns {number}
 */
function compareParsedTags(a, b) {
  const pa = a.baseVersion.split('.').map((n) => Number.parseInt(n, 10))
  const pb = b.baseVersion.split('.').map((n) => Number.parseInt(n, 10))
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i]
  }
  const rank = { alpha: 1, beta: 2, rc: 3, stable: 4 }
  if (rank[a.channel] !== rank[b.channel]) return rank[a.channel] - rank[b.channel]
  return (a.prereleaseNumber ?? 0) - (b.prereleaseNumber ?? 0)
}

/**
 * Discover the previous tag strictly older than currentTag using git tag sorting.
 * @param {string} currentTag
 * @param {boolean} isPrerelease
 * @returns {string | null}
 */
function discoverPreviousTag(currentTag, isPrerelease) {
  let output
  try {
    output = execFileSync('git', ['-c', 'versionsort.suffix=-', 'tag', '--sort=-v:refname'], {
      encoding: 'utf8'
    })
  } catch {
    return null
  }

  let currentParsed
  try {
    currentParsed = parseTag(currentTag)
  } catch {
    return null
  }

  const tags = output
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  const candidates = []
  for (const candidate of tags) {
    if (candidate === currentTag) continue
    try {
      const parsed = parseTag(candidate)
      if (!isPrerelease && parsed.isPrerelease) continue
      if (compareParsedTags(parsed, currentParsed) >= 0) continue
      candidates.push({ tag: candidate, parsed })
    } catch {
      continue
    }
  }

  if (candidates.length === 0) return null
  candidates.sort((a, b) => compareParsedTags(b.parsed, a.parsed))
  return candidates[0].tag
}

/**
 * Collect conventional commits between prevTag and targetRef via git log.
 * @param {string | null} prevTag
 * @param {string} targetRef
 * @returns {Array<{ hash: string, subject: string, body: string }>}
 */
function collectCommits(prevTag, targetRef) {
  const args = ['log', '--format=%h%x1f%s%x1f%b%x1e']
  if (prevTag) {
    args.push(`${prevTag}..${targetRef}`)
  } else {
    args.push(targetRef)
  }

  let output
  try {
    output = execFileSync('git', args, { encoding: 'utf8' })
  } catch {
    return []
  }

  const commits = []
  for (const record of output.split('\x1e')) {
    const trimmed = record.trim()
    if (!trimmed) continue
    const [hash = '', subject = '', body = ''] = trimmed.split('\x1f')
    if (!subject.trim()) continue
    commits.push({
      hash: hash.trim(),
      subject: subject.trim(),
      body: body.trim()
    })
  }
  return commits
}

/**
 * Check whether a git ref/tag exists locally.
 * @param {string} ref
 * @returns {boolean}
 */
function gitRefExists(ref) {
  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', ref], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

/**
 * Parse CLI arguments for release-finalize.mjs.
 * @param {string[]} argv
 */
function parseArgs(argv) {
  const opts = {
    tag: null,
    stagingDir: null,
    notesOut: null,
    repo: DEFAULT_REPO,
    prevTag: null,
    notesOnly: false
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const readValue = (flag) => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${flag}.`)
      i += 1
      return argv[i]
    }

    if (arg === '--tag') {
      opts.tag = readValue('--tag')
    } else if (arg.startsWith('--tag=')) {
      opts.tag = arg.slice('--tag='.length)
    } else if (arg === '--staging-dir') {
      opts.stagingDir = readValue('--staging-dir')
    } else if (arg.startsWith('--staging-dir=')) {
      opts.stagingDir = arg.slice('--staging-dir='.length)
    } else if (arg === '--notes-out') {
      opts.notesOut = readValue('--notes-out')
    } else if (arg.startsWith('--notes-out=')) {
      opts.notesOut = arg.slice('--notes-out='.length)
    } else if (arg === '--repo') {
      opts.repo = readValue('--repo')
    } else if (arg.startsWith('--repo=')) {
      opts.repo = arg.slice('--repo='.length)
    } else if (arg === '--prev-tag') {
      opts.prevTag = readValue('--prev-tag')
    } else if (arg.startsWith('--prev-tag=')) {
      opts.prevTag = arg.slice('--prev-tag='.length)
    } else if (arg === '--notes-only') {
      opts.notesOnly = true
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  return opts
}

/**
 * CLI entry point.
 * @param {string[]} [argv]
 * @returns {number}
 */
export function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)

  if (!opts.tag) {
    if (opts.notesOnly) {
      const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
      opts.tag = `v${pkg.version}`
    } else {
      throw new Error('Missing required --tag argument.')
    }
  }

  const parsedTag = parseTag(opts.tag)

  if (!opts.notesOnly && !opts.stagingDir) {
    throw new Error('Missing required --staging-dir argument.')
  }

  let artifacts = []
  if (!opts.notesOnly) {
    const validation = validateStagingArtifacts(opts.stagingDir, parsedTag.version)
    generateSha256Sums(opts.stagingDir, validation.checksumFiles)
    artifacts = validation.expected.installers.map((item) => ({
      ...item,
      sizeBytes: validation.sizes[item.filename]
    }))
  }

  const prevTag = opts.prevTag ?? discoverPreviousTag(parsedTag.tag, parsedTag.isPrerelease)
  const targetRef = gitRefExists(`refs/tags/${parsedTag.tag}`) ? parsedTag.tag : 'HEAD'
  const commits = collectCommits(prevTag, targetRef)

  const notes = formatReleaseNotes({
    tag: parsedTag.tag,
    parsedTag,
    repo: opts.repo,
    prevTag,
    commits,
    artifacts,
    notesOnly: opts.notesOnly
  })

  if (opts.notesOut) {
    fs.mkdirSync(path.dirname(path.resolve(opts.notesOut)), { recursive: true })
    fs.writeFileSync(opts.notesOut, notes, 'utf8')
  } else {
    process.stdout.write(notes)
  }

  return 0
}

function isMainModule() {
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

if (isMainModule()) {
  try {
    const exitCode = main()
    if (exitCode !== 0) {
      process.exit(exitCode)
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(1)
  }
}
