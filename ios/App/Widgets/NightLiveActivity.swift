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

private func pts(_ p: Double) -> String {
    p == p.rounded() ? String(format: "%.0f", p) : String(format: "%.1f", p)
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
                if s.of > 0 {
                    Text("of \(s.of)").font(.system(size: size * 0.15, weight: .semibold, design: .rounded))
                        .foregroundStyle(.white.opacity(0.6))
                }
            }
            .padding(size * 0.14)
        }
        .frame(width: size, height: size)
    }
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
            NightLockScreen(a: context.attributes, s: context.state, stale: context.isStale)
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
                HStack(spacing: 4) {
                    Circle().fill(s.live > 0 && !s.final ? live : tint).frame(width: 7, height: 7)
                    Points(value: s.points, size: 15).foregroundStyle(tint)
                }
            } compactTrailing: {
                Text(s.final ? "Final" : s.rank > 0 ? ordinal(s.rank) : "Live")
                    .font(.system(size: 14, weight: .heavy, design: .rounded)).monospacedDigit()
            } minimal: {
                ZStack {
                    Circle().trim(from: 0, to: climb(s)).stroke(tint, style: StrokeStyle(lineWidth: 2, lineCap: .round)).rotationEffect(.degrees(-90))
                    Text(s.rank > 0 ? "\(s.rank)" : pts(s.points))
                        .font(.system(size: 12, weight: .heavy, design: .rounded)).monospacedDigit().minimumScaleFactor(0.5)
                        .foregroundStyle(tint)
                }
            }
            .widgetURL(link(a))
            .keylineTint(tint)
        }
    }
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
            if !dim {
                RadialGradient(colors: [tint.opacity(0.38), tint.opacity(0)], center: .topLeading, startRadius: 0, endRadius: 260)
            }
        }
        .opacity(stale ? 0.7 : 1)
    }
}
