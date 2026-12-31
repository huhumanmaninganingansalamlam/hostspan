import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { parseEnvironmentLines, resolveLinuxDesktopEnvironment } from "../../src/computer/linux-session.js";

it("parses only session variables from systemd show-environment output", () => {
  const parsed = parseEnvironmentLines([
    "HOME=/home/workshop",
    "XDG_SESSION_TYPE=wayland",
    "WAYLAND_DISPLAY=wayland-0",
    "DISPLAY=:0",
    "XAUTHORITY=/run/user/1000/.mutter-Xwaylandauth.fixture",
    "DEBUGINFOD_URLS=$'https://debuginfod.ubuntu.com '",
  ].join("\n"));
  expect(parsed).toEqual({
    XDG_SESSION_TYPE: "wayland",
    WAYLAND_DISPLAY: "wayland-0",
    DISPLAY: ":0",
    XAUTHORITY: "/run/user/1000/.mutter-Xwaylandauth.fixture",
  });
});

it("discovers the graphical login environment from the systemd user manager at open time", () => {
  const resolution = resolveLinuxDesktopEnvironment(
    { HOME: "/home/workshop", XDG_RUNTIME_DIR: "/run/user/1000" },
    { runSystemd: () => "XDG_SESSION_TYPE=wayland\nWAYLAND_DISPLAY=wayland-0\nDISPLAY=:0\nXAUTHORITY=/run/user/1000/.mutter-Xwaylandauth.fixture\n" },
  );
  expect(resolution).toMatchObject({
    supported: true,
    source: "systemd-user",
    env: {
      HOME: "/home/workshop",
      XDG_RUNTIME_DIR: "/run/user/1000",
      XDG_SESSION_TYPE: "wayland",
      WAYLAND_DISPLAY: "wayland-0",
      DISPLAY: ":0",
      XAUTHORITY: "/run/user/1000/.mutter-Xwaylandauth.fixture",
    },
    diagnostics: { systemd_ok: true, missing: [], base_missing: ["XDG_SESSION_TYPE", "WAYLAND_DISPLAY", "DISPLAY"] },
  });
});

it("falls back to the graphical session process environment when systemd is unavailable", () => {
  const directory = mkdtempSync(join(tmpdir(), "hostspan-linux-session-"));
  try {
    const shell = join(directory, "2447");
    mkdirSync(shell);
    writeFileSync(join(shell, "comm"), "gnome-shell\n");
    writeFileSync(join(shell, "environ"), "XDG_SESSION_TYPE=wayland\0WAYLAND_DISPLAY=wayland-0\0HOME=/home/workshop\0");
    const xwayland = join(directory, "3020");
    mkdirSync(xwayland);
    writeFileSync(join(xwayland, "comm"), "Xwayland\n");
    writeFileSync(join(xwayland, "environ"), "DISPLAY=:0\0XAUTHORITY=/run/user/1000/.mutter-Xwaylandauth.fixture\0");
    const resolution = resolveLinuxDesktopEnvironment(
      { HOME: "/home/workshop" },
      {
        runSystemd: () => { throw new Error("Failed to connect to bus"); },
        procRoot: directory,
        uid: process.getuid?.() ?? 0,
      },
    );
    expect(resolution).toMatchObject({
      supported: true,
      source: "proc",
      env: {
        XDG_SESSION_TYPE: "wayland",
        WAYLAND_DISPLAY: "wayland-0",
        DISPLAY: ":0",
        XAUTHORITY: "/run/user/1000/.mutter-Xwaylandauth.fixture",
      },
      diagnostics: { proc_candidates: 2, systemd_ok: false, systemd_error: "Failed to connect to bus", missing: [] },
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("fails closed with diagnostics when no logged-in graphical environment can be found", () => {
  const directory = mkdtempSync(join(tmpdir(), "hostspan-linux-session-"));
  try {
    const resolution = resolveLinuxDesktopEnvironment(
      { HOME: "/home/workshop" },
      {
        runSystemd: () => "HOME=/home/workshop\n",
        procRoot: directory,
        uid: process.getuid?.() ?? 0,
      },
    );
    expect(resolution).toMatchObject({
      supported: false,
      source: "process",
      env: { HOME: "/home/workshop" },
      diagnostics: { systemd_ok: true, proc_candidates: 0, missing: ["XDG_SESSION_TYPE", "WAYLAND_DISPLAY", "DISPLAY"] },
    });
    expect(resolution.env).not.toHaveProperty("DISPLAY");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("keeps an explicit X11 session unsupported without consulting discovery", () => {
  let called = false;
  const resolution = resolveLinuxDesktopEnvironment(
    { XDG_SESSION_TYPE: "x11", DISPLAY: ":0" },
    { runSystemd: () => { called = true; return "XDG_SESSION_TYPE=wayland\n"; } },
  );
  expect(resolution.supported).toBe(false);
  expect(called).toBe(false);
});
