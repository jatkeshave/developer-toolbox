# CI/CD Architecture and Operations

This document explains how continuous integration, tag-driven continuous delivery, supply-chain
security, and local workflow testing work in **Developer Toolbox**.

## 1. Architecture Overview

Pull requests run quality, license, coverage, commitlint, and Electron E2E checks in `ci.yml`.
Releases start locally with `pnpm run release:cut` (which opens a version-bump PR), pass `ci-gate`,
and merge into `master`. Pushing a `v*` SemVer tag with `pnpm run release:tag` triggers `cd.yml`,
which verifies the tree, builds and smoke-tests Linux `x64` and `arm64` packages in parallel,
generates SLSA build provenance, and publishes an atomic GitHub Release consumed by
`electron-updater`.

```mermaid
flowchart LR
    Local["Local dev (Husky hooks)"] --> Cut["release:cut PR"]
    Cut --> CI["ci.yml checks"]
    Local -->|"feature PR"| CI
    CI --> MasterRules["master Ruleset (ci-gate)"]
    MasterRules -->|"Rebase & Merge"| Tag["release:tag (v* tag)"]
    Tag --> TagRules["v* Ruleset"]
    TagRules --> CD["cd.yml pipeline"]
    CD --> Attest["SLSA attest + Release"]
    Attest --> Updater["electron-updater"]
```

### Workflow and Script Inventory

| Path                                         | Role                                                                            |
| -------------------------------------------- | ------------------------------------------------------------------------------- |
| `.github/workflows/ci.yml`                   | PR, `master` push, manual, and reusable CI checks culminating in `ci-gate`      |
| `.github/workflows/cd.yml`                   | Tag-driven build, packaged E2E smoke test, attestation, and atomic release      |
| `.github/actions/setup-workspace/action.yml` | Composite action installing `pnpm`, Node, conditional Electron caches, and deps |
| `.github/dependabot.yml`                     | Weekly grouped updates with cooldown periods for `npm` and `github-actions`     |
| `.actrc`                                     | Runner image mapping for local workflow validation with `act`                   |
| `scripts/coverage-summary.mjs`               | Formats `coverage/coverage-summary.json` into Markdown for PR comments          |
| `scripts/cut-release.mjs`                    | Computes `0.x`-safe versions, updates changelog/notices, cuts PRs, tags         |
| `scripts/release-finalize.mjs`               | Validates staged assets and updater YAML, writes checksums and release notes    |

Local Git hooks in `.husky/` catch fast issues before push:

- `pre-commit`: runs `pnpm run shadcn:verify`, `pnpm exec lint-staged`, and `pnpm run typecheck`.
- `commit-msg`: validates commit headers with `pnpm exec commitlint --edit "$1"`.
- `pre-push`: runs `pnpm run shadcn:verify && pnpm run typecheck && pnpm run test:run`.

---

## 2. CI Pipeline (`ci.yml`)

`ci.yml` runs on `pull_request`, `push` to `master`, `workflow_dispatch`, and `workflow_call`.
Concurrency cancels superseded PR runs (`cancel-in-progress: ${{ github.event_name == 'pull_request' }}`
in group `${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}`).
All jobs run on `ubuntu-24.04` with explicit `timeout-minutes` and `HUSKY: '0'`.

```mermaid
flowchart TD
    Changes["changes (path filter)"] -->|"code_relevant == true"| E2E["e2e (Playwright + Electron)"]
    Changes -->|"docs-only skip"| Gate["ci-gate (always)"]
    Check["check (static + coverage)"] --> CovReport["coverage-report (same-repo PR)"]
    Check --> Gate
    E2E --> Gate
    Commitlint["commitlint (non-Dependabot PR)"] --> Gate
```

### Job Summary

- **`changes`** (5 min): On PRs, diffs `$BASE_SHA...$HEAD_SHA` and sets `code_relevant=false` when
  every changed file matches `^(docs/|README\.md$|ROADMAP\.md$|CHANGELOG\.md$|LICENSE$|DESIGN\.md$)`.
  On empty diffs, diff errors, or non-PR events, it outputs `code_relevant=true`.
- **`check`** (15 min): Runs `setup-workspace` without Electron, then runs `shadcn:verify`,
  `format:check`, `lint`, `typecheck`, `licenses:check`, and `test:coverage`. When
  `coverage/coverage-summary.json` exists, it renders `coverage/summary.md` via
  `scripts/coverage-summary.mjs` and uploads `coverage/` (7-day retention).
- **`coverage-report`** (5 min): Runs only after `check` on non-fork PRs (and never under `act`).
  Downloads the `coverage` artifact without installing dependencies, then creates or updates one
  PR comment marked with `<!-- developer-toolbox-coverage -->` via `gh api`.
- **`e2e`** (20 min): Runs only when `code_relevant == 'true'`. Installs Electron, applies the
  AppArmor user-namespace guard on Ubuntu 24.04, runs `xvfb-run --auto-servernum pnpm test:e2e`, and
  uploads `test-results/` on failure (7-day retention).
- **`commitlint`** (5 min): Runs on PRs not authored by `dependabot[bot]`. Checks out full history
  (`fetch-depth: 0`), installs without Electron, and validates commits from `BASE_SHA` to `HEAD_SHA`
  passed through `env:`.
- **`ci-gate`** (2 min): Runs with `if: always()` and `permissions: {}`. Succeeds only when `check`
  is `success`, `e2e` is `success` or `skipped`, and `commitlint` is `success` or `skipped`.

### Composite Action: `.github/actions/setup-workspace`

Every workflow job delegates tool installation, caching, and `pnpm install` to
`.github/actions/setup-workspace/action.yml`.

| Input                    | Default   | Purpose                                                                         |
| ------------------------ | --------- | ------------------------------------------------------------------------------- |
| `install-electron`       | `'false'` | When `'true'`, caches Electron and runs `pnpm install --frozen-lockfile`        |
| `cache-electron-builder` | `'false'` | When `'true'` (and `install-electron` is `'true'`), caches `electron-builder`   |
| `strict-cache`           | `'false'` | When `'true'`, omits `restore-keys` for exact cache isolation in release builds |

**Why `--ignore-scripts` is mandatory:** `package.json` runs
`install-electron && electron-builder install-app-deps` in `postinstall`. In `electron@44.11.5`,
`node_modules/electron/install.js` ignores `ELECTRON_SKIP_BINARY_DOWNLOAD=1`. When
`install-electron` is `'false'`, the composite action skips Electron caches and runs
`pnpm install --frozen-lockfile --ignore-scripts`, avoiding a ~123 MB download and ~284 MB extract
on `check`, `commitlint`, `prepare`, `verify`, and `publish-release`.

When `install-electron` is `'true'`, the action extracts the resolved `electron` version from
`pnpm-lock.yaml` and clears mirror env vars (`npm_config_electron_mirror`,
`npm_config_electron_builder_binaries_mirror`, `ELECTRON_MIRROR`,
`ELECTRON_BUILDER_BINARIES_MIRROR`) so downloads come directly from official GitHub Releases.

### Caching Matrix

| Path / Artifact             | Cached? | Exact Key                                                                                 | Why                                                        |
| --------------------------- | ------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| pnpm store                  | Yes     | Managed by `actions/setup-node` (`cache: 'pnpm'`)                                         | Reuses downloaded packages across all jobs                 |
| `~/.cache/electron`         | E2E/CD  | `${{ runner.os }}-${{ runner.arch }}-electron-${{ steps.versions.outputs.electron }}`     | Avoids invalidation on unrelated lockfile bumps            |
| `~/.cache/electron-builder` | CD only | `${{ runner.os }}-${{ runner.arch }}-electron-builder-${{ hashFiles('pnpm-lock.yaml') }}` | Reuses packaging tools; `strict-cache` on CD               |
| `~/.cache/ms-playwright`    | No      | —                                                                                         | E2E launches Electron via `_electron.launch`, not Chromium |
| `*.tsbuildinfo`             | No      | —                                                                                         | `typecheck` passes `--composite false`                     |
| `electron-vite` output      | No      | —                                                                                         | Fast rebuild; caching risks stale bundles across modes     |

> **Note:** When `strict-cache` is `'true'` (used by `cd.yml`), `actions/cache` omits `restore-keys`
> so release builds never hydrate stale binaries from an older lockfile or Electron version.

### Path Filtering and Required Check Stability

GitHub Rulesets block merges if a required check is skipped. To allow docs-only PRs to skip `e2e`
without stalling merges, `master` requires only **`ci-gate`**. Because `ci-gate` uses
`if: always()`, it reports a definitive pass/fail status on every PR, treating `skipped` on `e2e`
or `commitlint` as valid while still requiring `check` to succeed.

### Fork PR Safety

Pull requests from forks receive a read-only `GITHUB_TOKEN` and no repository secrets.
`coverage-report` gates on `github.event.pull_request.head.repo.full_name == github.repository`,
so fork PRs skip commenting cleanly instead of failing with `403`. Never switch `ci.yml` to
`pull_request_target`; executing untrusted PR dependencies and tests with write permissions creates
remote code execution risk.

---

## 3. Tag-Driven CD Pipeline (`cd.yml`)

`cd.yml` runs on tags matching `v[0-9]+.[0-9]+.[0-9]+` and `v[0-9]+.[0-9]+.[0-9]+-*`, as well as
`workflow_call` and `workflow_dispatch` with a required `tag` input. Concurrency groups on
`cd-${{ inputs.tag || github.ref_name }}` with `cancel-in-progress: false` so active releases are
never aborted mid-publish.

```mermaid
flowchart TD
    Prepare["prepare (validate tag, version, licenses)"] --> Verify["verify (static + unit tests)"]
    Prepare --> BuildX64["build-linux (x64, ubuntu-24.04)"]
    Prepare --> BuildArm64["build-linux (arm64, ubuntu-24.04-arm)"]
    Verify --> Publish["publish-release (finalize, attest, atomic publish)"]
    BuildX64 --> Publish
    BuildArm64 --> Publish
```

### Job Summary

- **`prepare`** (5 min): Validates the tag strictly against
  `^v([0-9]+\.[0-9]+\.[0-9]+)(-(alpha|beta|rc)\.[0-9]+)?$`, checks out the tag, asserts
  `package.json` `version` matches the tag version on stable releases, checks via `gh api`
  (skipped under `act`) that no non-draft release exists for the tag, and runs
  `pnpm run licenses:check`.
- **`verify`** (15 min): Re-runs `shadcn:verify`, `format:check`, `lint`, `typecheck`, and
  `test:run` against the exact tag commit without Electron.
- **`build-linux`** (30 min, `fail-fast: false`): Builds and smoke-tests Linux artifacts on native
  `ubuntu-24.04` (`x64`) and `ubuntu-24.04-arm` (`arm64`) runners. Regenerates
  `THIRD_PARTY_NOTICES.md`, builds with `electron-vite`, packages explicit `electron-builder`
  targets, runs Playwright against `E2E_EXECUTABLE` (`dist/linux-unpacked/developer-toolbox` or
  `dist/linux-arm64-unpacked/developer-toolbox`), and uploads `release-assets-linux-<arch>`
  (1-day retention, `if-no-files-found: error`).
- **`publish-release`** (10 min): Runs only after `prepare`, `verify`, and both `build-linux` jobs
  succeed. Downloads all `release-assets-*` artifacts, runs `scripts/release-finalize.mjs` to check
  completeness, cross-check updater YAML, write `SHA256SUMS.txt`, and generate `release-notes.md`.
  Outside `act`, it attests build provenance and publishes atomically as a draft first, uploading
  all assets with 3x retry/backoff, verifying remote asset count matches local file count, and
  patching `draft: false`.

### Stable Release Playbook

1. Ensure you are on an up-to-date, clean `master` branch:

   ```bash
   git checkout master && git pull --ff-only
   ```

2. Cut the release branch, bump `package.json`, update `CHANGELOG.md` and `THIRD_PARTY_NOTICES.md`,
   and open a PR (pass an explicit version such as `1.0.0` if needed):

   ```bash
   pnpm run release:cut --open-pr
   ```

   Preview the computed version and changelog first with `pnpm run release:cut --dry-run`.

3. Wait for `ci-gate` to pass on the release PR, then merge it using **Rebase & Merge**.

4. Sync `master` locally:

   ```bash
   git checkout master && git pull --ff-only
   ```

5. Create and push the annotated `vX.Y.Z` tag to trigger `cd.yml`:

   ```bash
   pnpm run release:tag --push
   ```

   `release:tag` verifies a clean tree on `master`, checks that `HEAD` matches `origin/master`,
   confirms `v<package.json version>` does not already exist, and pushes the annotated tag.

### Prerelease Playbook

Prerelease tags never modify `package.json`, `CHANGELOG.md`, or `THIRD_PARTY_NOTICES.md` on
`master`. `cd.yml` injects the prerelease version at build time via
`-c.extraMetadata.version=${RELEASE_VERSION}`.

```bash
pnpm run release:tag --prerelease alpha --push
pnpm run release:tag --prerelease beta --push
pnpm run release:tag --prerelease rc --push
```

Add `--dry-run` to preview the computed tag (for example, `v0.2.0-beta.1` incrementing to
`v0.2.0-beta.2` when that tag already exists).

### `0.x` SemVer Bump Table

`scripts/cut-release.mjs` applies pre-1.0 protection while `major === 0`:

| Commit Type / Marker                                        | Current `0.x.y`      | Current `>= 1.x.y`   |
| ----------------------------------------------------------- | -------------------- | -------------------- |
| `BREAKING CHANGE` / `feat!` / `fix!`                        | Minor (`0.(x+1).0`)  | Major (`(m+1).0.0`)  |
| `feat`                                                      | Minor (`0.(x+1).0`)  | Minor (`m.(x+1).0`)  |
| `fix`, `perf`, `revert`                                     | Patch (`0.x.(y+1)`)  | Patch (`m.x.(y+1)`)  |
| `docs`, `style`, `refactor`, `test`, `build`, `ci`, `chore` | No bump              | No bump              |
| Explicit version argument (e.g., `release:cut 1.0.0`)       | Exact target version | Exact target version |

### Linux Artifact Matrix

`electron-builder` names architectures using `builder-util/out/arch.js` conventions, which vary by
package format. `scripts/release-finalize.mjs` requires every file below to exist and be non-empty
before publishing (`snap` is `x64` only). Any generated `*.blockmap` files are also staged and
included in `SHA256SUMS.txt`.

| Platform | Arch    | Format   | Exact Filename                                | Auto-Update |
| -------- | ------- | -------- | --------------------------------------------- | ----------- |
| Linux    | `x64`   | AppImage | `developer-toolbox-<v>-linux-x86_64.AppImage` | Yes         |
| Linux    | `x64`   | deb      | `developer-toolbox-<v>-linux-amd64.deb`       | Yes         |
| Linux    | `x64`   | rpm      | `developer-toolbox-<v>-linux-x86_64.rpm`      | Yes         |
| Linux    | `x64`   | pacman   | `developer-toolbox-<v>-linux-x64.pacman`      | Yes         |
| Linux    | `x64`   | tar.gz   | `developer-toolbox-<v>-linux-x64.tar.gz`      | No          |
| Linux    | `x64`   | snap     | `developer-toolbox-<v>-linux-amd64.snap`      | No          |
| Linux    | `x64`   | metadata | `latest-linux.yml`                            | Metadata    |
| Linux    | `arm64` | AppImage | `developer-toolbox-<v>-linux-arm64.AppImage`  | Yes         |
| Linux    | `arm64` | deb      | `developer-toolbox-<v>-linux-arm64.deb`       | Yes         |
| Linux    | `arm64` | rpm      | `developer-toolbox-<v>-linux-aarch64.rpm`     | Yes         |
| Linux    | `arm64` | pacman   | `developer-toolbox-<v>-linux-aarch64.pacman`  | Yes         |
| Linux    | `arm64` | tar.gz   | `developer-toolbox-<v>-linux-arm64.tar.gz`    | No          |
| Linux    | `arm64` | metadata | `latest-linux-arm64.yml`                      | Metadata    |
| All      | All     | checksum | `SHA256SUMS.txt`                              | No          |
| All      | All     | notices  | `THIRD_PARTY_NOTICES.md`                      | No          |

**Explicit `electron-builder` targets note:** In `electron-builder`'s `targetFactory.js`, passing
`--x64` or `--arm64` can override or miss per-target architecture filters from
`electron-builder.yml` (such as keeping `snap` restricted to `x64`). Therefore `cd.yml` passes an
explicit target list per matrix leg (`AppImage deb rpm pacman tar.gz snap` on `x64`;
`AppImage deb rpm pacman tar.gz` on `arm64`).

### Release Notes Anatomy

`scripts/release-finalize.mjs` generates `release-notes.md` with:

1. **Prerelease alert banner** (prereleases only): warns users about the channel and the
   `electron-updater` promotion behavior.
2. **Grouped changelog sections**: `Breaking Changes`, `Features`, `Bug Fixes`, `Performance`,
   `Reverts`, and `Refactoring` (ignoring `chore(release):` commits), plus a GitHub compare link
   when a previous tag exists.
3. **Downloads table** (omitted in `--notes-only` preview): platform, arch, format, direct release
   asset URL, file size, and auto-update support.
4. **Verification and Quick Install**: links to `SHA256SUMS.txt` and `THIRD_PARTY_NOTICES.md`, plus
   copy-paste `sha256sum`, `gh attestation verify`, AppImage, `.deb`, and `.rpm` commands.

Preview release notes locally before tagging:

```bash
pnpm run release:notes -- --tag v0.2.0
```

### SLSA Provenance Verification

`publish-release` runs `actions/attest-build-provenance` against all installers, archives, and
`SHA256SUMS.txt`. Users verify any downloaded file with GitHub CLI:

```bash
gh attestation verify developer-toolbox-<version>-linux-x86_64.AppImage --owner jatkeshave
sha256sum -c --ignore-missing SHA256SUMS.txt
```

### `electron-updater` Channel Behavior

In `src/main/domains/updater/updater.service.ts`, auto-updates run only on packaged Linux builds
when `process.env['SNAP']` is unset (Snap packages update through the Snap Store):

```ts
autoUpdater.allowPrerelease = app.getVersion().includes('-')
```

- **Stable builds** (`allowPrerelease = false`) receive stable releases only.
- **Prerelease builds** (`allowPrerelease = true`) follow prerelease versions, with an
  `electron-updater` channel quirk: `alpha` and `beta` installs auto-promote to the next stable
  release once available, whereas `rc` installs stay pinned to the `rc` channel.

---

## 4. Security, Permissions, Rulesets, and Supply Chain

### Least-Privilege `permissions:` Matrix

Both workflows set top-level `permissions: {}` (deny-all by default). Only two jobs request write
access; `publish-release` is the only job in the repository that can publish releases or attest
artifacts.

| Workflow | Job               | Permissions                                                 |
| -------- | ----------------- | ----------------------------------------------------------- |
| `ci.yml` | (top-level)       | `{}`                                                        |
| `ci.yml` | `changes`         | `contents: read`                                            |
| `ci.yml` | `check`           | `contents: read`                                            |
| `ci.yml` | `coverage-report` | `contents: read`, `pull-requests: write`                    |
| `ci.yml` | `e2e`             | `contents: read`                                            |
| `ci.yml` | `commitlint`      | `contents: read`                                            |
| `ci.yml` | `ci-gate`         | `{}`                                                        |
| `cd.yml` | (top-level)       | `{}`                                                        |
| `cd.yml` | `prepare`         | `contents: read`                                            |
| `cd.yml` | `verify`          | `contents: read`                                            |
| `cd.yml` | `build-linux`     | `contents: read`                                            |
| `cd.yml` | `publish-release` | `contents: write`, `id-token: write`, `attestations: write` |

Every `actions/checkout` step sets `persist-credentials: false`, and every untrusted value used in
shell commands (tag names, commit SHAs, matrix fields, PR numbers) is passed through `env:` instead
of `${{ ... }}` interpolation inside `run:`.

### Node 24 Action Runtime and SHA Pinning

Every action in `.github/` is pinned to a full 40-character commit SHA targeting a Node 24 runtime
major version (distinct from the application runtime Node `>=26` in `.nvmrc` and `pnpm@12.21.0`):

| Action                            | Version  | Pinned Commit SHA                          |
| --------------------------------- | -------- | ------------------------------------------ |
| `actions/checkout`                | `v7.0.1` | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| `actions/setup-node`              | `v7.2.0` | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` |
| `actions/cache`                   | `v6.1.0` | `55cc8345863c7cc4c66a329aec7e433d2d1c52a9` |
| `actions/upload-artifact`         | `v7.0.2` | `cf430e030ddbb5b0abf93d22962f4752f3646cd9` |
| `actions/download-artifact`       | `v8.0.2` | `9000827ccba6bdab643e8b6fd33ac0654aef8333` |
| `pnpm/action-setup`               | `v6.1.1` | `73e46992e05b19abd31f2f3c20e0e7370d762115` |
| `actions/attest-build-provenance` | `v4.2.2` | `4d101475d8b20a2381f78447822ac1eab6504dd8` |

When updating a pin manually, dereference annotated tags via
`git ls-remote --tags <repo> <tag>^{} <tag>`.

### Mirror Removal (`.npmrc`)

`.npmrc` previously pointed Electron and `electron-builder` downloads at `npmmirror.com`. Removing
those lines (keeping only `shamefully-hoist=true`) eliminates a third-party binary mirror from the
supply chain and improves download reliability on GitHub-hosted runners. `setup-workspace` and
`build-linux` also clear mirror environment variables explicitly.

### Dependabot Policy

`.github/dependabot.yml` runs weekly updates with release cooldowns to reduce exposure to freshly
compromised packages:

- **`npm`**: `cooldown` of `default-days: 5`, `semver-patch-days: 3`, `semver-minor-days: 5`,
  `semver-major-days: 7`, grouped into `electron`, `tanstack`, `react`, `lint`, and `test`.
- **`github-actions`**: `cooldown` of `default-days: 7`, `open-pull-requests-limit: 5`, grouped into
  `actions-official` (`actions/*`) and `actions-third-party` (all other actions).

### Why No `RELEASE_TOKEN` PAT Is Needed

GitHub suppresses cascading workflow runs when a tag is pushed using the default `GITHUB_TOKEN`.
Because maintainers push `v*` tags manually via `pnpm run release:tag --push` (with their own Git
credentials), GitHub triggers `cd.yml` directly without storing any long-lived Personal Access Token
(`RELEASE_TOKEN`) in repository secrets.

### GitHub Ruleset Specifications

Configure these two repository rulesets in GitHub Settings:

| Setting        | `master` Branch Ruleset                      | `v*` Tag Ruleset                         |
| -------------- | -------------------------------------------- | ---------------------------------------- |
| Target         | Default branch (`master`)                    | Tag pattern `v*`                         |
| Enforcement    | Active                                       | Active                                   |
| Bypass actors  | **None** (zero Admin bypass)                 | Repository Admin (creation only)         |
| Changes        | Pull request required                        | Block tag updates (no force-push / move) |
| Merge method   | **Rebase and merge** only                    | —                                        |
| History        | Require linear history                       | Block tag deletion                       |
| Status checks  | Require **`ci-gate`** to pass before merging | —                                        |
| Force-push/Del | Block force-push and branch deletion         | Block update and deletion                |

---

## 5. Local Testing with `act`

`act` validates workflow syntax and runs jobs inside local containers before pushing.

### Container Socket Setup

With **Docker**, ensure the daemon is running. With **rootless Podman**, enable the user socket and
export `DOCKER_HOST`:

```bash
systemctl --user enable --now podman.socket
export DOCKER_HOST="unix://$XDG_RUNTIME_DIR/podman/podman.sock"
```

### `.actrc` and `--trust-project-actrc`

`.actrc` contains only one non-host-resource line:

```text
-P ubuntu-24.04=catthehacker/ubuntu:act-latest
```

`act` restricts host-path flags in project-local `.actrc` files unless `--trust-project-actrc` is
passed. Keep `--artifact-server-path` and `--no-cache-server` on the command line rather than inside
`.actrc`.

### Common Commands

```bash
act --validate
act -l
act pull_request -n --no-cache-server
act -j check --artifact-server-path /tmp/act-artifacts --no-cache-server
act -j commitlint
```

### `!env.ACT` Guards

Steps that require GitHub APIs, OIDC tokens, or host kernel toggles are skipped automatically when
`env.ACT` is set:

- `ci.yml` `coverage-report`: skips PR comment upsert.
- `ci.yml` `e2e` and `cd.yml` `build-linux`: skips
  `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`.
- `cd.yml` `prepare`: skips the remote release-existence `gh api` check.
- `cd.yml` `publish-release`: skips `actions/attest-build-provenance` and atomic release publishing.

---

## 6. Troubleshooting and Failure Recovery

### Tag Build or E2E Failure

Because `publish-release` runs only after `prepare`, `verify`, and both `build-linux` jobs succeed,
a failed build or E2E test leaves **zero partial live release**.

- Fix the defect on a normal PR merged to `master`.
- Cut a new patch or prerelease tag (preferred), or delete the unpublished tag with an Admin bypass
  if strictly necessary, re-tag the fixed commit, and push again.
- To retry a transient runner or upload failure without changing the tag, re-run the failed job or
  trigger `cd.yml` manually via **Actions -> CD -> Run workflow** with the existing `tag` input.

### Stale Draft Release Cleanup

`publish-release` automatically deletes any stale draft release matching `$TAG` before creating a
fresh draft. If you need to inspect or remove drafts manually:

```bash
gh api repos/jatkeshave/developer-toolbox/releases \
  --jq '.[] | select(.draft == true) | {id, tag_name, name}'
gh api -X DELETE repos/jatkeshave/developer-toolbox/releases/<id>
```

### Version Mismatch in `prepare`

For stable tags (`vX.Y.Z`), `prepare` fails if `package.json` `version` does not equal `X.Y.Z`.
Confirm you ran `pnpm run release:cut --open-pr`, merged the PR to `master`, pulled with
`git pull --ff-only`, and only then ran `pnpm run release:tag --push`.

### Ubuntu 24.04 AppArmor User Namespaces

Ubuntu 24.04 restricts unprivileged user namespaces by default, which breaks Electron/Chromium's
sandbox in headless CI. Both `ci.yml` (`e2e`) and `cd.yml` (`build-linux`) run:

```bash
if [ -z "${ACT:-}" ] && [ -f /proc/sys/kernel/apparmor_restrict_unprivileged_userns ]; then
  sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0
fi
```

This toggle applies only to the ephemeral GitHub-hosted runner VM and is skipped inside `act`.

---

## 7. Extending to macOS and Windows

When signing credentials are ready (see [ROADMAP.md](../ROADMAP.md)), extend `cd.yml` in three
steps:

1. **Add platform build jobs:** Add `build-macos` (`dmg`, `zip` for `x64`/`arm64`) and
   `build-windows` (`nsis`, `portable`, `msi`, `zip` for `x64`/`arm64`) using `setup-workspace`
   with `install-electron: 'true'`, `cache-electron-builder: 'true'`, and `strict-cache: 'true'`.
   Stage outputs into `staging/`, upload them as `release-assets-<os>-<arch>`, and add both jobs to
   `publish-release.needs`.
2. **Update the manifest and attestation globs:** Register the new filenames and updater manifests
   (`latest-mac.yml`, `latest.yml`) in `scripts/release-finalize.mjs` and expand
   `actions/attest-build-provenance` `subject-path` in `cd.yml` to cover `.dmg`, `.zip`, `.exe`,
   and `.msi` artifacts.
3. **Configure signing and enable updates:** Store Apple Developer ID and notarization secrets
   (macOS) and Authenticode or Azure Trusted Signing credentials (Windows) in repository or
   environment secrets scoped to the build jobs only, then remove the Linux-only guard in
   `src/main/domains/updater/updater.service.ts`.
