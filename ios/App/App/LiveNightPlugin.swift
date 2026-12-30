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
// as a "token" event and the site registers it. One fantasy night and one pool's day at a time: starting another of the
// same kind ends the one before, and one that is already up, started by the server with the app closed (§9.174), is
// taken over instead of joined by a second.
@objc(LiveNightPlugin)
public class LiveNightPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LiveNightPlugin"
    public let jsName = "LiveNight"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startToken", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "glance", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pools", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "actions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "places", returnType: CAPPluginReturnPromise)
    ]

    // the cards whose token is being listened to, by the card's id; touched on the main actor only
    private var watching: [String: Task<Void, Never>] = [:]
    private var listening: [Task<Void, Never>] = []

    override public func load() {
        // a card the server starts listens to a channel (iOS 18), so an older iPhone is never offered as a place for one
        guard #available(iOS 18.0, *) else { return }
        listening.append(Task { [weak self] in
            for await data in Activity<NightAttributes>.pushToStartTokenUpdates {
                self?.notifyListeners("startToken", data: ["token": Self.hex(data)], retainUntilConsumed: true)
            }
        })
        // the server's card and the app's own can cross at puck drop: the one that was there first stays
        listening.append(Task {
            for await new in Activity<NightAttributes>.activityUpdates where Self.up(new) {
                let twin = Activity<NightAttributes>.activities.contains { $0.id != new.id && Self.up($0) && Self.sameNight($0.attributes, new.attributes) }
                if twin { await new.end(nil, dismissalPolicy: .immediate) }
            }
        })
    }

    deinit {
        listening.forEach { $0.cancel() }
        watching.values.forEach { $0.cancel() }
    }

    private static func hex(_ data: Data) -> String { data.map { String(format: "%02x", $0) }.joined() }

    // still on the Lock Screen and still able to change
    @available(iOS 16.2, *)
    private static func up(_ a: Activity<NightAttributes>) -> Bool { a.activityState == .active || a.activityState == .stale }

    @available(iOS 16.2, *)
    private static func kind(_ a: NightAttributes) -> String { a.kind ?? "fantasy" }

    @available(iOS 16.2, *)
    private static func sameNight(_ a: NightAttributes, _ b: NightAttributes) -> Bool {
        a.day != nil && a.day == b.day && kind(a) == kind(b) && a.league == b.league && a.team == b.team
    }

    // The cards a call is about: the ones of the league it names. With none named, all of them.
    @available(iOS 16.2, *)
    private static func cards(_ call: CAPPluginCall) -> [Activity<NightAttributes>] {
        guard let league = call.getString("league") else { return Activity<NightAttributes>.activities }
        let team = call.getString("team") ?? "", what = call.getString("kind") ?? "fantasy", day = call.getString("day")
        return Activity<NightAttributes>.activities.filter {
            $0.attributes.league == league && $0.attributes.team == team && kind($0.attributes) == what && ($0.attributes.day == nil || day == nil || $0.attributes.day == day)
        }
    }

    // Where the server may start a card on this phone; none on an older iPhone, or before Apple has handed one over.
    // `load` says each new one as it comes, and this answers a page that opened later.
    @objc func startToken(_ call: CAPPluginCall) {
        guard #available(iOS 18.0, *), let data = Activity<NightAttributes>.pushToStartToken else { call.resolve(["token": ""]); return }
        call.resolve(["token": Self.hex(data)])
    }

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
            leftWord: call.getString("leftWord") ?? "to play",
            kind: call.getString("kind") ?? "fantasy",
            day: call.getString("day")
        )
        let first = state(call)
        Task { @MainActor in
            // this night is up already: the server started it, or the app was closed and opened again
            if let on = Activity<NightAttributes>.activities.first(where: { Self.up($0) && Self.sameNight($0.attributes, attributes) }) {
                await on.update(self.content(first))
                self.watch(on)
                call.resolve(["ok": true, "id": on.id, "token": on.pushToken.map(Self.hex) ?? ""])
                return
            }
            // one night of a kind at a time
            for old in Activity<NightAttributes>.activities where Self.kind(old.attributes) == Self.kind(attributes) {
                await old.end(nil, dismissalPolicy: .immediate)
            }
            do {
                let activity = try Activity.request(attributes: attributes, content: self.content(first), pushType: .token)
                self.watch(activity)
                call.resolve(["ok": true, "id": activity.id])
            } catch {
                call.resolve(["ok": false, "error": error.localizedDescription])
            }
        }
    }

    // a card the server started has no token of its own, and nothing comes of listening for one
    @available(iOS 16.2, *)
    @MainActor private func watch(_ activity: Activity<NightAttributes>) {
        guard watching[activity.id] == nil else { return }
        let about = activity.attributes
        watching[activity.id] = Task { [weak self] in
            for await data in activity.pushTokenUpdates {
                self?.notifyListeners("token", data: ["token": Self.hex(data), "id": activity.id, "league": about.league, "team": about.team,
                                                      "kind": Self.kind(about), "day": about.day ?? ""], retainUntilConsumed: true)
            }
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { call.resolve(["ok": false]); return }
        let next = state(call)
        Task { @MainActor in
            let running = Self.cards(call).filter { Self.up($0) }
            for a in running { await a.update(self.content(next)); self.watch(a) }
            call.resolve(["ok": !running.isEmpty])
        }
    }

    @objc func end(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { call.resolve(["ok": false]); return }
        let last = call.getObject("state") != nil ? state(call) : nil
        // a finished night stays on the Lock Screen for a while with its final number, then goes
        let keep = call.getBool("keep") ?? true
        Task { @MainActor in
            for a in Self.cards(call) {
                await a.end(last.map { self.content($0) }, dismissalPolicy: keep ? .after(Date().addingTimeInterval(30 * 60)) : .immediate)
                self.watching.removeValue(forKey: a.id)?.cancel()
            }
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
