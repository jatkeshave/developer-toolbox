# Roadmap

Planned improvements and deferred work for **Developer Toolbox**. Each item lists why it is deferred and what prerequisites must land first.

## Platform Releases

### macOS Release

- **Scope:** `dmg` and `zip` builds for `x64` and `arm64`, followed by auto-updates.
- **Reason:** Unsigned macOS builds trigger Gatekeeper warnings ("app is damaged" or "unidentified developer", requiring users to run `xattr -cr`), and `Squirrel.Mac` auto-updates require a signed application bundle.
- **Prerequisites:**
  - Apple Developer ID certificate for code signing.
  - Apple notarization credentials configured in CI (`release.yml`).
  - Enable macOS auto-updates once signed builds are published.

### Windows Release

- **Scope:** `nsis` installer (deciding between a combined `x64` + `arm64` installer vs. separate architecture installers), `portable`, `msi`, and `zip` packages, followed by auto-updates.
- **Reason:** Unsigned Windows executables trigger Microsoft Defender SmartScreen warnings for end users.
- **Prerequisites:**
  - Authenticode certificate or Azure Trusted Signing configured in CI (`release.yml`).
  - Decide on combined vs. per-architecture NSIS installer packaging.
  - Enable Windows auto-updates once signed builds are published.

## Application Features & Security

### Third-Party Licenses in the About Dialog

- **Scope:** Render bundled dependency notices and the project's Apache-2.0 notice inside the in-app About popup.
- **Reason:** Third-party notices are currently generated as `THIRD_PARTY_NOTICES.md` and shipped alongside `LICENSE` in application resources (`extraResources`), not yet parsed in the renderer UI.
- **Prerequisites:**
  - Extend `scripts/third-party-licenses.mjs` to also emit a structured JSON output.
  - Update the About popup to display the Apache-2.0 notice and searchable/scrollable third-party attributions from that JSON.

### Electron Hardening

- **Scope:** Enable `sandbox: true` on renderer windows, enforce a strict Content Security Policy (CSP), and complete a `contextIsolation` audit.
- **Reason:** Sandboxed renderers require a CommonJS preload bundle and careful review of all IPC/CSP exemptions.
- **Prerequisites:**
  - Compile the preload script as CommonJS (CJS) so `sandbox: true` works cleanly.
  - Audit CSP directives and verify no dev/production assets require unsafe exemptions.
  - Review `contextIsolation` and `window.api` preload bridges across all domains.

## Distribution Channels

- **Scope:** Publish Linux packages to the Snap Store, Flathub (Flatpak), and the Arch User Repository (AUR); later add `winget` (Windows) and Homebrew Cask (macOS).
- **Reason:** Direct GitHub Releases cover initial Linux distribution (`AppImage`, `deb`, `rpm`, `pacman`, `tar.gz`, `snap`) without waiting on store reviews or external manifests.
- **Prerequisites:**
  - Snap Store publisher credentials and confinement/store approval for `snap`.
  - Flatpak manifest and Flathub submission.
  - AUR package (`PKGBUILD`) maintenance.
  - Signed Windows and macOS releases before submitting to `winget` and Homebrew Cask.

## Quality & Testing

- **Scope:** Add CodeQL static analysis, `axe` accessibility checks, visual regression tests, a bundle-size budget, Codecov coverage history, and ratchet global coverage thresholds to **70% lines / statements / functions** and **60% branches**.
- **Reason:** Initial CI establishes formatting, linting, typechecking, unit/component coverage gates (`60%` global / `80%` logic), and an Electron E2E smoke test; deeper static/a11y/visual gates build on top of that baseline.
- **Prerequisites:**
  - Expand component and integration test coverage toward the `70%` / `60%` global ratchet target (thresholds are only raised, never lowered).
  - Configure CodeQL workflow, Codecov integration, and Playwright/axe or visual snapshot baselines.

## Architecture

### Monorepo Migration

- **Scope:** Move the Electron desktop app into `apps/desktop` and extract shared pure/Node libraries and CLI tools under `packages/*`, as specified in [docs/designs/pnpm-workspace-monorepo.md](docs/designs/pnpm-workspace-monorepo.md).
- **Reason:** Keeps the initial release pipeline simple while the desktop feature set and CI/release automation stabilize at the repository root.
- **Prerequisites:**
  - Complete the workspace layout migration (`pnpm-workspace.yaml`, `apps/desktop`, `packages/*`).
  - Repoint CI and release workflow paths (`.github/workflows/ci.yml`, `.github/workflows/release.yml`), packaging configs, and scripts to `apps/desktop`.
