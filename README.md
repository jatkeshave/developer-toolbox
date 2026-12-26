# Developer Toolbox

[![CI](https://github.com/jatkeshave/developer-toolbox/actions/workflows/ci.yml/badge.svg)](https://github.com/jatkeshave/developer-toolbox/actions/workflows/ci.yml)
[![Release](https://github.com/jatkeshave/developer-toolbox/actions/workflows/release.yml/badge.svg)](https://github.com/jatkeshave/developer-toolbox/actions/workflows/release.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

Desktop toolbox of developer utilities (text codec, date & time converter, color converter, hash generator, regex tester, and customizable themes) built with Electron, React, and TypeScript.

## Downloads (Linux)

Prebuilt Linux installers and archives are published on [GitHub Releases](https://github.com/jatkeshave/developer-toolbox/releases) for `x64` and `arm64` (`AppImage`, `deb`, `rpm`, `pacman`, `tar.gz`) as well as `snap` (`x64`), alongside `SHA256SUMS-linux.txt` checksums. Linux installations (except Snap) auto-update from GitHub Releases.

> **Note:** macOS and Windows builds are currently deferred — see the [Roadmap](#roadmap) and [ROADMAP.md](ROADMAP.md).

### AppImage

```bash
chmod +x developer-toolbox-<version>-linux-x64.AppImage
./developer-toolbox-<version>-linux-x64.AppImage
```

### Debian / Ubuntu (`.deb`)

```bash
sudo apt install ./developer-toolbox-<version>-linux-x64.deb
```

### Fedora / RHEL (`.rpm`)

```bash
sudo dnf install ./developer-toolbox-<version>-linux-x64.rpm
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

Releases are automated with `semantic-release` via `.github/workflows/release.yml` after `.github/workflows/ci.yml` passes:

- **`master` (stable releases):** Cuts `vX.Y.Z`, generates release notes, updates `CHANGELOG.md`, `package.json`, and `THIRD_PARTY_NOTICES.md`, commits them back as `chore(release): X.Y.Z [skip ci]`, builds the Linux artifacts, and publishes the GitHub Release.
- **`rc`, `beta`, `alpha` (pre-releases):** Cuts `vX.Y.Z-rc.N`, `vX.Y.Z-beta.N`, or `vX.Y.Z-alpha.N`. Pre-release branches do **not** commit `CHANGELOG.md` or bump `package.json` back to the branch (preventing merge conflicts with `master`); CI injects the pre-release version at build time and writes notes only to the GitHub pre-release page.

### Commit Type to Version Bump

Commits follow Conventional Commits (enforced by `commitlint` locally and in CI):

| Commit type                                                 | Version bump    | Example                                  |
| ----------------------------------------------------------- | --------------- | ---------------------------------------- |
| `feat`                                                      | Minor (`0.X.0`) | `feat(tools): add regex tester`          |
| `fix`                                                       | Patch (`0.0.X`) | `fix(codec): handle invalid UTF-8 input` |
| `perf`, `revert`                                            | Patch (`0.0.X`) | `perf(hash): cache repeated digests`     |
| `BREAKING CHANGE` / `feat!` / `fix!`                        | Major (`X.0.0`) | `feat!: redesign IPC channels`           |
| `docs`, `style`, `refactor`, `test`, `build`, `ci`, `chore` | None            | `docs: update README`                    |

> **Note:** `semantic-release` does not apply `0.x` semver exceptions — a `BREAKING CHANGE` while on `0.y.z` bumps the version to `1.0.0`.

### Pulling After a Release & `RELEASE_TOKEN`

- **Syncing `master`:** Every stable release adds a `chore(release): X.Y.Z [skip ci]` commit on `master`. Run `git pull --rebase` locally before your next push.
- **Branch protection (`RELEASE_TOKEN`):** If branch protection or a ruleset blocks the default `GITHUB_TOKEN` from pushing release commits to `master`, add a `RELEASE_TOKEN` repository secret (a fine-grained PAT with `contents: write`) or configure a ruleset bypass for GitHub Actions. The release workflow uses `RELEASE_TOKEN` when set and falls back to `GITHUB_TOKEN`.
- **Previewing notes locally:** Run `pnpm release:notes` to preview the next version and changelog notes (`pnpm release` runs `semantic-release` in CI).

## Licensing

Developer Toolbox is licensed under the **Apache License 2.0** — see [LICENSE](LICENSE).

Third-party license notices for dependencies shipped in the application bundle are recorded in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and included in packaged builds.

```bash
pnpm licenses:generate  # Regenerate THIRD_PARTY_NOTICES.md from shipped imports and dependencies
pnpm licenses:check     # Verify shipped dependencies against the SPDX license allowlist
```

## Roadmap

See [ROADMAP.md](ROADMAP.md) for planned features and deferred work, including **macOS and Windows builds** (code signing, notarization, and auto-updates), in-app third-party license viewing in the About dialog, Electron sandboxing and CSP hardening, additional distribution channels, quality/coverage ratcheting, and the monorepo migration plan.
