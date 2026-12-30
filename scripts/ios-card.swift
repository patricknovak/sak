
// Put after the card's own file by scripts/ios-card.sh, which says what this is for. It is in no target of the app.
import UIKit

@available(iOS 27.0, *)
@main
struct Draw {
    @MainActor static func main() {
        let out = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
        func league(_ color: String) -> NightAttributes {
            NightAttributes(league: "Frozen Pond", team: "Blue Line Bandits", color: color, route: "/scoreboard", pointsWord: "points tonight",
                            rankWord: "tonight", dayWord: "Tonight", liveWord: "on the ice", leftWord: "to play")
        }
        func night(_ points: Double, _ rank: Int, live: Int, left: Int, _ line: String, final: Bool = false) -> NightAttributes.ContentState {
            NightAttributes.ContentState(points: points, rank: rank, of: 8, live: live, left: left, line: line, lead: rank == 1 ? "" : "Ice Pirates 44.5", final: final)
        }
        let nights: [(name: String, state: NightAttributes.ContentState)] = [
            ("goal", night(41.5, 3, live: 2, left: 3, "Reyes: goal, +3.5")),
            ("long", night(108.5, 12, live: 4, left: 0, "Lindqvist-Hallander: goal, 2 assists, +8.5")),
            ("scores", night(1240, 2, live: 3, left: 1, "KC 17, BUF 14 · DEN 3, LV 0 · +1")),
            ("early", night(0, 1, live: 2, left: 9, "")),
            ("unknown", night(0, 0, live: 1, left: 2, "")),
            ("final", night(63, 1, live: 0, left: 0, "Reyes leads your night, 12.5", final: true)),
        ]
        func save(_ name: String, _ view: some View, _ width: CGFloat, _ height: CGFloat?, corner: CGFloat) {
            let r = ImageRenderer(content: view.frame(width: width, height: height).background(ink)
                .clipShape(RoundedRectangle(cornerRadius: corner, style: .continuous))
                .padding(6).background(Color(white: 0.35)).environment(\.colorScheme, .dark))
            r.scale = 3
            guard let image = r.uiImage, let png = image.pngData() else { print("nothing drawn: \(name)"); return }
            try? png.write(to: out.appendingPathComponent(name + ".png"))
            print(name, image.size)
        }
        let small: [(name: String, width: CGFloat, height: CGFloat)] = [
            ("watch-40mm", 152, 69.5), ("watch-42mm", 176, 72.5), ("watch-ultra", 198, 81.5), ("car-170x78", 170, 78), ("car-240x78", 240, 78), ("car-240x100", 240, 100),
        ]
        let blue = league("#4cc9f0"), tint = Color(hex: "#4cc9f0")
        for (name, s) in nights {
            for at in small { save("small-\(name)-\(at.name)", NightSmall(a: blue, s: s, stale: false), at.width, at.height, corner: 18) }
            save("small-\(name)-gold", NightSmall(a: league("#f7c548"), s: s, stale: false), 198, 81.5, corner: 18)
            save("lock-\(name)", NightLockScreen(a: blue, s: s, stale: false), 408, nil, corner: 24)
            save("island-\(name)-left", PointsMark(points: s.points, tint: tint), 28, 28, corner: 14)
            save("island-\(name)-right", PlaceMark(s: s, tint: tint), 28, 28, corner: 14)
            save("island-\(name)-one-of-several", PlaceMark(s: s, tint: tint), 36.67, 36.67, corner: 18.3)
        }
        save("small-stale", NightSmall(a: blue, s: nights[0].state, stale: true), 152, 69.5, corner: 18)
        save("lock-stale", NightLockScreen(a: blue, s: nights[0].state, stale: true), 408, nil, corner: 24)
    }
}
