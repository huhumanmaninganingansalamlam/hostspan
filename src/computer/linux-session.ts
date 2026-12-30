import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";

export const LINUX_SESSION_ENV_KEYS = [
  "XDG_SESSION_TYPE",
  "WAYLAND_DISPLAY",
  "DISPLAY",
  "XAUTHORITY",
  "DBUS_SESSION_BUS_ADDRESS",
  "XDG_RUNTIME_DIR",
  "XDG_CURRENT_DESKTOP",
  "XDG_SESSION_DESKTOP",
  "DESKTOP_SESSION",
] as const;

const GRAPHICAL_PROCESS_NAMES = new Set([
  "gnome-shell",
  "gnome-session-binary",
  "gnome-session-b",
  "Xwayland",
  "Xorg",
  "mutter",
  "kwin_wayland",
  "plasmashell",
  "sway",
  "Hyprland",
  "weston",
  "xfce4-session",
  "cinnamon",
  "mate-session",
]);

export interface LinuxSessionDiagnostics {
  source: "process" | "systemd-user" | "proc" | "none";
  base_missing: string[];
  discovered: string[];
  missing: string[];
  systemd_ok: boolean;
  systemd_error?: string;
  proc_candidates: number;
  inferred_session_type?: string;
}

export interface LinuxDesktopSessionResolution {
  env: NodeJS.ProcessEnv;
  supported: boolean;
  source: "process" | "systemd-user" | "proc" | "none";
  diagnostics: LinuxSessionDiagnostics;
}

export interface LinuxSessionDiscoveryDeps {
  runSystemd?: () => string;
  procRoot?: string;
  uid?: number;
}

function sessionVariables(source: NodeJS.ProcessEnv): Record<string, string> {
  const found: Record<string, string> = {};
  for (const key of LINUX_SESSION_ENV_KEYS) {
    const value = source[key];
    if (typeof value === "string" && value.length > 0) found[key] = value;
  }
  return found;
}

export function parseEnvironmentLines(output: string): Record<string, string> {
  const env: NodeJS.ProcessEnv = {};
  for (const line of output.split(/\r?\n/)) {
    const equals = line.indexOf("=");
    if (equals <= 0) continue;
    env[line.slice(0, equals)] = line.slice(equals + 1);
  }
  return sessionVariables(env);
}

function readGraphicalSessionEnvironments(procRoot: string, uid: number): Array<Record<string, string>> {
  let entries: string[];
  try {
    entries = readdirSync(procRoot);
  } catch {
    return [];
  }
  const candidates: Array<Record<string, string>> = [];
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    const directory = `${procRoot}/${entry}`;
    try {
      if (statSync(directory).uid !== uid) continue;
      const name = readFileSync(`${directory}/comm`, "utf8").trim();
      if (!GRAPHICAL_PROCESS_NAMES.has(name)) continue;
      const raw = readFileSync(`${directory}/environ`, "utf8");
      const parsed: NodeJS.ProcessEnv = {};
      for (const item of raw.split("\0")) {
        const equals = item.indexOf("=");
        if (equals > 0) parsed[item.slice(0, equals)] = item.slice(equals + 1);
      }
      const variables = sessionVariables(parsed);
      if (Object.keys(variables).length > 0) candidates.push(variables);
    } catch {
      // A process can exit while /proc is being read; another graphical session process may still answer.
    }
  }
  const score = (env: Record<string, string>) =>
    (env.XDG_SESSION_TYPE === "wayland" ? 4 : 0) +
    (env.WAYLAND_DISPLAY ? 2 : 0) +
    (env.DISPLAY ? 1 : 0);
  return candidates.sort((left, right) => score(right) - score(left));
}

function defaultSystemdEnvironment(): string {
  return execFileSync("systemctl", ["--user", "show-environment"], {
    encoding: "utf8",
    timeout: 3_000,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

/**
 * Discover the live graphical login session at computer.open time.
 *
 * A private daemon can start before the graphical login and therefore inherit
 * no DISPLAY/WAYLAND_DISPLAY/XDG_SESSION_TYPE. Only the session variables are
 * copied from the user manager or graphical processes; consent stays with the
 * portal worker and an unresolved session remains unsupported (fail closed).
 */
export function resolveLinuxDesktopEnvironment(
  baseEnv: NodeJS.ProcessEnv = process.env,
  deps: LinuxSessionDiscoveryDeps = {},
): LinuxDesktopSessionResolution {
  const baseMissing = ["XDG_SESSION_TYPE", "WAYLAND_DISPLAY", "DISPLAY"].filter(
    (key) => !baseEnv[key],
  );
  const merged: NodeJS.ProcessEnv = { ...baseEnv };
  const diagnostics: LinuxSessionDiagnostics = {
    source: "process",
    base_missing: baseMissing,
    discovered: [],
    missing: [],
    systemd_ok: false,
    proc_candidates: 0,
  };
  if (baseEnv.XDG_SESSION_TYPE === "x11") {
    diagnostics.missing = ["XDG_SESSION_TYPE"];
    return { env: merged, supported: false, source: "process", diagnostics };
  }

  const apply = (variables: Record<string, string>, source: LinuxSessionDiagnostics["source"]) => {
    let changed = false;
    for (const [key, value] of Object.entries(variables)) {
      if (merged[key] !== value) {
        merged[key] = value;
        if (!diagnostics.discovered.includes(key)) diagnostics.discovered.push(key);
        changed = true;
      }
    }
    if (changed) {
      diagnostics.source = source;
      if (source === "systemd-user") diagnostics.systemd_ok = true;
    }
  };

  if (!(baseEnv.XDG_SESSION_TYPE === "wayland" && baseEnv.WAYLAND_DISPLAY && baseEnv.DISPLAY)) {
    try {
      const variables = parseEnvironmentLines((deps.runSystemd ?? defaultSystemdEnvironment)());
      diagnostics.systemd_ok = true;
      apply(variables, "systemd-user");
    } catch (error) {
      diagnostics.systemd_error = (error instanceof Error ? error.message : String(error)).slice(0, 200);
    }
  }

  if (!(merged.XDG_SESSION_TYPE === "wayland" && merged.WAYLAND_DISPLAY && merged.DISPLAY)) {
    let procRoot = deps.procRoot ?? "/proc";
    let uid = deps.uid;
    try {
      if (uid === undefined && typeof process.getuid === "function") uid = process.getuid();
    } catch {
      uid = undefined;
    }
    if (uid !== undefined) {
      const candidates = readGraphicalSessionEnvironments(procRoot, uid);
      diagnostics.proc_candidates = candidates.length;
      for (const candidate of candidates) {
        const missingOnly: Record<string, string> = {};
        for (const [key, value] of Object.entries(candidate)) {
          if (!merged[key]) missingOnly[key] = value;
        }
        apply(missingOnly, "proc");
      }
    }
  }

  if (!merged.XDG_SESSION_TYPE && merged.WAYLAND_DISPLAY) {
    merged.XDG_SESSION_TYPE = "wayland";
    diagnostics.inferred_session_type = "wayland";
  }
  const supported = merged.XDG_SESSION_TYPE === "wayland";
  diagnostics.missing = ["XDG_SESSION_TYPE", "WAYLAND_DISPLAY", "DISPLAY"].filter(
    (key) => !merged[key],
  );
  return { env: merged, supported, source: diagnostics.source, diagnostics };
}
