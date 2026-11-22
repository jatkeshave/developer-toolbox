# pnpm Workspace Monorepo & Vite Subpackage Architecture

- **Author:** Keshav Jat
- **Status:** Draft
- **Date:** 2026-11-21

---

## Overview

This design restructures `developer-toolbox` from a single-root Electron application into a `pnpm` workspace monorepo, updating the existing root `pnpm-workspace.yaml`. The desktop application moves into `apps/desktop`, while publishable `@developer-toolbox/*` libraries (`lib-pure`, `lib-node`) and executable CLI tools (`bin`) live under `packages/*`.

Every package under `packages/*` is built with Vite 8 (Rolldown `build.lib`) through a shared dev-only root helper (`scripts/vite-package-config.mjs`, excluded from published tarballs via `"files": ["dist"]`), without adding a separate publishable `@developer-toolbox/vite-config` package. Library packages (`lib-pure`, `lib-node`) emit TypeScript declarations via `tsc -p tsconfig.build.json --emitDeclarationOnly`, while `bin` packages emit an executable ESM CLI (`dist/cli.js`). Libraries are separated by runtime capability into pure (`lib-pure`, no Node built-ins and no DOM APIs) and Node-dependent (`lib-node`) packages so Electron `preload`, `renderer`, `main`, and CLI binaries can share code without leaking incompatible or unavailable runtime dependencies across process boundaries.

## The Problem

`developer-toolbox` currently holds the Electron application, build configuration, tooling, and dependencies at the repository root (`package.json`, `electron.vite.config.ts`, `electron-builder.yml`, `src/`). This layout creates four obstacles as the repository grows to support reusable developer tools and CLI binaries:

1.  **Coupled packaging and dependencies**: Desktop dependencies (`electron`, `react`, `electron-updater`) share the root `package.json` with workspace tooling (`husky`, `eslint`, `prettier`, `vitest`, `commitlint`). `.npmrc` also sets `shamefully-hoist=true`, which exposes root and desktop packages as phantom dependencies to any future subpackage.
2.  **No publishable library or CLI boundary**: Logic built inside `src/` cannot be packaged or published independently as `@developer-toolbox/*` npm libraries or standalone CLI binaries, nor consumed across Electron processes and terminal workflows as separate versioned modules.
3.  **Incompatible runtime mixing across Electron and CLI targets**: Electron `preload` and `renderer` cannot import Node-dependent code, whereas Electron `main` and CLI binaries cannot import DOM APIs (`window`, `document`). Additionally, compiling `preload` as CommonJS is necessary to enable a follow-up switch to `sandbox: true`. Without package-level runtime boundaries enforced across TypeScript, ESLint, and the bundler, accidental imports fail at runtime or break packaging.
4.  **Build-step overhead and configuration drift**: Requiring contributors to manually prebuild internal libraries before typechecking, testing, or running the desktop app slows edits, while duplicating `vite.config.ts`, `package.json`, and `tsconfig.json` boilerplate across subpackages accumulates configuration differences over time.

## Goals

- **Isolate the desktop app from the workspace root**: Move the Electron application (`src/`, `build/`, `resources/`, and desktop configs) into `apps/desktop`, marking `"private": true` on root `package.json` and `apps/desktop/package.json` so `pnpm -r publish` skips both.
- **Eliminate phantom dependencies and centralize shared tooling versions**: Remove `shamefully-hoist=true` from `.npmrc` and manage shared tooling versions (`vite`, `typescript`, `vitest`, `@types/node`) through pnpm `catalog:` in `pnpm-workspace.yaml`, while blocking undeclared root dependency imports in package source builds.
- **Support publishable single-entry `packages/*` without committed stubs**: Start with empty `packages/` and provide `pnpm new:pkg` generating `package.json`, thin declarative `vite.config.ts` wrappers calling `scripts/vite-package-config.mjs`, and TypeScript configs (`tsconfig.json`/`tsconfig.build.json`, plus solution-style configs for `lib-pure`) across `lib-pure`, `lib-node`, and `bin` profiles.
- **Produce ESM-only package artifacts and executable CLIs**: Emit ESM-only single-entry library bundles paired with `.d.ts` declarations and `.d.ts.map` maps with inline sources (`lib-*`) and executable ESM CLI binaries (`bin`), linked internally via `"workspace:^"` and stripped of development export conditions on publish.
- **Enforce `pure` vs. `node` runtime boundaries automatically**: Tag each subpackage with `"developerToolbox": { "runtime": "pure" | "node" }`, enforcing Node-free and DOM-free isolation on the `src/` directory of `lib-pure` packages and process-isolated globals and imports across `main`, `preload`, and `renderer`.
- **Preserve Electron `preload` CJS bundling and workspace-symlink-free packaging**: Emit `apps/desktop/out/preload/index.js` as bundled CJS (`externalizeDeps: false`) while placing bundled `@developer-toolbox/*` libraries in the `"devDependencies"` field of `apps/desktop/package.json` so `electron-builder` avoids symlinked workspace entries inside `app.asar`.
- **Enable direct source resolution during dev, typecheck, and test**: Configure `"@developer-toolbox/source"` across workspace TypeScript configs, Vitest SSR resolution, and `apps/desktop/electron.vite.config.ts` (`serve` mode), while desktop packaging builds verify compiled `packages/*/dist/*.d.ts` via `typecheck:dist`.
- **Prevent template drift and validate publishable tarballs**: Centralize package Vite configuration and guards in `scripts/vite-package-config.mjs`, run pre-build conformance checks (`pnpm check:workspace`, composed inside `pnpm check`), run post-build tarball checks (`pnpm verify:packages`), and run isolated temporary-directory fixture tests (`pnpm test:e2e`) validating `vite build`, `tsc --emitDeclarationOnly`, `publint`, `@arethetypeswrong/cli`, and `pnpm pack`.
- **Migrate existing root quality gates**: Update root `tsconfig.json`, `eslint.config.mjs` (`--max-warnings=0`, scoping React rules to renderer), `vitest.config.ts` (Vitest v5 `projects`), git hooks, `postinstall`, and OS packaging scripts (`build:mac`, `build:linux`, `build:win`, `build:unpack`).

## Non-Goals

- **Committed stub packages under `packages/*`**: No dummy or speculative library or CLI packages will be committed before domain tools exist.
- **Release automation setup (`@changesets/cli`)**: Installing and configuring Changesets is deferred until the first `@developer-toolbox/*` package is ready for npm release.
- **Dual ESM and CJS npm publishing for `packages/*`**: Packages emit ESM-only outputs; Node 22.12.0+ (matching Node 20.19+ and 22.12.0+ upstream support for `require(esm)`) loads ESM natively from CJS, and `apps/desktop` compiles its own CJS preload bundle.
- **Published Vite config wrapper package under `packages/*`**: No publishable `@developer-toolbox/vite-config` package is added; shared Vite build logic stays dev-only at the workspace root (`scripts/vite-package-config.mjs`) and is omitted from npm tarballs.
- **Multi-subpath `"exports"` and hybrid `"exports"` + `"bin"` packages in v1**: Packages initially expose either single-entry `"exports"` (`"."` only for `lib-*`) or single-entry `"bin"` (`bin`). Multi-subpath exports and combined `"exports"` + `"bin"` manifests are deferred until needed (a CLI sharing library logic consumes a sibling `lib-*` package via `"workspace:^"`).
- **Private (`"private": true`) packages under `packages/*`**: Every package under `packages/*` is publishable; private subpackages inside `packages/*` are out of scope.
- **Node APIs in `lib-pure`, `preload`, or `renderer`, and DOM APIs in `lib-pure`**: Sharing cross-boundary code relies on `lib-pure`; mixing Node APIs into browser/preload contexts or DOM APIs into `lib-pure`/Node targets is out of scope.

## Open Questions

- **Targeted hoist patterns for Electron tooling**: Does `electron-builder` or `install-electron` (the Electron binary downloader invoked by `postinstall`) require any `public-hoist-pattern[]=<pkg>` entry across macOS, Windows, or Linux once `shamefully-hoist=true` is removed from `.npmrc`? `node-linker=hoisted` and wildcard `public-hoist-pattern[]` rules remain disallowed. Initial desktop-isolation verification tests `pnpm install` (running `postinstall` inside `apps/desktop`: `install-electron && electron-builder install-app-deps`) and `pnpm --filter @developer-toolbox/desktop run build:unpack` with zero `public-hoist-pattern[]` entries first; cross-OS CI verification on macOS and Windows is needed to confirm `electron-winstaller` and native packagers, adding only failing package-name patterns if required.

## Critical User Journeys (CUJs)

### CUJ 1: Scaffold and Validate a New Subpackage

- **Given**: A clean monorepo checkout with `apps/desktop` and an empty `packages/` directory.
- **When**: A developer runs `pnpm new:pkg` selecting a profile (`lib-pure`, `lib-node`, or `bin`) and package name, then runs `pnpm check`, `pnpm -r build`, and `pnpm verify:packages`.
- **Then**:
  - A publishable package directory is created under `packages/<name>` with matching `package.json`, minimal `vite.config.ts` calling `scripts/vite-package-config.mjs`, TypeScript configurations (`lib-*` and solution-style `lib-pure`), and starter `src/` and test files.
  - `pnpm check` passes formatting (`format:check`), linting (`lint`), typechecking (`typecheck`), workspace conformance and dependency-graph checks (`check:workspace`), and Vitest suites (`test:run`).
  - `pnpm -r build` produces ESM bundles and declarations (for `lib-*`) or `0o755` executable `dist/cli.js` binaries with shebangs (for `bin`).
  - `pnpm verify:packages` passes `publint` and `pnpm pack` validation across all profiles plus `attw <tarball> --profile esm-only` on `lib-*`.

### CUJ 2: Edit a Workspace Library with Direct Source Resolution (Without Prebuilding `dist/`)

- **Given**: `apps/desktop` imports a `@developer-toolbox/*` library declared in the `"devDependencies"` field of `apps/desktop/package.json` via `"workspace:^"`.
- **When**: A developer edits TypeScript source in `packages/<pkg>/src/` without running `pnpm -r build`, and runs `pnpm dev`, `pnpm typecheck`, or `pnpm test`.
- **Then**: TypeScript (`customConditions`), `electron-vite` (`serve` mode `resolve.conditions` and `ssr.resolve.conditions`), and Vitest (`ssr.resolve.conditions`) resolve `"@developer-toolbox/source"` directly to `./src/index.ts`, reflecting type and runtime edits without rebuilding `dist/`.

### CUJ 3: Catch Runtime Boundary Violations Before Merge

- **Given**: A `lib-pure` package or an `apps/desktop` `preload` or `renderer` file exists in the workspace.
- **When**: A developer imports a Node built-in (`fs`, `node:path`), accesses a disallowed global (`window`, `process`, `Buffer`), imports `'electron'` or `'electron/*'` inside `renderer`, or imports a `runtime: "node"` package from `lib-pure`, `preload`, or `renderer`.
- **Then**: Automated static checks reject each violation before packaging or merge:
  - Node built-ins and `runtime: "node"` imports in `lib-pure` are rejected by TypeScript (`src/`), ESLint (`no-restricted-imports`), and Vite (`resolveId`); in `preload` and `renderer`, they are rejected by ESLint (`no-restricted-imports`) and Vite (`resolveId`).
  - `'electron'` and `'electron/*'` imports in `renderer` (and cross-process `renderer`/`preload`/`main` relative or path-alias imports) are rejected by ESLint (`no-restricted-imports`), Vite (`resolveId`), and isolated desktop `tsconfig` boundaries.
  - `window`, `process`, or `Buffer` globals in `lib-pure` are rejected by TypeScript (`"types": []`, `"lib": ["ES2023"]`) and ESLint (`no-undef`). Disallowed Node globals in `renderer` are rejected by ESLint (`no-restricted-globals`) and `tsconfig.web.json` (`"types": ["react", "react-dom"]`, excluding `@types/node`). Unsafely accessing Node APIs via `process` in `preload` is rejected by `tsconfig.preload.json` (`"types": []`, omitting `@types/node`) and ESLint (`no-restricted-globals` and `no-restricted-properties`).

### CUJ 4: Build Desktop App and Guard Against Accidental Workspace Publishing

- **Given**: The Electron app resides in `apps/desktop` and zero or more publishable packages reside in `packages/*`.
- **When**:
  1.  A maintainer runs `pnpm build:unpack` from root (or OS-specific `build:win`, `build:mac`, `build:linux`).
  2.  A maintainer invokes `pnpm -r publish` (or `--dry-run`).
- **Then**:
  1.  `pnpm build:unpack` compiles upstream `packages/*` (`dist/`) first, runs `typecheck:dist` and `electron-vite build` in `apps/desktop` (`main`, bundled CJS `out/preload/index.js`, and `renderer`) with `@developer-toolbox/*` libraries bundled in, and `electron-builder` packages `apps/desktop` without traversing workspace symlinks.
  2.  `pnpm -r publish` skips both the root package and `apps/desktop` because both carry `"private": true`, publishing only `packages/*`.

## Technical Plan (Architecture)

### 1. Workspace Layout and Dependency Topology

The repository is split into a private workspace root, a private Electron desktop app in `apps/desktop`, and publishable `@developer-toolbox/*` subpackages in `packages/*` (starting with zero committed stub packages). Shared workspace tooling and validation scripts live in `scripts/`, and automated conformance and fixture integration tests live in `tests/`.

```text
developer-toolbox/                    ("private": true — workspace orchestrator)
├── pnpm-workspace.yaml               (existing; adds packages: ['apps/*', 'packages/*'], catalog:)
├── .npmrc                            (mirrors only; shamefully-hoist removed)
├── package.json                      (root scripts, engines, packageManager, husky, lint-staged, devDeps)
├── tsconfig.base.json                (strict ES2023 + NodeNext base for packages/*)
├── tsconfig.json                     (root tooling and tests config)
├── eslint.config.mjs                 (runtime-segmented ESLint boundaries + renderer-scoped React)
├── vitest.config.ts                  (Vitest v5 projects: desktop, workspace, packages)
├── vitest.e2e.config.ts              (isolated Vitest v5 config for pnpm test:e2e)
├── scripts/
│   ├── workspace-packages.mjs        (packages/*/package.json discovery helper; strict/lenient modes)
│   ├── workspace-packages.d.mts      (TypeScript declarations for workspace-packages.mjs)
│   ├── vite-package-config.mjs       (shared dev-only Vite 8 config & resolveId guard factory)
│   ├── vite-package-config.d.mts     (TypeScript declarations for vite-package-config.mjs)
│   ├── new-pkg.mjs                   (pnpm new:pkg scaffolder: lib-pure | lib-node | bin)
│   ├── check-workspace.mjs           (pre-build conformance + dependency-graph validator)
│   └── verify-packages.mjs           (post-build publint + attw + pnpm pack runner)
├── tests/
│   ├── workspace-conformance.test.ts (runs check-workspace rules + negative graph cases)
│   └── scaffold-e2e.test.ts          (temporary-directory fixture run via pnpm test:e2e)
├── apps/
│   └── desktop/                      ("private": true — excluded from pnpm -r publish)
│       ├── package.json              (CJS default; @developer-toolbox/* in devDependencies)
│       ├── electron.vite.config.ts   (CJS preload, serve-mode source condition, runtime guards)
│       ├── electron-builder.yml
│       ├── dev-app-update.yml
│       ├── tsconfig.json / tsconfig.node.json / tsconfig.preload.json / tsconfig.web.json
│       ├── tsconfig.node.build.json / tsconfig.preload.build.json / tsconfig.web.build.json
│       ├── build/ & resources/
│       └── src/{main,preload,renderer}/
└── packages/                         (empty initially; all subpackages publishable)
    └── <pkg>/                        (NO "private": true; sibling links via "workspace:^")
```

**Dependency & Publishability Rules**

- `"private": true` appears only on the root `package.json` and `apps/desktop/package.json`. `pnpm -r publish` skips both and targets only `packages/*`.
- Root `package.json` and all `packages/*/package.json` manifests declare Node 22.12.0+ engines (matching `electron`'s minimum engine requirement and `require(esm)` support) alongside root `"packageManager": "pnpm@12.21.0"`.
- Every package under `packages/*` declares ESM module formatting (`"type": "module"`), `"files": ["dist"]`, public `"publishConfig"`, `"prepublishOnly"` build safety, and either single-entry `"exports"` (`"."` only, for `lib-pure` and `lib-node`) or single-entry `"bin"` (`{ "<name>": "./dist/cli.js" }`, for `bin`). Sibling `@developer-toolbox/*` dependencies link via `"workspace:^"` in `"dependencies"` (rewritten by `pnpm publish` to a caret semver range rather than a fixed pin).
- `apps/desktop/package.json` places bundled `@developer-toolbox/*` workspace packages in `"devDependencies"` (`"workspace:^"`) and receives desktop third-party runtime dependencies (`electron-updater`, `@electron-toolkit/preload`, `@electron-toolkit/utils`) moved from root `"dependencies"`.
- In `.npmrc`, `shamefully-hoist=true` is removed while Electron mirror URLs remain. The existing `pnpm-workspace.yaml` adds workspace globs (`apps/*`, `packages/*`), keeps `electron-winstaller` build approval, and centralizes shared toolchain packages (`vite`, `typescript`, `vitest`, `@types/node`) under `catalog:`.

### 2. Shared Root Vite Helper & Single-Entry Subpackage Build (`packages/*`)

Each package under `packages/*` delegates its Vite 8 build configuration and boundary plugin to a shared dev-only root helper (`scripts/vite-package-config.mjs`), keeping generated subpackages declarative and keeping npm tarballs free of build helper code via `"files": ["dist"]`. `pnpm new:pkg` generates one of three single-entry profiles:

| Profile    | `developerToolbox.runtime` | Allowed Imports                                                      | Build Output                                                    | Declarations                    |
| :--------- | :------------------------- | :------------------------------------------------------------------- | :-------------------------------------------------------------- | :------------------------------ |
| `lib-pure` | `"pure"`                   | Node-free, DOM-free npm dependencies + `lib-pure` workspace packages | `dist/index.js` (ESM) + `.js.map`                               | `dist/index.d.ts` + `.d.ts.map` |
| `lib-node` | `"node"`                   | Node built-ins + npm dependencies + `lib-pure`/`lib-node`            | `dist/index.js` (ESM) + `.js.map`                               | `dist/index.d.ts` + `.d.ts.map` |
| `bin`      | `"node"`                   | Node built-ins + npm dependencies + `lib-pure`/`lib-node`            | `dist/cli.js` (ESM, `#!/usr/bin/env node`, `0o755`) + `.js.map` | None                            |

**Build Mechanics on Vite 8**

- **Bundling & Subpath Externalization**: `createPackageViteConfig(pkgDir)` reads the subpackage manifest and builds single-entry ESM output via Vite 8 `build.lib` (`dist/index.js` for `lib-*`; `dist/cli.js` for `bin`), clears stale `dist/` output on rebuild, and externalizes declared `dependencies`, `peerDependencies` (including dependency subpath imports), and Node built-in modules for `lib-node` and `bin`.
- **`NodeNext` Modules & Desktop CJS Constraints**: Under `NodeNext` TypeScript resolution, relative imports inside `packages/*` source and test files use explicit `.js` specifiers. Workspace libraries consumed by desktop `main` or `preload` omit top-level `await` and unguarded `import.meta.*` references so `apps/desktop` can bundle them into CommonJS outputs.
- **Declarations & CLI Binaries**: Library profiles (`lib-pure` and `lib-node`) run `tsc --emitDeclarationOnly` after `vite build` against built sibling `dist/` declarations, producing `.d.ts` files paired with `.d.ts.map` source maps carrying inlined TypeScript sources. Executable `bin` outputs receive Node shebang headers and POSIX executable permissions.

### 3. Direct Source Resolution vs. Build/Publish Resolution

Each `lib-*` package lists `"@developer-toolbox/source"` first (before `"types"` and `"default"`) in `"exports"`, while `publishConfig.exports` omits `"@developer-toolbox/source"` before packing or publishing:

```text
  Dev / Typecheck / Vitest                   pnpm -r build / pnpm pack / npm publish
  ────────────────────────                   ───────────────────────────────────────
  tsconfig customConditions                  *.build.json tsconfigs (customConditions: [])
  vitest ssr.resolve.conditions              publishConfig.exports (omits dev condition)
  electron-vite serve conditions             electron-vite build (resolves dist/)
              │                                                │
              ▼                                                ▼
  "@developer-toolbox/source"                       "types" + "default"
        ./src/index.ts                            ./dist/index.d.ts + ./dist/index.js
```

**Wiring Points**

- **TypeScript**: Workspace TypeScript configs (`tsconfig.base.json` with `NodeNext`, root `tsconfig.json`, and `apps/desktop`'s `node`/`preload`/`web` configs inheriting `bundler` module resolution) enable `"@developer-toolbox/source"` so dev typechecking reads `./src/*.ts` directly without prebuilding `dist/`. Build-check configs (`tsconfig.build.json` in `lib-*` and build overrides in `apps/desktop`) reset `customConditions` to empty so desktop builds validate compiled `packages/*/dist/*.d.ts` files matching the bundled `dist/*.js` code.
- **Vitest**: Root `vitest.config.ts` and `vitest.e2e.config.ts` configure server SSR resolution conditions (`ssr.resolve.conditions`) with `'@developer-toolbox/source'` because Vitest v5 `node`-environment projects resolve imports through Vite's SSR environment rather than top-level client `resolve.conditions`.
- **Electron-Vite (`electron-vite@6.0.0`)**: In `apps/desktop/electron.vite.config.ts`, `'@developer-toolbox/source'` is enabled only during `serve` (`electron-vite dev`) across `main`, `preload`, and `renderer`. During `electron-vite build`, desktop builds consume compiled `packages/*/dist/` outputs built beforehand by upstream `pnpm --filter @developer-toolbox/desktop^... run build`.

### 4. Three-Layer Runtime Boundary Enforcement

Package boundaries are defined by `"developerToolbox": { "runtime": "pure" | "node" }` (orthogonal to `"exports"` and `"bin"`) and enforced across TypeScript, ESLint, and Vite bundler resolution:

```text
  apps/desktop/src/renderer ──┐
  apps/desktop/src/preload  ──┼──▶ packages/* (lib-pure)   [ES2023 only: NO Node, NO DOM]
  apps/desktop/src/main     ──┤
  packages/* (bin/lib-node) ──┘

  apps/desktop/src/main     ──┐
  packages/* (bin/lib-node) ──┴──▶ packages/* (lib-node)   [Node built-ins + lib-pure]
```

Shared `scripts/workspace-packages.mjs` discovers `packages/*/package.json` manifests (with `{ strict: true }` fail-closed mode for desktop Vite builds and `{ strict: false }` error-collecting mode for ESLint and conformance validation) and drives three static/build enforcement layers:

1.  **TypeScript Config Isolation (`lib-pure` & `apps/desktop` targets)**:
    - `packages/<pure>` separates source purity (`tsconfig.src.json`: ES2023-only `"lib"` and `"types": []`, excluding `console`, `URL`, `TextEncoder`, `crypto`, DOM, and `@types/node`) from tooling/test typing (`tsconfig.tooling.json` with Node types) under a solution-style `tsconfig.json` so both IDE editors and CLI `typecheck` apply strict boundaries without leaving test files or `vite.config.ts` unconfigured.
    - `apps/desktop` isolates `tsconfig.node.json` (`main` + Vite config, ES2023 without DOM globals), `tsconfig.preload.json` (`preload`, DOM globals without `@types/node` or `@main/*`), and `tsconfig.web.json` (`renderer`, explicit browser/React types without `@types/node` or cross-process `@main/*`/`@preload/*` aliases). Shared runtime helpers live in `lib-pure` workspace packages rather than shared directories outside package boundary checks.
2.  **Segmented ESLint Rules (`eslint.config.mjs`)**:
    - Reads `pure` and `node` package lists via `readWorkspacePackages` (`{ strict: false }` so incomplete subpackage edits do not crash unrelated desktop linting, while `pnpm check:workspace` reports invalid manifests).
    - Scopes React plugins exclusively to renderer files and turns off return-type warnings on workspace `.js`/`.mjs`/`.cjs` files so `scripts/*.mjs` pass `--max-warnings=0`.
    - Enforces ESLint `'no-undef': 'error'` alongside `globals.es2023` on `lib-pure` `src/` (plus `.js`/`.mjs`/`.cjs`), while using `no-restricted-globals` (and `no-restricted-properties` for `process.getBuiltinModule`/process control in `preload`) on TypeScript targets (`renderer`, `preload`, `main`, `lib-node`) so Node/DOM globals are blocked without triggering false `no-undef` errors on TypeScript namespace references (`React.JSX.Element`, `Electron.*`).
    - Applies `no-restricted-imports` with depth-agnostic regex restrictions blocking bare/`node:` built-ins, discovered `runtime: "node"` packages, `'electron'`/`'electron/*'` in `renderer`, and cross-boundary relative or path-alias imports across `main`, `preload`, `renderer`, and `packages/*`.
3.  **Vite Bundler `resolveId` Guards**:
    - `apps/desktop/electron.vite.config.ts` (`preload` and `renderer`) checks imports from `src/` and bundled third-party `node_modules` dependencies, blocking Node built-ins, `runtime: "node"` workspace packages, `'electron'`/`'electron/*'` in `renderer`, and cross-process imports across `main`/`preload`/`renderer` (note that under `serve`, Vite dependency pre-bundling via `optimizeDeps` runs separately from server `resolveId`).
    - `scripts/vite-package-config.mjs` attaches a shared `resolveId` guard across all package builds rejecting undeclared bare imports in `src/` (stopping accidental `devDependencies` or root phantom dependency bundling), and adds strict `lib-pure` purity rules rejecting Node built-ins, relative escapes outside `src/`, and `@developer-toolbox/*` siblings whose ancestor `node_modules` manifest declares `runtime === "node"` or lacks `"exports"` (propagating security updates across packages in `O(1)`). Because package `vite build` externalizes declared `dependencies`, Vitest runs test code directly on `node`, while ESLint and TypeScript check source purity in separate lint and typecheck stages (`pnpm check`).

### 5. Electron Desktop Packaging and CJS Preload (`apps/desktop`)

Isolating `apps/desktop` preserves existing CommonJS preload compilation and `electron-builder` packaging semantics while separating desktop tooling from the workspace root:

- `apps/desktop/package.json` omits `"type": "module"` so `electron-vite@6` targets CommonJS for both `main` and `preload`. `preload` disables externalization and emits bundled CJS `out/preload/index.js`, preserving existing `main/index.ts` preload resolution, bundling ESM `lib-pure` packages into CJS preload, avoiding `esmShimPlugin` (`electron-vite`'s ESM `require`/`__dirname` shim that injects `node:module`), and keeping a follow-up switch to `sandbox: true` feasible.
- `main` keeps `externalizeDeps` enabled for third-party `dependencies` (such as `electron-updater`) while bundling `@developer-toolbox/*` packages declared in `devDependencies`.
- All desktop dev, build, and packaging scripts execute with `cwd = apps/desktop` (via `pnpm --filter @developer-toolbox/desktop`), with `postinstall` moving to `apps/desktop/package.json` and `build:mac`/`build:linux` updated to run `typecheck:dist` + `build` before packaging (matching `build:win` and `build:unpack`).

### 6. Scaffolding, Conformance Checks, and Root Tooling Migration

Root scripts, hooks, and IDE configurations migrate to coordinate the workspace root, `apps/desktop`, and `packages/*`:

- **Shared Build Helper (`scripts/vite-package-config.mjs`)**: Centralizes `build.lib`, dependency subpath externalization, `bin` shebang/`chmod`, and `resolveId` boundary guards at the workspace root so subpackage `vite.config.ts` files stay thin two-line wrappers without adding a publishable package.
- **Scaffolder (`scripts/new-pkg.mjs`, exposed as `pnpm new:pkg`)**: Accepts `--name` and `--profile` (or interactive prompts), validates kebab-case package naming and directory availability, generates `package.json`, delegating `vite.config.ts`, profile TypeScript configs, and starter `src/` and `tests/` files, and prints next steps.
- **Pre-Build Workspace Conformance & Graph Check (`scripts/check-workspace.mjs`, exposed as `pnpm check:workspace` and run inside `pnpm check`)**: Exports `validateWorkspace(rootDir)`, inspects root `package.json`, `apps/desktop/package.json`, and every directory under `packages/` (detecting directories missing `package.json`, `@developer-toolbox/<dirName>` naming mismatches, invalid JSONC comments, single-entry `"exports"` vs `"bin"` rules, `"@developer-toolbox/source"` condition ordering, `"catalog:"` tool ranges, `"prepublishOnly"`, `createPackageViteConfig` delegation in `vite.config.ts`, non-`"workspace:^"` internal links, and forbidden dependency edges/cycles).
- **Post-Build & Fixture Validation (`scripts/verify-packages.mjs` via `pnpm verify:packages`, plus `tests/scaffold-e2e.test.ts` via `pnpm test:e2e`)**: `verifyBuiltPackages(rootDir)` validates built packages under `packages/*` (exiting 0 if empty or missing) with `publint --pack pnpm`, `attw <tarball> --profile esm-only` (`lib-*`), cross-platform `tar -tzf` archive verification (plus POSIX `tar -tvzf`/`fs.statSync` `0o755` checks and shebang verification), and isolated per-package dependency staging for root ESM `import('@developer-toolbox/<name>')` smoke tests. Separately, `tests/scaffold-e2e.test.ts` scaffolds all three profiles in an isolated temporary directory under `pnpm test:e2e` (outside `.husky/pre-push`) and tests conformance, topological builds, `verifyBuiltPackages`, CLI execution, and runtime-boundary rejections.
- **Root Tooling & Hooks**: Root `vitest.config.ts` configures `desktop`, `workspace` (excluding `tests/*-e2e.test.ts`), and `packages` projects on `environment: 'node'` with `vitest.e2e.config.ts` isolated for `pnpm test:e2e`; `.husky/pre-commit` remains unchanged while `.husky/pre-push` runs `pnpm run check` (with `pnpm test:e2e` executed on demand and in CI); and `commitlint.config.mjs` and `.vscode/launch.json` update scopes and `apps/desktop` paths.

## Alternatives Considered

### Alternative A: Keep the Electron App at the Repository Root Alongside `packages/*`

- **Pros**: Avoids moving `src/`, `build/`, `resources/`, and desktop config files into `apps/desktop`; keeps existing root paths unchanged.
- **Cons**: Mixes Electron application dependencies (`electron`, `react`, `electron-updater`) with workspace orchestrator tooling (`husky`, `eslint`, `vitest`, `commitlint`) in the root `package.json` and complicates `electron-builder` file-inclusion rules and `node_modules` isolation.
- **Reason for Rejection**: Separating the desktop app into `apps/desktop` isolates desktop packaging, dependencies, and build working directories from the workspace root.

### Alternative B: Use `tsup` or `unbuild` Instead of Vite for `lib` and `bin` Subpackages

- **Pros**: Built-in CLI and library presets, including integrated `.d.ts` bundling.
- **Cons**: Introduces a second bundler stack (esbuild/Rollup) alongside `electron-vite` and Vite 8 (Rolldown), increasing the number of build tools and config divergence.
- **Reason for Rejection**: Using Vite 8 (`build.lib` on Rolldown) keeps one bundler across `apps/desktop` and `packages/*`.

### Alternative C: Use `vite-plugin-dts` for TypeScript Declaration Generation

- **Pros**: Generates `.d.ts` files inside the `vite build` step without a separate `tsc` command.
- **Cons**: The repository uses Vite 8 (Rolldown); `vite-plugin-dts` introduces third-party Rollup-era plugin coupling and Rolldown compatibility risk.
- **Reason for Rejection**: Invoking `tsc -p tsconfig.build.json --emitDeclarationOnly` directly uses the installed TypeScript compiler (`TypeScript 5.9`) with zero third-party bundler-plugin coupling.

### Alternative D: Emit ESM Preload (`out/preload/index.mjs`) or Split ESM `main` + CJS `preload` in `apps/desktop`

- **Pros**: Matches the ESM format used by `packages/*` for either `preload` or `main`.
- **Cons**: Emitting ESM preload breaks `apps/desktop/src/main/index.ts`'s `../preload/index.js` entry path, causes `electron-vite`'s `esmShimPlugin` to inject `node:module`, and forces `sandbox: false` in Electron `BrowserWindow`. Splitting ESM `main` while keeping `apps/desktop/package.json` without `"type": "module"` forces `.mjs` extensions on `main` (changing `__dirname` usage and breaking `out/main/index.js` entrypoint conventions).
- **Reason for Rejection**: Keeping `apps/desktop/package.json` as CommonJS with bundled CJS `out/preload/index.js` (`externalizeDeps: false`) via `electron-vite@6` preserves existing entry paths, keeps a follow-up switch to `sandbox: true` viable, and bundles ESM `lib-pure` `@developer-toolbox/*` packages via Rolldown.

### Alternative E: Publish Dual ESM and CJS Outputs for `packages/*`

- **Pros**: Supports older CJS-only Node runtimes prior to `require(esm)`.
- **Cons**: Introduces dual-package state hazards, doubles build outputs, and adds separate `.d.cts` declaration emission complexity.
- **Reason for Rejection**: ESM-only output (`"type": "module"`) avoids dual-package hazards, Node 22.12.0+ (matching Node 20.19+ and 22.12.0+ upstream support for `require(esm)`) loads ESM natively, and `apps/desktop` compiles its own CJS preload bundle.

### Alternative F: Name the Shared Node-Free Profile `lib-web`

- **Pros**: Familiar naming for browser-compatible packages.
- **Cons**: Implies DOM globals (`window`, `document`), which crash Electron `main` and `bin` CLI packages if imported there.
- **Reason for Rejection**: `lib-pure` enforces both Node-free and DOM-free ES2023 portability so all four targets (`main`, `preload`, `renderer`, and `bin`) can import it.

### Alternative G: Duplicate Full `vite.config.ts` Boilerplate Per Package or Publish `@developer-toolbox/vite-config` Under `packages/*`

- **Pros**: Copying full config removes root Vite script imports; publishing `@developer-toolbox/vite-config` packages build logic on npm.
- **Cons**: Duplicating build plugins across `vite.config.ts` creates linear drift across every package and forces fragile raw-source scraping in `check-workspace.mjs`, while publishing an internal config wrapper under `packages/*` adds unnecessary release churn even though `packages/*/tsconfig.json` already extends `../../tsconfig.base.json`.
- **Reason for Rejection**: Keeping shared Vite build logic and `resolveId` guards in a dev-only workspace-root helper (`scripts/vite-package-config.mjs`, excluded from npm tarballs by `"files": ["dist"]`) gives `O(1)` updates across subpackages without publishing an internal wrapper package.

### Alternative H: Allow Publishable Packages to Inline Private Workspace Libraries via `devDependencies` + `rollupTypes`

- **Pros**: Lets internal helper packages stay `"private": true` while bundling their code and rolled-up `.d.ts` declarations (`rollupTypes` in `vite-plugin-dts` or `tsup`) into publishing consumers.
- **Cons**: Inlines duplicated runtime code and types into every published consumer and breaks shared dependency deduplication and versioning across workspace packages.
- **Reason for Rejection**: Every package under `packages/*` is publishable and links sibling `@developer-toolbox/*` packages through `"workspace:^"` in `"dependencies"`.

### Alternative I: Restrict Electron `preload` Strictly to `import type` from Workspace Libraries

- **Pros**: Eliminates any runtime bundling of workspace packages into `preload`.
- **Cons**: Prevents `preload` from reusing pure validation or IPC payload helper logic shared with `main` and `renderer`.
- **Reason for Rejection**: Separating packages into `lib-pure` and `lib-node` allows `preload` to import `lib-pure` runtime code while blocking Node-dependent imports across ESLint and Vite (with `lib-pure` itself checked by TypeScript, ESLint, and Vite).

### Alternative J: Commit Stub Subpackages and Configure `@changesets/cli` Upfront

- **Pros**: Demonstrates committed `packages/*` directories and release tooling from the start.
- **Cons**: Adds speculative stub packages to maintain and configures release automation before any package is ready for npm publication.
- **Reason for Rejection**: Automated temporary-directory fixture tests verify all three `pnpm new:pkg` profiles end-to-end (`vite build`, `tsc` on `lib-*`, `publint`, `attw <tarball> --profile esm-only` on `lib-*`, `pnpm pack`) without committing permanent stub packages, and `@changesets/cli` is deferred until the first package release.

### Alternative K: Use Rolldown-Native `.d.ts` Bundling (`tsdown` or `rolldown-plugin-dts`) for `packages/*`

- **Pros**: Like Alternative B, bundles `.d.ts` files alongside `.js` output in one build step without `NodeNext` relative `.js` import extensions or separate `tsconfig.build.json` files.
- **Cons**: Adds an extra build tool (`tsdown`) or experimental plugin wrapper on top of Vite 8 and diverges from `electron-vite`'s Vite-based stack.
- **Reason for Rejection**: Standard Vite 8 `build.lib` paired with `tsc -p tsconfig.build.json --emitDeclarationOnly` under `NodeNext` avoids additional bundler tools while targeting `attw <tarball> --profile esm-only` validation in `pnpm verify:packages`.

### Alternative L: Use TypeScript Project References (`composite: true` + `tsc -b`) Instead of `"@developer-toolbox/source"` `customConditions`

- **Pros**: Standard TypeScript incremental build graph across packages without custom export conditions.
- **Cons**: Requires building upstream `dist/*.d.ts` and `.tsbuildinfo` files before downstream typechecks, reintroducing prebuild overhead during `pnpm dev` and `pnpm typecheck`, and requires synchronizing root `references` on every `pnpm new:pkg`.
- **Reason for Rejection**: `"@developer-toolbox/source"` `customConditions` (stripped via `publishConfig.exports` on publish) lets TypeScript, Vitest, and `electron-vite dev` resolve directly to `./src/index.ts` without prebuilding `dist/`.

### Alternative M: Use External Task Orchestration (`Turborepo` or `Nx`) Instead of `pnpm -r`

- **Pros**: Provides remote/local build caching and custom task pipelines when a workspace grows past ~10 packages.
- **Cons**: Adds external orchestrator configuration and dependency overhead when the repository contains only `apps/desktop` and zero `packages/*` initially.
- **Reason for Rejection**: Built-in pnpm topological execution (`pnpm -r build`) is sufficient without extra orchestration tooling.

---

## Risks & Mitigations

- **`electron-builder` packaging under pnpm isolation**: Removing `shamefully-hoist=true` can cause `electron-builder` or `install-electron` to miss transitive dependencies inside `.pnpm`. _Mitigation_: Initial desktop-isolation verification gates on `pnpm install` and `pnpm --filter @developer-toolbox/desktop run build:unpack` with zero `public-hoist-pattern[]` entries, falling back only to failing package-name patterns (never `node-linker=hoisted` or `*`). Cross-OS CI validation on macOS and Windows is required to confirm `electron-winstaller` and native packagers.
- **Residual `sandbox: false` exposure**: `src/main/index.ts` (moved to `apps/desktop/src/main/index.ts`) currently sets `sandbox: false`, leaving Chromium renderer sandbox isolation disabled until `preload` is audited (`apps/desktop/src/preload/index.ts` `process.contextIsolated`/fallback branches and `@electron-toolkit/preload` runtime behavior under sandboxed Electron). _Mitigation_: Keep `out/preload/index.js` compiled as bundled CJS without `node:module` shims so a follow-up switch to `sandbox: true` requires no build-format rework.
- **Node `>=22.12.0` / ESM-only consumer constraint**: Publishing ESM-only `packages/*` via `"type": "module"` assumes Node 22.12.0+ (matching Node 20.19+ and 22.12.0+ upstream `require(esm)` support) for CJS consumers, excluding legacy CJS-only runtimes. _Mitigation_: Declare `"engines": { "node": ">=22.12.0" }` across root and `packages/*` manifests (matching `electron`).
- **Third-party `node_modules` globals on untaken branches**: Because `packages/<pure>` TypeScript and ESLint checks inspect workspace `src/` and `lib-pure` Vite builds externalize declared `dependencies`, a third-party runtime dependency that touches `window`, `process`, or Node built-ins on an unexecuted branch is not rejected during `lib-pure` build time (whereas `apps/desktop` `resolveId` inspects bundled third-party dependencies in `preload` and `renderer`). _Mitigation_: Only add external runtime dependencies to `lib-pure` after verifying they contain no Node built-ins or DOM globals.
- **Future `lib-node` native addons consumed by `apps/desktop`**: Putting `@developer-toolbox/*` in the `"devDependencies"` field of `apps/desktop/package.json` causes `electron-vite` to bundle transitive runtime dependencies of consumed workspace packages. _Mitigation_: If a future `lib-node` package introduces native `.node` addons or unbundleable assets, move its desktop link to `apps/desktop` `"dependencies"` (keeping `externalizeDeps` enabled so Vite externalizes it and its transitive native dependencies), pair it with a `beforePack` / `pnpm deploy` staging step so `electron-builder` materializes production `node_modules` into `app.asar`, and record an explicit exception in `scripts/check-workspace.mjs`.
- **Workspace config template evolution**: While `scripts/vite-package-config.mjs` updates Vite build/guard rules in `O(1)` across all subpackages, per-package `package.json` and `tsconfig*.json` templates still replicate across `packages/*`. _Mitigation_: `scripts/check-workspace.mjs` enforces manifest and TypeScript JSON conformance across all subpackages; introduce a template-sync helper if per-package `package.json`/`tsconfig` schemas expand later.
- **Uncached `pnpm -r build` and full-source `typecheck` latency**: Without remote/local caching or incremental `tsc -b` project references, topological builds and `customConditions`-resolved `tsc --noEmit` re-check downstream workspace source linearly as packages accumulate. _Mitigation_: With zero initial packages under `packages/`, uncached runs cover only `apps/desktop` and root configs; adopt `tsc -b` project references or `Turborepo`/`Nx` caching once workspace build or typecheck time exceeds ~15 seconds locally.
- **Manual release coordination before `@changesets/cli`**: Without Changesets upfront, cross-package version bumps and `pnpm -r publish` ordering are manual once multiple subpackages exist under `packages/*`. _Mitigation_: Defer releasing until `@changesets/cli` is configured, and enforce `"private": true` on root and `apps/desktop` in `check-workspace.mjs`.

---

## Non-Functional Requirements

- **Security & Process Isolation**:
  - Emitting CJS preload without `node:module` shims keeps a follow-up switch to Electron `sandbox: true` viable.
  - Static workspace `src/` analysis (isolated per-process TypeScript configs and segmented ESLint rules) and bundler `resolveId` guards enforce Node-free/DOM-free `lib-pure`, Node-free `preload`/`renderer`, and `electron`-free `renderer` boundaries.
  - Removing `shamefully-hoist=true` and blocking undeclared bare imports in `src/` prevents phantom dependency usage across workspace packages, and `"private": true` on root and `apps/desktop` blocks accidental npm publication.
- **Developer Workflow Latency**:
  - `"@developer-toolbox/source"` condition resolution removes manual `dist/` prebuilding from local dev, typecheck, and Vitest runs.
  - Running `desktop`, `workspace`, and `packages` unit tests on Vitest's `node` environment avoids DOM emulator startup overhead unless requested per UI test via `@vitest-environment jsdom` (requiring `jsdom` to be installed in `devDependencies` first), and isolating `tests/*-e2e.test.ts` behind `pnpm test:e2e` omits multi-package fixture builds and tarball packing from `.husky/pre-push` (`pnpm run check`).
- **Rollout & Rollback**:
  - No packages exist under `packages/*` yet, so the workspace migration has no external npm consumers to migrate.
  - Rollout is gated by passing desktop isolation (`pnpm install`, `typecheck` and `build:unpack` in `apps/desktop`), root workspace checks (`format:check`, `lint`, root `typecheck`, `test:run`), and full workspace verification (`pnpm check`, `pnpm test:e2e`, `pnpm build`, `pnpm build:unpack`, `pnpm verify:packages`) on the migrated repository.
  - Rollback consists of reverting the migration commit(s) via `git revert` and running `pnpm install` to restore the single-root dependency tree.

---

## Future Improvements

- **Release Automation (`@changesets/cli`)**: Add Changesets versioning and changelog workflows once the first `@developer-toolbox/*` package is ready for npm release.
- **Enable Sandboxed Preload (`sandbox: true`)**: Audit `apps/desktop/src/preload/index.ts` and `@electron-toolkit/preload` runtime behavior under sandboxed Electron, then switch `sandbox: false` to `sandbox: true` in `apps/desktop/src/main/index.ts`.
- **Multi-Subpath Exports & Hybrid Library/CLI Packages**: Once a domain package requires subpath `"exports"` (`./foo`) or combined `"exports"` and `"bin"` packaging, extend `scripts/vite-package-config.mjs`, `scripts/check-workspace.mjs`, and `scripts/verify-packages.mjs` with `build.lib.entry` object maps, `chunk.name`-filtered shebangs, and `tsconfig.build.json` bin exclusions.

---

## Detailed Implementation Plan

The implementation executes in three incremental phases. Each phase leaves its active targets buildable and passes its scoped checkpoint (`pnpm install`, `apps/desktop` `typecheck`, root `typecheck`, `test:run`, and `apps/desktop` `build:unpack` in Phase 1; `format:check`, `lint` (`--max-warnings=0`), root/`apps/desktop` `typecheck`, and `test:run` in Phase 2; full workspace `check`, `test:e2e`, `build`, `build:unpack`, `verify:packages`, and `-r --dry-run publish` in Phase 3). Because Phase 1 introduces `scripts/*.mjs` before Phase 2 updates ESLint's `**/*.{js,mjs,cjs}` rule override for `--max-warnings=0`, commit Phases 1 and 2 together (or verify ESLint rules first if committing incrementally with `.husky/pre-commit`).

### Phase 1: Workspace Configuration, Shared Package Discovery & `apps/desktop` Relocation

#### 1. `pnpm-workspace.yaml` (Modify)

- **Type / Scope**: Workspace Configuration
- **Proposed Changes**: Add `packages: ['apps/*', 'packages/*']` to the existing `pnpm-workspace.yaml`, retain `allowBuilds: { electron-winstaller: true }`, and declare a `catalog:` section centralizing shared toolchain ranges consumed across root, `apps/desktop`, and `packages/*` (`vite: "^8.3.4"`, `typescript: "^5.9.3"`, `vitest: "^5.1.1"`, `@types/node: "^24.19.2"`).
- **Rationale**: Activates pnpm workspace resolution across `apps/*` and `packages/*` and keeps shared bundler, compiler, test runner, and Node type versions aligned across the workspace without duplication.

#### 2. `.npmrc` (Modify)

- **Type / Scope**: Package Manager Configuration
- **Proposed Changes**: Remove `shamefully-hoist=true`; retain `electron_mirror` and `electron_builder_binaries_mirror`. Do not set `node-linker=hoisted` or wildcard `public-hoist-pattern[]` entries. Start with zero `public-hoist-pattern[]` entries and only add failing package-name pattern(s) (`public-hoist-pattern[]=<pkg>`) if the Phase 1 verification checkpoint demonstrates an `electron-builder` or `install-electron` resolution failure without them.
- **Rationale**: Prevents root and desktop dependencies from resolving as phantom dependencies inside `packages/*` while maintaining a bounded fallback for `electron-builder`.

#### 3. Root `package.json` Baseline Migration (Modify)

- **Type / Scope**: Workspace Root Manifest (Phases 1–2 Scripts; Phase 3 scripts added in Item 14)
- **Proposed Changes**:
  - Add `"private": true`, `"engines": { "node": ">=22.12.0" }`, and `"packageManager": "pnpm@12.21.0"`.
  - Remove `"main"`, `"postinstall"`, `"typecheck:node"`, `"typecheck:web"`, and `"dependencies"` (moving desktop runtime dependencies `@electron-toolkit/preload`, `@electron-toolkit/utils`, `electron-updater` into `apps/desktop/package.json` `"dependencies"`).
  - Move desktop build tools and renderer UI libraries (`electron`, `electron-builder`, `electron-vite`, `@electron-toolkit/tsconfig`, `@vitejs/plugin-react`, `react`, `react-dom`, `@types/react`, `@types/react-dom`) into `apps/desktop/package.json` `"devDependencies"`.
  - Keep existing root workspace tooling (`eslint`, `@electron-toolkit/eslint-config-ts`, `@electron-toolkit/eslint-config-prettier`, `eslint-plugin-react`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, `prettier`, `husky`, `lint-staged`, `@commitlint/*`, `czg`), switch shared tools (`vite`, `typescript`, `vitest`, `@types/node`) to `"catalog:"`, and add `"globals": "^17.12.0"`, `"publint": "^0.3.12"`, and `"@arethetypeswrong/cli": "^0.18.2"` to root `devDependencies`.
  - Update `lint-staged` JS/TS glob from `*.{ts,tsx,js,mjs,cjs}` to `*.{ts,tsx,mts,cts,js,mjs,cjs}`.
  - Retain existing root scripts (`prepare`, `format`, `format:check`, `lint` with `--max-warnings=0`, `test` running `vitest`, `test:run` keeping `--passWithNoTests` during Phases 1–2, `commit`, `check` running `pnpm run format:check && pnpm run lint && pnpm run typecheck && pnpm run test:run`), and update desktop-delegated and workspace-wide scripts:
    - Desktop-delegated `dev` / `start`: delegate to `pnpm --filter @developer-toolbox/desktop run <script>`.
    - Desktop packaging `build:unpack` / `build:win` / `build:mac` / `build:linux`: run `pnpm --filter @developer-toolbox/desktop^... run build && pnpm --filter @developer-toolbox/desktop run <script>` so upstream `packages/*` `dist/` outputs compile before packaging `apps/desktop`.
    - Workspace-wide `build`: run `pnpm -r build` (topologically builds `packages/*` then `apps/desktop`).
    - Workspace-wide `typecheck`: run `tsc --noEmit -p tsconfig.json && pnpm -r run typecheck`.
- **Rationale**: Separates workspace orchestration from the Electron app, removes stale root desktop scripts, preserves working root `format`/`lint`/`test`/`typecheck`/`check` commands during Phases 1–2 without referencing uncreated Phase 3 scripts, and ensures packaging commands prebuild upstream workspace libraries.

#### 4. `scripts/workspace-packages.mjs` and `scripts/workspace-packages.d.mts` (Create)

- **Type / Scope**: Shared Package Discovery Helper & Declarations
- **Proposed Changes**:
  - Create `scripts/workspace-packages.mjs` exporting `readWorkspacePackages(rootDir, { strict = true } = {})`. Handles missing `<rootDir>/packages/` (`ENOENT`) by returning `{ pure: [], node: [], all: [], errors: [] }`. Otherwise scans immediate entries under `<rootDir>/packages/`, ignoring non-directory entries (such as `.DS_Store`, `README.md`), and returns `{ pure, node, all, errors }` where each valid entry has `{ name, dirName, dir, runtime, hasExports, hasBin, manifest }` and each error in `errors` has schema `WorkspaceDiscoveryError = { file: string; rule: string; message: string }`.
  - Validates JSON syntax, non-empty `name`, and `developerToolbox.runtime` (`'pure'` or `'node'`): when `strict` is `false`, skips directories missing `package.json` and records parse/schema errors into `errors[]` without throwing; when `strict` is `true` (default) and `errors.length > 0`, throws an `Error` aggregating all collected error messages.
  - Create `scripts/workspace-packages.d.mts` declaring `WorkspacePackageEntry`, `WorkspaceDiscoveryError`, `WorkspacePackagesResult`, and `readWorkspacePackages(rootDir: string, options?: { strict?: boolean }): WorkspacePackagesResult` (matching ESM `.mjs` imports under `allowJs: false`).
- **Rationale**: Created in Phase 1 before `apps/desktop/electron.vite.config.ts` imports it with `{ strict: true }`, typed via `.d.mts` so `tsconfig.node.json` (`allowJs: false`) resolves `.mjs` without `TS7016`, and shares one structured error schema with `scripts/check-workspace.mjs`.

#### 5. Root `tsconfig.json` and `vitest.config.ts` Migration (Modify)

- **Type / Scope**: Root TypeScript & Workspace Vitest Projects Configuration
- **Proposed Changes**:
  - Rewrite root `tsconfig.json` with `"include": ["vitest*.config.ts", "eslint.config.mjs", "commitlint.config.mjs", "scripts/**/*", "tests/**/*"]` and `"compilerOptions": { "target": "ES2023", "module": "ESNext", "moduleResolution": "Bundler", "strict": true, "skipLibCheck": true, "isolatedModules": true, "resolveJsonModule": true, "esModuleInterop": true, "allowJs": true, "checkJs": false, "types": ["node"], "customConditions": ["@developer-toolbox/source"], "noEmit": true }`.
  - Migrate `vitest.config.ts` to Vitest v5 `test.projects` (`passWithNoTests: true` at root `test` level during Phases 1–2) using `defaultServerConditions` from `'vite'`, configuring `ssr.resolve.conditions` (required because Vitest v5 `environment: 'node'` resolves through Vite `environments.ssr`, ignoring top-level client `resolve.conditions`):
    - `desktop` project: `{ test: { name: 'desktop', environment: 'node', include: ['apps/desktop/src/**/*.{test,spec}.{ts,tsx}'] }, resolve: { alias: { '@main': resolve('apps/desktop/src/main'), '@preload': resolve('apps/desktop/src/preload'), '@renderer': resolve('apps/desktop/src/renderer/src') } }, ssr: { resolve: { conditions: [...defaultServerConditions, '@developer-toolbox/source'] } } }`.
    - `workspace` project: `{ test: { name: 'workspace', environment: 'node', include: ['tests/**/*.{test,spec}.ts'], exclude: ['tests/*-e2e.test.ts'] }, ssr: { resolve: { conditions: [...defaultServerConditions, '@developer-toolbox/source'] } } }`.
    - `packages` project: `{ test: { name: 'packages', environment: 'node', include: ['packages/*/tests/**/*.{test,spec}.ts'] }, ssr: { resolve: { conditions: [...defaultServerConditions, '@developer-toolbox/source'] } } }`.
- **Rationale**: Keeps root `pnpm run typecheck` and `pnpm run test:run` functional immediately after `apps/desktop` relocation and uses a single static `packages` glob project (eliminating custom Vitest manifest scanning) with `ssr.resolve.conditions` for `@developer-toolbox/source` resolution.

#### 6. `apps/desktop/package.json` (Create)

- **Type / Scope**: Desktop Application Manifest
- **Proposed Changes**:
  - Set `"name": "@developer-toolbox/desktop"`, `"version": "1.0.0"`, `"private": true`, `"main": "./out/main/index.js"`, carry over `"description"`, `"author"`, and `"homepage"` from root `package.json`, and omit `"type": "module"` (preserving CJS default for Electron preload).
  - Place Electron third-party runtime packages (`electron-updater`, `@electron-toolkit/preload`, `@electron-toolkit/utils`) in `"dependencies"`. Place Electron/Vite build tools (`electron`, `electron-builder`, `electron-vite`, `@electron-toolkit/tsconfig`, `@vitejs/plugin-react`, `@types/react`, `@types/react-dom`, `"vite": "catalog:"`, `"typescript": "catalog:"`, `"@types/node": "catalog:"`), Vite-bundled renderer UI libraries (`react`, `react-dom`), and any future bundled `@developer-toolbox/*` workspace packages (`"workspace:^"`) in `"devDependencies"`.
  - Define desktop scripts:
    - `"postinstall": "install-electron && electron-builder install-app-deps"` (`install-electron` is provided by `electron`)
    - `"dev": "electron-vite dev"`
    - `"start": "electron-vite preview"`
    - `"typecheck:node": "tsc --noEmit -p tsconfig.node.json --composite false"` (disabling project-reference emit checks on `--noEmit`)
    - `"typecheck:preload": "tsc --noEmit -p tsconfig.preload.json --composite false"`
    - `"typecheck:web": "tsc --noEmit -p tsconfig.web.json --composite false"`
    - `"typecheck": "pnpm run typecheck:node && pnpm run typecheck:preload && pnpm run typecheck:web"`
    - `"typecheck:dist": "tsc --noEmit -p tsconfig.node.build.json --composite false && tsc --noEmit -p tsconfig.preload.build.json --composite false && tsc --noEmit -p tsconfig.web.build.json --composite false"` (verifies compiled `packages/*/dist/*.d.ts` without `"@developer-toolbox/source"`)
    - `"build": "pnpm run typecheck:dist && electron-vite build"`
    - `"build:unpack": "pnpm run build && electron-builder --dir"`
    - `"build:win": "pnpm run build && electron-builder --win"`
    - `"build:mac": "pnpm run build && electron-builder --mac"`
    - `"build:linux": "pnpm run build && electron-builder --linux"`
- **Rationale**: Marks `apps/desktop` non-publishable, moves `postinstall` to `apps/desktop`, executes `electron-vite` and `electron-builder` with `cwd = apps/desktop`, verifies compiled `dist/*.d.ts` during `build`, prevents `electron-builder` from traversing workspace symlinks for bundled `@developer-toolbox/*` libraries, and updates `build:mac`/`build:linux` (which currently invoke `electron-vite build` directly without `typecheck`) to run `build` before packaging.

#### 7. Relocate Desktop Source and Assets (18 Tracked Files; 4 Root Configs in Items 8–10)

- **Type / Scope**: File Moves (18 tracked files created under `apps/desktop/` and deleted at root)
- **Proposed Changes**: Move each file below preserving internal relative directory paths (keep `apps/desktop/src/main/index.ts`'s relative imports `../../resources/icon.png?asset` and `join(__dirname, '../preload/index.js')` unchanged):
  - `src/main/index.ts` → `apps/desktop/src/main/index.ts`
  - `src/preload/index.d.ts` → `apps/desktop/src/preload/index.d.ts`
  - `src/preload/index.ts` → `apps/desktop/src/preload/index.ts`
  - `src/renderer/index.html` → `apps/desktop/src/renderer/index.html`
  - `src/renderer/src/App.tsx` → `apps/desktop/src/renderer/src/App.tsx`
  - `src/renderer/src/assets/base.css` → `apps/desktop/src/renderer/src/assets/base.css`
  - `src/renderer/src/assets/electron.svg` → `apps/desktop/src/renderer/src/assets/electron.svg`
  - `src/renderer/src/assets/main.css` → `apps/desktop/src/renderer/src/assets/main.css`
  - `src/renderer/src/assets/wavy-lines.svg` → `apps/desktop/src/renderer/src/assets/wavy-lines.svg`
  - `src/renderer/src/components/Versions.tsx` → `apps/desktop/src/renderer/src/components/Versions.tsx`
  - `src/renderer/src/env.d.ts` → `apps/desktop/src/renderer/src/env.d.ts`
  - `src/renderer/src/main.tsx` → `apps/desktop/src/renderer/src/main.tsx`
  - `build/entitlements.mac.plist` → `apps/desktop/build/entitlements.mac.plist`
  - `build/icon.icns` → `apps/desktop/build/icon.icns`
  - `build/icon.ico` → `apps/desktop/build/icon.ico`
  - `build/icon.png` → `apps/desktop/build/icon.png`
  - `resources/icon.png` → `apps/desktop/resources/icon.png`
  - `dev-app-update.yml` → `apps/desktop/dev-app-update.yml`
- **Rationale**: Separates Electron application sources and build resources from root workspace tooling while preserving runtime asset and preload paths.

#### 8. `apps/desktop/electron-builder.yml` (Move from Root `electron-builder.yml` & Modify; Delete Root `electron-builder.yml`)

- **Type / Scope**: Electron Packaging Configuration
- **Proposed Changes**: Move `electron-builder.yml` to `apps/desktop/electron-builder.yml`. Retain `directories.buildResources: build`, `asarUnpack: ['resources/**']`, and `files` exclusions (`!src/*`, `!electron.vite.config.{js,ts,mjs,cjs}`, `!dev-app-update.yml`), extending the tsconfig exclusion to `!{tsconfig.json,tsconfig.node.json,tsconfig.preload.json,tsconfig.web.json,tsconfig.node.build.json,tsconfig.preload.build.json,tsconfig.web.build.json}` and adding `!vitest.config.*`. Update `nsis.artifactName`, `dmg.artifactName`, and `appImage.artifactName` from `${name}` to `${productName}` (`${productName}-${version}...`) so changing `"name"` to `"@developer-toolbox/desktop"` keeps generated installer filenames prefixed with `developer-toolbox`.
- **Rationale**: Ensures `electron-builder` packages only compiled `out/`, `resources/`, and runtime `dependencies` from `apps/desktop` while preserving installer naming.

#### 9. `apps/desktop/electron.vite.config.ts` (Move from Root `electron.vite.config.ts` & Modify; Delete Root `electron.vite.config.ts`)

- **Type / Scope**: Electron-Vite 6 Build Configuration
- **Proposed Changes**:
  - Move `electron.vite.config.ts` to `apps/desktop/electron.vite.config.ts` with aliases `@main` → `resolve('src/main')`, `@preload` → `resolve('src/preload')`, and `@renderer` → `resolve('src/renderer/src')`.
  - Configure `preload.build.externalizeDeps = false` and `preload.build.rolldownOptions.output.format = 'cjs'` to emit bundled CJS `out/preload/index.js`.
  - Convert config export to `defineConfig(({ command }) => ...)` so `'@developer-toolbox/source'` applies only when `command === 'serve'`:
    - `main.ssr.resolve.conditions`: `[...defaultServerConditions, '@developer-toolbox/source']` (imported from `'vite'`).
    - `preload.ssr.resolve.conditions`: `['@developer-toolbox/source']` (appended onto `electron-vite`'s `['module', 'browser', 'development|production']` preset via `mergeConfig`).
    - `renderer.resolve.conditions`: `[...defaultClientConditions, '@developer-toolbox/source']` (imported from `'vite'`).
  - Call `readWorkspacePackages(resolve(import.meta.dirname, '../..'), { strict: true })` (failing closed if any `packages/*/package.json` is malformed) and attach an `enforce: 'pre'` `resolveId` guard plugin to `preload` and `renderer` checking imports from both `src/**` and bundled `node_modules` dependencies (plus `main` cross-process checks):
    - In `preload` and `renderer`: reject bare and `node:` `builtinModules` (including subpaths), all discovered `runtime: "node"` `@developer-toolbox/*` packages (covering `lib-node` and `bin` packages), and relative or alias imports pointing into `apps/desktop/src/main/**` (`@main`, `@main/*`, or resolved path inside `src/main`).
    - In `renderer` additionally: reject `'electron'`, `'electron/*'`, and imports pointing into `apps/desktop/src/preload/**` (`@preload`, `@preload/*`, or resolved path inside `src/preload`).
    - In `main`: reject imports pointing into `apps/desktop/src/preload/**` (runtime JS, leaving `src/preload/*.d.ts` ambient only) or `apps/desktop/src/renderer/**`.
- **Rationale**: Enables direct source resolution in `electron-vite dev` (noting Vite dev `optimizeDeps` pre-bundling runs separately from regular server `resolveId`) while keeping `electron-vite build` consuming `packages/*/dist/`, emits CJS preload without `node:module` shims so enabling `sandbox: true` later remains feasible, and enforces fail-closed runtime and cross-process isolation.

#### 10. `apps/desktop` TypeScript Configs (`tsconfig.json`, `node`, `preload`, `web`, and `*.build.json`) (Move/Create; Delete Root `tsconfig.node.json` & `tsconfig.web.json`)

- **Type / Scope**: Isolated Desktop TypeScript Configurations
- **Proposed Changes**:
  - Move root `tsconfig.node.json` and `tsconfig.web.json` to `apps/desktop/` (deleting both from root) and create `apps/desktop/tsconfig.json` referencing all three targets (`{"files": [], "references": [{"path": "./tsconfig.node.json"}, {"path": "./tsconfig.preload.json"}, {"path": "./tsconfig.web.json"}]}`).
  - `apps/desktop/tsconfig.node.json` (inherits `"moduleResolution": "bundler"` and `"target": "esnext"` >= `ES2023` from `@electron-toolkit/tsconfig`, satisfying `TS5098`): restrict `"include": ["electron.vite.config.*", "src/main/**/*"]`, set `"lib": ["ES2023"]` (removing DOM globals from `main`), keep `"types": ["electron-vite/node"]`, set `"customConditions": ["@developer-toolbox/source"]`, and keep `"paths": { "@main/*": ["src/main/*"] }` (dropping `"@preload/*"` and removing `vitest.config.*` from `include`).
  - Create `apps/desktop/tsconfig.preload.json`: `"extends": "@electron-toolkit/tsconfig/tsconfig.json"`, `"include": ["src/preload/**/*"]`, `"compilerOptions": { "composite": true, "lib": ["ES2023", "DOM", "DOM.Iterable"], "types": [], "customConditions": ["@developer-toolbox/source"], "baseUrl": ".", "paths": { "@preload/*": ["src/preload/*"] } }` (omits `@types/node` and `@main/*`, so full `NodeJS.Process` methods like `process.getBuiltinModule` are compile errors; add a narrow `declare const process: { readonly contextIsolated: boolean }` inside `apps/desktop/src/preload/index.d.ts`).
  - Update `apps/desktop/tsconfig.web.json`: restrict `"types": ["react", "react-dom"]` (paired with `src/renderer/src/env.d.ts`'s `/// <reference types="vite/client" />` and `React.JSX.Element` in `App.tsx`, blocking auto-loaded root/desktop `@types/node`), set `"customConditions": ["@developer-toolbox/source"]`, and keep `"paths": { "@renderer/*": ["src/renderer/src/*"] }` (dropping `"@main/*"` and `"@preload/*"`).
  - Create `apps/desktop/tsconfig.node.build.json` (`{"extends": "./tsconfig.node.json", "compilerOptions": { "customConditions": [] }}`), `apps/desktop/tsconfig.preload.build.json` (`{"extends": "./tsconfig.preload.json", "compilerOptions": { "customConditions": [] }}`), and `apps/desktop/tsconfig.web.build.json` (`{"extends": "./tsconfig.web.json", "compilerOptions": { "customConditions": [] }}`) used by `typecheck:dist`.
- **Rationale**: Enforces process-isolated globals (`main`, `preload`, `renderer`) and eliminates `@types/node` / DOM leakage and cross-process aliases directly in TypeScript during both dev (`typecheck`) and packaging (`typecheck:dist`).

#### 11. `pnpm-lock.yaml`, `.gitignore`, and `.prettierignore` (Modify)

- **Type / Scope**: Lockfile & Repository Hygiene
- **Proposed Changes**: Regenerate `pnpm-lock.yaml` via `pnpm install` after Items 1–10. Append `*.tgz` to `.gitignore`. Update `.prettierignore` so `tsconfig.json` and `tsconfig.*.json` ignores apply across nested `apps/*` and `packages/*` directories (`**/tsconfig.json`, `**/tsconfig.*.json`).
- **Rationale**: Records the isolated workspace dependency graph without `shamefully-hoist=true`, prevents generated pack tarballs from appearing in git status, and keeps nested TypeScript config files ignored by Prettier.

**Phase 1 Verification Checkpoint**:
Run `pnpm install` (verifying `apps/desktop` `postinstall` completes with exit status 0 without `shamefully-hoist=true` — evaluating zero `public-hoist-pattern[]` entries per Open Questions ("Targeted hoist patterns for Electron tooling")), `pnpm --filter @developer-toolbox/desktop run typecheck`, `pnpm run typecheck`, `pnpm run test:run`, and `pnpm --filter @developer-toolbox/desktop run build:unpack` (verifying `apps/desktop/out/preload/index.js` emits bundled CJS without `node:module` shims, bundled `@electron-toolkit/preload` introduces zero Node built-ins under `resolveId`, `npx asar list` confirms `electron-updater` in `resources/app.asar` inside the unpacked desktop bundle, and `electron-builder --dir` produces an unpacked desktop bundle on the empty-`packages/*` baseline; with `packages/` empty, direct `--filter @developer-toolbox/desktop` matches root `pnpm run build:unpack`, whereas root `pnpm run build:unpack` must be used once `packages/*` exist).

---

### Phase 2: Subpackage TypeScript Base & Segmented ESLint Rules

#### 12. `tsconfig.base.json` (Create)

- **Type / Scope**: Shared Subpackage TypeScript Base
- **Proposed Changes**: Create `tsconfig.base.json` for `packages/*`: `"target": "ES2023"`, `"lib": ["ES2023"]`, `"module": "NodeNext"`, `"moduleResolution": "NodeNext"`, `"strict": true`, `"noImplicitAny": true`, `"isolatedModules": true`, `"sourceMap": true`, `"skipLibCheck": true`, `"noEmit": true`, `"customConditions": ["@developer-toolbox/source"]` (omitting `"declarationMap": true` here to avoid `TS5069` when `"noEmit": true` is set without `"declaration": true`).
- **Rationale**: Provides a strict ES2023 and `NodeNext` TypeScript base for `packages/*` so unbundled `.d.ts` declarations pass `Node16`/`NodeNext` checks.

#### 13. `eslint.config.mjs` (Modify)

- **Type / Scope**: Workspace Linting & Static Runtime Boundary Rules
- **Proposed Changes**:
  - Import `readWorkspacePackages` from `./scripts/workspace-packages.mjs` calling `readWorkspacePackages(import.meta.dirname, { strict: false })` (discovering packages relative to the config file directory so copied E2E fixture configs work regardless of `cwd` without crashing on incomplete subpackages).
  - Scope React plugins (`eslintPluginReact`, `react-hooks`, `react-refresh`, and `settings.react`) to `apps/desktop/src/renderer/**/*.{ts,tsx}`.
  - Add `{ files: ['**/*.{js,mjs,cjs}'], rules: { '@typescript-eslint/explicit-function-return-type': 'off' } }` so nested `scripts/*.mjs` files pass `--max-warnings=0`.
  - Enforce environment global boundaries (keeping core `'no-undef': 'error'` strictly on `lib-pure` source and untyped JS files where React/Electron TS ambient namespaces are absent, while using `no-restricted-globals` and `no-restricted-properties` on desktop and Node TS targets):
    - `packages/<pure>/src/**/*.{ts,tsx,mts,cts,js,mjs,cjs}`: set keys of `globals.browser` and `globals.node` to `'off'`, then merge `...globals.es2023`, with `'no-undef': 'error'`.
    - `apps/desktop/src/preload/**/*.{ts,tsx}`: apply `'no-restricted-globals': ['error', 'Buffer', 'global', '__dirname', '__filename', 'require', 'module', 'exports']` and `'no-restricted-properties'` banning `process.getBuiltinModule`, `process.dlopen`, `process.binding`, `process.cwd`, and `process.exit` (allowing `process.contextIsolated` and ambient `Electron.*` types without `no-undef` false failures).
    - `apps/desktop/src/renderer/**/*.{ts,tsx}`: apply `'no-restricted-globals': ['error', 'process', 'Buffer', 'global', '__dirname', '__filename', 'require', 'module', 'exports']`.
    - `packages/<node>/src/**/*.{ts,tsx,mts,cts,js,mjs,cjs}` and `apps/desktop/src/main/**/*.{ts,tsx}`: apply `'no-restricted-globals': ['error', 'window', 'document', 'navigator', 'localStorage', 'sessionStorage']`, with Node globals applied to `packages/*/tests/**`, `packages/*/vite.config.ts`, `apps/desktop/electron.vite.config.ts`, `vitest*.config.ts`, `eslint.config.mjs`, `scripts/**`, and root `tests/**`.
  - Apply `no-restricted-imports` using `regex` patterns (avoiding `ignore` `'../../*'` false positives on valid deep intra-package imports and catching arbitrarily deep nesting such as `../../../main/...` in `Versions.tsx`) alongside path-alias bans:
    - `packages/<pure>/src/**/*.{ts,tsx,mts,cts,js,mjs,cjs}`: ban bare and `node:` `builtinModules` (including subpaths), every discovered `runtime: "node"` `@developer-toolbox/*` package (including `@developer-toolbox/<pkg>/*`), and relative imports escaping the package `src/` directory.
    - `apps/desktop/src/preload/**/*.{ts,tsx}`: ban bare and `node:` `builtinModules` (including subpaths), every discovered `runtime: "node"` `@developer-toolbox/*` package (including subpaths), `'@main'`, `'@main/*'`, and regex patterns `^(\.\./)+main(/|$)` and `^(\.\./)+renderer(/|$)`.
    - `apps/desktop/src/renderer/**/*.{ts,tsx}`: ban bare and `node:` `builtinModules` (including subpaths), every discovered `runtime: "node"` `@developer-toolbox/*` package (including subpaths), `'electron'`, `'electron/*'`, `'@main'`, `'@main/*'`, `'@preload'`, `'@preload/*'`, and regex patterns `^(\.\./)+main(/|$)` and `^(\.\./)+preload(/|$)`.
    - `apps/desktop/src/main/**/*.{ts,tsx}`: ban `'@preload'`, `'@preload/*'`, and regex patterns `^(\.\./)+preload(/|$)` and `^(\.\./)+renderer(/|$)`.
    - `packages/<node>/src/**/*.{ts,tsx,mts,cts,js,mjs,cjs}`: ban relative imports escaping the package `src/` directory into sibling packages.
  - Keep `eslintConfigPrettier` last and preserve ignores for `**/node_modules`, `**/dist`, `**/out`.
- **Rationale**: Prevents React rules from running outside renderer files, enforces Node/DOM global boundaries without conflicting with `@typescript-eslint` ambient namespace types, and blocks arbitrary-depth relative or alias cross-boundary imports.

**Phase 2 Verification Checkpoint**:
Run `pnpm run format:check && pnpm run lint && pnpm run typecheck && pnpm run test:run` (confirming 0 Prettier errors, 0 ESLint warnings or errors across root, `scripts/`, and `apps/desktop/`, passing `tsc` across root and `apps/desktop/`, and passing Vitest under `--passWithNoTests`).

---

### Phase 3: Root Scripts, Scaffolding, Conformance, Verification, Tests, Hooks & Docs

#### 14. Root `package.json` Phase 3 Scripts (Modify)

- **Type / Scope**: Phase 3 Root Script Registration
- **Proposed Changes**: Add Phase 3 workspace commands to root `package.json`:
  - `"check:workspace": "node scripts/check-workspace.mjs"`
  - `"verify:packages": "node scripts/verify-packages.mjs"`
  - `"new:pkg": "node scripts/new-pkg.mjs"`
  - `"test:e2e": "vitest run --config vitest.e2e.config.ts"`
  - Update `"check"` to `"pnpm run format:check && pnpm run lint && pnpm run typecheck && pnpm run check:workspace && pnpm run test:run"` (excluding multi-build temporary-directory `test:e2e` runs from `check` and `.husky/pre-push`).
- **Rationale**: Exposes Phase 3 CLI scripts and wires `check-workspace.mjs` into `pnpm check` once backing scripts exist.

#### 15. `scripts/vite-package-config.mjs` and `scripts/vite-package-config.d.mts` (Create)

- **Type / Scope**: Shared Dev-Only Subpackage Vite Helper & Declarations
- **Proposed Changes**:
  - Create `scripts/vite-package-config.mjs` exporting `createPackageViteConfig(pkgDir: string): UserConfig` that reads `<pkgDir>/package.json` (`developerToolbox.runtime`, `"exports"`, `"bin"`, `"dependencies"`, `"peerDependencies"`) and returns a Vite 8 `build.lib` configuration:
    - Single-entry ESM output: `entry: 'src/index.ts'`, `formats: ['es']`, `fileName: 'index'` for `"exports"` (`lib-pure` / `lib-node`); `entry: 'src/cli.ts'`, `fileName: 'cli'` for `"bin"`, with `build.sourcemap: true` and `build.emptyOutDir: true`.
    - Dependency externalization: regex prefix/subpath patterns externalizing declared `dependencies` and `peerDependencies`; for `lib-node` and `bin`, normalize `module.builtinModules` by stripping `'node:'` prefixes before matching both bare and `node:` forms (covering built-ins such as `node:test`, `node:sqlite`, and subpaths such as `node:fs/promises`).
    - CLI executable output (`bin`): configure `build.rolldownOptions.output.banner = '#!/usr/bin/env node'` and apply `chmodSync(entryPath, 0o755)` inside `writeBundle`.
    - `enforce: 'pre'` `resolveId` guard across all profiles: reject any non-relative bare/subpath `src/` import that is neither in declared `dependencies`/`peerDependencies` nor an allowed Node built-in (stopping accidental `devDependencies` or root phantom dependency bundling). For `lib-pure`, additionally reject bare/subpath `node:` and `builtinModules`, reject relative imports escaping `<pkgDir>/src/`, and inspect `@developer-toolbox/<pkg>` manifests by walking ancestor `node_modules/@developer-toolbox/<pkg>/package.json` (plus sibling `../<pkg>/package.json` fallback in monorepo context, avoiding `this.resolve()` on externalized deps and avoiding `createRequire().resolve('<pkg>/package.json')` since `./package.json` is unexported)—rejecting if `developerToolbox.runtime === 'node'` or missing `"exports"`.
  - Create `scripts/vite-package-config.d.mts` declaring `createPackageViteConfig(pkgDir: string): UserConfig` so `packages/*/vite.config.ts` typechecks under `NodeNext` without `TS7016`.
- **Rationale**: Eliminates per-package Vite boilerplate duplication, centralizes `resolveId` security checks in `O(1)`, and stays excluded from published tarballs via `"files": ["dist"]`.

#### 16. `scripts/new-pkg.mjs` (Create)

- **Type / Scope**: Subpackage Scaffolding CLI (`pnpm new:pkg`)
- **Proposed Changes**: Implement a Node ESM CLI accepting `--name <kebab-case>` and `--profile <lib-pure|lib-node|bin>` (plus optional `--dir <targetRoot>` for fixture testing and interactive readline prompts when flags are omitted). Validate `name` against `/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/` and verify `<targetRoot>/packages/<name>` does not exist, then generate minimal files under `<targetRoot>/packages/<name>`:
  - `package.json`:
    - Common fields: `"name": "@developer-toolbox/<name>"`, `"version": "0.1.0"`, `"type": "module"`, `"engines": { "node": ">=22.12.0" }`, `"developerToolbox": { "runtime": "pure" | "node" }` (`"pure"` for `lib-pure`; `"node"` for `lib-node` and `bin`), `"files": ["dist"]`, `"devDependencies"` (`"vite": "catalog:"`, `"typescript": "catalog:"`, `"vitest": "catalog:"`, plus `"@types/node": "catalog:"` for `lib-node`, `bin`, and `lib-pure` tooling), and omit `"private"`.
    - For `lib-pure` and `lib-node`: `"exports": { ".": { "@developer-toolbox/source": "./src/index.ts", "types": "./dist/index.d.ts", "default": "./dist/index.js" } }`, `"publishConfig": { "access": "public", "exports": { ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" } } }`, `"build": "vite build && tsc -p tsconfig.build.json --emitDeclarationOnly"`, `"prepublishOnly": "pnpm run build"`.
    - `typecheck` script: for `lib-pure`, `"tsc --noEmit -p tsconfig.src.json --composite false && tsc --noEmit -p tsconfig.tooling.json --composite false"`; for `lib-node` and `bin`, `"tsc --noEmit -p tsconfig.json"`.
    - For `bin`: `"bin": { "<name>": "./dist/cli.js" }`, `"publishConfig": { "access": "public" }`, `"build": "vite build"`, `"prepublishOnly": "pnpm run build"` (no `"exports"` and no `tsconfig.build.json`).
  - `vite.config.ts`: minimal 2-line delegation (`import { createPackageViteConfig } from '../../scripts/vite-package-config.mjs'; export default createPackageViteConfig(import.meta.dirname)`).
  - TypeScript configurations (strict JSON, no JSONC):
    - `lib-pure`: solution-style `tsconfig.json` (`"files": [], "references": [{ "path": "./tsconfig.src.json" }, { "path": "./tsconfig.tooling.json" }]` so VS Code evaluates both `src/` and `tests/`/`vite.config.ts` identically to CLI checks), `tsconfig.src.json` (`"extends": "../../tsconfig.base.json"`, `"include": ["src"]`, `"compilerOptions": { "composite": true, "lib": ["ES2023"], "types": [] }`), `tsconfig.tooling.json` (`"extends": "./tsconfig.src.json"`, `"include": ["vite.config.ts", "tests/**/*.ts"]`, `"compilerOptions": { "composite": true, "types": ["node"] }`), and `tsconfig.build.json` (`"extends": "./tsconfig.src.json"`, `"include": ["src"]`, `"compilerOptions": { "composite": false, "noEmit": false, "declaration": true, "declarationMap": true, "inlineSources": true, "emitDeclarationOnly": true, "outDir": "dist", "rootDir": "src", "customConditions": [] }`).
    - `lib-node`: `tsconfig.json` (`"extends": "../../tsconfig.base.json"`, `"include": ["src", "tests", "vite.config.ts"]`, `"compilerOptions": { "types": ["node"] }`) and `tsconfig.build.json` (`"extends": "./tsconfig.json"`, `"include": ["src"]`, `"compilerOptions": { "noEmit": false, "declaration": true, "declarationMap": true, "inlineSources": true, "emitDeclarationOnly": true, "outDir": "dist", "rootDir": "src", "customConditions": [] }`).
    - `bin`: `tsconfig.json` (`"extends": "../../tsconfig.base.json"`, `"include": ["src", "tests", "vite.config.ts"]`, `"compilerOptions": { "types": ["node"] }`); no `tsconfig.build.json`.
  - Starter source and test files: concrete exported starter function in `src/index.ts` (for `lib-*`) or executable CLI helper + entrypoint in `src/cli.ts` (for `bin`), plus starter `tests/*.test.ts` importing via `NodeNext` `.js` specifiers (`../src/index.js` for `lib-*` asserting the exported helper; `../src/cli.js` for `bin` verifying CLI helper execution).
- **Rationale**: Generates uniform single-entry subpackages across all three profiles with thin Vite delegation, declared `"vitest": "catalog:"`, IDE-referenced `lib-pure` `tsconfig`s, `.d.ts.map` files with inline sources, and `"prepublishOnly"` build protection.

#### 17. `scripts/check-workspace.mjs` (Create)

- **Type / Scope**: Pre-Build Conformance & Dependency-Graph Validator (`pnpm check:workspace`)
- **Proposed Changes**: Export `validateWorkspace(rootDir): { ok: boolean; errors: WorkspaceDiscoveryError[] }` (`WorkspaceDiscoveryError = { file: string; rule: string; message: string }`) and a CLI entrypoint using `readWorkspacePackages(rootDir, { strict: false })`, merging all `WorkspaceDiscoveryError` items into `errors[]` and independently scanning `<rootDir>/packages/` subdirectories so any directory missing `package.json` is reported as an error rather than skipped. Inspect root `package.json`, `apps/desktop/package.json`, and every directory under `packages/*`:
  - Root & Desktop checks: verify `"private": true` on root and `apps/desktop` (exempting `apps/desktop` from `"type": "module"`, `"exports"`, and `"developerToolbox"`); verify `@developer-toolbox/*` entries in `apps/desktop` appear only in `"devDependencies"` using `"workspace:^"`.
  - Subpackage manifest checks (`packages/*`): reject `"private": true`; require `"name": "@developer-toolbox/<dirName>"` matching the directory basename; require `"type": "module"`, `"files"` strictly equal to `["dist"]`, `"engines": { "node": ">=22.12.0" }`, `"developerToolbox": { "runtime": "pure" | "node" }`, `"publishConfig": { "access": "public", ... }`, `"prepublishOnly": "pnpm run build"`, matching profile `build`/`typecheck` scripts, `"catalog:"` specifiers for shared `devDependencies` (`vite`, `typescript`, `vitest`, `@types/node`), and either `"exports"` (`"."` only, with `"@developer-toolbox/source"` before `"types"` and `"default"`, matching `dist`-only `publishConfig.exports`, and `tsconfig.build.json`) OR `"bin"` (`{ "<name>": "./dist/cli.js" }`, requiring `developerToolbox.runtime === "node"` and no `tsconfig.build.json`), rejecting hybrid `"exports"` + `"bin"` and subpath `"exports"` entries in v1.
  - Internal range and graph checks: reject any `@developer-toolbox/*` specifier other than `"workspace:^"` (including `"workspace:*"`, `"workspace:~"`, or semver pins) across `dependencies`, `devDependencies`, and `peerDependencies`; reject `publishable -> private`, `pure -> node`, `* -> bin-only` (importing a `bin` package), and dependency cycles (checked via DFS).
  - Config conformance checks: parse `packages/*/tsconfig*.json` strictly with `JSON.parse` (rejecting JSONC comments and trailing commas), verify `lib-pure` `tsconfig.json` solution references, `tsconfig.src.json` (`"types": []`, `"include": ["src"]`), `tsconfig.tooling.json` (`"types": ["node"]`), and `tsconfig.build.json` (`"customConditions": []`, `"noEmit": false`, `"inlineSources": true`, `"include": ["src"]`) on `lib-*`; and check that `packages/*/vite.config.ts` imports and exports `createPackageViteConfig` from `'../../scripts/vite-package-config.mjs'` (without raw AST/plugin scraping).
- **Rationale**: Detects missing manifests, naming/scope drift, invalid JSONC, version drift, unsupported v1 hybrid/subpath layouts, and disallowed dependency edges without brittle raw Vite plugin scraping.

#### 18. `scripts/verify-packages.mjs` (Create)

- **Type / Scope**: Post-Build Package Artifact Validator (`pnpm verify:packages`)
- **Proposed Changes**: Export `verifyBuiltPackages(rootDir): Promise<{ ok: boolean; errors: Array<{ pkg: string; step: string; message: string }> }>` and a CLI entrypoint iterating over built packages under `<rootDir>/packages/*` (exiting 0 with a notice when `packages/*` is missing with `ENOENT` or empty), resolving `publint` and `attw` from `<repoRoot>/node_modules/.bin` via `import.meta.dirname`:
  - For each package, run `publint --pack pnpm` against the package directory and run `pnpm pack` into a staging temporary directory. List files via `tar -tzf` (verifying `"files": ["dist"]` omits `src/`) and extract via `tar -xzf` (verifying `publishConfig.exports` omitted `"@developer-toolbox/source"`, checking `dist/index.d.ts`, `dist/index.d.ts.map`, and `dist/index.js.map` when `"exports"` is present, confirming `#!/usr/bin/env node` on `dist/cli.js` when `"bin"` is present, and when `process.platform !== 'win32'` checking both `tar -tvzf` mode headers and extracted `fs.statSync` `0o755` mode bits).
  - Whenever a package declares `"exports"`, pass the packed tarball positionally to `@arethetypeswrong/cli`: `attw <tarball> --profile esm-only`.
  - Stage all extracted `packages/*` tarballs into a shared temporary `<stageRoot>/node_modules/@developer-toolbox/<name>` directory tree and symlink each package's resolved third-party `dependencies` and `peerDependencies` from `<pkgDir>/node_modules` into `<stageRoot>/node_modules/@developer-toolbox/<name>/node_modules/<dep>` (creating `@scope/` parent directories recursively to avoid flat `EEXIST` or version collisions). Then test Node ESM `import('@developer-toolbox/<name>')` on `lib-*` packages.
- **Rationale**: Runs portable post-build tarball validation on the host OS (Linux, macOS, or Windows) after `pnpm -r build` to verify export maps, declaration maps, shebangs, POSIX binary permissions, and isolated root ESM imports without blind zero-argument execution assumptions on arbitrary CLIs.

#### 19. `tests/workspace-conformance.test.ts` (Create)

- **Type / Scope**: Unit & Conformance Test Suite
- **Proposed Changes**:
  - Run `validateWorkspace(repoRoot)` against the live repository and assert `{ ok: true, errors: [] }`.
  - Exercise positive and negative fixture directories against `validateWorkspace` verifying acceptance of single-entry `lib-pure`, `lib-node`, and `bin` packages, and rejection of: subdirectory missing `package.json`, unscoped or mismatched `"name"`, `"private": true` under `packages/*`, missing `"prepublishOnly"`, non-`"catalog:"` shared tool versions, `vite.config.ts` not delegating to `createPackageViteConfig`, hybrid `"exports"` + `"bin"` or subpath `"exports"` entries in v1, non-`"workspace:^"` sibling ranges (`workspace:*`, `workspace:~`), `publishable -> private` edge, `pure -> node` edge, `* -> bin-only` edge (importing a `bin` package), circular workspace dependency, `@developer-toolbox/*` in `apps/desktop` `dependencies`, missing `publishConfig.exports` when `"exports"` is declared, `"bin"` declared with `runtime: "pure"`, `"@developer-toolbox/source"` missing or misordered in `"exports"`, and `lib-pure` `tsconfig.src.json` leaking `@types/node`.
- **Rationale**: Ensures `pnpm test:run` executes conformance tests and keeps graph and manifest rules regression-tested.

#### 20. `tests/scaffold-e2e.test.ts` and `vitest.e2e.config.ts` (Create)

- **Type / Scope**: End-to-End Scaffolder & Runtime-Boundary Fixture Test Suite (`pnpm test:e2e`)
- **Proposed Changes**:
  - Create `vitest.e2e.config.ts` (`defineConfig({ test: { name: 'e2e', environment: 'node', testTimeout: 60_000, include: ['tests/*-e2e.test.ts'] }, ssr: { resolve: { conditions: [...defaultServerConditions, '@developer-toolbox/source'] } } })`) so `pnpm test:e2e` executes temporary-directory fixture tests independently from `pnpm test:run` and `.husky/pre-push` without timing out under Vitest's `5000ms` default.
  - Create an isolated temporary-directory fixture in `tests/scaffold-e2e.test.ts` (using `mkdtemp`) copying root configs (`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `eslint.config.mjs`, `vitest.config.ts`, `scripts/workspace-packages.mjs`, `scripts/workspace-packages.d.mts`, `scripts/vite-package-config.mjs`, `scripts/vite-package-config.d.mts`), adding minimal `apps/desktop/package.json` (`"private": true`), and dynamically symlinking all non-`@developer-toolbox` entries of `<repoRoot>/node_modules` (including `.bin`) into `<tempDir>/node_modules`.
  - Invoke `scripts/new-pkg.mjs` to scaffold `lib-pure`, `lib-node`, and `bin`, edit `lib-node` (`package.json` + `src/index.ts`) to import from `lib-pure` (`"workspace:^"`), edit `bin` (`package.json` + `src/cli.ts`) to import from `lib-node` (`"workspace:^"`), symlink `<tempDir>/node_modules/@developer-toolbox/<name>` → `<tempDir>/packages/<name>`, build in topological order (`lib-pure`, then `lib-node`, then `bin`), and assert:
    1.  `validateWorkspace(tempDir)` returns `{ ok: true, errors: [] }`.
    2.  `vite build` succeeds across all three profiles (`dist/index.js` and `.js.map` for `lib-*`; `dist/cli.js` with `#!/usr/bin/env node` and POSIX `0o755` for `bin`), and `tsc -p tsconfig.build.json --emitDeclarationOnly` succeeds for `lib-pure` and `lib-node` (`.d.ts` and `.d.ts.map` with inline sources).
    3.  `verifyBuiltPackages(tempDir)` passes (`publint` and `pnpm pack` across all three; `attw <tarball> --profile esm-only` on `lib-*`; staged `node_modules` ESM import on `lib-*`; and `#!/usr/bin/env node` shebang check + direct starter `bin` CLI execution test).
    4.  Negative runtime-boundary assertions confirm that `'fs'` or `node:path` imports in `lib-pure` are rejected by `tsc`, `eslint`, and Vite `build` (`resolveId`), and that `window` or `process` global usages in `lib-pure` are rejected by `tsc` and `eslint` (`no-undef`).
- **Rationale**: Validates every profile end-to-end with dynamic root config/node_modules reuse and explicit cross-package topological builds without committing stub packages under `packages/*`, keeping routine `pnpm check` pushes concise.

#### 21. Root `package.json` & `vitest.config.ts` Finalization (`--passWithNoTests` Removal) (Modify)

- **Type / Scope**: Test Gate Strictness
- **Proposed Changes**: Once Item 19 exists, remove `--passWithNoTests` from root `package.json` `test:run` (`vitest run`) and remove `passWithNoTests: true` from `vitest.config.ts` so an empty test run exits non-zero.
- **Rationale**: Eliminates empty test runs passing silently once test suites are present.

#### 22. `.husky/pre-push`, `commitlint.config.mjs`, `.vscode/launch.json`, `README.md` (Modify; `.husky/pre-commit` Unchanged)

- **Type / Scope**: Git Hooks, Commit Scopes, IDE Debugging & Documentation
- **Proposed Changes**:
  - `.husky/pre-commit`: leave unchanged (`pnpm exec lint-staged` and `pnpm run typecheck` already cover nested targets and root/workspace typecheck).
  - `.husky/pre-push`: run `pnpm run check` (enforcing format, lint, typecheck, workspace conformance, and unit/conformance tests while keeping `pnpm test:e2e` outside `pre-push`).
  - `commitlint.config.mjs`: update prompt `scopes` to `['desktop', 'main', 'preload', 'renderer', 'packages', 'scripts', 'tools', 'config', 'deps']`.
  - `.vscode/launch.json`: update `Debug Main Process` `cwd` to `${workspaceFolder}/apps/desktop` and `runtimeExecutable` to `${workspaceFolder}/apps/desktop/node_modules/.bin/electron-vite` (and `.cmd` on Windows); update `Debug Renderer Process` `webRoot` to `${workspaceFolder}/apps/desktop/src/renderer`.
  - `README.md`: update setup, monorepo directory layout, `pnpm new:pkg` usage, `pnpm check`, `pnpm test:e2e`, `pnpm build`, and `pnpm verify:packages` commands.
- **Rationale**: Keeps Git hooks, VS Code debugging, commit prompts, and project documentation synchronized with the migrated workspace layout.

### Final Verification Plan

- **Dependency Installation & Hoist Verification**: Run `pnpm install` from repo root without `shamefully-hoist=true` and confirm `apps/desktop` `postinstall` (`install-electron && electron-builder install-app-deps`) completes with exit status 0.
- **Static Analysis, Conformance & Linting**: Run `pnpm run format:check`, `pnpm run lint` (0 warnings), `pnpm run typecheck` (root, `apps/desktop` `node`/`preload`/`web`, and any `packages/*`), `pnpm run check:workspace`, and `pnpm run verify:packages`.
- **Unit & Fixture Integration Tests**: Run `pnpm run test:run` (without `--passWithNoTests`, verifying `tests/workspace-conformance.test.ts`) and `pnpm run test:e2e` (verifying `tests/scaffold-e2e.test.ts` passes across `lib-pure` and `lib-node` via `vite build`, `tsc --emitDeclarationOnly`, `publint`, `attw <tarball> --profile esm-only`, `pnpm pack`; `bin` via `vite build`, `publint`, `pnpm pack`, shebang + POSIX `0o755` header, and CLI execution; and negative boundary checks).
- **Desktop Build & Packaging**: Run `pnpm run build` and `pnpm run build:unpack`, verifying `typecheck:dist`, CJS `apps/desktop/out/preload/index.js` without `node:module` shims, an unpacked desktop bundle from `electron-builder --dir` on the empty-`packages/*` baseline, and `npx asar list` confirming `electron-updater` in `resources/app.asar` inside the unpacked desktop bundle.
- **Publish Safety Check**: Run `pnpm -r ls --depth -1 --json` and `pnpm -r --dry-run publish` to verify `"private": true` on root and `@developer-toolbox/desktop` causes both to be skipped, leaving only `packages/*` eligible for publishing.

---

<!-- Provenance: Indicates initial structural drafting via Elephant-Goldfish Model (EGM). -->

_Drafted with Elephant-Goldfish Model (EGM)_
