import Foundation
import Capacitor
#if canImport(ActivityKit)
import ActivityKit
#endif
import UIKit
import WidgetKit

// The game night on the Lock Screen, from the site's side (src/lib/liveNight.ts): the site starts it when a game
// night is on and the member has players in it, keeps it fresh while the app is open, and ends it when the night is
// final. Each activity has a token the server needs to update it while the app is closed; it is handed to the site
// as a "token" event and the site registers it. One night at a time: starting another ends the one before.
@objc(LiveNightPlugin)
public class LiveNightPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LiveNightPlugin"
    public let jsName = "LiveNight"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "glance", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pools", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "actions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "places", returnType: CAPPluginReturnPromise)
    ]

    private var watching: Task<Void, Never>?

    @objc func available(_ call: CAPPluginCall) {
        if #available(iOS 16.2, *) {
            call.resolve(["ok": ActivityAuthorizationInfo().areActivitiesEnabled])
        } else {
            call.resolve(["ok": false])
        }
    }

    @available(iOS 16.2, *)
    private func state(_ call: CAPPluginCall) -> NightAttributes.ContentState {
        let s = call.getObject("state") ?? [:]
        return NightAttributes.ContentState(
            points: (s["points"] as? NSNumber)?.doubleValue ?? 0,
            rank: (s["rank"] as? NSNumber)?.intValue ?? 0,
            of: (s["of"] as? NSNumber)?.intValue ?? 0,
            live: (s["live"] as? NSNumber)?.intValue ?? 0,
            left: (s["left"] as? NSNumber)?.intValue ?? 0,
            line: s["line"] as? String ?? "",
            lead: s["lead"] as? String ?? "",
            final: s["final"] as? Bool ?? false
        )
    }

    // an update older than this dims the card: the site refreshes every minute or so, the server on every change
    @available(iOS 16.2, *)
    private func content(_ s: NightAttributes.ContentState) -> ActivityContent<NightAttributes.ContentState> {
        ActivityContent(state: s, staleDate: Date().addingTimeInterval(s.final ? 3600 : 15 * 60))
    }

    @objc func start(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { call.resolve(["ok": false]); return }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { call.resolve(["ok": false]); return }
        let attributes = NightAttributes(
            league: call.getString("league") ?? "Super Pools",
            team: call.getString("team") ?? "",
            color: call.getString("color") ?? "#f7c548",
            route: call.getString("route") ?? "/scoreboard",
            pointsWord: call.getString("pointsWord") ?? "points tonight",
            rankWord: call.getString("rankWord") ?? "tonight",
            dayWord: call.getString("dayWord") ?? "Tonight",
            liveWord: call.getString("liveWord") ?? "on the ice",
            leftWord: call.getString("leftWord") ?? "to play"
        )
        let first = state(call)
        Task {
            // one night at a time
            for old in Activity<NightAttributes>.activities { await old.end(nil, dismissalPolicy: .immediate) }
            do {
                let activity = try Activity.request(attributes: attributes, content: self.content(first), pushType: .token)
                self.watch(activity)
                call.resolve(["ok": true, "id": activity.id])
            } catch {
                call.resolve(["ok": false, "error": error.localizedDescription])
            }
        }
    }

    @available(iOS 16.2, *)
    private func watch(_ activity: Activity<NightAttributes>) {
        watching?.cancel()
        watching = Task { [weak self] in
            for await data in activity.pushTokenUpdates {
                let token = data.map { String(format: "%02x", $0) }.joined()
                self?.notifyListeners("token", data: ["token": token, "id": activity.id], retainUntilConsumed: true)
            }
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { call.resolve(["ok": false]); return }
        let next = state(call)
        Task {
            let running = Activity<NightAttributes>.activities
            for a in running { await a.update(self.content(next)) }
            // the app was closed and opened again: pick the token stream back up
            if self.watching == nil, let a = running.first { self.watch(a) }
            call.resolve(["ok": !running.isEmpty])
        }
    }

    @objc func end(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { call.resolve(["ok": false]); return }
        let last = call.getObject("state") != nil ? state(call) : nil
        // a finished night stays on the Lock Screen for a while with its final number, then goes
        let keep = call.getBool("keep") ?? true
        Task {
            for a in Activity<NightAttributes>.activities {
                await a.end(last.map { self.content($0) }, dismissalPolicy: keep ? .after(Date().addingTimeInterval(30 * 60)) : .immediate)
            }
            self.watching?.cancel(); self.watching = nil
            call.resolve(["ok": true])
        }
    }

    // The Home Screen and Lock Screen widget's numbers (Shared/Glance.swift): written whenever the site has them on
    // screen, cleared when the member signs out. The widget is drawn again only when something it shows has changed.
    @objc func glance(_ call: CAPPluginCall) {
        guard let league = call.getString("league"), !league.isEmpty else {
            if Glance.read() != nil { Glance.clear(); WidgetCenter.shared.reloadAllTimelines() }
            call.resolve(["ok": true]); return
        }
        let at = call.getDouble("nextAt").map { Date(timeIntervalSince1970: $0 / 1000) }
        let alert = call.getString("alert").flatMap { $0.isEmpty ? nil : $0 }
        // `feed` is the seat's own address (§9.99): with it the widget reads these numbers by itself between visits
        let feed = call.getString("feed").flatMap { $0.count == 64 ? $0 : nil }
        let next = Glance(league: league, color: call.getString("color") ?? "#f7c548", place: call.getString("place") ?? "",
                          of: call.getString("of") ?? "", score: call.getString("score") ?? "", next: call.getString("next") ?? "",
                          nextAt: at, route: call.getString("route") ?? "/", asOf: Date(), feed: feed,
                          alert: alert, alertRoute: alert == nil ? nil : call.getString("alertRoute"),
                          alertUntil: alert == nil ? nil : call.getDouble("alertUntil").map { Date(timeIntervalSince1970: $0 / 1000) })
        var was = Glance.read()
        was?.asOf = next.asOf
        next.write()
        if was != next { WidgetCenter.shared.reloadAllTimelines() }
        call.resolve(["ok": true])
    }

    // The member's own leagues and pools, for "Open a pool" in Siri, Spotlight and Shortcuts (AppShortcuts.swift,
    // §9.107): a name, the web name and the kind of each, kept on the phone. An empty list (signed out) clears it.
    @objc func pools(_ call: CAPPluginCall) {
        let rows = (call.getArray("pools") ?? []).compactMap { $0 as? [String: Any] }
        let list: [(slug: String, name: String, kind: String)] = rows.compactMap { r in
            guard let slug = r["slug"] as? String, let name = r["name"] as? String, !slug.isEmpty, !name.isEmpty else { return nil }
            return (slug: slug, name: name, kind: (r["kind"] as? String) ?? "predict")
        }
        if PoolShelf.write(Array(list.prefix(40))) { SuperPoolsShortcuts.updateAppShortcutParameters() }
        call.resolve(["ok": true, "count": list.count])
    }

    // Press and hold the app's icon (§9.172): the places this member has, worked out by the site (src/lib/iconActions.ts)
    // and kept by the phone until they change. SceneDelegate opens the one that is chosen. An empty list (signed out)
    // leaves the icon with none.
    @objc func actions(_ call: CAPPluginCall) {
        let rows = (call.getArray("actions") ?? []).compactMap { $0 as? [String: Any] }
        let items: [UIApplicationShortcutItem] = rows.prefix(4).compactMap { a in
            guard let id = a["id"] as? String, let title = a["title"] as? String, let route = a["route"] as? String, route.hasPrefix("/") else { return nil }
            return UIApplicationShortcutItem(type: "com.superpoolsai.app." + id, localizedTitle: title, localizedSubtitle: a["sub"] as? String,
                                             icon: (a["symbol"] as? String).map { UIApplicationShortcutIcon(systemImageName: $0) },
                                             userInfo: ["route": route as NSString])
        }
        DispatchQueue.main.async {
            UIApplication.shared.shortcutItems = items
            call.resolve(["ok": true, "count": items.count])
        }
    }

    // The pages of the league or pool that is open, for an iPad's menu bar and a keyboard (PageMenus in App.swift, §9.173)
    @objc func places(_ call: CAPPluginCall) {
        let rows = (call.getArray("places") ?? []).compactMap { $0 as? [String: Any] }
        let list: [Place] = rows.compactMap { p in
            guard let title = p["title"] as? String, let route = p["route"] as? String, !title.isEmpty, route.hasPrefix("/") else { return nil }
            return Place(title: title, route: route, symbol: p["symbol"] as? String ?? "square.grid.2x2", group: p["group"] as? String)
        }
        DispatchQueue.main.async {
            if Places.shared.list != list { Places.shared.list = list }
            call.resolve(["ok": true, "count": list.count])
        }
    }
}
