import UIKit
import Capacitor

// SwiftUI owns the window, and a scene delegate that implements scene(_:openURLContexts:) would take URL delivery
// away from App.swift's .onOpenURL, so links stay there. What lives here is what SwiftUI doesn't surface: the Home
// Screen quick actions (press and hold the app's icon: My lineup, Live scores, Chat, My pools; Info.plist names them
// and the page each opens). A quick action reaches the site the way a link does, as an address on the one app's host
// (src/lib/native.ts reads it with linkToRoute), so a cold start and a return to the app take the same road.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        if let item = connectionOptions.shortcutItem { _ = open(item) }
    }

    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        completionHandler(open(shortcutItem))
    }

    private func open(_ item: UIApplicationShortcutItem) -> Bool {
        guard let route = item.userInfo?["route"] as? String, route.hasPrefix("/"),
              let url = URL(string: "https://app.superpoolsai.com/#" + route) else { return false }
        return ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
    }
}
