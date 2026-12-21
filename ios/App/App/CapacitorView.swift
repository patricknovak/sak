import SwiftUI
import Capacitor

// The site's view, with the app's own pieces added to the bridge: plugins written in this project (not installed from
// a package) are named here, since nothing else registers them.
class AppViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(LiveNightPlugin())
        bridge?.registerPluginInstance(AppleSignInPlugin())
        bridge?.registerPluginInstance(AppLockPlugin())
        bridge?.registerPluginInstance(ShareInPlugin())
        bridge?.registerPluginInstance(OnDeviceModelPlugin())
        // a swipe in from the left edge goes back a page, as in every iPhone app and as the site already does when it
        // is added to the Home Screen from Safari (docs/DEVELOPMENT.md §9.91)
        webView?.allowsBackForwardNavigationGestures = true
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        AppViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
