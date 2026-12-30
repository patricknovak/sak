import ActivityKit
import WidgetKit
import SwiftUI

// The game night, drawn (see Shared/NightActivity.swift for what it carries). The Lock Screen card reads left to
// right the way the app's Tonight card does: the points, the place, who is on the ice. A tap opens the live scoreboard
// in the member's league. Updates arrive from the app while it is open and from the server while it isn't; an update
// older than its stale date dims the card rather than showing an old number as live.
//
// The look (December 2026): a scoreboard. The league's own colour lights the card from one corner, the points are the
// biggest thing on it in a monospaced face that rolls when they change, the place sits in a ring that fills as the
// member climbs, and the last thing that happened runs along the foot like a ticker. In StandBy and on an always-on
// screen the glow and the colour step back so only the numbers are left.
//
// Away from the phone's own screen (30 December 2026, §9.171): an Apple Watch and a car get a small card made for them
// (NightSmall), and where the island leaves each of its halves a circle of 28 points, the points are said whole and the
// place is its ring (Half).

private extension Color {
    init(hex: String) {
        var s = hex.trimmingCharacters(in: .whitespaces)
        if s.hasPrefix("#") { s.removeFirst() }
        var v: UInt64 = 0
        guard s.count == 6, Scanner(string: s).scanHexInt64(&v) else { self = Color(red: 0.97, green: 0.77, blue: 0.28); return }
        self = Color(red: Double((v >> 16) & 0xff) / 255, green: Double((v >> 8) & 0xff) / 255, blue: Double(v & 0xff) / 255)
    }
}

private let ink = Color(red: 0.02, green: 0.03, blue: 0.06)
private let live = Color(red: 1.0, green: 0.27, blue: 0.27)

private func ordinal(_ n: Int) -> String {
    let t = n % 100
    if t >= 11 && t <= 13 { return "\(n)th" }
    switch n % 10 { case 1: return "\(n)st"; case 2: return "\(n)nd"; case 3: return "\(n)rd"; default: return "\(n)th" }
}

private func pts(_ p: Double) -> String { String(format: p == p.rounded() ? "%.0f" : "%.1f", p) }

// the points in the room of a small circle: whole, and in thousands once they come to four figures
private func inCircle(_ p: Double) -> String {
    p.rounded() < 1000 ? String(format: "%.0f", p) : String(format: p < 9950 ? "%.1fk" : "%.0fk", p / 1000)
}

// The last line of the card in fewer words, where the whole of it won't go across a watch: who, and what it was worth
// ("Reyes: +3.5"), or the first of a pool's games. The lines are written by nightState.ts and poolNightState.ts.
private func brief(_ line: String) -> String {
    if let more = line.range(of: " · ") { return String(line[..<more.lowerBound]) }
    guard let last = line.range(of: ", ", options: .backwards) else { return line }
    for said in [": ", " leads your night, "] {
        if let at = line.range(of: said) { return "\(line[..<at.lowerBound]): \(line[last.upperBound...])" }
    }
    return line
}

// how far up the table: 1 when first, near 0 when last; nothing to fill before the place is known
private func climb(_ s: NightAttributes.ContentState) -> Double {
    guard s.rank > 0, s.of > 1 else { return 0 }
    return max(0.06, Double(s.of - s.rank + 1) / Double(s.of))
}

@available(iOS 16.2, *)
private func link(_ a: NightAttributes) -> URL? {
    URL(string: "https://app.superpoolsai.com/#" + (a.route.hasPrefix("/") ? a.route : "/scoreboard"))
}

// the points, in a face whose digits keep their width, rolling to the new number where the system allows it
private struct Points: View {
    let value: Double
    let size: CGFloat
    var body: some View {
        let t = Text(pts(value)).font(.system(size: size, weight: .black, design: .rounded)).monospacedDigit()
        if #available(iOS 17.0, *) { t.contentTransition(.numericText(value: value)) } else { t }
    }
}

// the place in a ring that fills as the member climbs the table
@available(iOS 16.2, *)
private struct PlaceRing: View {
    let s: NightAttributes.ContentState
    let tint: Color
    let size: CGFloat
    var body: some View {
        ZStack {
            Circle().stroke(Color.white.opacity(0.14), lineWidth: size * 0.09)
            Circle().trim(from: 0, to: climb(s))
                .stroke(tint, style: StrokeStyle(lineWidth: size * 0.09, lineCap: .round))
                .rotationEffect(.degrees(-90))
            VStack(spacing: -1) {
                Text(s.rank > 0 ? ordinal(s.rank) : "–")
                    .font(.system(size: size * 0.3, weight: .heavy, design: .rounded)).monospacedDigit()
                    .minimumScaleFactor(0.6).lineLimit(1)
                // under fifty points across it would be a line nobody can read
                if s.of > 0 && size >= 50 {
                    Text("of \(s.of)").font(.system(size: size * 0.15, weight: .semibold, design: .rounded))
                        .foregroundStyle(.white.opacity(0.6))
                }
            }
            .padding(size * 0.14)
        }
        .frame(width: size, height: size)
    }
}

// the ring with the bare number in it, as large as the room it is given: one of several cards in the island, and the
// island's right half where that is a small circle
@available(iOS 16.2, *)
private struct PlaceMark: View {
    let s: NightAttributes.ContentState
    let tint: Color
    var body: some View {
        ZStack {
            Circle().stroke(Color.white.opacity(0.2), lineWidth: 2)
            Circle().trim(from: 0, to: climb(s)).stroke(tint, style: StrokeStyle(lineWidth: 2, lineCap: .round)).rotationEffect(.degrees(-90))
            Text(s.rank > 0 ? "\(s.rank)" : inCircle(s.points))
                .font(.system(size: 13, weight: .heavy, design: .rounded)).monospacedDigit().minimumScaleFactor(0.5).lineLimit(1)
                .foregroundStyle(tint)
                .padding(3)
        }
        .padding(1)
    }
}

// and the bare points in the same room
private struct PointsMark: View {
    let points: Double
    let tint: Color
    var body: some View {
        Text(inCircle(points)).font(.system(size: 15, weight: .heavy, design: .rounded)).monospacedDigit()
            .minimumScaleFactor(0.5).lineLimit(1).foregroundStyle(tint).padding(.horizontal, 2)
    }
}

// One of the island's two halves. With the phone on its side, on a folding iPhone, and beside two other cards on the
// newest phones, iOS 27 leaves each half a circle of 28 points, where "41.5" and "Final" ended in dots.
@available(iOS 16.2, *)
private struct Half<Narrow: View, Wide: View>: View {
    @ViewBuilder let narrow: Narrow
    @ViewBuilder let wide: Wide
    var body: some View {
        if #available(iOS 27.0, *) { HalfByRoom(narrow: narrow, wide: wide) } else { wide }
    }
}

@available(iOS 27.0, *)
private struct HalfByRoom<Narrow: View, Wide: View>: View {
    @Environment(\.isDynamicIslandLimitedInWidth) private var short
    let narrow: Narrow
    let wide: Wide
    var body: some View { if short { narrow } else { wide } }
}

// what state the night is in, as a small pill: live with a red light, final, or the day word
@available(iOS 16.2, *)
private struct StatePill: View {
    let a: NightAttributes
    let s: NightAttributes.ContentState
    let stale: Bool
    var body: some View {
        HStack(spacing: 4) {
            if stale {
                Image(systemName: "arrow.clockwise").font(.system(size: 8, weight: .bold))
                Text("Open for the latest")
            } else if s.final {
                Image(systemName: "flag.checkered").font(.system(size: 8, weight: .bold))
                Text("Final")
            } else if s.live > 0 {
                Circle().fill(live).frame(width: 6, height: 6)
                Text("Live")
            } else {
                Text(a.dayWord)
            }
        }
        .font(.system(size: 11, weight: .bold, design: .rounded))
        .textCase(.uppercase)
        .kerning(0.6)
        .padding(.horizontal, 8).padding(.vertical, 3)
        .background(Capsule().fill(Color.white.opacity(s.live > 0 && !s.final && !stale ? 0.14 : 0.08)))
        .foregroundStyle(.white.opacity(0.9))
    }
}

@available(iOS 16.2, *)
private struct NightCounts: View {
    let a: NightAttributes
    let s: NightAttributes.ContentState
    var body: some View {
        HStack(spacing: 12) {
            if !s.final {
                if s.live > 0 {
                    Label { Text("\(s.live) \(a.liveWord)") } icon: { Image(systemName: "dot.radiowaves.left.and.right").foregroundStyle(live) }
                        .fontWeight(.semibold)
                }
                if s.left > 0 {
                    Label { Text("\(s.left) \(a.leftWord)") } icon: { Image(systemName: "clock") }
                        .foregroundStyle(.white.opacity(0.65))
                }
            }
            Spacer(minLength: 0)
            if !s.lead.isEmpty {
                Label { Text(s.lead).lineLimit(1) } icon: { Image(systemName: "crown.fill") }
                    .foregroundStyle(.white.opacity(0.65))
            }
        }
        .font(.system(size: 12, design: .rounded))
        .labelStyle(TightLabel())
    }
}

private struct TightLabel: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 4) { configuration.icon.font(.system(size: 10, weight: .bold)); configuration.title }
    }
}

@available(iOS 16.2, *)
struct NightLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: NightAttributes.self) { context in
            NightCard(a: context.attributes, s: context.state, stale: context.isStale)
                .activityBackgroundTint(ink.opacity(0.94))
                .activitySystemActionForegroundColor(.white)
                .widgetURL(link(context.attributes))
        } dynamicIsland: { context in
            let tint = Color(hex: context.attributes.color)
            let s = context.state
            let a = context.attributes
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 0) {
                        Points(value: s.points, size: 34).foregroundStyle(tint)
                        Text(a.pointsWord).font(.system(size: 11, weight: .medium, design: .rounded)).foregroundStyle(.secondary)
                    }
                    .padding(.leading, 6)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    PlaceRing(s: s, tint: tint, size: 52).padding(.trailing, 6)
                }
                DynamicIslandExpandedRegion(.center) {
                    VStack(spacing: 2) {
                        Text(a.league).font(.system(size: 12, weight: .bold, design: .rounded)).lineLimit(1)
                        Text(a.team).font(.system(size: 11, design: .rounded)).foregroundStyle(.secondary).lineLimit(1)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 6) {
                        if !s.line.isEmpty {
                            HStack(spacing: 6) {
                                Rectangle().fill(tint).frame(width: 3).clipShape(Capsule())
                                Text(s.line).font(.system(size: 14, weight: .semibold, design: .rounded)).lineLimit(2)
                            }
                            .fixedSize(horizontal: false, vertical: true)
                        }
                        NightCounts(a: a, s: s)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 6).padding(.top, 2)
                }
            } compactLeading: {
                Half {
                    PointsMark(points: s.points, tint: tint)
                } wide: {
                    HStack(spacing: 4) {
                        Circle().fill(s.live > 0 && !s.final ? live : tint).frame(width: 7, height: 7)
                        Points(value: s.points, size: 15).foregroundStyle(tint)
                    }
                }
            } compactTrailing: {
                Half {
                    // with no place to show there is nothing to put here, and the island hides an empty half
                    if s.rank > 0 { PlaceMark(s: s, tint: tint) }
                } wide: {
                    // before anyone is ahead there is no place to say (nightState.ts), and before a game has begun nothing is live
                    Text(s.final ? "Final" : s.rank > 0 ? ordinal(s.rank) : s.live > 0 ? "Live" : a.dayWord)
                        .font(.system(size: 14, weight: .heavy, design: .rounded)).monospacedDigit().minimumScaleFactor(0.7).lineLimit(1)
                }
            } minimal: {
                PlaceMark(s: s, tint: tint)
            }
            .widgetURL(link(a))
            .keylineTint(tint)
        }
        .withSmallCard()
    }
}

private extension WidgetConfiguration {
    // without a card made for them, a watch and a car put the island's two halves side by side
    func withSmallCard() -> some WidgetConfiguration {
        if #available(iOS 18.0, *) { return supplementalActivityFamilies([.small]) }
        return self
    }
}

// The Lock Screen's card, or the small one where the system asks for it. Which it is can only be read inside a view.
@available(iOS 16.2, *)
private struct NightCard: View {
    let a: NightAttributes
    let s: NightAttributes.ContentState
    let stale: Bool
    var body: some View {
        if #available(iOS 18.0, *) { NightCardBySize(a: a, s: s, stale: stale) } else { NightLockScreen(a: a, s: s, stale: stale) }
    }
}

@available(iOS 18.0, *)
private struct NightCardBySize: View {
    @Environment(\.activityFamily) private var size
    let a: NightAttributes
    let s: NightAttributes.ContentState
    let stale: Bool
    var body: some View {
        if size == .small { NightSmall(a: a, s: s, stale: stale) } else { NightLockScreen(a: a, s: s, stale: stale) }
    }
}

// On an Apple Watch (at the top of the Smart Stack) and on a car's screen: the points, the place and what just happened,
// as large as the room allows, for a look of a second. A watch leaves it 152 to 198 points by 70 to 82, a car 170 to 240
// by 78 or 100. A tap on the watch offers the app on the phone; in a car nothing can be tapped.
@available(iOS 16.2, *)
private struct NightSmall: View {
    @Environment(\.isLuminanceReduced) private var dim
    let a: NightAttributes
    let s: NightAttributes.ContentState
    let stale: Bool
    var body: some View {
        ViewThatFits(in: .vertical) {
            card(points: 42, ring: 52, words: 16)
            card(points: 32, ring: 40, words: 13)
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 10).padding(.vertical, 6)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .opacity(stale ? 0.7 : 1)
    }

    private func card(points: CGFloat, ring: CGFloat, words: CGFloat) -> some View {
        let tint = dim ? Color.white.opacity(0.7) : Color(hex: a.color)
        return VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 6) {
                Points(value: s.points, size: points).minimumScaleFactor(0.6).lineLimit(1)
                if s.final {
                    Text("Final").font(.system(size: words - 2, weight: .bold, design: .rounded)).textCase(.uppercase).foregroundStyle(.white.opacity(0.7))
                } else if s.live > 0 && !stale {
                    Circle().fill(live).frame(width: 7, height: 7)
                }
                Spacer(minLength: 0)
                if s.rank > 0 { PlaceRing(s: s, tint: tint, size: ring) }
            }
            .frame(height: ring)
            HStack(spacing: 6) {
                Capsule().fill(tint).frame(width: 3, height: words)
                ViewThatFits(in: .horizontal) {
                    Text(happened).lineLimit(1)
                    // the whole of it a little smaller before any of it is left out
                    Text(happened).lineLimit(1).font(.system(size: words * 0.86, weight: .semibold, design: .rounded))
                    Text(happened).lineLimit(1).font(.system(size: words * 0.75, weight: .semibold, design: .rounded))
                    Text(brief(happened)).lineLimit(1).minimumScaleFactor(0.7)
                }
                .font(.system(size: words, weight: .semibold, design: .rounded))
            }
        }
    }

    // the last thing that happened, else who is on, else who is still to come
    private var happened: String {
        if stale { return "Open for the latest" }
        if !s.line.isEmpty { return s.line }
        if s.live > 0 { return "\(s.live) \(a.liveWord)" }
        if s.left > 0 { return "\(s.left) \(a.leftWord)" }
        return a.pointsWord
    }
}

// The league's colour over one corner of the card. StandBy has no card: it stretches the background over the whole screen,
// and the glow stopped dead along the edge the card would have had.
@available(iOS 16.2, *)
private struct Glow: View {
    let tint: Color
    var body: some View {
        if #available(iOS 17.0, *) { GlowOnCard(tint: tint) } else { Glow.over(tint) }
    }
    static func over(_ tint: Color) -> some View {
        RadialGradient(colors: [tint.opacity(0.38), tint.opacity(0)], center: .topLeading, startRadius: 0, endRadius: 260)
    }
}

@available(iOS 17.0, *)
private struct GlowOnCard: View {
    @Environment(\.showsWidgetContainerBackground) private var card
    let tint: Color
    var body: some View { if card { Glow.over(tint) } }
}

@available(iOS 16.2, *)
private struct NightLockScreen: View {
    @Environment(\.isLuminanceReduced) private var dim
    let a: NightAttributes
    let s: NightAttributes.ContentState
    let stale: Bool
    var body: some View {
        let tint = Color(hex: a.color)
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center, spacing: 6) {
                RoundedRectangle(cornerRadius: 2).fill(tint).frame(width: 4, height: 12)
                Text(a.league.uppercased()).font(.system(size: 11, weight: .heavy, design: .rounded)).kerning(1.1)
                    .foregroundStyle(dim ? .white.opacity(0.7) : tint).lineLimit(1)
                Spacer(minLength: 8)
                StatePill(a: a, s: s, stale: stale)
            }
            HStack(alignment: .center, spacing: 14) {
                VStack(alignment: .leading, spacing: -4) {
                    Points(value: s.points, size: 50).foregroundStyle(.white)
                    HStack(spacing: 4) {
                        Text(a.team).fontWeight(.semibold).lineLimit(1)
                        Text("·").foregroundStyle(.white.opacity(0.4))
                        Text(a.pointsWord).lineLimit(1)
                    }
                    .font(.system(size: 12, design: .rounded))
                    .foregroundStyle(.white.opacity(0.65))
                }
                Spacer(minLength: 0)
                if s.rank > 0 { PlaceRing(s: s, tint: dim ? .white.opacity(0.7) : tint, size: 62).foregroundStyle(.white) }
            }
            if !s.line.isEmpty {
                HStack(spacing: 8) {
                    Rectangle().fill(tint).frame(width: 3).clipShape(Capsule())
                    Text(s.line).font(.system(size: 14, weight: .semibold, design: .rounded)).foregroundStyle(.white).lineLimit(2)
                }
                .fixedSize(horizontal: false, vertical: true)
            }
            NightCounts(a: a, s: s).foregroundStyle(.white)
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .background(alignment: .topLeading) {
            if !dim { Glow(tint: tint) }
        }
        .opacity(stale ? 0.7 : 1)
    }
}
