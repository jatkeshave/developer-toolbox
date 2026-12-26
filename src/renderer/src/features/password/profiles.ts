import {
  DEFAULT_ENABLED_SPECIAL_CHARS,
  DEFAULT_RANDOM_OPTIONS,
  MAX_PASSPHRASE_WORDS,
  MAX_PRONOUNCEABLE_LENGTH,
  MAX_RANDOM_LENGTH,
  MIN_PASSPHRASE_WORDS,
  MIN_PRONOUNCEABLE_LENGTH,
  MIN_RANDOM_LENGTH
} from './generator'
import type {
  GeneratorProfile,
  GeneratorSubMode,
  PassphraseGeneratorOptions,
  ProfileStorageAdapter,
  PronounceableGeneratorOptions,
  RandomGeneratorOptions
} from './types'

export const PROFILE_STORAGE_KEY = 'developer-toolbox-password-profiles-v1'

export const BUILTIN_PROFILES: readonly GeneratorProfile[] = [
  {
    id: 'builtin-default',
    name: 'Default (14 chars)',
    builtin: true,
    subMode: 'random',
    random: {
      ...DEFAULT_RANDOM_OPTIONS,
      enabledSpecialChars: [...DEFAULT_ENABLED_SPECIAL_CHARS]
    }
  },
  {
    id: 'builtin-banking',
    name: 'Online Banking',
    builtin: true,
    subMode: 'random',
    random: {
      ...DEFAULT_RANDOM_OPTIONS,
      length: 16,
      minLowercase: 2,
      minUppercase: 2,
      minDigits: 2,
      minSymbols: 2,
      enabledSpecialChars: [...DEFAULT_ENABLED_SPECIAL_CHARS],
      excludeAmbiguous: true,
      enforceAllSelected: true
    }
  },
  {
    id: 'builtin-wifi',
    name: 'Wi-Fi Key',
    builtin: true,
    subMode: 'random',
    random: {
      ...DEFAULT_RANDOM_OPTIONS,
      length: 32,
      minLowercase: 2,
      minUppercase: 2,
      minDigits: 2,
      minSymbols: 2,
      enabledSpecialChars: [...DEFAULT_ENABLED_SPECIAL_CHARS],
      excludeAmbiguous: true,
      enforceAllSelected: true
    }
  },
  {
    id: 'builtin-work',
    name: 'Work',
    builtin: true,
    subMode: 'random',
    random: {
      ...DEFAULT_RANDOM_OPTIONS,
      length: 20,
      minLowercase: 2,
      minUppercase: 2,
      minDigits: 2,
      minSymbols: 2,
      enabledSpecialChars: [...DEFAULT_ENABLED_SPECIAL_CHARS],
      excludeAmbiguous: true,
      enforceAllSelected: true
    }
  }
]

const VALID_SUB_MODES = new Set<GeneratorSubMode>(['random', 'pronounceable', 'diceware'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function sanitizeRandomOptions(value: unknown): RandomGeneratorOptions | null {
  if (!isRecord(value)) {
    return null
  }
  if (
    typeof value.length !== 'number' ||
    !Number.isInteger(value.length) ||
    value.length < MIN_RANDOM_LENGTH ||
    value.length > MAX_RANDOM_LENGTH ||
    typeof value.lowercase !== 'boolean' ||
    typeof value.uppercase !== 'boolean' ||
    typeof value.digits !== 'boolean' ||
    typeof value.symbols !== 'boolean' ||
    !isNonNegativeInt(value.minLowercase) ||
    !isNonNegativeInt(value.minUppercase) ||
    !isNonNegativeInt(value.minDigits) ||
    !isNonNegativeInt(value.minSymbols) ||
    !Array.isArray(value.enabledSpecialChars) ||
    !value.enabledSpecialChars.every(
      (item) => typeof item === 'string' && Array.from(item).length === 1
    ) ||
    typeof value.excludeAmbiguous !== 'boolean' ||
    typeof value.enforceAllSelected !== 'boolean'
  ) {
    return null
  }
  return {
    length: value.length,
    lowercase: value.lowercase,
    uppercase: value.uppercase,
    digits: value.digits,
    symbols: value.symbols,
    minLowercase: value.minLowercase,
    minUppercase: value.minUppercase,
    minDigits: value.minDigits,
    minSymbols: value.minSymbols,
    enabledSpecialChars: [...value.enabledSpecialChars],
    excludeAmbiguous: value.excludeAmbiguous,
    enforceAllSelected: value.enforceAllSelected
  }
}

function sanitizePronounceableOptions(value: unknown): PronounceableGeneratorOptions | null {
  if (!isRecord(value)) {
    return null
  }
  if (
    typeof value.length !== 'number' ||
    !Number.isInteger(value.length) ||
    value.length < MIN_PRONOUNCEABLE_LENGTH ||
    value.length > MAX_PRONOUNCEABLE_LENGTH ||
    typeof value.mixedCase !== 'boolean' ||
    typeof value.includeDigits !== 'boolean' ||
    typeof value.leadingSymbol !== 'boolean'
  ) {
    return null
  }
  return {
    length: value.length,
    mixedCase: value.mixedCase,
    includeDigits: value.includeDigits,
    leadingSymbol: value.leadingSymbol
  }
}

function sanitizePassphraseOptions(value: unknown): PassphraseGeneratorOptions | null {
  if (!isRecord(value)) {
    return null
  }
  if (
    typeof value.wordCount !== 'number' ||
    !Number.isInteger(value.wordCount) ||
    value.wordCount < MIN_PASSPHRASE_WORDS ||
    value.wordCount > MAX_PASSPHRASE_WORDS ||
    typeof value.separator !== 'string' ||
    value.separator.length === 0 ||
    value.separator.length > 5 ||
    typeof value.capitalize !== 'boolean' ||
    typeof value.includeNumber !== 'boolean'
  ) {
    return null
  }
  return {
    wordCount: value.wordCount,
    separator: value.separator,
    capitalize: value.capitalize,
    includeNumber: value.includeNumber
  }
}

function sanitizeCustomProfile(value: unknown): GeneratorProfile | null {
  if (!isRecord(value)) {
    return null
  }
  if (
    typeof value.id !== 'string' ||
    value.id.trim().length === 0 ||
    typeof value.name !== 'string' ||
    value.name.trim().length === 0 ||
    typeof value.subMode !== 'string' ||
    !VALID_SUB_MODES.has(value.subMode as GeneratorSubMode)
  ) {
    return null
  }

  const subMode = value.subMode as GeneratorSubMode
  const profile: GeneratorProfile = {
    id: value.id.trim(),
    name: value.name.trim().slice(0, 64),
    builtin: false,
    subMode
  }

  if (subMode === 'random') {
    const random = sanitizeRandomOptions(value.random)
    if (!random) {
      return null
    }
    profile.random = random
  } else if (subMode === 'pronounceable') {
    const pronounceable = sanitizePronounceableOptions(value.pronounceable)
    if (!pronounceable) {
      return null
    }
    profile.pronounceable = pronounceable
  } else {
    const passphrase = sanitizePassphraseOptions(value.passphrase)
    if (!passphrase) {
      return null
    }
    profile.passphrase = passphrase
  }

  return profile
}

export function loadCustomProfiles(storage: ProfileStorageAdapter): GeneratorProfile[] {
  let raw: string | null
  try {
    raw = storage.getItem(PROFILE_STORAGE_KEY)
  } catch {
    return []
  }
  if (!raw) {
    return []
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) {
    return []
  }

  const valid: GeneratorProfile[] = []
  const seenIds = new Set<string>()
  for (const item of parsed) {
    const profile = sanitizeCustomProfile(item)
    if (profile && !seenIds.has(profile.id)) {
      seenIds.add(profile.id)
      valid.push(profile)
    }
  }
  return valid
}

export function saveCustomProfiles(
  storage: ProfileStorageAdapter,
  profiles: readonly GeneratorProfile[]
): void {
  const sanitized: GeneratorProfile[] = []
  for (const profile of profiles) {
    if (profile.builtin) {
      continue
    }
    const clean = sanitizeCustomProfile(profile)
    if (clean) {
      sanitized.push(clean)
    }
  }
  storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(sanitized))
}

export function createCustomProfile(
  name: string,
  config: Pick<GeneratorProfile, 'subMode' | 'random' | 'pronounceable' | 'passphrase'>,
  id: string = `custom-${Date.now()}`
): GeneratorProfile {
  const trimmedName = name.trim()
  if (trimmedName.length === 0) {
    throw new Error('Profile name must not be empty')
  }
  const candidate: GeneratorProfile = {
    id,
    name: trimmedName.slice(0, 64),
    builtin: false,
    subMode: config.subMode,
    ...(config.subMode === 'random' ? { random: config.random } : {}),
    ...(config.subMode === 'pronounceable' ? { pronounceable: config.pronounceable } : {}),
    ...(config.subMode === 'diceware' ? { passphrase: config.passphrase } : {})
  }
  const clean = sanitizeCustomProfile(candidate)
  if (!clean) {
    throw new Error('Invalid profile configuration')
  }
  return clean
}

export function deleteCustomProfile(
  storage: ProfileStorageAdapter,
  id: string
): GeneratorProfile[] {
  const remaining = loadCustomProfiles(storage).filter((profile) => profile.id !== id)
  saveCustomProfiles(storage, remaining)
  return remaining
}
