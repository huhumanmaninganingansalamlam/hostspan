import { fileURLToPath } from "node:url";
import {
	installSystemdService,
	runServiceCommand,
	systemdServiceForProfile,
} from "../../services/systemd.js";
import {
	cliValidationError,
	type CliCommandContext,
	writeJsonResult,
} from "../context.js";

export async function runServiceCliCommand(
	context: CliCommandContext,
): Promise<number> {
	const action = context.argv[1];
	const configOption = context.argv.indexOf("--config");
	if (configOption >= 0 && (!context.argv[configOption + 1] || context.argv[configOption + 1]?.startsWith("--"))) {
		throw cliValidationError("service --config requires a profile path");
	}
	if (action === "install") {
		const result = installSystemdService(
			context.configPath,
			fileURLToPath(context.entryModuleUrl),
		);
		writeJsonResult(context.stdout, result);
		return result.ok ? 0 : 1;
	}
	if (["start", "stop", "restart", "status"].includes(action ?? "")) {
		const profileSelected = context.argv.includes("--config") || Boolean(process.env.HOSTSPAN_CONFIG);
		const unit = profileSelected ? systemdServiceForProfile(context.configPath) : "hostspan.service";
		if (!unit) {
			writeJsonResult(context.stdout, { ok: false, output: "No installed HostSpan user service owns the selected profile." });
			return 1;
		}
		const result = runServiceCommand(
			action as "start" | "stop" | "restart" | "status",
			unit,
		);
		writeJsonResult(context.stdout, result);
		return result.ok ? 0 : 1;
	}
	throw cliValidationError(
		"service requires install|start|stop|restart|status",
	);
}
