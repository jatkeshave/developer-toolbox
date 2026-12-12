import { describe, expect, it } from 'vitest'
import { computeReplacePreview, evaluateTestCases, executeRegex } from './engine'
import {
  REGEX_CHEAT_SHEET,
  REGEX_CHEAT_SHEET_CATEGORIES,
  REGEX_LIBRARY,
  REGEX_LIBRARY_CATEGORIES
} from './library'
import { explainRegex, parseRegexAst } from './parser'

describe('REGEX_LIBRARY_CATEGORIES and REGEX_CHEAT_SHEET', () => {
  it('defines valid categories and well-formed cheat sheet items', () => {
    const libraryCategoryIds = new Set(REGEX_LIBRARY_CATEGORIES.map((c) => c.id))
    expect(libraryCategoryIds.has('all')).toBe(true)
    expect(libraryCategoryIds.size).toBe(REGEX_LIBRARY_CATEGORIES.length)

    for (const entry of REGEX_LIBRARY) {
      expect(libraryCategoryIds.has(entry.category)).toBe(true)
      expect(entry.category).not.toBe('all')
    }

    const cheatCategoryIds = new Set(REGEX_CHEAT_SHEET_CATEGORIES.map((c) => c.id))
    expect(cheatCategoryIds.has('all')).toBe(true)
    expect(cheatCategoryIds.size).toBe(REGEX_CHEAT_SHEET_CATEGORIES.length)

    const itemIds = new Set<string>()
    for (const item of REGEX_CHEAT_SHEET) {
      expect(itemIds.has(item.id)).toBe(false)
      itemIds.add(item.id)
      expect(cheatCategoryIds.has(item.category)).toBe(true)
      expect(item.category).not.toBe('all')
      expect(item.token.length).toBeGreaterThan(0)
      expect(item.insertText.length).toBeGreaterThan(0)
      expect(item.label.trim().length).toBeGreaterThan(0)
      expect(item.description.trim().length).toBeGreaterThan(0)
    }
  })
})

describe('REGEX_LIBRARY entries', () => {
  it.each(REGEX_LIBRARY)(
    '$id ($label) compiles, parses, matches sample, and passes all declared testCases',
    (entry) => {
      expect(entry.description.trim().length).toBeGreaterThan(0)

      const ast = parseRegexAst(entry.pattern)
      expect(ast.id).toBeTruthy()
      expect(explainRegex(entry.pattern).length).toBeGreaterThan(0)

      const sampleExec = executeRegex({
        pattern: entry.pattern,
        flags: entry.flags.join(''),
        input: entry.sample,
        engine: 'js'
      })
      expect(sampleExec.ok, sampleExec.error).toBe(true)
      expect(sampleExec.matches.length).toBeGreaterThan(0)

      const replacePreview = computeReplacePreview({
        pattern: entry.pattern,
        flags: entry.flags.join(''),
        input: entry.sample,
        replacement: entry.replacement,
        engine: 'js'
      })
      expect(replacePreview.ok, replacePreview.error).toBe(true)

      expect(entry.testCases?.length ?? 0).toBeGreaterThan(0)
      const results = evaluateTestCases({
        pattern: entry.pattern,
        flags: entry.flags.join(''),
        replacement: entry.replacement,
        engine: 'js',
        cases: entry.testCases ?? []
      })

      for (const result of results) {
        expect(
          result.passed,
          `${entry.id}/${result.id}: ${result.actualSummary}${result.error ? ` (${result.error})` : ''}`
        ).toBe(true)
      }
    }
  )
})
