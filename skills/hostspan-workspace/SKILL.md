---
name: hostspan-workspace
description: Use HostSpan to read or edit a connected workspace, run commands, recover output after a disconnect, or operate an enabled desktop.
---

# Work through HostSpan

Use the requested connection and its persistent `target_id`. Resolve an unfamiliar target with `target_list`. Use target-relative paths for files and `cwd`. Check the selected target's capabilities before changing it.

## Files

Narrow the search with `file_search`. For paged `file_read`, carry the byte cursor and file hash forward. Use the current SHA-256 as `expected_sha256` in `file_patch`. Dry-run multi-file changes. If a file changes, reread the affected part and preserve the user's edits.

## Commands and recovery

Use `process_start` with explicit argv and working directory. Give each new mutation a fresh UUIDv7 idempotency key. When retrying the same request after an uncertain response, retain its key and arguments.

Save the process ID and both output cursors. Resume with `process_poll`. If the ID is missing, use `process_list` to find the original job. Check exit status and drain remaining output. Report gaps or expiry instead of rerunning a command to recover missing text. Cancel only jobs owned by this task.

## Desktop

Use file and process tools for work that needs no screen. For a GUI task, check `system_status` and the caller's computer scope first. If screen access is disabled or unsupported, skip `computer`. Leave the setting unchanged unless asked to change it.

Use the original session ID while waiting for OS consent. Respect a denial, lock or ended session. Base input on a fresh observation and verify the result on screen.

## Finish

Check the result the user requested. For a deployment, distinguish the installed version from the running version. Keep credentials and private output out of reports.
