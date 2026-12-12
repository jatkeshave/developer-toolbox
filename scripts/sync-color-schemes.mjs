/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ARCHIVE_URL =
  'https://codeload.github.com/mbadolato/iTerm2-Color-Schemes/tar.gz/refs/heads/master'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = resolve(__dirname, '..')
const OUTPUT_PATH = join(ROOT_DIR, 'src/renderer/src/features/settings/color-schemes.json')

const REQUIRED_SHOWCASE_SCHEMES = [
  {
    name: 'Catppuccin Latte',
    aliases: [],
    fallback: {
      background: '#eff1f5',
      foreground: '#4c4f69',
      red: '#d20f39',
      green: '#40a02b',
      yellow: '#df8e1d',
      blue: '#1e66f5',
      magenta: '#ea76cb',
      cyan: '#179299'
    }
  },
  {
    name: 'GitHub Light',
    aliases: ['GitHub Light Default', 'Github Light']
  },
  {
    name: 'Solarized Light',
    aliases: ['Builtin Solarized Light', 'iTerm2 Solarized Light', 'Solarized Light - Patched']
  },
  {
    name: 'One Half Light',
    aliases: ['OneHalfLight']
  },
  {
    name: 'Atom One Light',
    aliases: ['AtomOneLight']
  },
  {
    name: 'Rose Pine Dawn',
    aliases: ['Rosé Pine Dawn', 'Rose-Pine Dawn']
  },
  {
    name: 'Dracula',
    aliases: ['Dracula+']
  },
  {
    name: 'Tokyo Night',
    aliases: ['TokyoNight']
  },
  {
    name: 'Catppuccin Mocha',
    aliases: []
  }
]

function normalizeHex(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim().toLowerCase()
  const raw = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed
  if (/^[0-9a-f]{3}$/.test(raw)) {
    return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`
  }
  if (/^[0-9a-f]{6}$/.test(raw)) {
    return `#${raw}`
  }
  if (/^[0-9a-f]{8}$/.test(raw)) {
    return `#${raw.slice(0, 6)}`
  }
  return null
}

function computeRelativeLuminance(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255
  const g = parseInt(hex.slice(3, 5), 16) / 255
  const b = parseInt(hex.slice(5, 7), 16) / 255
  const toLinear = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

function toKebabCase(value) {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function findWindowTerminalDirs(dir) {
  const results = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const fullPath = join(dir, entry.name)
    if (entry.name === 'windowsterminal') {
      results.push(fullPath)
    } else {
      results.push(...findWindowTerminalDirs(fullPath))
    }
  }
  return results
}

function normalizeScheme(raw, fallbackName) {
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : fallbackName
  const background = normalizeHex(raw.background)
  const foreground = normalizeHex(raw.foreground)
  const red = normalizeHex(raw.red)
  const green = normalizeHex(raw.green)
  const yellow = normalizeHex(raw.yellow)
  const blue = normalizeHex(raw.blue)
  const magenta = normalizeHex(raw.purple ?? raw.magenta)
  const cyan = normalizeHex(raw.cyan)

  if (!background || !foreground || !red || !green || !yellow || !blue || !magenta || !cyan) {
    return null
  }

  return {
    name,
    mode: computeRelativeLuminance(background) > 0.5 ? 'light' : 'dark',
    palette: {
      background,
      foreground,
      red,
      green,
      yellow,
      blue,
      magenta,
      cyan
    }
  }
}

async function main() {
  const tempDir = mkdtempSync(join(tmpdir(), 'iterm2-schemes-'))
  try {
    console.log(`Downloading ${ARCHIVE_URL}...`)
    const response = await fetch(ARCHIVE_URL)
    if (!response.ok) {
      throw new Error(`Failed to download archive: ${response.status} ${response.statusText}`)
    }
    const archivePath = join(tempDir, 'master.tar.gz')
    const buffer = Buffer.from(await response.arrayBuffer())
    writeFileSync(archivePath, buffer)

    execFileSync('tar', [
      '-xzf',
      archivePath,
      '-C',
      tempDir,
      '--wildcards',
      '*/windowsterminal/*.json'
    ])

    const wtDirs = findWindowTerminalDirs(tempDir)
    if (wtDirs.length === 0) {
      throw new Error('Could not find windowsterminal directory in extracted archive')
    }

    const rawSchemes = []
    for (const wtDir of wtDirs) {
      const files = readdirSync(wtDir).filter((f) => f.endsWith('.json'))
      for (const file of files) {
        const content = readFileSync(join(wtDir, file), 'utf8')
        const parsed = JSON.parse(content)
        const normalized = normalizeScheme(parsed, basename(file, '.json'))
        if (normalized) {
          rawSchemes.push(normalized)
        }
      }
    }

    const byName = new Map()
    for (const scheme of rawSchemes) {
      if (!byName.has(scheme.name)) {
        byName.set(scheme.name, scheme)
      }
    }

    // Ensure all Stitch showcase names exist cleanly
    for (const req of REQUIRED_SHOWCASE_SCHEMES) {
      if (req.name === 'Catppuccin Latte' && req.fallback) {
        byName.set(req.name, {
          name: req.name,
          mode: computeRelativeLuminance(req.fallback.background) > 0.5 ? 'light' : 'dark',
          palette: req.fallback
        })
        continue
      }
      if (!byName.has(req.name)) {
        let matched = null
        for (const alias of req.aliases) {
          if (byName.has(alias)) {
            matched = byName.get(alias)
            break
          }
        }
        if (!matched) {
          const targetLower = req.name.toLowerCase()
          for (const [k, v] of byName.entries()) {
            if (k.toLowerCase() === targetLower || k.toLowerCase().includes(targetLower)) {
              matched = v
              break
            }
          }
        }
        if (matched) {
          byName.set(req.name, {
            name: req.name,
            mode: matched.mode,
            palette: { ...matched.palette }
          })
        } else {
          console.warn(`Warning: Showcase scheme "${req.name}" not found upstream`)
        }
      }
    }

    const sorted = Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name))

    const usedIds = new Set()
    const finalSchemes = sorted.map((scheme) => {
      const baseId = toKebabCase(scheme.name) || 'scheme'
      let id = baseId
      let suffix = 2
      while (usedIds.has(id)) {
        id = `${baseId}-${suffix}`
        suffix += 1
      }
      usedIds.add(id)
      return {
        id,
        name: scheme.name,
        mode: scheme.mode,
        palette: scheme.palette
      }
    })

    mkdirSync(dirname(OUTPUT_PATH), { recursive: true })
    writeFileSync(OUTPUT_PATH, `${JSON.stringify(finalSchemes, null, 2)}\n`, 'utf8')
    console.log(`Wrote ${finalSchemes.length} color schemes to ${OUTPUT_PATH}`)
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
