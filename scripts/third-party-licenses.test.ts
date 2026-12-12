import { describe, expect, it } from 'vitest'
import { extractSpecifiers, isLicenseAllowed, toPackageName } from './third-party-licenses.mjs'

describe('extractSpecifiers', () => {
  it('extracts static, side-effect, dynamic, re-export, and CSS @import specifiers', () => {
    const source = `
      import React from 'react'
      import * as Router from '@tanstack/react-router'
      import {
        useState,
        type ReactNode
      } from 'react'
      import 'tw-animate-css'
      const mod = await import('hash-wasm')
      export { cn } from 'cn'
      export * from '@base-ui/react/dialog'
      @import 'tailwindcss';
      @import url('@fontsource-variable/inter');
    `

    expect(extractSpecifiers(source)).toEqual([
      'react',
      '@tanstack/react-router',
      'tw-animate-css',
      'hash-wasm',
      'cn',
      '@base-ui/react/dialog',
      'tailwindcss',
      '@fontsource-variable/inter'
    ])
  })

  it('skips type-only imports and exports', () => {
    const source = `
      import type { Foo } from 'type-only-pkg'
      import type DefaultType from 'default-type-pkg'
      import type * as NamespaceType from 'ns-type-pkg'
      import type 'side-effect-type-pkg'
      export type { Bar } from 'export-type-pkg'
      export type * from 'export-all-type-pkg'
      import { valueFn } from 'runtime-pkg'
    `

    expect(extractSpecifiers(source)).toEqual(['runtime-pkg'])
  })

  it('skips relative paths, workspace aliases, and node: builtins', () => {
    const source = `
      import { join } from 'node:path'
      import fs from 'node:fs/promises'
      import { router } from '@renderer/router'
      import { IPC_CHANNELS } from '@shared/ipc'
      import { createIpcRegistry } from '@main/ipc/registry'
      import type { PreloadApi } from '@preload/index'
      import { helper } from './local'
      import '../styles.css'
      @import './base.css';
      import { createPCRE2 } from 'pcre2-wasm'
    `

    expect(extractSpecifiers(source)).toEqual(['pcre2-wasm'])
  })

  it('strips query suffixes such as ?url, ?worker, and ?asset', () => {
    const source = `
      import icon from '../../resources/icon.png?asset'
      import wasmUrl from 'pcre2-wasm/pcre2.wasm?url'
      import WorkerCtor from 'some-pkg/worker.js?worker'
      import rawData from '@scope/pkg/data.txt?raw'
    `

    expect(extractSpecifiers(source)).toEqual([
      'pcre2-wasm/pcre2.wasm',
      'some-pkg/worker.js',
      '@scope/pkg/data.txt'
    ])
  })

  it('ignores imports inside line and block comments', () => {
    const source = `
      // import fake from 'commented-out'
      /*
        import fakeBlock from 'block-commented'
        @import 'css-commented';
      */
      const url = 'https://example.com' // import trailing from 'ignored-trailing'
      import real from 'actual-pkg'
    `

    expect(extractSpecifiers(source)).toEqual(['actual-pkg'])
  })
})

describe('toPackageName', () => {
  it('returns unscoped package names from bare and subpath specifiers', () => {
    expect(toPackageName('react')).toBe('react')
    expect(toPackageName('react-dom/client')).toBe('react-dom')
    expect(toPackageName('pcre2-wasm/pcre2.wasm?url')).toBe('pcre2-wasm')
  })

  it('returns scoped package names (@scope/name) from bare and subpath specifiers', () => {
    expect(toPackageName('@tanstack/react-router')).toBe('@tanstack/react-router')
    expect(toPackageName('@base-ui/react/dialog')).toBe('@base-ui/react')
    expect(toPackageName('@codemirror/view?worker')).toBe('@codemirror/view')
  })

  it('returns null for invalid or relative specifiers', () => {
    expect(toPackageName('')).toBeNull()
    expect(toPackageName('./local')).toBeNull()
    expect(toPackageName('@incomplete')).toBeNull()
  })
})

describe('isLicenseAllowed', () => {
  it('allows every license on the allowlist', () => {
    const allowed = [
      'MIT',
      'ISC',
      'BSD-2-Clause',
      'BSD-3-Clause',
      'Apache-2.0',
      '0BSD',
      'BlueOak-1.0.0',
      'CC0-1.0',
      'CC-BY-4.0',
      'Unlicense',
      'Python-2.0',
      'MPL-2.0',
      'Zlib',
      'OFL-1.1'
    ]

    for (const license of allowed) {
      expect(isLicenseAllowed(license)).toBe(true)
    }
  })

  it('rejects disallowed, unknown, or empty licenses', () => {
    expect(isLicenseAllowed('GPL-3.0-only')).toBe(false)
    expect(isLicenseAllowed('AGPL-3.0')).toBe(false)
    expect(isLicenseAllowed('UNKNOWN')).toBe(false)
    expect(isLicenseAllowed('')).toBe(false)
    expect(isLicenseAllowed(null)).toBe(false)
    expect(isLicenseAllowed(undefined)).toBe(false)
  })

  it('evaluates SPDX OR expressions as allowed if any branch is allowed', () => {
    expect(isLicenseAllowed('MIT OR GPL-3.0-only')).toBe(true)
    expect(isLicenseAllowed('(GPL-3.0-only OR Apache-2.0)')).toBe(true)
    expect(isLicenseAllowed('(GPL-2.0-only OR AGPL-3.0)')).toBe(false)
  })

  it('evaluates SPDX AND expressions as allowed only when all branches are allowed', () => {
    expect(isLicenseAllowed('MIT AND BSD-3-Clause')).toBe(true)
    expect(isLicenseAllowed('(MIT AND Apache-2.0)')).toBe(true)
    expect(isLicenseAllowed('MIT AND GPL-3.0-only')).toBe(false)
  })

  it('respects SPDX operator precedence (AND tighter than OR) and nested parentheses', () => {
    expect(isLicenseAllowed('GPL-3.0-only AND MIT OR Apache-2.0')).toBe(true)
    expect(isLicenseAllowed('GPL-3.0-only OR (MIT AND AGPL-3.0)')).toBe(false)
    expect(isLicenseAllowed('(GPL-3.0-only OR ISC) AND (BSD-2-Clause OR AGPL-3.0)')).toBe(true)
  })

  it('rejects malformed expressions', () => {
    expect(isLicenseAllowed('MIT OR')).toBe(false)
    expect(isLicenseAllowed('(MIT')).toBe(false)
    expect(isLicenseAllowed('MIT ISC')).toBe(false)
  })
})
