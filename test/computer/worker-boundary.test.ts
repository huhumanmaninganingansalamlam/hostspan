import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { expect, it, vi } from "vitest";
import { PortalDesktop } from "../../src/computer/portal.js";
import { openDatabase } from "../../src/state/database.js";
import { OperationsRepo } from "../../src/state/operations-repo.js";

const preflight = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", async (original) => ({
	...(await original<typeof import("node:child_process")>()),
	spawn: vi.fn(),
	execFile: preflight,
}));

// Native macOS worker is compiled during packaging, not during unit tests.
// Only that existence probe is simulated; the host OS and SQLite ABI remain real.
vi.mock("node:fs", async (original) => {
	const files = await original<typeof import("node:fs")>();
	return {
		...files,
		existsSync: (path: import("node:fs").PathLike) =>
			String(path).endsWith("native-macos") || files.existsSync(path),
	};
});

it("observes the same Mac session after a grant made while its first worker was waiting", async () => {
	const db = openDatabase(":memory:");
	const platform = Object.getOwnPropertyDescriptor(process, "platform");
	Object.defineProperty(process, "platform", { value: "darwin" });
	vi.useFakeTimers();
	const executable = "/installed/HostSpan.app/Contents/Resources/native-macos";
	function worker(pid: number) {
		const child = Object.assign(new EventEmitter(), {
			pid, spawnfile: executable, stdin: new PassThrough(), stdout: new PassThrough(),
			stderr: new PassThrough(), kill: vi.fn(),
		});
		const commands: Array<{ id: string; action: string }> = [];
		child.stdin.on("data", (chunk: Buffer) => commands.push(JSON.parse(chunk.toString())));
		return { child, commands };
	}
	const original = worker(1230);
	const replacement = worker(4039);
	vi.mocked(spawn).mockReset()
		.mockReturnValueOnce(original.child as unknown as ChildProcessWithoutNullStreams)
		.mockReturnValueOnce(replacement.child as unknown as ChildProcessWithoutNullStreams);
	let grant = "pending";
	preflight.mockReset().mockImplementation((_file, _args, _options, done) => done(null, grant));
	const desktop = new PortalDesktop(new OperationsRepo(db));
	try {
		const session = await desktop.run({ action: "open" });
		const observe = { action: "observe", session_id: session.session_id };
		original.child.stdout.write('{"event":"permission_required","permission":"screen_recording"}\n');
		expect(desktop.status().state).toBe("awaiting_consent");
		const pendingInput = { ...observe, action: "key", key: "Enter", observation_id: session.session_id, idempotency_key: "waiting" };
		expect(await desktop.run(pendingInput)).toMatchObject({ dispatched: false });
		expect(preflight).not.toHaveBeenCalled();
		expect(await desktop.run(observe)).toMatchObject({ state: "awaiting_consent", dispatched: false, retry_after_ms: 5000 });
		await desktop.run(observe);
		expect(preflight).toHaveBeenCalledExactlyOnceWith(executable, ["--preflight-screen-recording"], expect.anything(), expect.any(Function));
		expect(original.child.kill).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(5000);
		grant = "unexpected reply";
		await expect(desktop.run(observe)).rejects.toMatchObject({ details: { reason: "macos_screen_permission_check_failed" } });
		expect(desktop.status()).toMatchObject({ session_id: session.session_id, worker_pid: 1230 });
		await vi.advanceTimersByTimeAsync(5000);
		grant = "granted";
		expect(await desktop.run(observe)).toMatchObject({ session_id: session.session_id, state: "connecting", frame_ready: false });
		expect(original.child.kill).toHaveBeenCalledOnce();
		expect(vi.mocked(spawn).mock.calls[1]?.[1]).toEqual(["--screen-recording-already-requested"]);
		original.child.emit("exit", 0);
		original.child.stdout.write('{"event":"closed"}\n');
		replacement.child.stdout.write('{"event":"permission_required","permission":"accessibility"}\n');
		expect(await desktop.run(observe)).toMatchObject({ session_id: session.session_id, required_os_permission: "accessibility", dispatched: false });
		expect(original.commands.map(c => c.action)).toEqual(["open"]);
		expect(replacement.commands.map(c => c.action)).toEqual(["open"]);
		replacement.child.stdout.write(`${JSON.stringify({ id: replacement.commands[0]?.id, result: { display_id: "1" } })}\n`);
		await Promise.resolve();
		const frame = desktop.run(observe);
		replacement.child.stdout.write(`${JSON.stringify({ id: replacement.commands[1]?.id,
			result: { image: "cG5n", mime_type: "image/png", coordinate_width: 1366, coordinate_height: 768 } })}\n`);
		await expect(frame).resolves.toMatchObject({ state: "ready", session_id: session.session_id, image: "cG5n" });
		expect(desktop.status()).toMatchObject({ worker_pid: 4039, frame_ready: true, session_created_at: session.session_created_at });
	} finally {
		desktop.dispose();
		db.close();
		if (platform) Object.defineProperty(process, "platform", platform);
		vi.useRealTimers();
	}
});

it("fails closed on malformed desktop worker events and requires a fresh session", async () => {
	vi.stubEnv("XDG_SESSION_TYPE", "wayland");
	const db = openDatabase(":memory:");
	const worker = Object.assign(new EventEmitter(), {
		stdin: new PassThrough(),
		stdout: new PassThrough(),
		stderr: new PassThrough(),
		kill: vi.fn(),
	});
	const commands: Array<Record<string, unknown>> = [];
	worker.stdin.on("data", (chunk: Buffer) =>
		commands.push(JSON.parse(chunk.toString())),
	);
	vi.mocked(spawn).mockImplementation(
		() => worker as unknown as ChildProcessWithoutNullStreams,
	);
	const desktop = new PortalDesktop(new OperationsRepo(db));
	try {
		const opened = await desktop.run({ action: "open" });
		expect(desktop.status()).toMatchObject({
			state: expect.stringMatching(/connecting|awaiting_consent/),
		});
		worker.stdout.write(
			'{"event":"permission_required","permission":"not-a-real-grant"}\n',
		);
		await Promise.resolve();
		expect(worker.kill).toHaveBeenCalledOnce();
		expect(desktop.status()).toMatchObject({
			state: "failed",
		});
		expect(desktop.status()).not.toHaveProperty("next_action");
		expect(desktop.status()).not.toHaveProperty("session_id");
		await expect(
			desktop.run({ action: "observe", session_id: opened.session_id }),
		).rejects.toMatchObject({
			code: "INTERNAL_ERROR",
		});
		expect(commands).toHaveLength(1);
	} finally {
		desktop.dispose();
		db.close();
		vi.unstubAllEnvs();
	}
});
