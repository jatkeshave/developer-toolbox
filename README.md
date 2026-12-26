# Developer Toolbox

[![CI](https://github.com/jatkeshave/developer-toolbox/actions/workflows/ci.yml/badge.svg)](https://github.com/jatkeshave/developer-toolbox/actions/workflows/ci.yml)
[![CD](https://github.com/jatkeshave/developer-toolbox/actions/workflows/cd.yml/badge.svg)](https://github.com/jatkeshave/developer-toolbox/actions/workflows/cd.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

Desktop toolbox of developer utilities (text codec, date & time converter, color converter, hash generator, password generator & strength analyzer, regex tester, and customizable themes) built with Electron, React, and TypeScript.

## Downloads (Linux)

Prebuilt Linux installers and archives are published on [GitHub Releases](https://github.com/jatkeshave/developer-toolbox/releases) for `x64` and `arm64` (`AppImage`, `deb`, `rpm`, `pacman`, `tar.gz`) as well as `snap` (`x64`), alongside `SHA256SUMS.txt` checksums and SLSA build provenance attestations. Linux installations (except Snap) auto-update from GitHub Releases.

> **Note:** macOS and Windows builds are currently deferred — see the [Roadmap](#roadmap) and [ROADMAP.md](ROADMAP.md).

### AppImage

```bash
chmod +x developer-toolbox-<version>-linux-x86_64.AppImage
./developer-toolbox-<version>-linux-x86_64.AppImage
```

### Debian / Ubuntu (`.deb`)

```bash
sudo apt install ./developer-toolbox-<version>-linux-amd64.deb
```

### Fedora / RHEL (`.rpm`)

```bash
sudo dnf install ./developer-toolbox-<version>-linux-x86_64.rpm
```

### Verify Checksums & Provenance

```bash
sha256sum -c --ignore-missing SHA256SUMS.txt
gh attestation verify developer-toolbox-<version>-linux-x86_64.AppImage --owner jatkeshave
```

## Development

### Prerequisites

- **Node.js** `>=26` (pinned in `.nvmrc`)
- **pnpm** `12.21.0`

### Setup

```bash
pnpm install
```

### Scripts

| Script               | Description                                                                                |
| -------------------- | ------------------------------------------------------------------------------------------ |
| `pnpm dev`           | Start the Electron app in development mode                                                 |
| `pnpm start`         | Preview the built Electron app                                                             |
| `pnpm build`         | Run `typecheck` and build the production bundle                                            |
| `pnpm build:unpack`  | Build and output an unpacked Linux directory (`dist/linux-unpacked`)                       |
| `pnpm build:linux`   | Build and package Linux installers                                                         |
| `pnpm format`        | Format files with Prettier                                                                 |
| `pnpm format:check`  | Check formatting with Prettier                                                             |
| `pnpm lint`          | Run ESLint with zero warnings allowed                                                      |
| `pnpm typecheck`     | Run TypeScript checks for Node (`typecheck:node`) and Web (`typecheck:web`)                |
| `pnpm shadcn:verify` | Verify vendored shadcn UI components (`shadcn:add` / `shadcn:refresh` to manage)           |
| `pnpm commit`        | Create a conventional commit interactively with `czg`                                      |
| `pnpm release:cut`   | Cut a release branch, bump version/changelog/notices, and optionally open a PR             |
| `pnpm release:tag`   | Create and optionally push an annotated stable or prerelease `v*` tag to trigger `cd.yml`  |
| `pnpm release:notes` | Preview generated Markdown release notes locally without publishing                        |
| `pnpm check`         | Run `shadcn:verify`, `format:check`, `lint`, `typecheck`, `licenses:check`, and `test:run` |

## Testing

Tests are split across three layers:

- **Unit tests** (`*.test.ts`): Vitest `node` project covering main, preload, shared, script, and feature logic.
- **Component tests** (`*.test.tsx`): Vitest `happy-dom` project with Testing Library covering renderer screens and navigation.
- **E2E tests** (`e2e/`): Playwright Electron smoke test launching the built application (`E2E_EXECUTABLE` overrides the binary path for packaged builds).

```bash
pnpm test           # Run Vitest in watch mode
pnpm test:run       # Run unit and component tests once
pnpm test:coverage  # Run unit and component tests with V8 coverage
pnpm test:e2e       # Build the app and run Playwright E2E tests
```

### Coverage Thresholds

V8 coverage tracks unit and component tests (E2E tests do not contribute to V8 coverage). Vendored `src/renderer/src/shadcn/**`, generated `src/renderer/src/routeTree.gen.ts`, the dev showcase `src/renderer/src/routes/ui-kit.tsx`, `src/main/index.ts`, `*.d.ts`, test files, and `src/renderer/src/test/**` are excluded.

| Scope                                                                           | Lines / Statements / Functions | Branches |
| ------------------------------------------------------------------------------- | ------------------------------ | -------- |
| **Logic** (`src/renderer/src/features/**/*.ts`, `src/main/**`, `src/shared/**`) | 80%                            | 70%      |
| **Global** (all included files)                                                 | 60%                            | 50%      |
| **Long-term ratchet target**                                                    | 70%                            | 60%      |

## Release Process

Releases are tag-driven and handled by `.github/workflows/cd.yml`. See [docs/ci-cd.md](docs/ci-cd.md) for the full CI/CD architecture, artifact matrix, security model, rulesets, and recovery playbooks.

### Stable Release

1. From a clean, up-to-date `master` branch, run `pnpm run release:cut --open-pr` (pass an explicit version such as `1.0.0` to override the computed bump).
2. Wait for the `ci-gate` check to pass, then merge the PR with **Rebase & Merge**.
3. Run `git checkout master && git pull --ff-only`.
4. Run `pnpm run release:tag --push` to push the annotated `vX.Y.Z` tag and trigger `cd.yml`.

### Prerelease

Tag directly from `master` without modifying tracked files:

```bash
pnpm run release:tag --prerelease alpha --push   # or beta / rc
```

### `0.x` SemVer Rules

Commits follow Conventional Commits (enforced by `commitlint` locally and in CI). While on `0.x.y`, `scripts/cut-release.mjs` applies pre-1.0 protection: `BREAKING CHANGE` / `feat!` / `fix!` bumps the **minor** version (`0.(x+1).0`) instead of `1.0.0`, `feat` bumps minor, and `fix`/`perf`/`revert` bump patch (`0.x.(y+1)`). Reaching `1.0.0` requires passing it explicitly.

Preview release notes locally with `pnpm run release:notes -- --tag vX.Y.Z`.

## Licensing

Developer Toolbox is licensed under the **Apache License 2.0** — see [LICENSE](LICENSE).

Third-party license notices for dependencies shipped in the application bundle are recorded in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and included in packaged builds.

```bash
pnpm licenses:generate  # Regenerate THIRD_PARTY_NOTICES.md from shipped imports and dependencies
pnpm licenses:check     # Verify shipped dependencies against the SPDX license allowlist
```

## Roadmap

See [ROADMAP.md](ROADMAP.md) for planned features and deferred work, including **macOS and Windows builds** (code signing, notarization, and auto-updates), in-app third-party license viewing in the About dialog, Electron sandboxing and CSP hardening, additional distribution channels, quality/coverage ratcheting, and the monorepo migration plan.
