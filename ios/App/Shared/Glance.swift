import Foundation

// What the Home Screen and Lock Screen widgets show (docs/DEVELOPMENT.md §9.77): where a member stands in the league
// or pool they last had open, and the next thing with a time on it. The app writes it each time those numbers are on
// screen (LiveNightPlugin's `glance`, from src/lib/glance.ts) into the group both the app and the widget extension
// can read; the widget draws what was last written and counts down to `nextAt` by itself. Compiled into both.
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
}
