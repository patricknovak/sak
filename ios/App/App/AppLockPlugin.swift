import Foundation
import Capacitor
import LocalAuthentication

// Face ID to open the app (docs/DEVELOPMENT.md §9.88): a member's own choice on their profile. The site asks
// (src/lib/appLock.ts) and draws its cover until the phone says yes. The phone's passcode is the way in when the face
// or finger isn't read, as everywhere on an iPhone. Nothing is kept here and nothing leaves the phone.
@objc(AppLockPlugin)
public class AppLockPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppLockPlugin"
    public let jsName = "AppLock"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "verify", returnType: CAPPluginReturnPromise)
    ]

    @objc func available(_ call: CAPPluginCall) {
        let context = LAContext()
        var error: NSError?
        let ok = context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error)
        // what the phone has, for the switch's words: a face, a finger, or only its passcode
        _ = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
        let kind: String
        switch context.biometryType {
        case .faceID: kind = "face"
        case .touchID: kind = "touch"
        default: kind = "code"
        }
        call.resolve(["ok": ok, "kind": kind])
    }

    @objc func verify(_ call: CAPPluginCall) {
        let context = LAContext()
        let reason = call.getString("reason") ?? "Open Super Pools"
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { ok, _ in
            call.resolve(["ok": ok])
        }
    }
}
