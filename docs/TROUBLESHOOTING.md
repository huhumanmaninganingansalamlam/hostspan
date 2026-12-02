# Troubleshooting

## `file_read` says `file_read_scan_limit`

`file_read` can seek to later line ranges without making `max_bytes` a scan limit, but one request will not scan more than 64 MiB just to locate a line. Use `file_search` to find the relevant symbol/text first, then request a narrower line range. This bound is intentional and prevents a single read from turning a very large/minified file into unbounded local I/O.

## App is not visible in ChatGPT

1. Run `hostspan doctor` and fix any `fail` checks.
2. Confirm HostSpan is listening on `127.0.0.1:39393` and `/readyz` is ready.
3. Confirm the Secure MCP Tunnel client is running and points to `http://127.0.0.1:39393/mcp`.
4. Recheck the tunnel endpoint configured in ChatGPT Developer Mode.
5. Use the app Refresh action after HostSpan/tunnel changes.

## Tools are missing or stale

Run:

```bash
hostspan print-toolset
```

HostSpan 0.11.0 advertises the 12-tool `hostspan-v3.5` contract, including `computer` and `process_list`; ten tools described v0.9.5, not a permanent limit. Target permissions never remove a tool from `tools/list`; a disallowed call returns `SCOPE_DENIED`. If ChatGPT still shows older cached tool metadata after upgrading, Refresh the app before debugging the server.

## Only read-only tools appear in one ChatGPT conversation

First compare `hostspan print-toolset` with the tool schemas actually injected into that conversation. If HostSpan advertises its complete versioned registry but `file_patch`, `process_start`, `process_write`, and `process_cancel` are absent, the filtering occurred in the ChatGPT app/action-permission or conversation tool-injection layer before a request reached HostSpan.

Compare the client tool schema with `system_status.advertised_tools` and `authorization.granted_scopes`. Refresh stale metadata after an actual upgrade. A missing/collapsed/expired client approval card is not a HostSpan permission decision; use that client’s original request record, without replaying a side effect. Missing retained server evidence alone does not establish which client state occurred.

Do **not** mark side-effecting tools as `readOnlyHint=true`, omit their real risk semantics to evade client controls, or hide all operations behind a misleading generic tool. These changes cannot guarantee client injection and would make confirmation/audit behavior less trustworthy.

## A call does not reach HostSpan

Use:

```bash
hostspan logs --follow
```

Correlate an existing request first. Transport records contain the parsed MCP method/tool; audit `request.aborted.stage` distinguishes `validation`, `authorization`, and `handler`. Errors include `request_id` in structured content. Client-side hidden tools or pre-dispatch approval refusals never enter the handler; establish the version and retained time window before interpreting missing events.

## A workspace was added or removed but MCP still shows the old target list

This is expected until the daemon restarts. HostSpan snapshots target and policy configuration at startup so one request cannot observe a partially reloaded authorization policy. The tray writes the config atomically and offers an explicit restart; after restart, `target_list` and `system_status.policy_epoch` reflect the new configuration.

Before restarting, review the tray warning. Active ordinary native processes are stopped by daemon shutdown. Durable PTY interactive sessions remain alive in their session workers and reconnect to the same `process_id` after startup.

## `file_search` fails

HostSpan requires ripgrep for search. `hostspan doctor` reports whether `rg` is available. If missing, the server remains available in degraded mode but `file_search` returns `SEARCH_BACKEND_UNAVAILABLE`.

Broad and match-all searches are supported. When a result budget is reached, search returns the collected records with `truncated: true` and a `truncation_reason`. An oversized ripgrep record also returns the collected results with `backend_output` truncation instead of discarding them. Backend metadata alone does not make a complete result truncated.

## `STALE_CONTENT`

The file changed after it was read. Re-read the file with SHA-256, generate a new patch against the observed content, and submit with a new idempotency key. HostSpan does not overwrite stale content.

## `IDEMPOTENCY_CONFLICT`

The same key was previously submitted with different arguments. Do not reuse that key. The original operation remains authoritative for that key.

## Process is `unknown`

`unknown` means HostSpan cannot prove whether a crash-boundary side effect occurred. It is intentionally not retried automatically and is never reported as success. Inspect the target and external side effects, then submit a deliberate new operation with a new idempotency key only after deciding that replay is safe.

## Process is `orphaned`

`orphaned` means a process group remained alive across daemon recovery but HostSpan lost normal stream ownership. `process_cancel` can still attempt process-group cleanup. If cleanup cannot be verified, the state remains non-success.

PTY-backed `tty=true` processes are different: a session worker owns the PTY outside the HostSpan daemon, so a surviving worker is reconciled back to `running` after daemon restart instead of being marked orphaned. Use `hostspan terminal list` to inspect locally.

## `process_write` says the process is not interactive

`process_write` only accepts a process created with `process_start(..., tty=true)`. The target must include the explicit `terminal` capability and `hostspan doctor` must report the PTY runtime available.

For local observation or takeover:

```bash
hostspan terminal attach --process <process_id> --read-only
hostspan terminal attach --process <process_id>
```

## Cancelled process appears to remain

Collect a support bundle and check the stored `pgid`, terminal state, signal, and reason. HostSpan sends SIGTERM to the process group, waits the requested grace period, then uses SIGKILL and checks group liveness. A group that cannot be proven gone is not marked cancelled.

## Unsupported HostSpan database schema

The current development line intentionally supports only the current durable state format. HostSpan does not guess or silently migrate an older `state.db`.

If Doctor/startup reports an unsupported schema, stop HostSpan and preserve that state directory before doing anything destructive. For a development machine where old state is disposable, point the new config at a fresh `server.data_dir` or archive the old HostSpan state directory and start clean. Do not overwrite the old database in place if you may need to inspect it later.

## Windows `config_acl` or `state_acl` fails

HostSpan's Windows config/secret files and durable state directory are expected to grant access only to the current Windows user and LocalSystem. HostSpan applies that DACL when it writes config/secrets and when the runtime or tray starts.

If Doctor still reports an unexpected principal, first start/restart the HostSpan runtime once so the owned paths can be hardened, then rerun Doctor. If the failure persists, the configured path may be on a filesystem/share that cannot enforce the required Windows ACL semantics; move HostSpan config/state to a user-owned NTFS location rather than weakening the check.

## `SERVER_BUSY` reports `process_output_spool`

HostSpan will not delete output for an active process just to admit a new process. If retained completed output cannot be evicted enough to bring `retention.max_total_spool_bytes` under its configured cap, new process output is rejected with retryable `SERVER_BUSY`.

Poll/read any output you still need, allow the configured output TTL to expire, or raise the local spool budget deliberately. Do not treat the quota error as a process failure that should be bypassed with unbounded logging.

## Server is alive but degraded

`/healthz` only means the daemon process is alive. `/readyz` means core config/database/tool registry are usable. `system_status.degraded=true` can indicate a non-core backend such as ripgrep is unavailable while other tools remain usable.

## Support bundle

```bash
hostspan support-export ./hostspan-support.json
```

The bundle includes versions, toolset hash, target aliases/capabilities, process lifecycle metadata, and recent audit events. It excludes target root paths, command argv content, and process stdout/stderr, and applies redaction. Review it before sharing.

## A target under /tmp differs between the shell and the daemon

Older generated systemd units enabled `PrivateTmp=true`, giving the daemon a different `/tmp` and `/var/tmp` from the user shell. Current units preserve the host filesystem view and do not impose `NoNewPrivileges` on child programs. No path-specific bind mounts are required.

After installing the updated CLI, run `hostspan service install --config <config-path>` to regenerate the unit and reload systemd. Apply it with a service restart after reviewing active work. Existing running services do not change merely because the source or CLI was updated. User-managed service overrides can still impose these restrictions; inspect `systemctl --user cat hostspan.service` if they persist.

While a daemon is running, CLI/dashboard target readiness requires its recorded startup target to be ready and match the current config and root identity. Creating a previously missing folder or changing target configuration requires restart before it is shown as ready. With the daemon stopped, readiness describes the configured local folder only.

## Repeated operation keys and process cursors

An idempotency key identifies one exact side-effect request across all targets and client sessions. Generate a fresh random UUIDv7 for each new operation; reuse it only for an identical retry, including the original arguments. Example UUIDs and counters restarted in a new conversation can collide with completed operations. `IDEMPOTENCY_CONFLICT` does not mean that the new command ran; do not delete the operation ledger to work around it.

Use each process response's `next_stdout_cursor` and `next_stderr_cursor` for that same process and stream. They are byte offsets, not string lengths. Cursors remain cumulative raw byte offsets after old output is evicted. A cursor behind retention resumes at the earliest retained bytes: `stdout_earliest_cursor` and `stderr_earliest_cursor` report the retained starts, and `stdout_dropped_bytes` and `stderr_dropped_bytes` report bytes skipped before this response; it does not jump to the newest end. A cursor beyond the available stream is rejected. Failed polls retain their process ID and requested cursor offsets in the audit trail without recording command/output contents.

## Bounded search results

`file_search.query` is a ripgrep regular expression. Escape metacharacters for literal source text; it is not a shell command or a file glob. The backend now consumes results incrementally and stops when the requested match/response-byte limit is reached, returning `truncated` results instead of failing because the full workspace's output exceeded a collection buffer. A single oversized backend record remains bounded, and a search that cannot reach its requested result limit before its deadline can still time out.

## Response budgets and process lifetime

`process_start.wait_ms` only limits response waiting. `max_bytes` limits output in that response (default 128 KiB); poll/write have their own response budgets. Neither stops the process. With `deadline_ms` omitted, the process has no implicit deadline; supply it only to request termination after that duration. `process_cancel` still stops the process tree.

`max_output_bytes` bounds the combined retained stdout/stderr payload (default 4 MiB, further bounded by available spool storage and the PTY capture setting). HostSpan removes older output segments to keep recording recent output without stopping execution. Segment eviction may leave some budget unused; filesystem metadata overhead is separate from the payload budget. `output_budget` reports currently retained bytes, not cumulative output or response size. Each reader keeps its own cursor; reading never consumes another reader's history. Human PTY attachments replay recent retained history and continue receiving live output. Redirect a command's full output to a target file when its complete history must be retained.

Existing output from older `stdout.bin`/`stderr.bin` spools remains readable. A surviving PTY worker from an older installation keeps its original capture policy; restarting only the daemon does not replace that worker. New processes use rolling retention. Finish or explicitly cancel an old session and start a new one to adopt the new policy; upgrades do not forcibly restart active sessions.

`process_write` records acknowledged PTY input delivery before observing output. A successful delivered write reports `input_delivered: true`; a later observation error carries the same flag in its details. Retry the identical request with the same idempotency key or use `process_poll` to observe output. Do not generate a new key to resend input merely because observation failed. An ACK confirms delivery to the PTY, not that the program completed the command. If delivery cannot be proven across a crash/connection boundary, HostSpan does not automatically resend it.

Before upgrading to 0.8.0, remove `default_deadline_ms`, `max_deadline_ms`, `default_output_bytes`, and `max_output_bytes` from each `exec_profiles` entry. These obsolete profile fields are rejected, not silently ignored. Keep `mode` and `max_concurrent_processes`; the tool request's `max_output_bytes` and `terminal.max_output_bytes` remain valid. Refresh MCP metadata for the new `hostspan-v3.2` contract (still 10 tools).

## Process concurrency

Native execution and PTY sessions each default to 16 concurrent processes per target. Existing configurations keep explicit values: set `exec_profiles.<name>.max_concurrent_processes` and `terminal.max_concurrent_sessions` to the intended capacity, then restart the daemon to apply them. Reaching capacity returns retryable `SERVER_BUSY` before accepting a durable operation. Retry the identical request with its original idempotency key after capacity frees; already accepted operations remain replayable while the target is full.

## Missing execution ID, SDK environment, or display mismatch

Use `process_list` for the intended target/cwd instead of inventing an ID or launching the command again. Set `active_only=false` for completed work. A wrapper exit 1 and an inner test receipt reporting exit 0 are distinct results: drain `process_poll` using returned cursors and read the reported result path. No execution ID exists for a client pre-dispatch denial.

A child inherits the daemon's environment plus explicit `process_start.env`, not the caller's login shell. Check required SDK/NDK tools in the authorized target environment and pass known required variables; an absent `ANDROID_HOME` and an absent NDK installation are different causes. HostSpan does not install SDKs or choose an Android display implicitly.

`system_status.backends.computer` describes this daemon's consented desktop session: Linux Wayland portal or native macOS/Windows (primary-display and OS-session checks). HostSpan does not offer arbitrary display enumeration, SSH desktop forwarding, Android display control, or foreground-window attribution. The intended display is not proof of the screen used: observe the granted or selected screen and verify the result after input. Correlate errors with that `computer` action and session.

On macOS, a screen worker started before a Screen Recording grant can still report `awaiting_consent`. When System Settings shows HostSpan is allowed, call `computer` with `action: "observe"` and the original `session_id`. Observation rechecks the current OS grant and refreshes the waiting worker. If it returns `connecting`, follow its `next_action` for the frame.
