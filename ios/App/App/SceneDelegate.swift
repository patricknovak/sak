import UIKit
import Capacitor

// SwiftUI owns the window, and a scene delegate that implements scene(_:openURLContexts:) would take URL delivery
// away from App.swift's .onOpenURL, so links stay there. What lives here is what SwiftUI doesn't surface: the Home
// Screen quick actions (press and hold the app's icon). Which ones there are, and the page each opens, the site hands
// over for the member who is signed in (LiveNightPlugin.actions, src/lib/iconActions.ts). A quick action reaches the
// site the way a link does, as an address on the one app's host (src/lib/native.ts reads it with linkToRoute), so a
// cold start and a return to the app take the same road.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        if let item = connectionOptions.shortcutItem { _ = open(item) }
    }

    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        completionHandler(open(shortcutItem))
    }

    // An iPad can show the app in a window, whose own buttons stand in its top left corner, over the site's top bar.
    // Asked for this way they get a strip of their own above it, which the page is told to keep clear of as it is of
    // the clock (docs/DEVELOPMENT.md §9.173).
    @available(iOS 26.0, *)
    func preferredWindowingControlStyle(for windowScene: UIWindowScene) -> UIWindowScene.WindowingControlStyle { .minimal }

    private func open(_ item: UIApplicationShortcutItem) -> Bool {
        guard let route = item.userInfo?["route"] as? String, route.hasPrefix("/"),
              let url = URL(string: "https://app.superpoolsai.com/#" + route) else { return false }
        return ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
    }
}
