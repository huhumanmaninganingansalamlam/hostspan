import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { daemonStatus, startDaemon, writeDaemonPid } from "../../src/daemon/control.js";
import { main } from "../../src/cli/index.js";
import { createRuntime } from "../../src/runtime/create-runtime.js";
import { runSmoke } from "../../src/cli/smoke.js";
import { createInitialConfig } from "../../src/config/defaults.js";
import { loadConfig } from "../../src/config/loader.js";
import { writeConfigAtomic } from "../../src/config/writer.js";
import type { HostSpanError } from "../../src/errors.js";

const roots: string[] = [];

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop();
    if (root) rmSync(root, { recursive: true, force: true });
  }
});

function configFixture(): string {
  const root = mkdtempSync(join(tmpdir(), "hostspan-cli-errors-"));
  roots.push(root);
  const config = createInitialConfig();
  config.server.data_dir = join(root, "data");
  const configPath = join(root, "config.yaml");
  writeConfigAtomic(configPath, config);
  return configPath;
}

describe("CLI error taxonomy", () => {
  it("configures desktop control without starting a daemon or changing unrelated settings", async () => {
    const configPath = configFixture();
    const before = loadConfig(configPath);
    expect(await main(["computer", "enable", "--json", "--config", configPath])).toBe(0);
    expect(loadConfig(configPath)).toEqual({ ...before, computer: {
      backend: process.platform === "darwin" || process.platform === "win32" ? "native" : "wayland-portal",
    } });
    const enabled = readFileSync(configPath, "utf8");
    expect(await main(["computer", "status", "--config", configPath])).toBe(0);
    expect(readFileSync(configPath, "utf8")).toBe(enabled);
    expect(await main(["computer", "disable", "--config", configPath])).toBe(0);
    expect(loadConfig(configPath)).toEqual(before);
    expect(daemonStatus(configPath).running).toBe(false);
  });
  it("reports a missing daemon executable without crashing the manager or changing the profile", async () => {
    const configPath = configFixture();
    const original = readFileSync(configPath, "utf8");
    await expect(startDaemon(configPath, "index.js", join(dirname(configPath), "missing-node-runtime"))).rejects.toMatchObject({
      code: "TARGET_NOT_READY", details: { reason: "daemon_spawn_failed", os_code: "ENOENT" },
    });
    expect(daemonStatus(configPath).running).toBe(false);
    expect(readFileSync(configPath, "utf8")).toBe(original);
  });
  it("ignores a previous boot's PID even when that number is live again", async () => {
    const configPath = configFixture();
    const path = writeDaemonPid(configPath);
    expect(daemonStatus(configPath).running).toBe(true);
    utimesSync(path, 1, 1);
    expect(daemonStatus(configPath)).toMatchObject({ running: false, pid: null });
    expect(readFileSync(path, "utf8")).toBe(`${process.pid}\n`);
    await expect(startDaemon(configPath, "index.js", join(dirname(configPath), "missing-node-runtime")))
      .rejects.toMatchObject({ details: { reason: "daemon_spawn_failed" } });
  });

  it("retries a daemon that exits early during its startup window", async () => {
    const configPath = configFixture();
    const root = dirname(configPath);
    const marker = join(root, "start-attempts.txt");
    const script = join(root, "flaky-daemon.mjs");
    const pidFile = join(root, "data", "hostspan.pid");
    writeFileSync(script, `import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";\n` +
      `mkdirSync(${JSON.stringify(join(root, "data"))}, { recursive: true });\n` +
      `const marker = ${JSON.stringify(marker)};\n` +
      `const pidFile = ${JSON.stringify(pidFile)};\n` +
      `if (!existsSync(marker)) { writeFileSync(marker, "1\\n"); process.exit(1); }\n` +
      `appendFileSync(marker, "2\\n");\n` +
      `writeFileSync(pidFile, process.pid + "\\n");\n` +
      `setInterval(() => {}, 1000);\n`);
    const started = await startDaemon(configPath, script, process.execPath, 2_500);
    try {
      expect(started).toMatchObject({ running: true });
      expect(readFileSync(marker, "utf8")).toBe("1\n2\n");
    } finally {
      if (started.pid) process.kill(started.pid, "SIGTERM");
    }
  });

  it("does not treat another user\u0027s inaccessible PID as a running daemon", () => {
    const configPath = configFixture();
    writeDaemonPid(configPath, 424_242);
    const kill = vi.spyOn(process, "kill").mockImplementation(() => {
      throw Object.assign(new Error("Operation not permitted"), { code: "EPERM" });
    });
    try {
      expect(daemonStatus(configPath)).toMatchObject({ running: false, pid: null });
    } finally {
      kill.mockRestore();
    }
  });
  it.each(["daemon", "smoke", "not-a-command"])("classifies CLI usage errors as VALIDATION_FAILED: %s", async (command) => {
    await expect(main([command])).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("classifies smoke while the daemon is running as a validation precondition", async () => {
    const configPath = configFixture();
    writeDaemonPid(configPath);

    await expect(main(["smoke", "--target", "work", "--config", configPath])).rejects.toEqual(
      expect.objectContaining<Partial<HostSpanError>>({
        code: "VALIDATION_FAILED",
        details: expect.objectContaining({ reason: "daemon_running" }),
      }),
    );
  });

  it("classifies a missing target separately from malformed CLI input", async () => {
    const configPath = configFixture();

    await expect(main(["targets", "remove", "--id", "missing", "--config", configPath])).rejects.toEqual(
      expect.objectContaining<Partial<HostSpanError>>({
        code: "TARGET_NOT_FOUND",
        details: expect.objectContaining({ target_id: "missing" }),
      }),
    );
  });

  it("classifies non-interactive terminal attach attempts explicitly", async () => {
    await expect(main(["terminal", "attach", "--process", "missing"])).rejects.toEqual(
      expect.objectContaining<Partial<HostSpanError>>({
        code: "TERMINAL_NOT_INTERACTIVE",
      }),
    );
  });
});

describe("CLI target workspace defaults", () => {
  it("defaults to read only while preserving explicit capability selection", async () => {
    const configPath = configFixture();
    const defaultRoot = mkdtempSync(join(tmpdir(), "hostspan-cli-target-default-"));
    const explicitRoot = mkdtempSync(join(tmpdir(), "hostspan-cli-target-explicit-"));
    roots.push(defaultRoot, explicitRoot);

    const originalWrite = process.stdout.write;
    process.stdout.write = (() => true) as typeof process.stdout.write;
    try {
      expect(
        await main(["targets", "add", "--id", "default-read", "--root", defaultRoot, "--config", configPath]),
      ).toBe(0);
      expect(
        await main([
          "targets",
          "add",
          "--id",
          "explicit-dev",
          "--root",
          explicitRoot,
          "--capabilities",
          "read,write,exec",
          "--config",
          configPath,
        ]),
      ).toBe(0);
    } finally {
      process.stdout.write = originalWrite;
    }

    const config = loadConfig(configPath);
    expect(config.targets["default-read"]?.capabilities).toEqual(["read"]);
    expect(config.targets["default-read"]?.exec_profile).toBeUndefined();
    expect(config.targets["explicit-dev"]?.capabilities).toEqual(["read", "write", "exec"]);
    expect(config.targets["explicit-dev"]?.exec_profile).toBe("native-dev");
    expect(config.exec_profiles["native-dev"]?.mode).toBe("native");

    const runtime = createRuntime(configPath);
    try {
      const smoke = await runSmoke(runtime, "explicit-dev");
      expect(smoke.ok, JSON.stringify(smoke.steps)).toBe(true);
      expect(smoke.steps.find((step) => step.name === "short_process")?.status).toBe("pass");
      expect(smoke.steps.find((step) => step.name === "long_process_cancel")?.status).toBe("pass");
    } finally {
      await runtime.close();
    }
  });

  it("fails smoke when an exec target has no exec profile", async () => {
    const configPath = configFixture();
    const targetRoot = mkdtempSync(join(tmpdir(), "hostspan-cli-target-missing-profile-"));
    roots.push(targetRoot);
    const config = loadConfig(configPath);
    config.targets.incomplete = {
      label: "Incomplete",
      provider: "local",
      root: targetRoot,
      capabilities: ["read", "exec"],
      deny_globs: [],
      ignore_globs: [],
    };
    writeConfigAtomic(configPath, config);

    const runtime = createRuntime(configPath);
    try {
      const smoke = await runSmoke(runtime, "incomplete");
      expect(smoke.ok).toBe(false);
      expect(smoke.steps.find((step) => step.name === "short_process")?.status).toBe("fail");
    } finally {
      await runtime.close();
    }
  });

  it("rejects removed exec profile fields", () => {
    const configPath = configFixture();
    const config = parseYaml(readFileSync(configPath, "utf8"));
    Object.assign(config.exec_profiles["native-dev"], {
      policy: "restricted",
      allowed_programs: ["node"],
      env_allowlist: ["CI"],
    });
    writeFileSync(configPath, stringifyYaml(config));

    expect(() => loadConfig(configPath)).toThrow();
  });
});
