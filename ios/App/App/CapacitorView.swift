import SwiftUI
import Capacitor
import WebKit
import ObjectiveC

// The site's view, with the app's own pieces added to the bridge: plugins written in this project (not installed from
// a package) are named here, since nothing else registers them.
class AppViewController: CAPBridgeViewController {
    // the one there is (the app has one window), for the menu bar (App.swift)
    static weak var current: AppViewController?

    // Command and a letter, handed on to the site, which has its own answer to it wherever it is pressed: K finds anything
    // and R reads everything again (src/components/Layout.tsx)
    func press(_ letter: String) {
        webView?.evaluateJavaScript("window.dispatchEvent(new KeyboardEvent('keydown', { key: '\(letter)', metaKey: true }))", completionHandler: nil)
    }

    override open func capacitorDidLoad() {
        AppViewController.current = self
        bridge?.registerPluginInstance(LiveNightPlugin())
        bridge?.registerPluginInstance(AppleSignInPlugin())
        bridge?.registerPluginInstance(AppLockPlugin())
        bridge?.registerPluginInstance(ShareInPlugin())
        bridge?.registerPluginInstance(OnDeviceModelPlugin())
        // a swipe in from the left edge goes back a page, as in every iPhone app and as the site already does when it
        // is added to the Home Screen from Safari (docs/DEVELOPMENT.md §9.91)
        webView?.allowsBackForwardNavigationGestures = true
        // past the top or the foot of a page the rubber band shows the night sky, never the system's white or grey
        let night = UIColor(red: 5 / 255, green: 8 / 255, blue: 15 / 255, alpha: 1)
        webView?.underPageBackgroundColor = night
        webView?.scrollView.backgroundColor = night
        // WebKit puts a bar of its own over the keyboard (up, down and a tick) that no app on the phone has: the site's
        // fields have their own buttons, so the bar is taken away and the keyboard sits straight under the composer
        if let web = webView { hideFormBar(web) }
    }

    // The bar is the input accessory of WebKit's content view, a private class with no switch for it. A subclass of
    // that class, made once at run time, answers no accessory, and the content view is moved onto it. Nothing else in
    // the view changes; if WebKit ever renames the view the bar simply stays.
    private func hideFormBar(_ web: WKWebView) {
        guard let content = web.scrollView.subviews.first(where: { String(describing: type(of: $0)).hasPrefix("WKContent") }) else { return }
        let base: AnyClass = type(of: content)
        let name = "SPNoBar_\(NSStringFromClass(base))"
        var bare: AnyClass? = NSClassFromString(name)
        if bare == nil, let made = objc_allocateClassPair(base, name, 0) {
            let none: @convention(block) (AnyObject) -> AnyObject? = { _ in nil }
            let sel = #selector(getter: UIResponder.inputAccessoryView)
            if let m = class_getInstanceMethod(UIView.self, sel) {
                class_addMethod(made, sel, imp_implementationWithBlock(none), method_getTypeEncoding(m))
            }
            objc_registerClassPair(made)
            bare = made
        }
        if let bare = bare { object_setClass(content, bare) }
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        AppViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
