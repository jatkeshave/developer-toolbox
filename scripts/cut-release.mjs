/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { groupReleaseCommits, parseConventionalCommit } from './release-finalize.mjs'

export { parseConventionalCommit }

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/
const PRERELEASE_TAG_RE = /^v(\d+\.\d+\.\d+)-(alpha|beta|rc)\.(\d+)$/
const VALID_CHANNELS = new Set(['alpha', 'beta', 'rc'])

const CHANGELOG_SECTIONS = [
  { key: 'breaking', title: 'Breaking Changes' },
  { key: 'feat', title: 'Features' },
  { key: 'fix', title: 'Bug Fixes' },
  { key: 'perf', title: 'Performance' },
  { key: 'revert', title: 'Reverts' },
  { key: 'refactor', title: 'Refactoring' }
]

/**
 * Parse a strict `X.Y.Z` SemVer string.
 * @param {string} version
 * @returns {{ major: number, minor: number, patch: number }}
 */
function parseSemVer(version) {
  if (typeof version !== 'string') {
    throw new Error(`Invalid SemVer version: expected string, got ${typeof version}.`)
  }
  const match = SEMVER_RE.exec(version)
  if (!match) {
    throw new Error(`Invalid SemVer version "${version}". Expected format X.Y.Z.`)
  }
  return {
    major: Number.parseInt(match[1], 10),
    minor: Number.parseInt(match[2], 10),
    patch: Number.parseInt(match[3], 10)
  }
}

/**
 * Compare two `X.Y.Z` SemVer strings.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function compareSemVer(a, b) {
  const va = parseSemVer(a)
  const vb = parseSemVer(b)
  if (va.major !== vb.major) return va.major - vb.major
  if (va.minor !== vb.minor) return va.minor - vb.minor
  return va.patch - vb.patch
}

/**
 * Compute next stable version with pre-1.0 (`0.x`) protection.
 * On `0.x`: breaking or feat -> minor bump; fix/perf/revert -> patch bump.
 * On `>=1.0.0`: breaking -> major bump; feat -> minor bump; fix/perf/revert -> patch bump.
 * @param {string} currentVersion
 * @param {Array<object | string>} commits
 * @param {string | null} [explicitVersion]
 * @returns {string | null}
 */
export function computeNextVersion(currentVersion, commits, explicitVersion = null) {
  const current = parseSemVer(currentVersion)

  if (explicitVersion !== null && explicitVersion !== undefined && explicitVersion !== '') {
    parseSemVer(explicitVersion)
    return explicitVersion
  }

  let hasBreaking = false
  let hasFeat = false
  let hasPatch = false

  for (const item of commits) {
    const isString = typeof item === 'string'
    const parsed =
      !isString && item && typeof item.type === 'string' && typeof item.description === 'string'
        ? item
        : parseConventionalCommit(isString ? item : item?.subject, isString ? '' : item?.body)

    if (!parsed) continue
    if (parsed.type === 'chore' && parsed.scope === 'release') continue

    if (parsed.breaking) {
      hasBreaking = true
    } else if (parsed.type === 'feat') {
      hasFeat = true
    } else if (parsed.type === 'fix' || parsed.type === 'perf' || parsed.type === 'revert') {
      hasPatch = true
    }
  }

  if (current.major === 0) {
    if (hasBreaking || hasFeat) {
      return `0.${current.minor + 1}.0`
    }
    if (hasPatch) {
      return `0.${current.minor}.${current.patch + 1}`
    }
    return null
  }

  if (hasBreaking) {
    return `${current.major + 1}.0.0`
  }
  if (hasFeat) {
    return `${current.major}.${current.minor + 1}.0`
  }
  if (hasPatch) {
    return `${current.major}.${current.minor}.${current.patch + 1}`
  }
  return null
}

/**
 * Compute next prerelease tag (`vX.Y.Z-<channel>.N`) without modifying files.
 * @param {string} currentVersion
 * @param {string[]} existingTags
 * @param {Array<object | string>} commits
 * @param {string} channel
 * @returns {string}
 */
export function computeNextPrerelease(currentVersion, existingTags, commits, channel) {
  parseSemVer(currentVersion)
  if (!VALID_CHANNELS.has(channel)) {
    throw new Error(`Invalid prerelease channel "${channel}". Expected one of: alpha, beta, rc.`)
  }

  const channelMaxByBase = new Map()
  let highestActiveBase = null

  for (const tag of existingTags) {
    const match = PRERELEASE_TAG_RE.exec(tag)
    if (!match) continue
    const [, base, tagChannel, numStr] = match
    if (tagChannel !== channel) continue
    if (compareSemVer(base, currentVersion) <= 0) continue

    const num = Number.parseInt(numStr, 10)
    const prevMax = channelMaxByBase.get(base) ?? 0
    if (num > prevMax) {
      channelMaxByBase.set(base, num)
    }
    if (!highestActiveBase || compareSemVer(base, highestActiveBase) > 0) {
      highestActiveBase = base
    }
  }

  const computedBase = computeNextVersion(currentVersion, commits)
  let targetBase = highestActiveBase

  if (computedBase && (!targetBase || compareSemVer(computedBase, targetBase) > 0)) {
    targetBase = computedBase
  }

  if (!targetBase) {
    throw new Error(
      `No releasable commits found above ${currentVersion} to compute next ${channel} prerelease tag.`
    )
  }

  const nextNum = (channelMaxByBase.get(targetBase) ?? 0) + 1
  return `v${targetBase}-${channel}.${nextNum}`
}

/**
 * Format a dated Markdown changelog section for a release.
 * @param {string} version
 * @param {string} date
 * @param {Array<object | string>} commits
 * @returns {string}
 */
export function formatChangelogSection(version, date, commits) {
  parseSemVer(version)
  const lines = [`## [${version}] - ${date}`, '']
  const groups = groupReleaseCommits(commits)
  let hasEntries = false

  for (const { key, title } of CHANGELOG_SECTIONS) {
    const entries = groups[key]
    if (!entries || entries.length === 0) continue
    hasEntries = true
    lines.push(`### ${title}`, '')
    for (const entry of entries) {
      const prefix = entry.scope ? `**${entry.scope}:** ` : ''
      const suffix = entry.hash ? ` (${entry.hash})` : ''
      lines.push(`- ${prefix}${entry.text}${suffix}`)
    }
    lines.push('')
  }

  if (!hasEntries) {
    lines.push('- Maintenance release', '')
  }

  return lines.join('\n').trimEnd()
}

/**
 * Prepend a release section to CHANGELOG.md, creating `# Changelog` header if absent.
 * @param {string} existingContent
 * @param {string} section
 * @returns {string}
 */
export function updateChangelog(existingContent, section) {
  const cleanSection = section.replace(/\r\n/g, '\n').trim()
  if (!existingContent || !existingContent.trim()) {
    return `# Changelog\n\n${cleanSection}\n`
  }

  const normalized = existingContent.replace(/\r\n/g, '\n')
  const titleMatch = /^(# [^\n]+(?:\n(?!## )[^\n]*)*)/.exec(normalized)

  if (titleMatch) {
    const header = titleMatch[1].trimEnd()
    const rest = normalized.slice(titleMatch[1].length).trimStart()
    return rest
      ? `${header}\n\n${cleanSection}\n\n${rest.trimEnd()}\n`
      : `${header}\n\n${cleanSection}\n`
  }

  return `# Changelog\n\n${cleanSection}\n\n${normalized.trim()}\n`
}

/**
 * Execute git and return trimmed UTF-8 stdout.
 * @param {string[]} args
 * @returns {string}
 */
function git(args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim()
}

/**
 * Check whether a git ref exists.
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
 * Check whether the named git remote exists.
 * @param {string} remote
 * @returns {boolean}
 */
function gitRemoteExists(remote) {
  try {
    const remotes = git(['remote'])
      .split('\n')
      .map((name) => name.trim())
    return remotes.includes(remote)
  } catch {
    return false
  }
}

/**
 * List all local git tags sorted descending by SemVer refname.
 * @returns {string[]}
 */
function listTags() {
  try {
    return git(['tag', '--sort=-v:refname'])
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

/**
 * Find the latest stable `vX.Y.Z` tag.
 * @param {string[]} tags
 * @returns {string | null}
 */
function findLatestStableTag(tags) {
  for (const tag of tags) {
    if (/^v\d+\.\d+\.\d+$/.test(tag)) return tag
  }
  return null
}

/**
 * Read conventional commits since a given tag (or all commits on HEAD if null).
 * @param {string | null} sinceTag
 * @returns {Array<{ hash: string, subject: string, body: string }>}
 */
function readCommitsSince(sinceTag) {
  const args = ['log', '--format=%h%x1f%s%x1f%b%x1e']
  args.push(sinceTag ? `${sinceTag}..HEAD` : 'HEAD')
  const output = execFileSync('git', args, { encoding: 'utf8' })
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
 * Assert working tree is clean and optionally on `master`.
 * @param {{ requireMaster?: boolean }} [options]
 */
function assertCleanWorktree(options = {}) {
  const { requireMaster = true } = options
  const status = git(['status', '--porcelain'])
  if (status) {
    throw new Error('Working tree is not clean. Commit or stash changes before continuing.')
  }

  if (requireMaster) {
    const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'])
    if (branch !== 'master') {
      throw new Error(`Expected current branch to be "master", found "${branch}".`)
    }
  }
}

/**
 * Parse CLI arguments for cut-release.mjs.
 * @param {string[]} argv
 */
function parseArgs(argv) {
  const opts = {
    tagMode: false,
    prerelease: null,
    dryRun: false,
    push: false,
    openPr: false,
    skipLicenses: false,
    explicitVersion: null
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--tag') {
      opts.tagMode = true
    } else if (arg === '--dry-run') {
      opts.dryRun = true
    } else if (arg === '--push') {
      opts.push = true
    } else if (arg === '--open-pr') {
      opts.openPr = true
    } else if (arg === '--skip-licenses') {
      opts.skipLicenses = true
    } else if (arg === '--prerelease') {
      if (i + 1 >= argv.length) throw new Error('Missing value for --prerelease.')
      opts.prerelease = argv[i + 1]
      i += 1
    } else if (arg.startsWith('--prerelease=')) {
      opts.prerelease = arg.slice('--prerelease='.length)
    } else if (arg.startsWith('--')) {
      throw new Error(`Unknown flag: ${arg}`)
    } else if (!opts.explicitVersion) {
      opts.explicitVersion = arg
    } else {
      throw new Error(`Unexpected positional argument: ${arg}`)
    }
  }

  return opts
}

/**
 * Run tag mode (`--tag`).
 * @param {ReturnType<typeof parseArgs>} opts
 * @returns {number}
 */
function runTagMode(opts) {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
  const currentVersion = pkg.version
  parseSemVer(currentVersion)

  if (opts.prerelease) {
    if (!VALID_CHANNELS.has(opts.prerelease)) {
      throw new Error(
        `Invalid prerelease channel "${opts.prerelease}". Expected one of: alpha, beta, rc.`
      )
    }

    if (!opts.dryRun) {
      assertCleanWorktree({ requireMaster: true })
      if (gitRemoteExists('origin')) {
        execFileSync('git', ['fetch', 'origin', 'master', '--tags'], { stdio: 'inherit' })
      }
      if (gitRefExists('refs/remotes/origin/master')) {
        const headSha = git(['rev-parse', 'HEAD'])
        const remoteSha = git(['rev-parse', 'refs/remotes/origin/master'])
        if (headSha !== remoteSha) {
          throw new Error(
            `HEAD (${headSha.slice(0, 7)}) does not match origin/master (${remoteSha.slice(0, 7)}). Pull or rebase before tagging.`
          )
        }
      }
    }

    const tags = listTags()
    const latestStable = findLatestStableTag(tags)
    const commits = readCommitsSince(latestStable)
    const nextTag = computeNextPrerelease(currentVersion, tags, commits, opts.prerelease)

    if (gitRefExists(`refs/tags/${nextTag}`)) {
      throw new Error(`Tag "${nextTag}" already exists.`)
    }

    if (opts.dryRun) {
      console.log(`Dry run: would create prerelease tag ${nextTag}`)
      console.log(`Next command: git push origin ${nextTag}`)
      return 0
    }

    execFileSync('git', ['tag', '-a', nextTag, '-m', `Release ${nextTag}`], { stdio: 'inherit' })
    console.log(`Created annotated tag ${nextTag}.`)

    if (opts.push) {
      execFileSync('git', ['push', 'origin', nextTag], { stdio: 'inherit' })
    } else {
      console.log('Push the tag to trigger CD:')
      console.log(`  git push origin ${nextTag}`)
    }
    return 0
  }

  if (!opts.dryRun) {
    assertCleanWorktree({ requireMaster: true })
    if (gitRemoteExists('origin')) {
      execFileSync('git', ['fetch', 'origin', 'master', '--tags'], { stdio: 'inherit' })
    }
  }

  const tag = `v${currentVersion}`
  if (gitRefExists(`refs/tags/${tag}`)) {
    throw new Error(`Tag "${tag}" already exists.`)
  }

  if (!opts.dryRun && gitRefExists('refs/remotes/origin/master')) {
    const headSha = git(['rev-parse', 'HEAD'])
    const remoteSha = git(['rev-parse', 'refs/remotes/origin/master'])
    if (headSha !== remoteSha) {
      throw new Error(
        `HEAD (${headSha.slice(0, 7)}) does not match origin/master (${remoteSha.slice(0, 7)}). Pull or rebase before tagging.`
      )
    }
  }

  if (opts.dryRun) {
    console.log(`Dry run: would create stable tag ${tag}`)
    console.log(`Next command: git push origin ${tag}`)
    return 0
  }

  execFileSync('git', ['tag', '-a', tag, '-m', `Release ${tag}`], { stdio: 'inherit' })
  console.log(`Created annotated tag ${tag}.`)

  if (opts.push) {
    execFileSync('git', ['push', 'origin', tag], { stdio: 'inherit' })
  } else {
    console.log('Push the tag to trigger CD:')
    console.log(`  git push origin ${tag}`)
  }

  return 0
}

/**
 * Run release cut mode (default).
 * @param {ReturnType<typeof parseArgs>} opts
 * @returns {number}
 */
function runCutMode(opts) {
  if (!opts.dryRun) {
    assertCleanWorktree({ requireMaster: true })
    if (gitRemoteExists('origin')) {
      execFileSync('git', ['fetch', 'origin', '--tags'], { stdio: 'inherit' })
    }
  }

  const pkgRaw = fs.readFileSync('package.json', 'utf8')
  const pkg = JSON.parse(pkgRaw)
  const currentVersion = pkg.version
  const tags = listTags()
  const latestStable = findLatestStableTag(tags)
  const commits = readCommitsSince(latestStable)
  const nextVersion = computeNextVersion(currentVersion, commits, opts.explicitVersion)

  if (!nextVersion) {
    console.log(`No releasable commits found since ${latestStable ?? 'repository start'}.`)
    return 0
  }

  if (compareSemVer(nextVersion, currentVersion) <= 0) {
    throw new Error(
      `Next version (${nextVersion}) must be strictly greater than current version (${currentVersion}).`
    )
  }

  if (gitRefExists(`refs/tags/v${nextVersion}`)) {
    throw new Error(`Tag "v${nextVersion}" already exists.`)
  }

  const branch = `release/v${nextVersion}`
  const date = new Date().toISOString().slice(0, 10)
  const section = formatChangelogSection(nextVersion, date, commits)

  if (opts.dryRun) {
    console.log(`Computed next version: ${nextVersion}`)
    console.log(`Release branch: ${branch}`)
    console.log('\nChangelog preview:\n')
    console.log(section)
    return 0
  }

  execFileSync('git', ['checkout', '-b', branch], { stdio: 'inherit' })

  pkg.version = nextVersion
  fs.writeFileSync('package.json', `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')

  const existingChangelog = fs.existsSync('CHANGELOG.md')
    ? fs.readFileSync('CHANGELOG.md', 'utf8')
    : ''
  fs.writeFileSync('CHANGELOG.md', updateChangelog(existingChangelog, section), 'utf8')

  if (!opts.skipLicenses) {
    execFileSync('pnpm', ['run', 'licenses:generate'], { stdio: 'inherit' })
  }

  const filesToStage = ['package.json', 'CHANGELOG.md']
  if (fs.existsSync('THIRD_PARTY_NOTICES.md')) {
    filesToStage.push('THIRD_PARTY_NOTICES.md')
  }

  execFileSync('git', ['add', ...filesToStage], { stdio: 'inherit' })
  execFileSync('git', ['commit', '-m', `chore(release): v${nextVersion}`], { stdio: 'inherit' })

  const prTitle = `chore(release): v${nextVersion}`
  if (opts.openPr) {
    execFileSync('git', ['push', '-u', 'origin', branch], { stdio: 'inherit' })
    execFileSync(
      'gh',
      ['pr', 'create', '--base', 'master', '--head', branch, '--title', prTitle, '--body', section],
      { stdio: 'inherit' }
    )
  } else {
    console.log(`Created release branch ${branch}. Next commands:`)
    console.log(`  git push -u origin ${branch}`)
    console.log(
      `  gh pr create --base master --head ${branch} --title "${prTitle}" --body "Release v${nextVersion}"`
    )
  }

  return 0
}

/**
 * CLI entry point.
 * @param {string[]} [argv]
 * @returns {number}
 */
export function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  return opts.tagMode ? runTagMode(opts) : runCutMode(opts)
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
