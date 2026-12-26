/* eslint-disable @typescript-eslint/explicit-function-return-type */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const DEFAULT_THRESHOLDS = {
  lines: 60,
  statements: 60,
  functions: 59,
  branches: 50
}

export const COVERAGE_MARKER = '<!-- developer-toolbox-coverage -->'

const METRICS = [
  { key: 'lines', label: 'Lines' },
  { key: 'statements', label: 'Statements' },
  { key: 'functions', label: 'Functions' },
  { key: 'branches', label: 'Branches' }
]

/**
 * Validate coverage-summary.json total metrics and format a Markdown table.
 * @param {object} summary
 * @param {{ lines: number, statements: number, functions: number, branches: number }} [thresholds]
 * @returns {string}
 */
export function formatCoverageSummary(summary, thresholds = DEFAULT_THRESHOLDS) {
  if (
    !summary ||
    typeof summary !== 'object' ||
    !summary.total ||
    typeof summary.total !== 'object'
  ) {
    throw new Error('Invalid coverage summary: missing "total" object.')
  }

  const lines = [
    COVERAGE_MARKER,
    '### Coverage Summary',
    '',
    '| Metric | Coverage | Covered | Threshold | Status |',
    '| --- | ---: | ---: | ---: | :---: |'
  ]

  for (const { key, label } of METRICS) {
    const entry = summary.total[key]
    if (
      !entry ||
      typeof entry !== 'object' ||
      typeof entry.pct !== 'number' ||
      typeof entry.covered !== 'number' ||
      typeof entry.total !== 'number'
    ) {
      throw new Error(`Invalid coverage summary: missing numeric metrics for "total.${key}".`)
    }

    const threshold = thresholds[key]
    if (typeof threshold !== 'number') {
      throw new Error(`Invalid coverage thresholds: missing numeric threshold for "${key}".`)
    }

    const status = entry.pct >= threshold ? '✅ Pass' : '❌ Below'
    lines.push(
      `| ${label} | ${entry.pct.toFixed(2)}% | ${entry.covered}/${entry.total} | ${threshold}% | ${status} |`
    )
  }

  return lines.join('\n')
}

/**
 * Parse CLI arguments for coverage-summary.mjs.
 * @param {string[]} argv
 * @returns {{ inputPath: string, outPath: string | null }}
 */
function parseArgs(argv) {
  let inputPath = 'coverage/coverage-summary.json'
  let outPath = null

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--input') {
      if (i + 1 >= argv.length) throw new Error('Missing value for --input.')
      inputPath = argv[i + 1]
      i += 1
    } else if (arg.startsWith('--input=')) {
      inputPath = arg.slice('--input='.length)
    } else if (arg === '--out') {
      if (i + 1 >= argv.length) throw new Error('Missing value for --out.')
      outPath = argv[i + 1]
      i += 1
    } else if (arg.startsWith('--out=')) {
      outPath = arg.slice('--out='.length)
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  return { inputPath, outPath }
}

/**
 * CLI entry point.
 * @param {string[]} [argv]
 * @returns {number}
 */
export function main(argv = process.argv.slice(2)) {
  const { inputPath, outPath } = parseArgs(argv)

  if (!fs.existsSync(inputPath)) {
    throw new Error(`Coverage summary file not found: ${inputPath}`)
  }

  let parsed
  try {
    const raw = fs.readFileSync(inputPath, 'utf8')
    parsed = JSON.parse(raw)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    throw new Error(`Failed to parse coverage summary at ${inputPath}: ${message}`, { cause: err })
  }

  const markdown = formatCoverageSummary(parsed, DEFAULT_THRESHOLDS)

  if (outPath) {
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true })
    fs.writeFileSync(outPath, `${markdown}\n`, 'utf8')
  }

  const stepSummaryPath = process.env.GITHUB_STEP_SUMMARY
  if (stepSummaryPath) {
    fs.appendFileSync(stepSummaryPath, `${markdown}\n`, 'utf8')
  }

  if (!outPath) {
    console.log(markdown)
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
