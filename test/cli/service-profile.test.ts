import { Writable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { runServiceCliCommand } from "../../src/cli/commands/service.js";
import { createDesktopDaemonController } from "../../src/desktop/daemon-controller.js";
import { stopDaemon } from "../../src/daemon/control.js";

const { command } = vi.hoisted(() => ({ command: vi.fn() }));
vi.mock("node:child_process", async (original) => ({
  ...(await original<typeof import("node:child_process")>()),
  spawnSync: command,
}));
vi.mock("electron", () => ({ dialog: {} }));
vi.mock("../../src/daemon/control.js", async (original) => ({
  ...(await original<typeof import("../../src/daemon/control.js")>()),
  stopDaemon: vi.fn(),
}));

const primary = "/profiles/gui.yaml";
const selected = "/profiles/private $desk.yaml";

function manager(units: Record<string, { profile: string; pid?: number }>) {
  const actions: string[][] = [];
  command.mockImplementation((exe: string, args: string[]) => {
    let stdout: string;
    if (exe === "systemctl") {
      if (args[1] === "list-unit-files") {
        stdout = Object.keys(units).map((name) => `${name} enabled enabled`).join("\n");
      } else {
        actions.push(args.slice(1));
        stdout = "ok";
      }
    } else if (args.includes("LoadUnit")) {
      stdout = JSON.stringify({ type: "o", data: [`/units/${args.at(-1)}`] });
    } else {
      const name = args.find((arg) => arg.startsWith("/units/"))?.slice(7);
      const unit = name && units[name];
      if (!unit) throw new Error("Unexpected service property request in test");
      stdout = args.at(-1) === "MainPID"
        ? JSON.stringify({ type: "u", data: unit.pid ?? 0 })
        : JSON.stringify({ type: "a(sasasttttuii)", data: [["/usr/bin/node", ["node", "cli.js", "serve", "--config", unit.profile], []]] });
    }
    return { status: 0, stdout, stderr: "" };
  });
  return actions;
}

function cli(action: string, configPath = selected) {
  const output = new Writable({ write(_chunk, _enc, done) { done(); } });
  return runServiceCliCommand({ argv: ["service", action, "--config", configPath], command: "service", configPath,
    stdout: output, stderr: output, entryModuleUrl: import.meta.url });
}

describe.skipIf(process.platform !== "linux")("profile-bound systemd actions", () => {
  it("routes CLI and desktop control to the matching unit, including a stopped service", async () => {
    const actions = manager({ "hostspan.service": { profile: primary }, "hostspan-private.service": { profile: "/profiles/private $$desk.yaml" } });
    for (const action of ["status", "start", "stop", "restart"]) expect(await cli(action)).toBe(0);
    const desktop = createDesktopDaemonController({
      getConfigPath: () => selected, getWindow: () => undefined, cliPath: "cli.js", nodePath: "node",
      getAutoStart: () => false, refreshUi: async () => {},
    });
    await desktop.daemonAction("restart");
    expect(stopDaemon).toHaveBeenCalledWith(selected);
    expect(actions).toEqual([
      ["status", "hostspan-private.service", "--no-pager"], ["start", "hostspan-private.service"],
      ["stop", "hostspan-private.service"], ["restart", "hostspan-private.service"], ["start", "hostspan-private.service"],
    ]);
    expect(await cli("install")).toBe(1);
    expect(await cli("stop", "/no/owner")).toBe(1);
    expect(actions).toHaveLength(5);
  });

  it("does not dispatch a stop when units conflict or the running process disagrees with the unit", async () => {
    const duplicates = manager({ "hostspan.service": { profile: primary }, "hostspan-private.service": { profile: primary } });
    await expect(cli("stop", primary)).rejects.toMatchObject({ code: "POLICY_UNENFORCEABLE" });
    expect(duplicates).toEqual([]);
    const rebound = manager({ "hostspan.service": { profile: primary, pid: process.pid } });
    await expect(cli("stop", primary)).rejects.toMatchObject({ code: "POLICY_UNENFORCEABLE" });
    expect(rebound).toEqual([]);
  });
});
