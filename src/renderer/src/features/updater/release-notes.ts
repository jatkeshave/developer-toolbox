export type ReleaseNoteTone = 'primary' | 'default' | 'muted' | 'destructive'

export interface ReleaseNoteSection {
  category: string
  tone: ReleaseNoteTone
  items: string[]
}

const KNOWN_CATEGORY_TONES: Readonly<Record<string, ReleaseNoteTone>> = {
  added: 'primary',
  feature: 'primary',
  features: 'primary',
  new: 'primary',
  'whats new': 'primary',
  "what's new": 'primary',
  'breaking change': 'destructive',
  'breaking changes': 'destructive',
  breaking: 'destructive',
  removed: 'destructive',
  deprecated: 'destructive',
  security: 'destructive',
  improved: 'default',
  improvements: 'default',
  improvement: 'default',
  performance: 'default',
  perf: 'default',
  refactor: 'default',
  refactoring: 'default',
  changed: 'default',
  changes: 'default',
  updated: 'default',
  enhancements: 'default',
  fixed: 'muted',
  fix: 'muted',
  fixes: 'muted',
  'bug fix': 'muted',
  'bug fixes': 'muted',
  bugfix: 'muted',
  bugfixes: 'muted',
  revert: 'muted',
  reverts: 'muted',
  chore: 'muted',
  docs: 'muted',
  documentation: 'muted',
  maintenance: 'muted'
}

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
}

function resolveCategoryTone(category: string): ReleaseNoteTone {
  const normalized = category
    .toLowerCase()
    .replace(/[:\s]+$/g, '')
    .trim()
  if (KNOWN_CATEGORY_TONES[normalized]) {
    return KNOWN_CATEGORY_TONES[normalized]
  }
  if (normalized.includes('breaking') || normalized.includes('security')) {
    return 'destructive'
  }
  if (normalized.includes('add') || normalized.includes('feature')) {
    return 'primary'
  }
  if (normalized.includes('fix') || normalized.includes('revert')) {
    return 'muted'
  }
  return 'default'
}

function isKnownCategoryLabel(label: string): boolean {
  const normalized = label.toLowerCase().trim()
  return Object.hasOwn(KNOWN_CATEGORY_TONES, normalized)
}

function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16)
      if (Number.isFinite(code) && code >= 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code)
      }
      return match
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10)
      if (Number.isFinite(code) && code >= 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code)
      }
      return match
    }
    const named = NAMED_ENTITIES[entity.toLowerCase()]
    return named !== undefined ? named : match
  })
}

function stripHtmlToPlainText(raw: string): string {
  const withoutDangerousBlocks = raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')

  const withLineBreaks = withoutDangerousBlocks
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(li|p|div|tr|h[1-6]|ul|ol|blockquote)\s*>/gi, '\n')
    .replace(/<(h[1-6])\b[^>]*>/gi, '\n## ')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<[^>]+>/g, '')

  return decodeHtmlEntities(withLineBreaks).replace(/\r\n?/g, '\n')
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

export function parseReleaseNotes(raw: string | null): ReleaseNoteSection[] {
  if (!raw || !raw.trim()) {
    return []
  }

  const plainText = stripHtmlToPlainText(raw)
  const lines = plainText.split('\n')

  const sections: ReleaseNoteSection[] = []
  let currentSection: ReleaseNoteSection | null = null

  const ensureSection = (category: string): ReleaseNoteSection => {
    const cleanCategory = stripInlineMarkdown(category).replace(/:+$/g, '').trim()
    const sectionName = cleanCategory || 'Release Highlights'
    const existing = sections.find(
      (section) => section.category.toLowerCase() === sectionName.toLowerCase()
    )
    if (existing) {
      return existing
    }
    const created: ReleaseNoteSection = {
      category: sectionName,
      tone: resolveCategoryTone(sectionName),
      items: []
    }
    sections.push(created)
    return created
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) {
      continue
    }

    const mdHeadingMatch = /^#{1,6}\s+(.+)$/.exec(line)
    if (mdHeadingMatch) {
      currentSection = ensureSection(mdHeadingMatch[1])
      continue
    }

    const boldHeadingMatch = /^(?:\*\*|__)([^*_]+)(?:\*\*|__)\s*:?$/.exec(line)
    if (boldHeadingMatch) {
      currentSection = ensureSection(boldHeadingMatch[1])
      continue
    }

    const listMatch = /^(?:[-*•]|\d+[.)])\s+(.+)$/.exec(line)
    if (listMatch) {
      const cleanedItem = stripInlineMarkdown(listMatch[1])
      if (!cleanedItem) {
        continue
      }
      if (!currentSection) {
        currentSection = ensureSection('Release Highlights')
      }
      currentSection.items.push(cleanedItem)
      continue
    }

    const labelOnlyMatch = /^([A-Za-z][A-Za-z\s'/-]{1,32}):?$/.exec(line)
    if (labelOnlyMatch && isKnownCategoryLabel(labelOnlyMatch[1])) {
      currentSection = ensureSection(labelOnlyMatch[1])
      continue
    }

    const labelWithItemMatch = /^([A-Za-z][A-Za-z\s'/-]{1,32}):\s+(.+)$/.exec(line)
    if (labelWithItemMatch && isKnownCategoryLabel(labelWithItemMatch[1])) {
      currentSection = ensureSection(labelWithItemMatch[1])
      const cleanedItem = stripInlineMarkdown(labelWithItemMatch[2])
      if (cleanedItem) {
        currentSection.items.push(cleanedItem)
      }
      continue
    }

    const cleanedText = stripInlineMarkdown(line)
    if (cleanedText) {
      if (!currentSection) {
        currentSection = ensureSection('Release Highlights')
      }
      currentSection.items.push(cleanedText)
    }
  }

  return sections.filter((section) => section.items.length > 0)
}

function truncateCleanly(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text
  }
  const sliced = text.slice(0, maxLength)
  const lastSpace = sliced.lastIndexOf(' ')
  const cut = lastSpace >= maxLength * 0.5 ? sliced.slice(0, lastSpace) : sliced
  return `${cut.replace(/[.,;:\s]+$/g, '')}…`
}

export function getReleaseSummary(raw: string | null, fallback: string): string {
  const sections = parseReleaseNotes(raw)
  const firstItem = sections[0]?.items[0]
  if (!firstItem) {
    return fallback
  }
  const sentenceMatch = /^(.+?[.!?])(?:\s|$)/.exec(firstItem)
  const candidate = sentenceMatch ? sentenceMatch[1].trim() : firstItem.trim()
  return truncateCleanly(candidate, 140)
}

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const

export function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) {
    return '—'
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`
  }
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  return `${value.toFixed(1)} ${BYTE_UNITS[unitIndex]}`
}

export function formatTransferRate(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) {
    return '0 B/s'
  }
  return `${formatBytes(bytesPerSecond)}/s`
}

export function formatEta(
  transferredBytes: number,
  totalBytes: number,
  bytesPerSecond: number
): string {
  if (
    !Number.isFinite(transferredBytes) ||
    !Number.isFinite(totalBytes) ||
    !Number.isFinite(bytesPerSecond) ||
    transferredBytes < 0 ||
    totalBytes <= 0 ||
    bytesPerSecond <= 0
  ) {
    return 'Calculating...'
  }
  const remainingBytes = Math.max(0, totalBytes - transferredBytes)
  if (remainingBytes === 0) {
    return '~0s left'
  }
  const remainingSeconds = Math.max(1, Math.round(remainingBytes / bytesPerSecond))
  if (remainingSeconds < 60) {
    return `~${remainingSeconds}s left`
  }
  if (remainingSeconds < 3600) {
    const minutes = Math.floor(remainingSeconds / 60)
    const seconds = remainingSeconds % 60
    return seconds > 0 ? `~${minutes}m ${seconds}s left` : `~${minutes}m left`
  }
  const hours = Math.floor(remainingSeconds / 3600)
  const minutes = Math.floor((remainingSeconds % 3600) / 60)
  return minutes > 0 ? `~${hours}h ${minutes}m left` : `~${hours}h left`
}

function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export function formatLastChecked(iso: string | null, now: Date = new Date()): string {
  if (!iso) {
    return 'Never'
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return 'Never'
  }
  const diffMs = now.getTime() - date.getTime()
  if (diffMs >= 0 && diffMs < 60_000) {
    return 'Just now'
  }

  const timeFormatter = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit'
  })

  if (isSameCalendarDay(date, now)) {
    return `Today, ${timeFormatter.format(date)}`
  }

  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  if (isSameCalendarDay(date, yesterday)) {
    return `Yesterday, ${timeFormatter.format(date)}`
  }

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(date)
}

export function formatReleaseDate(iso: string | null): string {
  if (!iso) {
    return 'Unknown date'
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return 'Unknown date'
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(date)
}
