# ChatGPT Web connection

HostSpan is designed for ChatGPT Web Developer Mode through OpenAI Secure MCP Tunnel.

You can also operate a user-managed HTTPS reverse proxy or tunnel gateway. HostSpan does not create or manage public endpoints. Public non-loopback profiles require OAuth. Separately, an encrypted private-network MCP client can use `private_token` with an exact interface bind and scoped bearer credentials; the ChatGPT Web path below does not assume private IP reachability or static-header support. See [private-direct setup](../README.md).

## 1. Verify HostSpan locally

```bash
hostspan doctor
hostspan smoke --target local-app
hostspan print-toolset
hostspan serve
```

With the default config, confirm these loopback endpoints from the same host:

```text
http://127.0.0.1:39393/healthz
http://127.0.0.1:39393/readyz
http://127.0.0.1:39393/mcp
```

`GET /mcp` is intentionally not a tool call; MCP uses `POST /mcp`.

## 2. Start OpenAI Secure MCP Tunnel

Use the current OpenAI Secure MCP Tunnel instructions to create an outbound tunnel whose local upstream is:

```text
http://127.0.0.1:39393/mcp
```

Secure MCP Tunnel normally uses the loopback bind. Do not treat the tunnel as file/exec authorization. The HostSpan policy remains the final authority.

OpenAI reference: <https://developers.openai.com/api/docs/guides/secure-mcp-tunnels>

## Alternative: user-managed reverse proxy + HostSpan OAuth

Initialize OAuth with the exact public MCP URL first:

```bash
hostspan oauth init --public-url https://mcp.example.com/mcp
```

HostSpan stores only a salted scrypt hash in config and writes the generated approval credential to the local mode-`0600` file reported as `approval_secret_file`. Read that file locally when the authorization page asks for approval. Then run `hostspan serve` and put your HTTPS endpoint in front of it:

```text
https://mcp.example.com/mcp
  -> reverse proxy / ingress / reverse tunnel you operate
  -> http://127.0.0.1:39393/mcp
```

For a proxy on the same host, keep the default `127.0.0.1` bind but preserve the public `Host` value. `hostspan oauth init` adds that public hostname to `allowed_hosts`.

For a proxy in another container, VM, or host, bind HostSpan to a reachable interface instead:

```yaml
server:
  listen_host: 0.0.0.0
  listen_port: 39393
  allowed_hosts:
    - mcp.example.com
    - 192.168.10.20
  data_dir: ~/.local/state/hostspan
```

Wildcard binds (`0.0.0.0` or `::`) fail configuration validation unless `allowed_hosts` is non-empty. A specific bind such as `192.168.10.20` automatically permits that Host value when no explicit allowlist is supplied. `hostspan oauth init` automatically adds the public OAuth hostname to `allowed_hosts`. This reverse-proxy example is for public OAuth; a separate `private_token` profile requires an approved encrypted private transport and an exact non-wildcard bind.

Minimal Caddy example:

```caddyfile
mcp.example.com {
    @hostspan path /mcp /.well-known/oauth-* /authorize /token /register /revoke
    reverse_proxy @hostspan 127.0.0.1:39393
}
```

Minimal nginx example:

```nginx
location ~ ^/(mcp|authorize$|token$|register$|revoke$|\.well-known/) {
    proxy_pass http://127.0.0.1:39393;
    proxy_set_header Host $host;
    proxy_http_version 1.1;
    proxy_buffering off;
}
```

The public side of the proxy must provide HTTPS. Add rate limiting/WAF controls as appropriate, especially for the unauthenticated OAuth registration and authorization entrypoints. HostSpan performs the client OAuth authorization itself.

Forward these paths to the same HostSpan upstream:

```text
/mcp
/.well-known/oauth-authorization-server
/.well-known/oauth-protected-resource
/.well-known/oauth-protected-resource/mcp
/register
/authorize
/token
/revoke
```

Keep `/healthz` and `/readyz` private unless you have an explicit operational reason to publish them. HostSpan advertises `hostspan.read`, `hostspan.write`, `hostspan.exec`, `hostspan.terminal`, and `hostspan.computer`; requests without a scope default to `hostspan.read`. It requires PKCE S256 and issues rotating refresh tokens so ChatGPT can maintain OAuth connectivity. The OAuth metadata and endpoint layout follow the MCP SDK shape used by known-working ChatGPT integrations.

MCP `2026-07-28` is stateless at the protocol core, so ordinary reverse proxies and load balancers do not need sticky MCP sessions for modern requests. The proxy should preserve the `MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`, content type, and request body headers/data.

## 3. Add the app in ChatGPT Developer Mode

In ChatGPT Developer Mode, add the MCP endpoint issued by Secure MCP Tunnel or the OAuth-protected HTTPS reverse proxy endpoint you operate. For the latter, choose OAuth. ChatGPT should open the HostSpan authorization page; enter the credential from the local `approval_secret_file` created by `hostspan oauth init`. After authorization/tool scan, invoke `system_status` and verify:

- `toolset_version` is `hostspan-v3.5`
- the toolset has 12 tools for this contract version
- `toolset_hash` matches `hostspan print-toolset`
- `policy_epoch` matches the local config

OpenAI connection guide: <https://developers.openai.com/apps-sdk/deploy/connect-chatgpt>

## Refresh after metadata changes

ChatGPT may cache tool names/descriptions/schemas. `hostspan-v3.5` adds `process_list` and optional byte continuation to `file_read`; `computer` uses the supported OS-specific desktop backend (Linux Wayland portal, macOS native, or Windows native). If a HostSpan release changes tool metadata, compare `server_version` and `toolset_hash`, then open the existing connection at [ChatGPT Plugins](https://chatgpt.com/plugins) and select **Refresh** before diagnosing a cached schema as a HostSpan runtime failure.

Refreshing metadata does not expand an existing OAuth grant. `tools/list` includes `computer` even without its scope; its `_meta.securitySchemes` declares `hostspan.computer`. Calling it with an insufficient grant returns the original `SCOPE_DENIED` plus `_meta["mcp/www_authenticate"]`, requesting the required scope together with the already granted supported scopes. ChatGPT can then present normal reauthorization for the existing connection. Refresh tokens cannot add scopes. Never edit token records or bypass a target/OS denial; those denials do not trigger OAuth relinking. See [OpenAI authentication UI requirements](https://developers.openai.com/apps-sdk/build/auth#triggering-authentication-ui).

For desktop work, check `system_status` on the intended node. Confirm `authorization.granted_scopes` includes `hostspan.computer` and `backends.computer` reports `configured: true` and `supported_session: true`. Leave disabled or unsupported desktops alone. After a failure, check the reported cause before trying again. Only the designated desktop operator should call `computer.open`/`observe`. OAuth consent and the OS screen/control chooser are separate; a missing tool, client observation timeout or OAuth card is not evidence of a live OS chooser.

A breaking contract must use a new toolset version rather than silently changing `hostspan-v3.5`.

## Interactive terminal use

Targets with the explicit `terminal` capability may start `process_start` with `tty=true`. ChatGPT then uses the same durable `process_id` with `process_poll`, `process_write`, and `process_cancel`. `process_write` can send text, control keys such as `C-c`, and resize updates, and every write carries its own UUIDv7 idempotency key. The HostSpan PTY session worker survives daemon restart; an ambiguous write that crosses a crash boundary is reported as unknown rather than replayed automatically.

`process_start.wait_ms` accepts integer milliseconds from 0 to 1500 (default 1200). This short response-wait budget does not limit the command's execution time. If it is still running, keep the returned `process_id` and continue with `process_poll`, whose `wait_ms` also accepts 0–1500 (default 0); do not start the command again to wait longer. Use `deadline_ms` only when execution should actually be stopped after that duration.

An `exec` target can run native non-interactive programs. A target with `terminal` can also host a writable shell, REPL, or TUI. Both paths run as the HostSpan OS user; deadline, output, concurrency, and idempotency controls remain enforced. Enable these capabilities only on targets where that authority is acceptable.

## Distinguish client-side blocking from server failures

If ChatGPT says a Developer MCP call was blocked before invocation, first determine whether HostSpan actually received an HTTP/MCP request.

```bash
hostspan logs --follow
hostspan support-export ./hostspan-support.json
```

HostSpan records transport requests and accepted tool calls, plus pre-handler `validation` and `authorization` failures. Correlate `request_id` with the client request and the server version/time window: absence in a retained journal alone does not prove a global permission denial. `system_status.authorization` reports the granted scopes; client tool visibility and approval-card state are not observable by HostSpan. A client pre-dispatch refusal creates no HostSpan process ID. Do not fabricate an execution result or retry through another authority.

For an authenticated call with an out-of-range `wait_ms`, HostSpan returns HTTP 200 with an MCP tool error (`isError: true`, `VALIDATION_FAILED`, reason `invalid_tool_arguments`) identifying the allowed bound. It sends no OAuth challenge for that argument error; correct the argument under the existing authority. A genuine `SCOPE_DENIED` with reason `oauth_scope` remains a separate authorization failure.

Client tool approval (including “Always allow” or full tool permissions) does not add OAuth scopes. `process_start` and `process_cancel` publish both `hostspan.exec` and `hostspan.terminal` in their static OAuth metadata so discovery can request the scopes for either backend. Each invocation still requires only its branch: `hostspan.exec` for non-TTY/native execution and `hostspan.terminal` for `tty=true`/PTY. Existing grants are preserved; discovery and refresh tokens never add scopes. Inspect the existing grant through `system_status.authorization`, rather than treating terminal authority as exec authority. HostSpan has no `all` scope or full-access consent preset; its consent page displays the exact scopes requested by the client.

`tools/list` publishes canonical `securitySchemes` and its identical `_meta.securitySchemes` compatibility mirror. HostSpan uses the SDK's public request-handler API because SDK 2's high-level `registerTool` omits the canonical field. Missing execution scope is a tool-specific authorization failure on an authenticated connection; successful file reads and metadata discovery can continue. It is not evidence that the whole connection expired. Neither metadata refresh nor a new chat expands an existing grant.

Retain the original UUIDv7 idempotency key and any returned HostSpan request ID when reporting a failed invocation. HostSpan records only valid UUIDv7 keys in ingress and early-rejection diagnostics; a per-HTTP `transport_request_id` joins ingress to authentication/validation rejection, and validation errors return `x-hostspan-request-id`. Scope rejections retain the key in audit diagnostics and the request ID in the typed tool result. These records do not include tokens, command bodies, environment values, or arbitrary client request IDs; an invocation without a valid key cannot be found by that key.

`transport.response` records one local HTTP completion or close-before-finish, including whether headers were sent and the response write finished. `prepared_response_*` fields describe the public SDK/Fastify response before sending; they are separate from Node's observed status and headers. `transport.sdk_selected` records the SDK-selected modern/legacy era. Requested version fields are not negotiated versions: an exact selected revision, response-envelope validity, and MCP-body challenge presence remain `unobserved` when the SDK does not expose them. Server finish never proves remote receipt, parsing, or UI presentation. No response body or stream is inspected for these diagnostics.

If the trace shows `GET /authorize` and a successful `POST /authorize`, an authorization code exists, but ChatGPT never sends `POST /token`, compare the public OAuth metadata and redirect response against a known-working MCP SDK server before attributing the failure to the client. HostSpan intentionally uses the SDK-compatible root authorization paths and does not add an RFC 9207 `iss` parameter that the working DevSpace flow does not advertise.

If a request arrived but failed, use `request_id`, `idempotency_key`, `process_id`, and structured error code to identify the stage.

For a user-managed reverse proxy, first verify the configured private HostSpan endpoint, then the proxy's upstream reachability, allowed `Host` value, TLS, OAuth discovery routes, and finally the external URL. If the HostSpan trace has no request, the problem is before HostSpan.

Useful OAuth checks:

```bash
hostspan oauth status
curl https://mcp.example.com/.well-known/oauth-protected-resource/mcp
curl https://mcp.example.com/.well-known/oauth-authorization-server
```

If the approval credential is lost or suspected compromised, run `hostspan oauth rotate-secret`. This revokes all existing access/refresh tokens and replaces the local mode-`0600` approval file.

## Inspector validation

Before ChatGPT interoperability testing, MCP Inspector can be used against the local or tunnel endpoint to verify 2026-07-28 `server/discover`, per-request `tools/list`, schemas, annotations, and tool calls independently of ChatGPT UI behavior. The repository contract suite pins the approved hash for the versioned 12-tool registry, while integration coverage verifies tool calls and OAuth authorization. HostSpan v3 targets the 2026-07-28 contract directly and does not carry an older stateless transport fallback.

## Read-only review and remote work

A read-only reviewer can use `file_read` byte pages and `expected_sha256` to inspect an entire authorized document; a returned page is not evidence of full review. For a remote snapshot, retain source host/path, source hash, capture or source-verification time and copied-file scope alongside the files. A snapshot is not live synchronization; unknown capture time or unverified current source must stay explicit.

An execution-capable caller may use an already-authorized SSH process separately. An SSH shell on another host does not change this daemon's file targets or desktop. Give reviewers target-relative snapshot paths, not `tmux send-keys` instructions. Use `system_status.host` and `target_list` to resolve host/root confusion before a new execution, and preserve existing shared connections.
