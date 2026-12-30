import Foundation
#if canImport(ActivityKit)
import ActivityKit

// A game night on the Lock Screen and in the Dynamic Island (docs/DEVELOPMENT.md §9.74): a member's points tonight,
// where they stand in the league, who they have on the ice, and the last thing that happened. Compiled into the app
// (which starts and ends it, LiveNightPlugin.swift) and into the widget extension (which draws it,
// NightLiveActivity.swift). The names of ContentState's fields are also the JSON keys the server sends in an update
// (supabase/functions/_shared/liveActivity.ts): change one and change the other.
@available(iOS 16.2, *)
struct NightAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var points: Double        // the member's points tonight
        var rank: Int             // their place on the night, 1 is first; 0 when not known yet
        var of: Int               // teams in the league
        var live: Int             // their players in a game right now
        var left: Int             // their players still to start
        var line: String          // the last thing that happened ("McDavid scores, +3.5"), or what's next
        var lead: String          // the night's leader and their points ("Terry 41.5"), empty when it's the member
        var final: Bool           // every game is over
    }

    var league: String            // the league's name, as the top bar shows it
    var team: String              // the member's team
    var color: String             // the league's colour, "#rrggbb"
    var route: String             // the page a tap opens, inside the league ("/p/<web name>/scoreboard")
    // The card's few words, so one card serves a fantasy night and a pool's game day (§9.83). The app sets them when
    // it starts the card; a fantasy night's are the defaults in LiveNightPlugin.swift.
    var pointsWord: String        // under the big number in the island: "points tonight", "in the pool"
    var rankWord: String          // after "of 8": "tonight", "in the pool"
    var dayWord: String           // the corner of the card: "Tonight", "Today"
    var liveWord: String          // after the count of what's on now: "on the ice", "live"
    var leftWord: String          // after the count of what's still to come: "to play", "to start"
    // which night this is, so the app knows one it finds already up, started by the server (§9.175). A card started by
    // an app from before that has neither.
    var kind: String? = nil       // "fantasy" or "predict"
    var day: String? = nil        // "2026-12-30"
}
#endif
