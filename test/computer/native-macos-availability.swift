import Foundation

// No permission request, capture, input or original worker/session is used by this fixture.
@main
struct DesktopAvailabilityTest {
    @MainActor
    static func main() throws {
        DesktopWorker.opened = true
        let waiting = DesktopWorker.activityAppearance(.waiting)
        let ready = DesktopWorker.activityAppearance(.ready)
        let viewing = DesktopWorker.activityAppearance(.viewing)
        let controlling = DesktopWorker.activityAppearance(.controlling)
        let completed = DesktopWorker.activityAppearance(.completed)
        let interrupted = DesktopWorker.activityAppearance(.interrupted)
        precondition(waiting.message == "HostSpan: Waiting")
        precondition(ready.message == "HostSpan: Ready")
        precondition(viewing.message == "HostSpan: Viewing")
        precondition(controlling.message == "HostSpan: Controlling")
        precondition(completed.message == "HostSpan: Done")
        precondition(interrupted.message == "HostSpan: Interrupted")
        precondition(DesktopWorker.minimumControllingVisibilityNanoseconds == 250_000_000)
        precondition(DesktopWorker.minimumCompletedVisibilityNanoseconds == 200_000_000)
        precondition(DesktopWorker.minimumInterruptedVisibilityNanoseconds == 350_000_000)
        precondition(DesktopWorker.isDoubleEscape(previous: 10.0, current: 10.5))
        precondition(!DesktopWorker.isDoubleEscape(previous: 10.0, current: 11.0))
        precondition(!DesktopWorker.isDoubleEscape(previous: nil, current: 10.0))
        let symbols = [waiting.symbol, ready.symbol, viewing.symbol, controlling.symbol, completed.symbol, interrupted.symbol]
        precondition(symbols == ["hourglass", "display", "eye", "cursorarrow", "checkmark.circle", "pause.circle"])
        precondition(Set(symbols).count == 6)
        let sessions: [[String: Any]?] = [nil, [:], ["CGSSessionScreenIsLocked": false]]
        for session in sessions {
            try DesktopWorker.requireUnlockedDesktop(session)
            precondition(DesktopWorker.opened)
        }
        do {
            try DesktopWorker.requireUnlockedDesktop(["CGSSessionScreenIsLocked": true])
            fatalError("Locked desktop was accepted")
        } catch {
            let details = (error as NSError).userInfo["error_details"] as? [String: Any]
            precondition(details?["reason"] as? String == "macos_desktop_locked")
            precondition(details?["dispatched"] as? Bool == false)
            precondition(DesktopWorker.opened, "Desktop lock must preserve the session")
            precondition(DesktopWorker.activityPanel == nil)
            precondition(DesktopWorker.activityIcon == nil)
        }
        try DesktopWorker.requireUnlockedDesktop(["CGSSessionScreenIsLocked": false])
        precondition(DesktopWorker.opened)

        // Inject permission states: no OS prompt, capture, input, or TCC mutation.
        try DesktopWorker.requireSessionPermissions(screenRecordingGranted: true, accessibilityGranted: true)
        for permissions in [(false, true), (true, false), (false, false)] {
            DesktopWorker.opened = true
            do {
                try DesktopWorker.requireSessionPermissions(
                    screenRecordingGranted: permissions.0, accessibilityGranted: permissions.1)
                fatalError("Revoked permission left the session open")
            } catch {
                let details = (error as NSError).userInfo["error_details"] as? [String: Any]
                precondition(details?["reason"] as? String == "macos_permission_revoked")
                precondition(!DesktopWorker.opened, "Revocation must close the session")
                precondition(DesktopWorker.activityPanel == nil, "Revocation must remove its indicator")
            }
        }
        // The background access monitor is tested with injected state only:
        // never change real TCC grants or lock the user's console.
        DesktopWorker.opened = true
        precondition(DesktopWorker.monitorAccess(
            screenRecordingGranted: true, accessibilityGranted: true, sessionLocked: true))
        precondition(DesktopWorker.opened, "Lock must preserve the session")
        precondition(DesktopWorker.activityPanel == nil, "Locked console must hide the badge")
        precondition(!DesktopWorker.monitorAccess(
            screenRecordingGranted: false, accessibilityGranted: true, sessionLocked: false))
        precondition(!DesktopWorker.opened, "Permission revocation must end idle access")
        precondition(DesktopWorker.activityPanel == nil, "Idle revocation must remove the badge")
        precondition(DesktopWorker.accessMonitor == nil, "Revocation must stop background polling")

        print("PASS: locked rejection/recovery, idle permission revocation fail-close, no capture/input/consent")
    }
}
