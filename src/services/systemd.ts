import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import { HostSpanError } from "../errors.js";

function systemdQuote(value: string): string {
  const escaped = value.replaceAll("%", "%%");
  return `"${escaped.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

function systemdExecQuote(value: string): string {
  return systemdQuote(value.replaceAll("$", () => "$$"));
}

export function serviceExecutionPath(nodePath = process.execPath, inheritedPath = process.env.PATH ?? ""): string {
  const entries = [dirname(nodePath), ...inheritedPath.split(delimiter)].filter(Boolean);
  return [...new Set(entries)].join(delimiter);
}

export function buildSystemdServiceUnit(
  configPath: string,
  cliPath = process.argv[1] ?? "hostspan",
  nodePath = process.execPath,
  inheritedPath = process.env.PATH ?? "",
): string {
  const executable = cliPath === "hostspan" ? "hostspan" : resolve(cliPath);
  return `[Unit]\nDescription=HostSpan MCP execution gateway\nAfter=network-online.target\n\n[Service]\nType=simple\nKillMode=process\nEnvironment=${systemdQuote(`PATH=${serviceExecutionPath(nodePath, inheritedPath)}`)}\nExecStart=${systemdExecQuote(nodePath)} ${systemdExecQuote(executable)} serve --config ${systemdExecQuote(resolve(configPath))}\nRestart=on-failure\nRestartSec=2\n\n[Install]\nWantedBy=default.target\n`;
}

function systemctl(args: string[]): { ok: boolean; output: string } {
  const result = spawnSync("systemctl", ["--user", ...args], { encoding: "utf8" });
  return {
    ok: result.status === 0,
    output: (result.stdout || result.stderr || result.error?.message || "").trim(),
  };
}

export function serviceUnitPath(): string {
  return join(homedir(), ".config", "systemd", "user", "hostspan.service");
}

export function systemdServiceInstalled(unitPath = serviceUnitPath(), platform = process.platform): boolean {
  return platform === "linux" && existsSync(unitPath);
}

const systemdBus = "org.freedesktop.systemd1";
const managerPath = "/org/freedesktop/systemd1";

function systemdReply(args: string[], signature: string): unknown {
  const reply = spawnSync("busctl", ["--user", "--json=short", ...args], { encoding: "utf8" });
  if (reply.status === 0) {
    try {
      const value = JSON.parse(reply.stdout);
      if (value?.type === signature) return value.data;
    } catch {
      // Unit arguments may be private. Do not return the raw bus response.
    }
  }
  throw new HostSpanError("TARGET_NOT_READY", "Could not read the effective HostSpan user service configuration.");
}

function installedHostSpanUnits(): Map<string, string> {
  const units = new Map<string, string>();
  if (process.platform !== "linux") return units;
  const listing = systemctl(["list-unit-files", "--no-legend", "--plain", "hostspan.service", "hostspan-*.service", "hostspan@*.service"]);
  if (!listing.ok) {
    if (!systemdServiceInstalled() && !existsSync("/run/systemd/system")) return units;
    throw new HostSpanError("TARGET_NOT_READY", "Could not query the systemd user manager for the selected profile.");
  }
  for (const line of listing.output.split("\n")) {
    const [name, state] = line.trim().split(/\s+/);
    if (name?.endsWith(".service") && !name.endsWith("@.service") && state) units.set(name, state);
  }
  return units;
}

function serveProfile(argv: unknown, expandVariables: boolean): string | undefined {
  if (!Array.isArray(argv) || !argv.includes("serve")) return undefined;
  const index = argv.indexOf("--config");
  const path = index < 0 ? undefined : argv[index + 1];
  if (typeof path !== "string" || !isAbsolute(path)) return undefined;
  if (expandVariables && path.replaceAll("$$", "").includes("$")) return undefined;
  return resolve(expandVariables ? path.replaceAll("$$", "$") : path);
}

/** The loaded unit (including drop-ins) and its live main process must agree. */
export function systemdServiceForProfile(configPath: string, units = installedHostSpanUnits()): string | undefined {
  const selected = resolve(configPath);
  const matches = new Map<string, string>();
  const unresolved: string[] = [];
  for (const [unit, state] of units) {
    if (state.startsWith("masked")) {
      unresolved.push(unit);
      continue;
    }
    const loaded = systemdReply(["call", systemdBus, managerPath, `${systemdBus}.Manager`, "LoadUnit", "s", unit], "o");
    const path: unknown = Array.isArray(loaded) && loaded[0];
    if (typeof path !== "string") throw new HostSpanError("TARGET_NOT_READY", `Could not identify ${unit}.`);
    const get = ["get-property", systemdBus, path, `${systemdBus}.Service`];
    const commands = systemdReply([...get, "ExecStartEx"], "a(sasasttttuii)");
    const command = Array.isArray(commands) && commands.length === 1 ? commands[0] : undefined;
    const declared = Array.isArray(command?.[2]) ? serveProfile(command[1], !command[2].includes("no-env-expand")) : undefined;
    if (!declared) {
      unresolved.push(unit);
      continue;
    }
    const pid = systemdReply([...get, "MainPID"], "u");
    if (typeof pid !== "number" || !Number.isSafeInteger(pid) || pid < 0) {
      throw new HostSpanError("TARGET_NOT_READY", `Could not identify the current owner of ${unit}.`);
    }
    if (pid > 0) {
      const live = serveProfile(readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0"), false);
      if ((declared === selected || live === selected) && declared !== live) {
        throw new HostSpanError("POLICY_UNENFORCEABLE", `The running and configured profiles of ${unit} differ.`);
      }
    }
    if (declared === selected && (!matches.has(path) || unit === "hostspan.service")) {
      matches.set(path, unit);
    }
  }
  if (matches.size > 1) {
    throw new HostSpanError("POLICY_UNENFORCEABLE", `Multiple user services own this profile: ${Array.from(matches.values()).join(", ")}.`);
  }
  const owner = matches.values().next().value;
  if (!owner && unresolved.length) {
    throw new HostSpanError("TARGET_NOT_READY", `Cannot determine the profile of these user services: ${unresolved.join(", ")}.`);
  }
  return owner;
}

export function installSystemdService(configPath: string, cliPath = process.argv[1] ?? "hostspan"): { ok: boolean; unit_path: string; output: string } {
  if (process.platform !== "linux") return { ok: false, unit_path: serviceUnitPath(), output: "Service management supports systemd on Linux/WSL2 only." };
  const unitPath = serviceUnitPath();
  const units = installedHostSpanUnits();
  const owner = systemdServiceForProfile(configPath, units);
  const unitName = basename(unitPath);
  if (owner && owner !== unitName) {
    return { ok: false, unit_path: unitPath, output: `The selected profile already belongs to ${owner}.` };
  }
  if (!owner && (units.has(unitName) || existsSync(unitPath))) {
    return { ok: false, unit_path: unitPath, output: `The existing ${unitName} belongs to another or unverified profile.` };
  }
  mkdirSync(dirname(unitPath), { recursive: true, mode: 0o700 });
  const unit = buildSystemdServiceUnit(configPath, cliPath);
  writeFileSync(unitPath, unit, { mode: 0o600 });
  chmodSync(unitPath, 0o600);
  const reload = systemctl(["daemon-reload"]);
  return { ok: reload.ok, unit_path: unitPath, output: reload.output || "installed" };
}

export function runServiceCommand(action: "start" | "stop" | "restart" | "status", unit = "hostspan.service"): { ok: boolean; output: string } {
  const args = action === "status" ? ["status", unit, "--no-pager"] : [action, unit];
  return systemctl(args);
}
