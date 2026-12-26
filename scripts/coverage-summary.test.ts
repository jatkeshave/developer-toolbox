import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  COVERAGE_MARKER,
  DEFAULT_THRESHOLDS,
  formatCoverageSummary,
  main
} from './coverage-summary.mjs'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coverage-summary-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  delete process.env.GITHUB_STEP_SUMMARY
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('formatCoverageSummary', () => {
  it('renders a passing Markdown table with the marker header', () => {
    const summary = {
      total: {
        lines: { covered: 150, total: 200, pct: 75 },
        statements: { covered: 160, total: 200, pct: 80 },
        functions: { covered: 60, total: 100, pct: 60 },
        branches: { covered: 50, total: 100, pct: 50 }
      }
    }

    const md = formatCoverageSummary(summary, DEFAULT_THRESHOLDS)
    expect(md.startsWith(COVERAGE_MARKER)).toBe(true)
    expect(md).toContain('| Metric | Coverage | Covered | Threshold | Status |')
    expect(md).toContain('| Lines | 75.00% | 150/200 | 60% | ✅ Pass |')
    expect(md).toContain('| Statements | 80.00% | 160/200 | 60% | ✅ Pass |')
    expect(md).toContain('| Functions | 60.00% | 60/100 | 59% | ✅ Pass |')
    expect(md).toContain('| Branches | 50.00% | 50/100 | 50% | ✅ Pass |')
  })

  it('marks metrics below threshold with a failing icon', () => {
    const summary = {
      total: {
        lines: { covered: 120, total: 200, pct: 60 },
        statements: { covered: 118, total: 200, pct: 59 },
        functions: { covered: 50, total: 100, pct: 50 },
        branches: { covered: 49, total: 100, pct: 49.5 }
      }
    }

    const md = formatCoverageSummary(summary)
    expect(md).toContain('| Lines | 60.00% | 120/200 | 60% | ✅ Pass |')
    expect(md).toContain('| Statements | 59.00% | 118/200 | 60% | ❌ Below |')
    expect(md).toContain('| Functions | 50.00% | 50/100 | 59% | ❌ Below |')
    expect(md).toContain('| Branches | 49.50% | 49/100 | 50% | ❌ Below |')
  })

  it('throws on invalid summary shape', () => {
    expect(() => formatCoverageSummary({})).toThrow(/missing "total"/i)
    expect(() => formatCoverageSummary({ total: { lines: { pct: 10 } } })).toThrow(/total\.lines/i)
  })
})

describe('coverage-summary CLI', () => {
  it('writes --out creating parent directories and appends to GITHUB_STEP_SUMMARY', () => {
    const dir = makeTempDir()
    const inputPath = path.join(dir, 'coverage-summary.json')
    const outPath = path.join(dir, 'nested', 'summary.md')
    const stepSummaryPath = path.join(dir, 'step-summary.md')

    fs.writeFileSync(
      inputPath,
      JSON.stringify({
        total: {
          lines: { covered: 70, total: 100, pct: 70 },
          statements: { covered: 70, total: 100, pct: 70 },
          functions: { covered: 65, total: 100, pct: 65 },
          branches: { covered: 55, total: 100, pct: 55 }
        }
      }),
      'utf8'
    )
    fs.writeFileSync(stepSummaryPath, '# Existing Summary\n', 'utf8')
    process.env.GITHUB_STEP_SUMMARY = stepSummaryPath

    const exitCode = main(['--input', inputPath, '--out', outPath])
    expect(exitCode).toBe(0)

    const outContent = fs.readFileSync(outPath, 'utf8')
    expect(outContent.startsWith(COVERAGE_MARKER)).toBe(true)
    expect(outContent.endsWith('\n')).toBe(true)

    const stepContent = fs.readFileSync(stepSummaryPath, 'utf8')
    expect(stepContent).toContain('# Existing Summary\n')
    expect(stepContent).toContain(COVERAGE_MARKER)
    expect(stepContent).toContain('✅ Pass')
  })

  it('throws when input file is missing or contains invalid JSON', () => {
    const dir = makeTempDir()
    const missingPath = path.join(dir, 'does-not-exist.json')
    expect(() => main(['--input', missingPath])).toThrow(/not found/i)

    const invalidPath = path.join(dir, 'invalid.json')
    fs.writeFileSync(invalidPath, '{not json', 'utf8')
    expect(() => main(['--input', invalidPath])).toThrow(/failed to parse/i)
  })
})
