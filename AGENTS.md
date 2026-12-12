# HostSpan repository map for coding agents

HostSpan is a modular TypeScript MCP gateway for explicitly authorized local targets and consented desktop control. **Current public contract:** `hostspan-v3.5`, 12 tools, Node.js 22+, package version `0.13.3`. The source and tests are authoritative.

## Open the right owner first

| Task | Code owner | Focused evidence |
| --- | --- | --- |
| CLI parsing / operator commands | [`src/cli/index.ts`](src/cli/index.ts), [`src/cli/commands/`](src/cli/commands/) | [`test/cli/`](test/cli/) |
| Server lifecycle, DB state, readiness | [`src/runtime/create-runtime.ts`](src/runtime/create-runtime.ts), [`src/runtime/runtime-state.ts`](src/runtime/runtime-state.ts) | [`test/acceptance/workflow.test.ts`](test/acceptance/workflow.test.ts), [`test/security/`](test/security/) |
| MCP auth, HTTP validation, trace | [`src/mcp/server.ts`](src/mcp/server.ts), [`src/mcp/authentication.ts`](src/mcp/authentication.ts), [`src/mcp/routes.ts`](src/mcp/routes.ts) | [`test/auth/`](test/auth/), [`test/exposure/`](test/exposure/), [`test/contract/`](test/contract/) |
| Target file reads and guarded patch | [`src/files/`](src/files/), [`src/targets/`](src/targets/), [`src/policy/`](src/policy/) | [`test/files/`](test/files/) |
| Durable native / PTY execution | [`src/processes/supervisor.ts`](src/processes/supervisor.ts), [`src/processes/recovery.ts`](src/processes/recovery.ts), [`src/processes/snapshot.ts`](src/processes/snapshot.ts) | [`test/process/`](test/process/), [`test/recovery/`](test/recovery/) |
| GUI consent, worker JSON-lines | [`src/computer/portal.ts`](src/computer/portal.ts), [`src/computer/worker-protocol.ts`](src/computer/worker-protocol.ts) | [`test/computer/`](test/computer/) |
| Electron tray, daemon owner, IPC | [`src/desktop/main.ts`](src/desktop/main.ts), [`src/desktop/bootstrap.ts`](src/desktop/bootstrap.ts), [`src/desktop/ipc-handlers.ts`](src/desktop/ipc-handlers.ts) | [`test/desktop/`](test/desktop/) |
| Local admin / durable storage / diagnostics | [`src/admin/`](src/admin/), [`src/state/`](src/state/), [`src/observability/`](src/observability/) | [`test/admin/`](test/admin/), [`test/observability/`](test/observability/) |

Read [Architecture](docs/ARCHITECTURE.md) for dependency direction and exact request/lifecycle diagrams. [Local operations](docs/OPERATIONS.md) owns CLI recovery and admin commands; [Security](docs/SECURITY.md) owns threat boundaries; [Distribution](docs/DISTRIBUTION.md) owns packaging; [ChatGPT](docs/CHATGPT.md) owns tunnel/OAuth/proxy setup; [Troubleshooting](docs/TROUBLESHOOTING.md) owns diagnostic recovery.

## Working on a change

Run `pnpm exec vitest run test/<area>` while editing. Follow [Contributing](CONTRIBUTING.md) for integration checks. The desktop build clears `out/`, so preserve any previous deliverables first.

- Keep the MCP contract, scopes and CLI exit codes stable across patch releases.
- Use the original operation key and process ID for recovery. Treat uncertain delivery as unresolved. Wait for process exit and stream drain before reporting success.
- Check the target's capabilities and the selected profile. Screen access requires an enabled, supported desktop and OS consent. When it is off, use file and process tools for non-GUI tasks. Leave it off unless the user asks to change it.
- Validate external messages before mutating state. Keep credentials, private output and screenshots out of logs and Git.
- Preserve unrelated work, rollback copies and original QA evidence. Keep generated binaries outside Git.
- For a requested release, follow [Distribution](docs/DISTRIBUTION.md) to sign and publish the tagged build. Report which installs and user flows actually ran.
