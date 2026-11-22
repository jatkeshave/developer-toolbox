// @electron-toolkit/eslint-config-ts only disables explicit-function-return-type for root *.mjs.
/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PACKAGE_JSON_PATH = path.join(ROOT_DIR, 'package.json')
const SHADCN_REL_DIR = 'src/renderer/src/shadcn'
const SHADCN_DIR = path.join(ROOT_DIR, 'src', 'renderer', 'src', 'shadcn')
const UI_DIR = path.join(SHADCN_DIR, 'ui')
const HOOKS_DIR = path.join(SHADCN_DIR, 'hooks')
const MANIFEST_NAME = '.manifest.json'
const MANIFEST_PATH = path.join(SHADCN_DIR, MANIFEST_NAME)
const MANIFEST_REL_PATH = `${SHADCN_REL_DIR}/${MANIFEST_NAME}`
const SHADCN_BIN = path.join(
  ROOT_DIR,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'shadcn.cmd' : 'shadcn'
)

const USAGE = `Usage: node scripts/shadcn.mjs <command> [options]

Commands:
  add <components...>           Install shadcn components and update .manifest.json
  refresh [components...]       Download all shadcn components (or specified ones) with --overwrite
    --clean                     Remove ${SHADCN_REL_DIR}/{ui,hooks} before downloading all
  verify                        Verify ${SHADCN_REL_DIR}/ matches .manifest.json SHA-256 hashes
  lock                          Initialize or update .manifest.json from current files

Options:
  -h, --help                    Show this help message`

/**
 * Print an error message and usage text, then exit with code 1.
 * @param {string} message
 * @returns {never}
 */
function failUsage(message) {
  console.error(`Error: ${message}\n\n${USAGE}`)
  process.exit(1)
}

/**
 * Compare two strings deterministically by UTF-16 code units.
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
 * Merge string lists into a sorted array of unique non-empty values.
 * @param {string[]} base
 * @param {string[]} additions
 * @returns {string[]}
 */
function mergeUniqueSorted(base, additions) {
  return [...new Set([...base, ...additions].filter(Boolean))].sort(compareStrings)
}

/**
 * Compute lowercase hex SHA-256 digest of a file.
 * @param {string} filePath
 * @returns {string}
 */
function sha256File(filePath) {
  const content = fs.readFileSync(filePath)
  return createHash('sha256').update(content).digest('hex')
}

/**
 * Recursively collect SHA-256 hashes for all files in src/renderer/src/shadcn/.
 * @returns {Record<string, string>}
 */
function collectFileHashes() {
  if (!fs.existsSync(SHADCN_DIR)) {
    return {}
  }

  /** @type {Array<[string, string]>} */
  const entries = []

  /**
   * Walk directory relative to SHADCN_DIR.
   * @param {string} currentDir
   * @param {string} relPrefix
   */
  function walk(currentDir, relPrefix) {
    const dirEntries = fs.readdirSync(currentDir, { withFileTypes: true })
    for (const entry of dirEntries) {
      const relPosix = relPrefix ? `${relPrefix}/${entry.name}` : entry.name
      if (relPosix === MANIFEST_NAME) {
        continue
      }

      const fullPath = path.join(currentDir, entry.name)
      if (entry.isDirectory()) {
        walk(fullPath, relPosix)
      } else if (entry.isFile()) {
        entries.push([relPosix, sha256File(fullPath)])
      }
    }
  }

  walk(SHADCN_DIR, '')
  entries.sort(([a], [b]) => compareStrings(a, b))
  return Object.fromEntries(entries)
}

/**
 * Infer sorted component basenames from src/renderer/src/shadcn/ui/*.tsx.
 * @returns {string[]}
 */
function inferUiComponents() {
  if (!fs.existsSync(UI_DIR)) {
    return []
  }

  const names = fs
    .readdirSync(UI_DIR, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.tsx'))
    .map((entry) => entry.name.slice(0, -4))

  return mergeUniqueSorted([], names)
}

/**
 * Read and validate .manifest.json if present.
 * @param {{ required?: boolean }} [options]
 * @returns {{ components: string[], files: Record<string, string> } | null}
 */
function readManifest(options = {}) {
  if (!fs.existsSync(MANIFEST_PATH)) {
    if (options.required) {
      console.error(
        `Missing ${MANIFEST_REL_PATH}. Run \`pnpm run shadcn:refresh\` or \`pnpm run shadcn:add <component>\` instead of editing ${SHADCN_REL_DIR}/ manually.`
      )
      process.exit(1)
    }
    return null
  }

  let parsed
  try {
    parsed = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    console.error(`Invalid JSON in ${MANIFEST_REL_PATH}: ${reason}`)
    process.exit(1)
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !Array.isArray(parsed.components) ||
    typeof parsed.files !== 'object' ||
    parsed.files === null ||
    Array.isArray(parsed.files)
  ) {
    console.error(`Malformed manifest in ${MANIFEST_REL_PATH}. Expected { components, files }.`)
    process.exit(1)
  }

  return {
    components: mergeUniqueSorted(
      [],
      parsed.components.filter((item) => typeof item === 'string')
    ),
    files: Object.fromEntries(
      Object.entries(parsed.files)
        .filter(([, hash]) => typeof hash === 'string')
        .sort(([a], [b]) => compareStrings(a, b))
    )
  }
}

/**
 * Write sorted manifest data to src/renderer/src/shadcn/.manifest.json.
 * @param {string[]} components
 * @param {Record<string, string>} files
 */
function writeManifest(components, files) {
  fs.mkdirSync(SHADCN_DIR, { recursive: true })
  const manifest = {
    components: mergeUniqueSorted([], components),
    files: Object.fromEntries(Object.entries(files).sort(([a], [b]) => compareStrings(a, b)))
  }
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
}

/**
 * Execute the local shadcn CLI with TS_NODE_PROJECT=tsconfig.web.json.
 * @param {string[]} cliArgs
 */
function runShadcn(cliArgs) {
  if (!fs.existsSync(SHADCN_BIN)) {
    console.error(`Local shadcn CLI not found at ${SHADCN_BIN}. Run \`pnpm install\` first.`)
    process.exit(1)
  }

  const result = spawnSync(SHADCN_BIN, cliArgs, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      TS_NODE_PROJECT: 'tsconfig.web.json'
    }
  })

  if (result.error) {
    console.error(`Failed to run shadcn CLI: ${result.error.message}`)
    process.exit(1)
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

/**
 * Read package.json dependency keys so newly added packages can be moved to devDependencies.
 * @returns {Set<string>}
 */
function getDependencyNames() {
  const pkg = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, 'utf8'))
  return new Set(Object.keys(pkg.dependencies ?? {}))
}

/**
 * Move any newly added entries in package.json `dependencies` into `devDependencies`
 * and sync pnpm-lock.yaml and node_modules with the updated package.json.
 * @param {Set<string>} originalDepNames
 */
function moveAddedDepsToDevDependencies(originalDepNames) {
  const pkg = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, 'utf8'))
  const deps = pkg.dependencies ?? {}
  const devDeps = { ...(pkg.devDependencies ?? {}) }
  /** @type {string[]} */
  const moved = []

  for (const [name, version] of Object.entries(deps)) {
    if (!originalDepNames.has(name)) {
      devDeps[name] = version
      delete deps[name]
      moved.push(name)
    }
  }

  if (moved.length === 0) {
    return
  }

  pkg.dependencies = deps
  pkg.devDependencies = Object.fromEntries(
    Object.entries(devDeps).sort(([a], [b]) => compareStrings(a, b))
  )
  fs.writeFileSync(PACKAGE_JSON_PATH, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')

  const lockResult = spawnSync('pnpm', ['install', '--prefer-offline'], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: process.platform === 'win32'
  })

  if (lockResult.error) {
    console.error(`Failed to sync pnpm-lock.yaml: ${lockResult.error.message}`)
    process.exit(1)
  }

  if (lockResult.status !== 0) {
    process.exit(lockResult.status ?? 1)
  }

  console.log(
    `Moved ${moved.length} added dependency(ies) to devDependencies: ${moved.join(', ')}.`
  )
}

/**
 * Handle `add <components...>`.
 * @param {string[]} args
 */
function handleAdd(args) {
  const cleanArgs = args.filter((arg) => arg !== '--')
  const components = cleanArgs.filter((arg) => !arg.startsWith('-'))
  if (components.length === 0) {
    failUsage('`add` requires at least one component name.')
  }

  const cliArgs = ['add', ...cleanArgs]
  if (!cleanArgs.includes('--yes') && !cleanArgs.includes('-y')) {
    cliArgs.push('--yes')
  }

  const originalDepNames = getDependencyNames()
  runShadcn(cliArgs)
  moveAddedDepsToDevDependencies(originalDepNames)

  const existing = readManifest()
  const mergedComponents = mergeUniqueSorted(existing?.components ?? [], components)
  const files = collectFileHashes()
  writeManifest(mergedComponents, files)
  console.log(
    `Updated ${MANIFEST_REL_PATH} (${mergedComponents.length} component(s), ${Object.keys(files).length} file(s)).`
  )
}

/**
 * Handle `refresh [components...] [--clean]`.
 * @param {string[]} args
 */
function handleRefresh(args) {
  let clean = false
  /** @type {string[]} */
  const requested = []

  for (const arg of args) {
    if (arg === '--') {
      continue
    }
    if (arg.startsWith('-')) {
      if (arg === '--clean') {
        clean = true
      } else {
        failUsage(`Unknown option for \`refresh\`: ${arg}`)
      }
    } else {
      requested.push(arg)
    }
  }

  const targetComponents = mergeUniqueSorted([], requested)
  const refreshAll = targetComponents.length === 0

  if (clean && refreshAll) {
    fs.rmSync(UI_DIR, { recursive: true, force: true })
    fs.rmSync(HOOKS_DIR, { recursive: true, force: true })
  }

  const originalDepNames = getDependencyNames()
  if (refreshAll) {
    runShadcn(['add', '--all', '--overwrite', '--yes'])
  } else {
    runShadcn(['add', ...targetComponents, '--overwrite', '--yes'])
  }
  moveAddedDepsToDevDependencies(originalDepNames)

  const existing = readManifest()
  const components = refreshAll
    ? inferUiComponents()
    : mergeUniqueSorted(existing?.components ?? inferUiComponents(), targetComponents)
  const files = collectFileHashes()
  writeManifest(components, files)
  console.log(
    `Refreshed ${components.length} component(s) and updated ${MANIFEST_REL_PATH} (${Object.keys(files).length} file(s)).`
  )
}

/**
 * Handle `verify`.
 * @param {string[]} args
 */
function handleVerify(args) {
  if (args.length > 0) {
    failUsage('`verify` does not accept extra arguments.')
  }

  const manifest = readManifest({ required: true })
  const expected = manifest.files
  const actual = collectFileHashes()

  /** @type {string[]} */
  const modified = []
  /** @type {string[]} */
  const untracked = []
  /** @type {string[]} */
  const missing = []

  for (const [relPath, actualHash] of Object.entries(actual)) {
    if (!(relPath in expected)) {
      untracked.push(relPath)
    } else if (expected[relPath] !== actualHash) {
      modified.push(relPath)
    }
  }

  for (const relPath of Object.keys(expected)) {
    if (!(relPath in actual)) {
      missing.push(relPath)
    }
  }

  modified.sort(compareStrings)
  untracked.sort(compareStrings)
  missing.sort(compareStrings)

  if (modified.length === 0 && untracked.length === 0 && missing.length === 0) {
    console.log(
      `Verified ${Object.keys(actual).length} file(s) in ${SHADCN_REL_DIR}/ against ${MANIFEST_REL_PATH}.`
    )
    return
  }

  console.error(`shadcn integrity check failed for ${SHADCN_REL_DIR}/:`)
  if (modified.length > 0) {
    console.error('  Modified files:')
    for (const file of modified) {
      console.error(`    - ${file}`)
    }
  }
  if (untracked.length > 0) {
    console.error('  Untracked files:')
    for (const file of untracked) {
      console.error(`    - ${file}`)
    }
  }
  if (missing.length > 0) {
    console.error('  Missing files:')
    for (const file of missing) {
      console.error(`    - ${file}`)
    }
  }
  console.error(
    `Do not edit files in ${SHADCN_REL_DIR}/ manually. Run \`pnpm run shadcn:refresh\` or \`pnpm run shadcn:add <component>\` instead.`
  )
  process.exit(1)
}

/**
 * Handle `lock`.
 * @param {string[]} args
 */
function handleLock(args) {
  if (args.length > 0) {
    failUsage('`lock` does not accept extra arguments.')
  }

  if (!fs.existsSync(SHADCN_DIR)) {
    console.error(`Directory ${SHADCN_REL_DIR}/ does not exist.`)
    process.exit(1)
  }

  const existing = readManifest()
  const components =
    existing && existing.components.length > 0 ? existing.components : inferUiComponents()
  const files = collectFileHashes()

  writeManifest(components, files)
  console.log(
    `Locked ${Object.keys(files).length} file(s) for ${components.length} component(s) in ${MANIFEST_REL_PATH}.`
  )
}

/**
 * Entry point for shadcn CLI wrapper.
 */
function main() {
  const args = process.argv.slice(2)
  if (args.length === 0) {
    failUsage('A subcommand is required.')
  }

  if (args.includes('--help') || args.includes('-h')) {
    console.log(USAGE)
    return
  }

  const [command, ...rest] = args
  switch (command) {
    case 'add':
      handleAdd(rest)
      break
    case 'refresh':
      handleRefresh(rest)
      break
    case 'verify':
      handleVerify(rest)
      break
    case 'lock':
      handleLock(rest)
      break
    default:
      failUsage(`Unknown command: ${command}`)
  }
}

main()
