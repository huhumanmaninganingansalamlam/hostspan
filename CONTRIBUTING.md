# Contributing to HostSpan

HostSpan is a terminal-first MCP execution gateway. Current package `0.14.0` advertises 12 tools under `hostspan-v3.5`; `v3.3` and `v3.4` describe historical releases, not the current registry. The [architecture map](docs/ARCHITECTURE.md), [agent navigation](AGENTS.md) and source/tests are the current technical references.

Report vulnerabilities privately following [SECURITY.md](SECURITY.md). For public bugs, include the observed and expected result, reproduction steps, OS/runtime, version/build and a sanitized error/request ID **when available**; never paste tokens, private files, raw process output or unreviewed support bundles. Public GitHub issues cover user bugs and features. Internal implementation Tasks are tracked by the workspace repoctl records, not by a second GitHub Task issue template.

## Branch and release model

- Integrate reviewed changes on `dev` by pull request or fast-forward push. Preserve collaborators' history.
- Promote a tested candidate to `main` by squash-merging a pull request after the required checks pass. Include release notes, compatibility considerations and verification results.
- Tag a new version on `main` matching `package.json`. Keep published tags immutable. [Distribution](docs/DISTRIBUTION.md) covers signing and publishing. [Release notes](docs/RELEASE.md) describe each version.

## Local setup and verification

Use Node.js 22+, Corepack, pnpm 12.10.0 and the native prerequisites for the target operating system:

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm check
git diff --check
```

Run focused tests for changed boundaries before the full check, e.g. `pnpm exec vitest run test/process`. For a CLI/package change run `pnpm package:smoke`. For an Electron/package change run `pnpm desktop:dir` and `pnpm desktop:smoke` on the target OS. **The desktop build cleans `out/`**; preserve any valuable previous binaries first. CI runs native Linux x64, Windows x64 and macOS arm64/x64 jobs; see the exact current job names and gates in [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

A local Linux PASS does not imply native Windows/macOS GUI permission, installer, package signing or hardware QA. Record actual commands, outcomes, test skips and blocked external gates in the PR description. Do not claim unrun jobs passed.

## PR description

Explain the problem and user impact, the exact code boundary changed and why it owns the behavior, the verification actually performed (including failures fixed), compatibility/security/recovery effects, and any Task/issue, rollout or rollback plan. Do **not** reproduce the CI status as checkboxes. Changes to the public MCP tool name/schema/description or authority must have explicit version and policy review.

## Design invariants

- No successful response for an unproven side effect. Preserve durable idempotency, byte cursors, unknown/orphaned states and process-tree/stdio termination rules.
- Native process execution is **not** OS sandboxing. Target/policy authority, OAuth/private-token scopes, and OS GUI consent are independent.
- Do not weaken request validation, exact Host allowlists, Windows ACLs, trusted Electron IPC or private data redaction for convenience.
- Retain old QA evidence and release history, and do not add a new framework, giant helper, stale copied command page or unused configuration switch to make a refactor look tidier.
- Keep changes independently reviewable. Avoid tests that sleep through races or mock away actual lifecycle boundaries.
