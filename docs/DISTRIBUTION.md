# Desktop distribution

HostSpan keeps the MCP server/tool contract separate from the optional Electron tray companion. Desktop packaging does not add, remove, or relabel MCP tools.

## Brand assets

The sole editable geometry source is `assets/brand/hostspan-mark.svg` (the controlled-span mark). The generator derives the checked-in previews:

- `assets/brand/hostspan.svg` — white mark on a `#2558D9` rounded tile;
- `assets/brand/hostspan-tray.svg` — the same path with `viewBox="8 8 48 48"`, black on transparency.

Generate derived assets with:

```bash
pnpm icons
```

The generator writes platform PNG, ICO, and ICNS files under `assets/icons/`. These binary derivatives are ignored by Git because CI regenerates them from the reviewed canonical SVG.

| Surface | Generated assets and selection |
| --- | --- |
| Application / installer | `app.png`, `app-16.png` through `app-512.png`, `app.ico`, `app.icns`; Electron Builder uses PNG on Linux, ICO on Windows, ICNS on macOS. |
| macOS menu bar | `hostspanTemplate.png` (16 px), `hostspanTemplate@2x.png` (32 px), black with `setTemplateImage(true)`; the OS supplies tint. |
| Windows tray | `tray-on-light.png` (`#151C2A`) and `tray-on-dark.png` (`#FFFFFF`), 32 px with 64 px `@2x` companions; `nativeTheme.shouldUseDarkColorsForSystemIntegratedUI` selects the system/taskbar theme, and `updated` refreshes the image. |
| Linux tray | `tray.png` (32 px), `tray@2x.png` (64 px), the same blue app tile. Electron's tray image path does not provide symbolic tint or a reliable panel theme signal. |

All variants preserve the canonical path. Missing or invalid tray assets produce an explicit startup error rather than an unrelated placeholder. Regeneration does not update installed apps or OS icon caches; installation and release are separate actions.

## Optional desktop-control runtime

Desktop helpers are included under CLI `dist/src/computer/` and unpacked beside Electron's ASAR. Linux uses `portal-worker.py` with host PyGObject/dbus-python, GStreamer/PipeWire and a user-session portal backend. macOS 14+ uses a bundled universal ScreenCaptureKit/CoreGraphics executable; building it from source requires Xcode's Swift toolchain. Windows uses `native-windows.ps1` in the logged-in user's desktop. CLI package smoke compares installed `portal-worker.py` and `native-windows.ps1` byte-for-byte with the candidate source. Desktop packaged smoke checks helper availability and the native close protocol without requesting screen access or sending input. macOS desktop packages and CLI packages built on macOS include the universal helper. The published Linux-built portable CLI does not include it; use the normal macOS desktop package for Mac computer control. See the README for activation, SSH forwarding and OS permission requirements. Packaging PASS does not imply interactive GUI permission or an observed input result.

## Local packaging

Build an unpacked application for the current platform:

```bash
pnpm desktop:dir
```

Build distributable artifacts for the current platform:

```bash
pnpm desktop:make
```

Artifacts are written to `out/`:

| Platform | Artifacts |
| --- | --- |
| Linux x64 | AppImage, `.deb` |
| Windows x64 | NSIS installer, `.zip` |
| macOS Apple Silicon | `.dmg`, `.zip` |
| macOS Intel | `.dmg`, `.zip` |

On Linux, Windows, and macOS, the packaged Electron executable can also run the HostSpan CLI through `ELECTRON_RUN_AS_NODE=1`; this is how the packaged tray starts/stops the durable daemon without requiring a second embedded runtime. Native Windows no longer delegates core operations to WSL2.

On first launch, the desktop app creates the normal HostSpan default config when it does not already exist. Existing config is never overwritten. This makes a fresh installer immediately able to render its tray/dashboard and lets the user add a workspace without first running `hostspan init` in a terminal.

The tray’s **Start at login** option registers the app for the current user and starts the configured daemon once when launched at login. Opening the tray manually does not restart a stopped daemon, and refreshing status never restarts it. Linux uses an installed systemd user service when available. Explicit Linux Ozone platform selection is preserved in the login entry; no platform is forced globally.

After creating an unpacked or distributable package, verify the package rather than only the source tree:

```bash
pnpm desktop:smoke
```

On a matching native host, the smoke script executes `dist/src/cli/index.js` from inside the packaged ASAR, checks the packaged version, opens packaged `better-sqlite3`, verifies bundled ripgrep, actually spawns a PTY through the packaged `node-pty` binding, runs the full HostSpan Doctor/workflow smoke, and exercises a real HostSpan `tty=true` start/write/resize/poll lifecycle. On Windows it additionally runs the Job Object probe. Cross-built Windows packages may still receive a static PE/ASAR/native-binding layout check when no native Windows runtime is available.

The Windows package-layout smoke can also be reproduced from Linux before tagging:

```bash
rm -rf out-win-cross
pnpm exec electron-builder --config electron-builder.yml --win dir --x64 --config.directories.output=out-win-cross
node scripts/smoke-packaged-cli.mjs --platform win32 --arch x64 --out-dir out-win-cross
rm -rf out-win-cross
```

The `--platform`, `--arch`, and `--out-dir` overrides are for static package validation. Full executable CLI/SQLite/PTY/Job smoke requires a matching native host runtime.

## Continuous integration

`.github/workflows/ci.yml` runs the complete core gate and dependency audit on branch pushes and pull requests across Linux x64, Windows x64, macOS Apple Silicon, and macOS Intel. Pull requests additionally run fresh CLI package smoke, unpacked Electron packaging, and packaged-runtime smoke on all four platforms, so native package regressions fail before merge. Direct `dev` pushes additionally run Windows fresh-prefix CLI package smoke before release promotion; other branch pushes and desktop packaging retain their existing conditions. Pull-request installer jobs additionally build Windows x64 NSIS and macOS arm64/x64 DMGs and run installed-runtime smoke in `RUNNER_TEMP` without publishing. The release workflow builds and validates all release artifacts before publication, and tag pushes do not trigger ordinary CI.

## Release build and signing

[The release build](../.github/workflows/release.yml) runs on a pushed version tag. To rebuild an unpublished tag, use `gh workflow run release.yml --ref vX.Y.Z`. The tag must match `package.json` and point to a commit on `main`. Update the package version, `src/version.ts`, the current version references in `README.md`, `AGENTS.md`, `CONTRIBUTING.md`, `docs/ARCHITECTURE.md`, `docs/MCP_V4_DESIGN.md`, and `.github/ISSUE_TEMPLATE/bug_report.yml`, and [release notes](RELEASE.md) together; `pnpm check:docs` verifies the canonical current-contract references. Keep published tags immutable.

After the native build and installed-package checks pass, the workflow retains the nine packages and a sorted `SHA256SUMS.txt` as Actions artifacts for 14 days. Tagging ends here. A separate [publish workflow](../.github/workflows/publish.yml) on `main` verifies the signature and hashes against those exact artifacts before creating the GitHub Release. Expired artifacts require a fresh build and signature. Tags with a hyphen produce prereleases.

### Configure the signing host once

Use an existing private OpenBao deployment with an Ed25519 Transit key at `transit/keys/hostspan-release`. Keep it non-derived and non-exportable. The signing identity needs only `update` on `transit/sign/hostspan-release`. Set `BAO_ADDR` and, for a namespaced mount, `BAO_NAMESPACE` on the signing host. Keep the private key in Transit and authenticate the local `bao` CLI through the operator's normal OpenBao login. GitHub Actions needs no access to the private network or OpenBao credentials.

Set the repository Actions variable `HOSTSPAN_RELEASE_PUBLIC_KEY` to the active key version's standard base64 `public_key` (32 bytes before encoding). Compare the SHA-256 fingerprint of the public key (SPKI DER) with a copy distributed independently by the maintainer. After rotation, update both the pin and the published fingerprint and retain old public keys for historical verification. A mismatched pin stops signing and publication.

### Sign a successful build

From a reviewed checkout with Node.js 22+, GitHub CLI and OpenBao CLI, fetch the current main and tag. Use the run ID printed in the release build summary.

```bash
git fetch origin main --tags
node scripts/sign-release.mjs sign vX.Y.Z RUN_ID
```

`sign` downloads only the manifest, checks the run, local tag, main ancestry and exact filenames, then signs via Transit and verifies locally. It never requests publication. For an approved release run `node scripts/sign-release.mjs publish vX.Y.Z RUN_ID` directly. This signs, verifies and dispatches publication in one command. Check the publish run and GitHub Release for the result.

### Verify a download

Compare the fingerprint printed by the first command with the one obtained independently from the maintainer. The bundled public key alone cannot establish trust. Use OpenSSL 3 and GNU Coreutils. Verify the manifest signature before checking files. For a single download, confirm that its exact filename appears in the signed manifest and in the successful checksum output.

```bash
openssl pkey -pubin -in hostspan-release.pem -outform DER | openssl dgst -sha256
openssl pkeyutl -verify -pubin -inkey hostspan-release.pem -rawin -in SHA256SUMS.txt -sigfile SHA256SUMS.txt.sig
sha256sum --check --ignore-missing --strict SHA256SUMS.txt
```

### OS signing status

Releases through v0.13.2 had no detached manifest signature from this workflow; starting with v0.13.3 the detached signature covers the download hashes. Windows Authenticode, Apple Developer ID signing and notarization remain unconfigured. SmartScreen and Gatekeeper can still warn. Local builds and ordinary CI require no signing credentials.

## Platform scope

Packaging and native-core support are separate claims:

| Environment | Current core status |
| --- | --- |
| Linux x64 / Ubuntu 24.04 | release-qualified core; Unix PTY + process groups |
| WSL2 | uses the Linux core; not native Windows qualification |
| Windows x64 | native core; ConPTY + Job Objects + private HostSpan DACL/state-path guard; full test/build, NSIS install, installed doctor/full smoke, packaged PTY lifecycle |
| macOS x64 | native core; full test/build, installed CLI doctor/full smoke, packaged PTY lifecycle, DMG/app runtime smoke |
| macOS arm64 | native core qualified on the matching GitHub runner; installed app workflow and PTY smoke also passed on a separate native Mac |

Packaging success must not be described as native-core security or process-recovery qualification.
