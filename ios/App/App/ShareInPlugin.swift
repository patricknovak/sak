import Foundation
import Capacitor

// Sent to Super Pools from another app (docs/DEVELOPMENT.md §9.96): the share extension leaves what was shared in the
// group (Shared/ShareIn.swift), and the site asks for it here whenever the app comes to the front (src/lib/shareIn.ts).
// The picture is copied into the app's own cache, where the page can read it, and the share is cleared: it is offered
// once. Nothing is sent anywhere from here; the member sends it, or doesn't, from the sheet the site shows.
@objc(ShareInPlugin)
public class ShareInPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShareInPlugin"
    public let jsName = "ShareIn"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise)
    ]

    @objc func take(_ call: CAPPluginCall) {
        guard let item = ShareInBox.read() else { call.resolve([:]); return }
        var out: [String: Any] = ["text": item.text]
        if let from = ShareInBox.imageURL(item) {
            let files = FileManager.default
            let dir = files.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("share-in", isDirectory: true)
            try? files.removeItem(at: dir)
            try? files.createDirectory(at: dir, withIntermediateDirectories: true)
            let to = dir.appendingPathComponent(from.lastPathComponent)
            if (try? files.copyItem(at: from, to: to)) != nil {
                out["path"] = to.path
                out["type"] = "image/jpeg"
            }
        }
        ShareInBox.clear()
        call.resolve(out)
    }
}
