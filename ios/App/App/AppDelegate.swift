import UIKit
import Capacitor
import UserNotifications

class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        registerAlertButtons()
        return true
    }

    // The buttons under an alert, shown when it is pressed and held. Each opens a page in the league the alert came
    // from; the site works out which (src/lib/native.ts). This list is supabase/functions/_shared/alertActions.ts,
    // category by category, and alert-actions.test.mjs fails if the two differ.
    static let alertButtons: [(String, [(String, String)])] = [
        ("lineup", [("team", "Set my lineup"), ("players", "Find a pickup")]),
        ("night", [("scoreboard", "Live scores"), ("team", "My lineup")]),
        ("trade", [("trades", "See the offer"), ("chat", "Talk it over")]),
        ("draft", [("draft", "Make my pick")]),
        ("calls", [("questions", "Make my calls"), ("leaders", "The table")]),
        ("settled", [("leaders", "See the table"), ("questions", "What’s still open")]),
    ]

    private func registerAlertButtons() {
        let categories = AppDelegate.alertButtons.map { (id, buttons) in
            UNNotificationCategory(
                identifier: id,
                actions: buttons.map { UNNotificationAction(identifier: $0.0, title: $0.1, options: [.foreground]) },
                intentIdentifiers: [],
                options: []
            )
        }
        UNUserNotificationCenter.current().setNotificationCategories(Set(categories))
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }

    // the phone's push token goes to the alerts plugin, which hands it to the site (src/lib/native.ts)
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    func application(
        _ application: UIApplication,
        supportedInterfaceOrientationsFor window: UIWindow?
    ) -> UIInterfaceOrientationMask {
        ApplicationDelegateProxy.shared.application(application, supportedInterfaceOrientationsFor: window)
    }
}
