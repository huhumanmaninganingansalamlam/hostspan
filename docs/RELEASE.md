# HostSpan release notes

Entries describe versioned behavior. Publication is established by the corresponding Git tag and GitHub Release; notes alone do not prove publication.

## 0.14.0

- Start the Windows desktop daemon reliably after user login: cold logins allow up to 180 seconds for startup, avoid a blocking failure dialog, and retry a daemon that exits before its listen address is ready. A real Windows VM reboot verified automatic Session 1 startup with no failure modal.
- Discover the live Linux graphical session environment when opening desktop control, so a daemon started before graphical login can request Wayland portal consent instead of reporting an unsupported session. Unresolved sessions still fail closed with diagnostics.
- Refine the desktop activity indicator with compact `HostSpan: Waiting`, `Ready`, `Viewing`, `Controlling`, `Done`, and `Interrupted` states, and show a nonactivating agent cursor ring at pointer actions. The cursor ring is visual feedback only; a pointer-capture or ring failure never turns already-dispatched input into an error.
- Let a local user interrupt an active desktop session: two Escape presses on macOS or Windows, or `SIGUSR1` to the Linux portal worker. The indicator shows `Interrupted` briefly and the session closes for a fresh consent cycle.
- The public MCP contract remains `hostspan-v3.5` with 12 tools. Configuration, database, scopes, and CLI exit codes are unchanged.
- Refresh test and packaging dependencies to patched releases (including `vite`, `glob`, `minimatch`, `tar`, `js-yaml`, `semver`, `hono`, and pnpm 12.10.0); `pnpm audit:all` reports no known vulnerabilities.
- Known limits: physical double-Escape was not exercised on real Windows/macOS hardware; Wayland global Escape is not implemented (only the Linux worker `SIGUSR1` hook); OS-level mouse/keyboard takeover detection is not implemented.

## 0.13.3

- Ignore a previous boot’s daemon PID file when the OS has reassigned the number to another process. Keep shutdown tied to the authenticated control channel.
- Recover a pending macOS Screen Recording grant during observation without changing the session ID. A denied request or an ended session stays closed to input.
- Match service commands to the selected systemd profile, including separate private and loopback services.
- Preserve completed file patch replay without storing the submitted diff in operation results. Allow shorter retention for completed results while preserving unresolved work.
- Update packaging dependencies for the supported desktop installers. The public MCP contract remains `hostspan-v3.5` with 12 tools.
- Separate tagged builds from publication. Require an OpenBao Transit Ed25519 signature over the nine package checksums, verified against the pinned public key before publication. See [Distribution](DISTRIBUTION.md) for the signing command and OS signing limitations.
- Omit desktop action hints for unsupported sessions, failed opens and callers without computer scope. Distinguish disabled, unsupported and closed sessions in the dashboard and CLI.

## 0.13.2

- Fix macOS login startup contention: when a user-owned HostSpan LaunchAgent already starts the selected daemon profile, the GUI no longer spawns the same daemon concurrently. Login-window status remains visible in the tray/dashboard.
- Avoid a stale, blocking macOS startup error popup for background login failures; report the issue via stderr and running daemon status rather than leaving an alert that can outlive later recovery. Manual start failures still remain visible.
- No changes to authentication, daemon data, user permissions, MCP toolset, or other platform startup paths.

## 0.13.1

- Eliminate the idle desktop tray's two-second polling loop. Refresh on demand, on dashboard visibility changes and at a bounded interval only while the dashboard is visible. Local daemon-control screen status no longer routes through the external `system_status` MCP handler, so its refresh does not append request/response audit rows or perform unrelated readiness probes. External MCP calls remain audited.
- Set operational JSONL and security audit JSONL to **at most 1 MiB each** with **zero rotated archives**; discard historical archive files and trim oversized active files on startup. Oversized individual events are replaced with redacted fixed-size diagnostics. Database audit retention defaults to **1,000 events** for new configurations. Existing explicit retention values are not silently changed by the source upgrade; operators who requested cleanup must update those values and delete their old audit rows.
- Keep the macOS tray responsive during delayed user-login startup, use a bounded 180-second startup window instead of a 20-second cold-boot cutoff, and report an actual subprocess exit promptly rather than masking an unavailable daemon. Existing OS permission decisions and settings remain unchanged.
- Upgrade transitive `@hono/node-server` to 2.1.8 and `hono` to 4.13.18 to resolve newly disclosed security advisories without changing MCP package interfaces or the fixed toolset.
- Packaging and distribution remain unsigned and unnotarized; see `docs/DISTRIBUTION.md`.

## 0.13.0

- Add scoped private MCP bearer tokens for separately operated nodes on approved protected private networks, including create/rotate/revoke, host/authority checks and explicit rejection of unprotected public no-auth binds. Public HTTPS/OAuth and loopback modes remain separate; existing tokens and profiles are not silently migrated.
- Preserve HostSpan-owned native/PTY process workers across daemon restarts where supported, expose process discovery and build identity in operator diagnostics, and change the default completed-output expiry for new or omitted settings to 24 hours. Explicit existing expiry values remain unchanged, and early eviction under pressure remains possible.
- Improve GUI-owned daemon startup on macOS and Windows, reject unavailable or locked desktop input, and clarify Computer Use screen-approval, available, viewing and controlling states with a persistent nonactivating 320×40 native indicator. On Linux XWayland, enforce an empty input shape so the indicator cannot intercept clicks.
- Fail closed when macOS screen-recording or accessibility authorization ends and when the GNOME portal stops screen sharing. Stale sessions cannot continue to observe or control; permission prompts and OS decisions remain user-owned. Acceptance used real macOS screen permission revocation and an owned AppKit click receiver, Ubuntu GNOME approval/stop-sharing and an owned GTK click receiver, and Windows interactive-session indicator/input lifecycle.
- Harden Linux distributable and installed file modes, including upgrades over previously writable directories, without following symlinks. Retain exact build identity and platform-installed CLI/PTY smoke in release qualification.
- **Distribution limitation:** Current GitHub Actions desktop installers are unsigned and macOS builds are not notarized. macOS Gatekeeper and Windows SmartScreen may warn or block launch. HostSpan never bypasses these OS protections; see docs/DISTRIBUTION.md. Linux desktop control requires the normal portal runtime; macOS 14+ requires screen-recording and accessibility grants; Windows requires the active interactive console.


## 0.12.0

- Keep computer-use OFF in new profiles and expose Save ON/OFF plus saved, applied, pending-restart and unknown status in the existing dashboard and CLI. Applying a change remains an explicit safe daemon restart; enabling never opens an OS consent dialog. File/process/terminal permissions stay separate, and existing explicit ON profiles are preserved.
- Show a nonfocusing, pointer-transparent activity indicator while desktop automation runs, then finish and hide it on return. Add physical letter keys and balanced Shift handling, keep slow capture replies on their original session, invalidate stale frame readiness after capture failure, and verify actual Windows pointer placement before click delivery.
- Add native macOS 14+ ScreenCaptureKit/CoreGraphics and interactive Windows GDI/SendInput desktop helpers to the existing computer session, observation and input-replay lifecycle. Keep OS permission and Windows Session 0 restrictions explicit.
- Bundle the universal macOS helper in native desktop packages and CLI packages built on macOS. The Linux-built portable CLI does not include that helper; the normal macOS desktop package provides Mac computer control. Guest loopback MCP can be carried through existing private-IP SSH without changing non-loopback OAuth requirements.
- Preserve safe capture failure diagnostics through standalone observation and post-input capture, including source buffers, GStreamer state and EOS. The recurring shared Wayland no-frame cause remains unconfirmed.

## 0.11.4

- Keep human portal screen selection pending for the existing desktop session until the OS responds, the caller closes it or the worker ends. Remove the local consent expiry and parent open watchdog; capture and input deadlines remain bounded.
- Distinguish real portal response codes from local setup timeouts in desktop failures and existing audit diagnostics. Preserve caller-close cleanup, OS cancellation/revocation and input replay protection.

## 0.11.3

- Correlate desktop requests with the verified OAuth client or local caller, session, observation, numeric pointer controls and delivery/replay outcome in the existing audit store. Record text byte counts without storing typed text, key content, screenshots or credentials.
- Preserve the selected monitor node and coordinate geometry in durable input receipts. Desktop control remains monitor-scoped; foreground window and individual project identity behind a shared OAuth client remain unavailable.

## 0.11.2

- Correlate rejected bearer authentication and OAuth token exchange outcomes with request IDs. Record granted scopes after successful exchanges and required/granted supported scopes on authorization failures without recording credentials or token values.
- Preserve existing scope enforcement, normal consent and refresh behavior. Client approval cards and OS desktop consent remain separate from server authentication diagnostics.
- Update only compatible transitive lockfile resolutions: fast-uri 3.1.9/4.2.3 and build-time undici 6.29.1/7.30.1, fixing the advisories reported by qualification audit without major upgrades or exclusions.

## 0.11.1

- Update Zod 4.6.5 to 4.6.6 for GHSA-mrhx-c7xc-m3w5 and Electron 44.5.0 to 44.9.1 for GHSA-jr5w-w6x2-84p9, using official fixes within the existing major versions. Resolve the actual dependency paths without audit exclusions.

- Declare per-tool OAuth scopes in the supported MCP descriptor metadata and return `mcp/www_authenticate` challenges when an existing grant lacks authority. ChatGPT can discover `computer` and request normal reauthorization instead of receiving only a generic scope error.
- Preserve already granted supported scopes in the requested consent set. Existing tokens, target/OS denials and process/desktop dispatch checks remain enforced; metadata refresh and user consent are still required.
- Tool names and input schemas retain `hostspan-v3.5`; the digest now covers auth metadata. OAuth linking, OS screen selection and actual desktop operation are separate acceptance steps.

## 0.11.0

- Add read-only `process_list` in `hostspan-v3.5` to recover owned execution IDs by target/cwd without restarting work. Return explicit output-drain/expiry and spawned-command exit semantics in process snapshots.
- Add lossless Unicode-safe byte continuation and optional SHA-256 consistency checks to `file_read`. Line reads remain available; byte-capped lines can resume at `next_byte` without losing their tail.
- Correlate argument validation and OAuth scope denials with request IDs. Record bounded read ranges, returned bytes, process output loss and desktop actions without logging file bodies, commands, environment values or images.
- Report daemon host identity, granted OAuth scopes and the actual desktop backend scope. SSH targets and Android display numbers do not imply GUI control; client-side tool visibility/approval cards remain owned by the client.
- Update MCP server to 2.3.0, Fastify to 5.12.6, Hono to 4.13.11, Vitest to 4.1.12/Vite 7.3.7, and Electron to 44.5.0 for published security fixes. Keep per-request MCP server creation and bind bearer validation to the configured resource. Bound schema validation to 10,000 aggregate input elements as recommended by GHSA-46jr-4wx8-v453; the existing Fastify 1 MiB HTTP body limit remains.
- Config/state formats and permissions are unchanged. Refresh client tool metadata after a planned upgrade; do not replace a running daemon while its native jobs are active.

## 0.10.2

- Invalidate desktop sessions immediately when the OS stops sharing, including during capture. Reopening requests fresh consent instead of returning a closed session as ready. Delivered and uncertain inputs remain protected against replay.
- Keep portal signals responsive while waiting for a screenshot; retain the existing capture deadline.
- Initialize the granted virtual keyboard before the first observation so keyboard-less Wayland test desktops can deliver their first input to GTK clients.
- Actual isolated GNOME qualification covered GTK3 input/click results and GTK4 multi-line Korean, accented text, emoji and tabs (43 characters / 51 UTF-8 bytes), plus sharing revocation and recovery. This does not qualify Windows/macOS/X11 GUI or change OS consent requirements.

## 0.10.1

- Make desktop control discoverable with `computer status|enable|disable` in the local CLI and a dashboard section. Configuration changes never restart the daemon automatically; saved configuration and live OS consent remain distinct.
- Recover the existing desktop session when `computer.open` is repeated. Report consent progress, capture/input outcomes and concrete next actions; retain uncertain input without replaying it.
- Present concise desktop messages in MCP text content while preserving identifiers and recovery arguments in structured content. Failed consent can be opened again; observation failure after input calls for observation only.

## 0.10.0

- Add `computer` in the versioned `hostspan-v3.4` contract. Existing file/process tools retain their input semantics; tool counts describe a version and are not a product ceiling.
- Connect Linux Wayland screen observation, pointer/keyboard input and PNG MCP image responses through the user's RemoteDesktop/ScreenCast portal session. Requires explicitly configured desktop control and `hostspan.computer` for remote OAuth callers. The OS screen selection/consent remains authoritative.
- Paste exact UTF-8 text through the consented Clipboard portal rather than sending text through the current IME. This replaces clipboard content without reading prior content. Report unsupported clipboard access explicitly.
- Serialize desktop actions and retain durable input receipts. Do not resend ambiguous or delivered input when observation fails; obtain another image to verify application state.
- Native local qualification observed a real owned GTK window, pasted `HostSpan 한글 END-20261013` (28 UTF-8 bytes), clicked its button and verified the rendered result. Windows/macOS/X11 GUI backends and signing/notarization are not implemented or newly qualified by this change. Existing cross-platform terminal/core qualification remains required.

## 0.9.5

- Preserve UTF-8 input across initial and subsequent writable raw-attach chunks, including normal EOF, with one decoder per connection. Authentication, writable-owner generation checks, JSON input and the fixed `hostspan-v3.3` 10-tool contract are unchanged.

## 0.9.4

- Resolve Linux tray login autostart within `XDG_CONFIG_HOME`, keeping `~/.config` as the default when unset. Read, create and remove the entry in the same config directory; existing user settings and running services are not rewritten.

## 0.9.3

- Include the earlier unpublished candidates below; their immutable tags are preserved.
- Read only the spool index's committed ranges during concurrent output capture. Do not mix a prior indexed prefix with a newer on-disk tail and skip live output bytes. Writer-start recovery still recovers crash remnants.
- The `v0.9.2` retry failed the unchanged daemon-restart PTY assertion before publication; this candidate fixes that reproduced output-read race without increasing timeouts or weakening the assertion.

## 0.9.2 (unpublished candidate)

- Include the 0.9.1 changes below. Both earlier immutable candidates remain unpublished.
- Compute the isolated CLI fixture's exact tarball build allowance from the OS-canonical install directory, matching pnpm's identifier when Windows uses a short path alias. Only that reviewed HostSpan artifact and the existing native dependencies are allowed.

## 0.9.1 (unpublished candidate)

- Include the 0.9.0 changes below. The immutable `v0.9.0` candidate was not published because Windows installed-CLI qualification rejected HostSpan's new postinstall script.
- Drain pending Unix PTY bytes through actual nonblocking reads before cleanup; confirm output completion only after a kernel 0-byte read or EIO. Keep the original forced-cleanup timeout and final-output assertion.
- Permit only the reviewed HostSpan postinstall alongside the existing native dependencies in the isolated CLI qualification prefix; other dependency scripts remain subject to explicit approval.

## 0.9.0 (unpublished candidate)

- Keep recent native/PTY output in a shared bounded rolling spool; report retention gaps while preserving cumulative stream cursors and independent readers. Output capture continues after the retained payload budget fills.
- Record acknowledged PTY input delivery separately from output observation so observation failures do not cause input replay. Finalize proven pre-delivery failures and persist confirmed cancellation independently of output observation.
- Return available native process output without an unnecessary wait; preserve independent cursors and UTF-8 boundaries.
- Preserve final Unix PTY output under slow capture by servicing pending reads before the native backend's forced close, without increasing its timeout.
- Start the configured daemon once on tray login launch and preserve explicit Linux Ozone launch selection. Manual tray opening and status refresh respect a stopped daemon.
- Classify patch rejections with bounded diagnostic reasons without recording patch contents.
- Existing live workers retain their original output policy; new processes use rolling retention. Previously discarded output cannot be recovered.
- Identify the changed retention behavior as `hostspan-v3.3`, still exactly 10 tools; digest `sha256:c0d02387bccf2dd9aad5ab92ba4bf93574484a8662d99ddc6fc0593c07da3a7f`. Refresh MCP client metadata after upgrading.

## 0.8.2 release

- Align native and PTY per-target concurrency defaults at 16 from one shared default. Update example configurations; existing explicit settings must be updated and the daemon restarted to change live capacity.
- Check new process capacity before accepting an idempotency key. Saturation returns retryable `SERVER_BUSY` without permanently recording an unstarted operation as failed; identical retries can start once capacity frees. Existing accepted operations still replay while capacity is full.
- Record the native OS PID before a nonblocking start returns, so immediate cancellation stops the process instead of losing its launch identity.
- The shared admission path covers native execution, PTY sessions, and retained-output capacity. The active `hostspan-v3.2` contract still has exactly 10 tools and the same hash; the database schema is unchanged.

## 0.8.1 release

- Preserve collected search results when a single ripgrep JSON record exceeds the bounded reader buffer; report partial results with `truncation_reason: backend_output` instead of failing the entire search. Apply the same record boundary regardless of pipe chunking.
- Determine search truncation from omitted results, not total backend metadata bytes. Complete empty searches remain complete even with a small response budget.
- Keep ordinary branch CI free of CLI/desktop packaging; PRs check native packaged runtimes and release workflows build installers.
- Public MCP `hostspan-v3.2` 10-tool contract/hash, configuration and database schemas are unchanged.

## 0.8.0 release

- Share native/PTY admission and durable launch bookkeeping; derive reserved capture capacity from active process records instead of maintaining a second in-memory ledger. PTY response-observation failures no longer mark a live process as failed, so identical retries and cancellation retain the same durable execution.

- Separate execution lifetime from response and capture budgets. `process_start` no longer supplies an implicit 30-second deadline; explicit `deadline_ms` and `process_cancel` still stop the process tree. New `process_start.max_bytes` bounds returned output independently of retained output.
- Filling `max_output_bytes` stops storing output, not the native or PTY process. Retained output remains bounded and readable; live human PTY attachments continue receiving output. `output_budget.scope` is now `retained_output`.
- Remove obsolete exec-profile fields: `default_deadline_ms`, `max_deadline_ms`, `default_output_bytes`, and `max_output_bytes`. Remove these four keys from existing `exec_profiles` before starting the new version; preserve target configuration and credentials. Do not remove the separate tool or terminal capture settings. No database migration is required.
- Consume ripgrep search results incrementally and stop at the requested response budget instead of buffering the full search. Clarify durable idempotency keys and per-process byte cursors; audit failed cursor requests with bounded diagnostics.
- Intentional public contract update to `hostspan-v3.2`, still exactly 10 tools; digest `sha256:026c4c60fbd4d556464fb867148c5dd190fd0e3d67b0787faa6c0a71b291c60f`. Refresh MCP client metadata after upgrading.

## 0.7.1 release

- Preserve the user's filesystem view and normal OS-authorized privilege transitions in generated systemd units by removing `PrivateTmp` and `NoNewPrivileges`. Existing Linux installations must regenerate the unit with the updated CLI (`hostspan service install --config <path>`) and restart the service after reviewing active work.
- Unify native and PTY environment inheritance, preserving host variables and explicit caller overrides without per-command or environment allowlists. Do not implicitly pass Electron's internal `ELECTRON_RUN_AS_NODE` bootstrap flag to user programs.
- Honor configured file exclusions instead of hiding directory names unconditionally. Allow valid blank-line and match-all searches within the existing result, deadline and concurrency budgets. Keep only the requested page of file-list result objects in memory.
- Report workspace readiness against the running daemon's target snapshot; recover native processes even when PTY is disabled. Defer recovery and retention until runtime activation.
- Preserve the active daemon's control socket/token when another instance starts; make status queries read-only and consolidate shutdown without masking termination errors. Audit-store construction no longer deletes history.
- Save only explicitly selected workspace capabilities; selecting `terminal` no longer silently adds `exec`. Existing configs are not rewritten.
- The public `hostspan-v3.1` 10-tool contract/hash and config/database schemas are unchanged. GUI computer use remains future scope.

## 0.7.0 release

- The retired full-authority OAuth `hostspan` scope is no longer accepted. Existing clients using it must authorize again with one or more granular scopes; omitting `scope` grants `hostspan.read`.
- Refresh tokens preserve or narrow existing granular authority and cannot return to the retired scope.
- Remove the retired `git` target capability, Git queue settings, and legacy exec-profile fields (`policy`, `allowed_programs`, `env_allowlist`) before upgrading. The 0.7.0 config loader rejects these fields and does not rewrite config files.
- The public MCP contract remains `hostspan-v3.1` with exactly 10 tools and toolset hash `sha256:adcd8ec1b5643dd1b0d4bcaf311d23560786ae33b5515777483ce5968e247a9f`. The durable database schema is unchanged.

## 0.6.0 published release

- Native `exec` no longer uses per-program or environment-variable allowlists. `restricted` profiles are rejected; legacy `policy`, `allowed_programs`, and `env_allowlist` fields are ignored in memory and remain in the config file. Remove them before upgrading to 0.7.0.
- The 0.6.0 loader still accepts and ignores the retired `git` target capability and Git queue fields from 0.5.0. Remove them before upgrading to 0.7.0.
- Target `exec` capability, OAuth authority, and process resource limits remain in effect.
- The public MCP contract remains `hostspan-v3.1` with exactly 10 tools and the same toolset hash as 0.5.0. The database schema is unchanged.

## 0.5.0 published release

- Public MCP contract: `hostspan-v3.1`, exactly 10 tools, with `git_changes` removed.
- Toolset hash: `sha256:adcd8ec1b5643dd1b0d4bcaf311d23560786ae33b5515777483ce5968e247a9f`.
- The dedicated Git inspection runtime, queue, status output, and new-workspace Git capability selection are removed. Existing config files containing the old `git` capability or Git queue fields still load; that capability is ignored at runtime.
- `file_patch` still supports the optional `git_diff_check` validator. Explicit process execution can still run Git when the target's exec authority permits it.
- The database schema, process lifecycle, OAuth scopes, and remaining tool input schemas are unchanged. Refresh MCP clients after upgrading because the public tool list and hash changed.
- Published as the stable `v0.5.0` release from commit `5dc1f1f`.

## 0.4.0 published release

### Release contract

- Version: `0.4.0`
- Toolset: `hostspan-v3`
- MCP protocol target: `2026-07-28`
- Qualified core platforms: Linux x64 (Ubuntu 24.04 LTS / WSL2), native Windows x64, and native macOS x64
- Client target: ChatGPT Web Developer Mode
- Transport: loopback HostSpan + OpenAI Secure MCP Tunnel; optional user-managed HTTPS reverse proxy/ingress

### Included

- immutable 11-tool MCP registry and stable toolset digest
- persistent explicit `target_id` routing
- atomic config writes and target registry
- canonical guarded list/read/search with ripgrep degradation reporting
- SHA-256 guarded dry-run/apply patch, validators, journal, and startup recovery
- deterministic bounded Git status/diff wrapper
- one durable process lifecycle for native and HostSpan-owned PTY interactive processes
- `process_write` for PTY stdin/control keys/resize while retaining `process_poll` and `process_cancel`
- daemon-independent PTY session workers with authenticated local IPC and local human read-only/read-write attach
- PTY session reconciliation across HostSpan daemon restart
- native Windows ConPTY interactive sessions and Job Object-backed non-interactive process-tree control
- Windows guarded file read/replace parent pinning through native directory handles plus private DACLs for HostSpan config/state
- process-group/job deadline/cancel, UTF-8-safe process-output byte cursors, bounded UTF-8/UTF-16 file reads, idempotent submission
- SQLite WAL operation/process/transaction/audit state
- native exec policy with bounded exec-only allowlists, terminal-authority parity, and output/deadline/concurrency limits
- bounded JSONL rotation, redaction, short output retention, spool quota eviction, idempotency-result compaction, support export
- doctor/smoke/status/admin/service commands
- ChatGPT Refresh/tunnel/troubleshooting documentation
- configurable loopback/specific-IP/wildcard bind with fail-closed Host allowlists for reverse-proxy/LAN/container deployments
- built-in OAuth authorization-code + PKCE S256 for all non-loopback serving
- RFC 9728 protected-resource metadata, authorization-server discovery, and public-client registration compatibility
- hashed durable OAuth codes/tokens, short access-token TTL, rotating refresh tokens, approval-secret rotation/revocation
- MCP-SDK-compatible OAuth issuer/endpoint/scope surface proven against ChatGPT Developer Mode
- bounded overload admission: 128 in-flight MCP requests by default, bounded ripgrep concurrency/queue, retryable `SERVER_BUSY`
- lightweight cached runtime backend probes; full SQLite integrity checks remain in `doctor`
- audit history bounded by age and `max_audit_events` (500,000 by default)
- detached `hostspan daemon start|stop|status` management
- optional Electron tray/dashboard for daemon start/stop/restart, Doctor health, active work, workspace add/remove, login autostart, recent calls, and PTY attach
- desktop first-run initialization: a fresh tray install creates the standard default config if none exists, without overwriting existing config
- original MCP gateway/bridge vector branding with dedicated small-size tray artwork and deterministic PNG/ICO/ICNS generation
- Electron Builder packaging for Linux x64 AppImage/deb, Windows x64 NSIS/zip, and macOS arm64/x64 DMG/zip
- platform-aligned packaged runtime verification: version/SQLite/bundled-ripgrep/PTy/full-workflow smoke on native Linux, Windows, and macOS, including HostSpan `tty=true` lifecycle
- release-matrix installed-artifact verification: silent Windows NSIS installation and macOS DMG mount/copy followed by the same runtime smoke before artifacts are uploaded
- pinned `hostspan-v3` public toolset hash plus 100-exchange stability verification
- tag-gated GitHub Actions release builds with main-ancestry/version verification, portable CLI tarball, checksums, prerelease classification, and immutable GitHub Release publication
- four-platform native CI core/runtime smoke on Linux x64, Windows x64, macOS arm64, and macOS x64

### Explicitly excluded

Multi-host routing, GUI/browser computer-use, LSP/CodeGraph, MCP aggregation, scheduler, and an OS sandbox. The small tray/dashboard is a local management surface, not computer-use automation.

### Known distribution and operations work

- configure Windows Authenticode and Apple Developer ID/notarization secrets for signed public downloads;
- extend soak duration beyond the current functional/concurrency/recovery evidence for production-style multi-day steady-state measurement.

These items affect signed distribution and long-running operations. The core and packaged-runtime gates cover Linux x64, native Windows x64, native macOS x64, and native macOS arm64 on their matching CI/release runners.

### Contract and state policy

`hostspan-v3` exposes the fixed 11-tool durable PTY lifecycle. Its approved public toolset hash is pinned in the contract test, so a schema/description/annotation change cannot silently retain the v3 contract. Refresh the ChatGPT app after upgrading server versions.

`0.4.0` includes bounded Git inspection and process-output admission, stricter desktop IPC and terminal authority, granular OAuth scopes, durable approval requests, and PTY runtime ownership fencing with reliable human attach. The public `hostspan-v3` toolset and database schema remain unchanged. A maintenance pass also removes duplicate workspace capability logic, repeated spool/config reads, redundant admin queries, and repeated audit/Git scans.

`0.3.0-alpha.6` is the post-alpha.4 hardening baseline. It closes the audited late-line read (with a bounded 64 MiB line-scan ceiling), natural PTY slot reclamation, output-drain/termination recovery, runtime-reference cleanup, patch DB/journal crash-window, retention/quota, Windows ACL/path pinning, staged/rename Git summary, worker command-resolution, read-only diagnostic, and release-immutability gaps without changing the `hostspan-v3` MCP contract. Alpha.6 also fixes Darwin directory enumeration on native Apple Silicon by decoding the 64-bit `dirent` ABI rather than Intel's compatibility layout; the immutable alpha.5 tag exposed that failure in the hosted arm64 core gate and was not repointed.

Config schema remains version 1 with `terminal.backend: pty` as the only interactive backend. The durable database schema is version 5. Alpha.5 intentionally starts a fresh durable-state generation rather than interpreting older schema 1–4 databases: an unsupported schema is rejected without mutation instead of being migrated or guessed. SQLite runs in WAL mode.

Operation-result retention compacts large result/error payloads while preserving the idempotency-key tombstone, so expiration never turns an old side-effect key into permission to execute the side effect again. Completed process output/session artifacts are TTL-bounded and the retained spool budget evicts the oldest completed output before admitting unbounded growth. Redundant terminal process/patch detail rows are removed only after the associated artifacts are gone and the durable operation tombstone has been compacted.

### Release gates

Before publishing this release:

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm audit:all
pnpm package:smoke
pnpm desktop:make
pnpm desktop:smoke
hostspan doctor
hostspan smoke --target <approved-test-target>
```

Also verify local MCP Inspector compatibility where available. ChatGPT Web end-to-end validation may depend on external Developer Mode/Secure MCP Tunnel availability; a client-side block with no HostSpan request trace is a compatibility incident rather than a HostSpan release blocker.
