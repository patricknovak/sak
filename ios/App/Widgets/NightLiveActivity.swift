import ActivityKit
import WidgetKit
import SwiftUI

// The game night, drawn (see Shared/NightActivity.swift for what it carries). The Lock Screen card reads left to
// right the way the app's Tonight card does: the points, the place, who is on the ice. A tap opens the live scoreboard
// in the member's league. Updates arrive from the app while it is open and from the server while it isn't; an update
// older than its stale date dims the card rather than showing an old number as live.

private extension Color {
    init(hex: String) {
        var s = hex.trimmingCharacters(in: .whitespaces)
        if s.hasPrefix("#") { s.removeFirst() }
        var v: UInt64 = 0
        guard s.count == 6, Scanner(string: s).scanHexInt64(&v) else { self = Color(red: 0.97, green: 0.77, blue: 0.28); return }
        self = Color(red: Double((v >> 16) & 0xff) / 255, green: Double((v >> 8) & 0xff) / 255, blue: Double(v & 0xff) / 255)
    }
}

private func ordinal(_ n: Int) -> String {
    let t = n % 100
    if t >= 11 && t <= 13 { return "\(n)th" }
    switch n % 10 { case 1: return "\(n)st"; case 2: return "\(n)nd"; case 3: return "\(n)rd"; default: return "\(n)th" }
}

private func pts(_ p: Double) -> String {
    p == p.rounded() ? String(format: "%.0f", p) : String(format: "%.1f", p)
}

@available(iOS 16.2, *)
private func link(_ a: NightAttributes) -> URL? {
    URL(string: "https://app.superpoolsai.com/#" + (a.route.hasPrefix("/") ? a.route : "/scoreboard"))
}

@available(iOS 16.2, *)
struct NightLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: NightAttributes.self) { context in
            NightLockScreen(a: context.attributes, s: context.state, stale: context.isStale)
                .activityBackgroundTint(Color(red: 0.04, green: 0.07, blue: 0.13).opacity(0.92))
                .activitySystemActionForegroundColor(.white)
                .widgetURL(link(context.attributes))
        } dynamicIsland: { context in
            let tint = Color(hex: context.attributes.color)
            let s = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(pts(s.points)).font(.system(size: 30, weight: .heavy, design: .rounded)).monospacedDigit().foregroundStyle(tint)
                        Text(context.attributes.pointsWord).font(.caption2).foregroundStyle(.secondary)
                    }.padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 0) {
                        Text(s.rank > 0 ? ordinal(s.rank) : "–").font(.system(size: 30, weight: .heavy, design: .rounded))
                        Text(s.of > 0 ? "of \(s.of)" : context.attributes.rankWord).font(.caption2).foregroundStyle(.secondary)
                    }.padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.center) {
                    Text(context.attributes.league).font(.caption).fontWeight(.semibold).lineLimit(1).foregroundStyle(.secondary)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 4) {
                        if !s.line.isEmpty { Text(s.line).font(.subheadline).fontWeight(.medium).lineLimit(2) }
                        NightCounts(a: context.attributes, s: s, tint: tint)
                    }.frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 4)
                }
            } compactLeading: {
                Text(pts(s.points)).font(.system(.body, design: .rounded)).fontWeight(.heavy).monospacedDigit().foregroundStyle(tint)
            } compactTrailing: {
                Text(s.final ? "Final" : s.rank > 0 ? ordinal(s.rank) : "Live").font(.system(.caption, design: .rounded)).fontWeight(.bold)
            } minimal: {
                Text(pts(s.points)).font(.system(.caption, design: .rounded)).fontWeight(.heavy).monospacedDigit().foregroundStyle(tint)
            }
            .widgetURL(link(context.attributes))
            .keylineTint(tint)
        }
    }
}

@available(iOS 16.2, *)
private struct NightCounts: View {
    let a: NightAttributes
    let s: NightAttributes.ContentState
    let tint: Color
    var body: some View {
        HStack(spacing: 10) {
            if s.final {
                Label("Final", systemImage: "flag.checkered").font(.caption).foregroundStyle(.secondary)
            } else {
                if s.live > 0 {
                    HStack(spacing: 4) {
                        Circle().fill(Color.red).frame(width: 6, height: 6)
                        Text("\(s.live) \(a.liveWord)").font(.caption).fontWeight(.semibold)
                    }
                }
                if s.left > 0 { Text("\(s.left) \(a.leftWord)").font(.caption).foregroundStyle(.secondary) }
            }
            Spacer(minLength: 0)
            if !s.lead.isEmpty { Text("1st \(s.lead)").font(.caption).foregroundStyle(.secondary).lineLimit(1) }
        }
    }
}

@available(iOS 16.2, *)
private struct NightLockScreen: View {
    let a: NightAttributes
    let s: NightAttributes.ContentState
    let stale: Bool
    var body: some View {
        let tint = Color(hex: a.color)
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text(a.league.uppercased()).font(.caption2).fontWeight(.heavy).kerning(1.2).foregroundStyle(tint).lineLimit(1)
                Spacer(minLength: 8)
                Text(stale ? "Open for the latest" : s.final ? "Final" : a.dayWord).font(.caption2).fontWeight(.semibold).foregroundStyle(.white.opacity(0.6))
            }
            HStack(alignment: .center, spacing: 14) {
                VStack(alignment: .leading, spacing: -2) {
                    Text(pts(s.points)).font(.system(size: 40, weight: .heavy, design: .rounded)).monospacedDigit().foregroundStyle(.white)
                    Text(a.team).font(.caption).foregroundStyle(.white.opacity(0.65)).lineLimit(1)
                }
                Spacer(minLength: 0)
                if s.rank > 0 {
                    VStack(alignment: .trailing, spacing: -2) {
                        Text(ordinal(s.rank)).font(.system(size: 28, weight: .heavy, design: .rounded)).foregroundStyle(tint)
                        Text(s.of > 0 ? "of \(s.of) \(a.rankWord)" : a.rankWord).font(.caption).foregroundStyle(.white.opacity(0.65))
                    }
                }
            }
            if !s.line.isEmpty {
                Text(s.line).font(.subheadline).fontWeight(.medium).foregroundStyle(.white).lineLimit(2)
            }
            NightCounts(a: a, s: s, tint: tint).foregroundStyle(.white)
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .opacity(stale ? 0.7 : 1)
    }
}
