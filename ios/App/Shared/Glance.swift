import Foundation

// What the Home Screen and Lock Screen widgets show (docs/DEVELOPMENT.md §9.77): where a member stands in the league
// or pool they last had open, and the next thing with a time on it. The app writes it each time those numbers are on
// screen (LiveNightPlugin's `glance`, from src/lib/glance.ts) into the group both the app and the widget extension
// can read; the widget draws what was last written and counts down to `nextAt` by itself. Compiled into both.
//
// Since §9.99 the app also hands over `feed`, the seat's own address (migration 403's glance_link). With it the widget
// and Siri read the same few words from app.superpoolsai.com/api/glance/<feed> by themselves (worker/glance.ts), so
// the place is right even when the app hasn't been open since yesterday, and `alert` says when tonight needs the
// member: a starter who is out, picks that aren't in.
struct Glance: Codable, Hashable {
    var league: String        // the league's or pool's name
    var color: String         // its colour, "#rrggbb"
    var place: String         // "3rd", or "" when there is no table yet
    var of: String            // "of 8", under the place
    var score: String         // "412.5 pts", "1,240 coins"; "" when there is none
    var next: String          // "Week 16 locks", "Puck drops", "" when nothing is coming
    var nextAt: Date?         // when; the widget counts down to it
    var route: String         // the page a tap opens
    var asOf: Date
    var feed: String?         // the seat's own address, 64 hex characters; nil until the app has one
    var alert: String?        // "1 starter is out tonight", "Your week 16 picks aren't in"
    var alertRoute: String?   // the page that fixes it
    var alertUntil: Date?     // when it stops being true by itself (the lock, the puck drop)

    static let group = "group.com.superpoolsai.app"
    private static let key = "glance.v1"

    static func read() -> Glance? {
        guard let data = UserDefaults(suiteName: group)?.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(Glance.self, from: data)
    }

    func write() {
        guard let data = try? JSONEncoder().encode(self) else { return }
        UserDefaults(suiteName: Glance.group)?.set(data, forKey: Glance.key)
    }

    static func clear() { UserDefaults(suiteName: group)?.removeObject(forKey: key) }

    // what the address answers: the app's own words, times in milliseconds
    private struct Wire: Decodable {
        var league: String
        var color: String?
        var place: String?
        var of: String?
        var score: String?
        var next: String?
        var nextAt: Double?
        var route: String?
        var alert: String?
        var alertRoute: String?
        var alertUntil: Double?
    }

    // Reads the seat's address and keeps the answer. Hands back what is kept when there is no address yet, when the
    // phone is offline or when the answer can't be read; an address that no longer works (the seat changed hands) is
    // let go of, and the widget goes on drawing what it had until the app is opened.
    static func refresh(_ done: @escaping (Glance?) -> Void) {
        guard let was = read(), let feed = was.feed, feed.count == 64,
              let url = URL(string: "https://app.superpoolsai.com/api/glance/" + feed) else { done(read()); return }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        URLSession.shared.dataTask(with: req) { data, response, _ in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            // the app may have written another league's numbers while this was away: those are newer, leave them
            guard var now = read(), now.feed == feed else { done(read()); return }
            if status == 404 { now.feed = nil; now.write(); done(now); return }
            guard status == 200, let data = data, let w = try? JSONDecoder().decode(Wire.self, from: data), !w.league.isEmpty else { done(now); return }
            let at = { (ms: Double?) in ms.map { Date(timeIntervalSince1970: $0 / 1000) } }
            let fresh = Glance(league: w.league, color: w.color ?? now.color, place: w.place ?? "", of: w.of ?? "", score: w.score ?? "",
                               next: w.next ?? "", nextAt: at(w.nextAt), route: w.route ?? now.route, asOf: Date(), feed: feed,
                               alert: (w.alert ?? "").isEmpty ? nil : w.alert, alertRoute: w.alertRoute, alertUntil: at(w.alertUntil))
            fresh.write()
            done(fresh)
        }.resume()
    }

    static func fresh() async -> Glance? {
        await withCheckedContinuation { c in refresh { c.resume(returning: $0) } }
    }

    // what is still true at `date`: a countdown that has run out and a warning whose moment has passed are dropped
    func at(_ date: Date) -> Glance {
        var g = self
        if let t = g.nextAt, t <= date { g.next = ""; g.nextAt = nil }
        if g.alert != nil, let t = g.alertUntil, t <= date { g.alert = nil; g.alertRoute = nil; g.alertUntil = nil }
        return g
    }
}
