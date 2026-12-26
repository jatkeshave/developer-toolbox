import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  formatReleaseNotes,
  generateSha256Sums,
  getExpectedArtifacts,
  parseConventionalCommit,
  parseTag,
  parseUpdaterYaml,
  validateStagingArtifacts
} from './release-finalize.mjs'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-finalize-test-'))
  tempDirs.push(dir)
  return dir
}

function populateValidStaging(dir: string, version: string): void {
  const expected = getExpectedArtifacts(version)
  for (const item of expected.installers) {
    fs.writeFileSync(path.join(dir, item.filename), `binary-content:${item.filename}`, 'utf8')
  }
  fs.writeFileSync(path.join(dir, 'THIRD_PARTY_NOTICES.md'), '# Notices\n', 'utf8')
  fs.writeFileSync(
    path.join(dir, 'latest-linux.yml'),
    [
      `version: ${version}`,
      'files:',
      `  - url: developer-toolbox-${version}-linux-x86_64.AppImage`,
      `  - url: 'developer-toolbox-${version}-linux-amd64.deb'`,
      `path: developer-toolbox-${version}-linux-x86_64.AppImage`
    ].join('\n'),
    'utf8'
  )
  fs.writeFileSync(
    path.join(dir, 'latest-linux-arm64.yml'),
    [
      `version: "${version}"`,
      'files:',
      `  - url: "developer-toolbox-${version}-linux-arm64.AppImage"`,
      `  - url: developer-toolbox-${version}-linux-arm64.deb`,
      `path: developer-toolbox-${version}-linux-arm64.AppImage`
    ].join('\n'),
    'utf8'
  )
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('parseTag', () => {
  it('parses stable tags as latest non-prerelease', () => {
    expect(parseTag('v1.2.3')).toEqual({
      tag: 'v1.2.3',
      version: '1.2.3',
      baseVersion: '1.2.3',
      channel: 'stable',
      isPrerelease: false,
      prereleaseNumber: null,
      makeLatest: true
    })
  })

  it('parses alpha, beta, and rc prerelease tags', () => {
    for (const channel of ['alpha', 'beta', 'rc'] as const) {
      expect(parseTag(`v0.4.0-${channel}.2`)).toEqual({
        tag: `v0.4.0-${channel}.2`,
        version: `0.4.0-${channel}.2`,
        baseVersion: '0.4.0',
        channel,
        isPrerelease: true,
        prereleaseNumber: 2,
        makeLatest: false
      })
    }
  })

  it('rejects invalid tags', () => {
    for (const bad of ['1.2.3', 'v1.2', 'v1.2.3-dev.1', 'v1.2.3-alpha', 'v1.2.3+build.1']) {
      expect(() => parseTag(bad)).toThrow(/invalid release tag/i)
    }
  })
})

describe('getExpectedArtifacts', () => {
  it('returns exact builder-util arch names with snap on x64 only', () => {
    const expected = getExpectedArtifacts('0.5.0')
    expect(expected.installers).toHaveLength(11)
    expect(expected.updaterFiles).toEqual(['latest-linux.yml', 'latest-linux-arm64.yml'])
    expect(expected.noticesFiles).toEqual(['THIRD_PARTY_NOTICES.md'])
    expect(expected.requiredFiles).toHaveLength(14)

    expect(expected.requiredFiles).toContain('developer-toolbox-0.5.0-linux-x86_64.AppImage')
    expect(expected.requiredFiles).toContain('developer-toolbox-0.5.0-linux-amd64.deb')
    expect(expected.requiredFiles).toContain('developer-toolbox-0.5.0-linux-x86_64.rpm')
    expect(expected.requiredFiles).toContain('developer-toolbox-0.5.0-linux-x64.pacman')
    expect(expected.requiredFiles).toContain('developer-toolbox-0.5.0-linux-x64.tar.gz')
    expect(expected.requiredFiles).toContain('developer-toolbox-0.5.0-linux-amd64.snap')

    expect(expected.requiredFiles).toContain('developer-toolbox-0.5.0-linux-arm64.AppImage')
    expect(expected.requiredFiles).toContain('developer-toolbox-0.5.0-linux-arm64.deb')
    expect(expected.requiredFiles).toContain('developer-toolbox-0.5.0-linux-aarch64.rpm')
    expect(expected.requiredFiles).toContain('developer-toolbox-0.5.0-linux-aarch64.pacman')
    expect(expected.requiredFiles).toContain('developer-toolbox-0.5.0-linux-arm64.tar.gz')
    expect(expected.requiredFiles.some((f: string) => f.includes('arm64.snap'))).toBe(false)
  })
})

describe('parseUpdaterYaml', () => {
  it('handles unquoted, single-quoted, and double-quoted version and url entries', () => {
    const yaml = [
      '# comment line',
      "version: '0.5.0-rc.1'",
      'files:',
      '  - url: developer-toolbox-0.5.0-rc.1-linux-x86_64.AppImage # trailing comment',
      '  - url: "developer-toolbox-0.5.0-rc.1-linux-amd64.deb"',
      "  - url: 'developer-toolbox-0.5.0-rc.1-linux-x86_64.rpm'",
      'path: developer-toolbox-0.5.0-rc.1-linux-x86_64.AppImage'
    ].join('\n')

    expect(parseUpdaterYaml(yaml)).toEqual({
      version: '0.5.0-rc.1',
      urls: [
        'developer-toolbox-0.5.0-rc.1-linux-x86_64.AppImage',
        'developer-toolbox-0.5.0-rc.1-linux-amd64.deb',
        'developer-toolbox-0.5.0-rc.1-linux-x86_64.rpm'
      ]
    })
  })
})

describe('validateStagingArtifacts', () => {
  it('passes when all required artifacts, blockmaps, and updater YAMLs are valid', () => {
    const dir = makeTempDir()
    populateValidStaging(dir, '0.2.0')
    fs.writeFileSync(
      path.join(dir, 'developer-toolbox-0.2.0-linux-x86_64.AppImage.blockmap'),
      'bm',
      'utf8'
    )

    const result = validateStagingArtifacts(dir, '0.2.0')
    expect(result.blockmaps).toEqual(['developer-toolbox-0.2.0-linux-x86_64.AppImage.blockmap'])
    expect(result.checksumFiles).toContain('latest-linux.yml')
    expect(result.checksumFiles).toContain('latest-linux-arm64.yml')
    expect(result.checksumFiles).toContain('developer-toolbox-0.2.0-linux-x86_64.AppImage.blockmap')
    expect(result.checksumFiles).not.toContain('THIRD_PARTY_NOTICES.md')
  })

  it('collects all missing and empty artifacts in a single error', () => {
    const dir = makeTempDir()
    populateValidStaging(dir, '0.2.0')
    fs.rmSync(path.join(dir, 'developer-toolbox-0.2.0-linux-amd64.snap'))
    fs.writeFileSync(path.join(dir, 'developer-toolbox-0.2.0-linux-aarch64.rpm'), '')

    const pattern =
      /developer-toolbox-0\.2\.0-linux-amd64\.snap[\s\S]*developer-toolbox-0\.2\.0-linux-aarch64\.rpm/
    expect(() => validateStagingArtifacts(dir, '0.2.0')).toThrow(pattern)
  })

  it('fails when updater YAML version mismatches or references a missing file', () => {
    const dir = makeTempDir()
    populateValidStaging(dir, '0.2.0')
    fs.writeFileSync(
      path.join(dir, 'latest-linux.yml'),
      'version: 0.1.9\nfiles:\n  - url: missing-file.AppImage\n',
      'utf8'
    )

    expect(() => validateStagingArtifacts(dir, '0.2.0')).toThrow(
      /expected version "0\.2\.0", found "0\.1\.9"[\s\S]*missing-file\.AppImage/
    )
  })
})

describe('generateSha256Sums', () => {
  it('writes sorted GNU-format SHA256SUMS.txt', () => {
    const dir = makeTempDir()
    fs.writeFileSync(path.join(dir, 'b.bin'), 'beta', 'utf8')
    fs.writeFileSync(path.join(dir, 'a.bin'), 'alpha', 'utf8')

    const { outputPath, content } = generateSha256Sums(dir, ['b.bin', 'a.bin', 'a.bin'])
    const expectedA = createHash('sha256').update('alpha').digest('hex')
    const expectedB = createHash('sha256').update('beta').digest('hex')
    const expected = `${expectedA}  a.bin\n${expectedB}  b.bin\n`

    expect(content).toBe(expected)
    expect(fs.readFileSync(outputPath, 'utf8')).toBe(expected)
  })
})

describe('parseConventionalCommit', () => {
  it('parses standard, scoped, bang, and BREAKING CHANGE footer commits', () => {
    expect(parseConventionalCommit('feat(codec): add base64url')).toMatchObject({
      type: 'feat',
      scope: 'codec',
      description: 'add base64url',
      breaking: false
    })

    expect(parseConventionalCommit('feat!: drop legacy format')).toMatchObject({
      type: 'feat',
      scope: null,
      breaking: true,
      breakingNote: 'drop legacy format'
    })

    expect(
      parseConventionalCommit('refactor(ipc): rename channel', 'BREAKING CHANGE: new channel name')
    ).toMatchObject({
      type: 'refactor',
      scope: 'ipc',
      breaking: true,
      breakingNote: 'new channel name'
    })

    expect(parseConventionalCommit('not a conventional commit')).toBeNull()
  })
})

describe('formatReleaseNotes', () => {
  const commits = [
    { hash: 'a1b2c3d', subject: 'feat!: change CLI flag', body: '' },
    { hash: 'b2c3d4e', subject: 'feat(date): add date converter', body: '' },
    { hash: 'c3d4e5f', subject: 'fix: handle empty input', body: '' },
    { hash: 'd4e5f6a', subject: 'perf: cache regex compile', body: '' },
    { hash: 'e5f6a7b', subject: 'revert: undo flag rename', body: '' },
    { hash: 'f6a7b8c', subject: 'refactor: simplify helper', body: '' },
    { hash: '0000000', subject: 'chore(release): v0.2.0', body: '' }
  ]

  it('includes prerelease banner, changelog sections, downloads table, and verification', () => {
    const notes = formatReleaseNotes({
      tag: 'v0.2.0-beta.1',
      repo: 'jatkeshave/developer-toolbox',
      prevTag: 'v0.1.0',
      commits,
      artifacts: [
        {
          filename: 'developer-toolbox-0.2.0-beta.1-linux-x86_64.AppImage',
          platform: 'Linux',
          arch: 'x64',
          format: 'AppImage',
          autoUpdate: true,
          sizeBytes: 98_566_144
        }
      ]
    })

    expect(notes).toContain('**beta** prerelease')
    expect(notes).toContain('auto-promote')
    expect(notes).toContain('pinned to the `rc` channel')
    expect(notes).toContain('### Breaking Changes')
    expect(notes).toContain('### Features')
    expect(notes).toContain('### Bug Fixes')
    expect(notes).toContain('### Performance')
    expect(notes).toContain('### Reverts')
    expect(notes).toContain('### Refactoring')
    expect(notes).not.toContain('chore(release): v0.2.0')
    expect(notes).toContain(
      '**Full Changelog**: https://github.com/jatkeshave/developer-toolbox/compare/v0.1.0...v0.2.0-beta.1'
    )
    expect(notes).toContain('## Downloads')
    expect(notes).toContain('| Linux | x64 | AppImage |')
    expect(notes).toContain('94.0 MB')
    expect(notes).toContain('sha256sum -c --ignore-missing SHA256SUMS.txt')
    expect(notes).toContain(
      'gh attestation verify developer-toolbox-0.2.0-beta.1-linux-x86_64.AppImage --owner jatkeshave'
    )
    expect(notes).toContain('THIRD_PARTY_NOTICES.md')
  })

  it('omits the Downloads table in notesOnly mode', () => {
    const notes = formatReleaseNotes({
      tag: 'v0.2.0',
      repo: 'jatkeshave/developer-toolbox',
      commits,
      artifacts: [
        {
          filename: 'developer-toolbox-0.2.0-linux-x86_64.AppImage',
          platform: 'Linux',
          arch: 'x64',
          format: 'AppImage',
          autoUpdate: true,
          sizeBytes: 98_566_144
        }
      ],
      notesOnly: true
    })

    expect(notes).not.toContain('prerelease')
    expect(notes).not.toContain('## Downloads')
    expect(notes).toContain('## Verification & Quick Install')
  })
})
