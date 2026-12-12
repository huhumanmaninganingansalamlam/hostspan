import { HostSpanError } from "../errors.js";

export type DesktopPermission = "screen_recording" | "accessibility";
export type DesktopActivity = "viewing" | "controlling";
export type DesktopSessionPhase =
	| "closed"
	| "connecting"
	| "awaiting_consent"
	| "ready"
	| "processing"
	| "unavailable"
	| "failed";

export interface DesktopSessionState {
	backend: "native" | "wayland-portal";
	supportedSession: boolean;
	sessionId: string | undefined;
	sessionCreatedAt: string | undefined;
	observationId: string | undefined;
	workerPid: number | undefined;
	permission: DesktopPermission | undefined;
	openError: Error | undefined;
	captureError: Error | undefined;
	opening: boolean;
	hasPending: boolean;
	observing: boolean;
	activity: DesktopActivity | undefined;
}

export interface DesktopTargetMetadata {
	desktop_backend: "macos-native" | "windows-native" | "wayland-portal";
	desktop_scope: "monitor";
	window_attribution: "unavailable";
	display_id?: string;
	pipewire_node_id?: number;
	coordinate_width?: number;
	coordinate_height?: number;
}

export interface DesktopStatus extends Partial<DesktopTargetMetadata> {
	state: DesktopSessionPhase;
	message: string;
	next_action?: {
		tool: "computer";
		arguments: { action: "open" | "observe"; session_id?: string };
	};
	error_details?: HostSpanError["details"];
	session_id?: string;
	session_created_at?: string | undefined;
	worker_pid?: number | undefined;
	lifetime?: "explicit_close_or_os_end_or_worker_exit";
	required_os_permission?: DesktopPermission;
	activity?: DesktopActivity;
	frame_ready?: boolean;
	retry_after_ms?: number;
}

export function buildDesktopStatus(
	state: DesktopSessionState,
	desktopTarget: DesktopTargetMetadata,
): DesktopStatus {
	if (!state.sessionId)
		return {
			state: state.openError ? "failed" : "closed",
			message: state.openError
				? `Desktop connection failed: ${state.openError.message}`
				: state.supportedSession
					? "Desktop control is closed."
					: "This daemon has no supported desktop session. Use file or process tools for non-GUI work.",
			...(state.openError instanceof HostSpanError
				? { error_details: state.openError.details }
				: {}),
			...(state.supportedSession && !state.openError
				? { next_action: { tool: "computer" as const, arguments: { action: "open" as const } } }
				: {}),
		};
	return {
		...desktopTarget,
		session_id: state.sessionId,
		session_created_at: state.sessionCreatedAt,
		worker_pid: state.workerPid,
		lifetime: "explicit_close_or_os_end_or_worker_exit",
		state: state.opening
			? state.backend === "native" && !state.permission
				? "connecting"
				: "awaiting_consent"
			: state.hasPending || state.observing
				? "processing"
				: state.captureError
					? "unavailable"
					: "ready",
		...(state.permission ? { required_os_permission: state.permission } : {}),
		...(state.activity ? { activity: state.activity } : {}),
		message: state.opening
			? state.permission
				? state.permission === "screen_recording"
					? "Waiting for macOS Screen Recording access. When HostSpan is allowed in System Settings, observe this same session to recheck access."
					: "Allow HostSpan in macOS Accessibility settings. Close computer to cancel waiting."
				: state.backend === "native"
					? "Connecting to this computer's logged-in desktop."
					: "Select a screen and allow control in the desktop sharing dialog. You can close to cancel."
			: state.activity === "viewing"
				? "HostSpan is viewing this screen."
				: state.activity === "controlling"
					? "HostSpan is controlling this screen."
					: state.hasPending || state.observing
						? "A desktop action is processing. Wait before sending another input."
						: state.captureError
							? `Desktop capture unavailable: ${state.captureError.message}`
							: "Desktop connected. Observe the screen before choosing where to act.",
		frame_ready:
			!!state.observationId && !state.captureError && !state.observing,
		...(state.captureError instanceof HostSpanError
			? { error_details: state.captureError.details }
			: {}),
		next_action: {
			tool: "computer",
			arguments: { action: "observe", session_id: state.sessionId },
		},
		...(state.opening || state.hasPending || state.observing
			? { retry_after_ms: 1000 }
			: {}),
	};
}
