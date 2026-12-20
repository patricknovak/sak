import WidgetKit
import SwiftUI

// The Home Screen and Lock Screen widget (see Shared/Glance.swift for what it carries): your place in the league or
// pool you last had open, and a countdown to the next thing with a time on it. The place is as fresh as the last time
// the app was open, so the widget leads with the countdown, which is always right, and says nothing it can't know.
// A tap opens the page the deadline belongs to.

struct GlanceEntry: TimelineEntry {
    let date: Date
    let glance: Glance?
}

struct GlanceProvider: TimelineProvider {
    private static let sample = Glance(league: "Super Pools", color: "#f7c548", place: "2nd", of: "of 8", score: "412.5 pts",
                                       next: "Picks lock", nextAt: Date().addingTimeInterval(5 * 3600), route: "/", asOf: Date())

    func placeholder(in context: Context) -> GlanceEntry { GlanceEntry(date: Date(), glance: GlanceProvider.sample) }

    func getSnapshot(in context: Context, completion: @escaping (GlanceEntry) -> Void) {
        completion(GlanceEntry(date: Date(), glance: context.isPreview ? GlanceProvider.sample : (Glance.read() ?? GlanceProvider.sample)))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<GlanceEntry>) -> Void) {
        let g = Glance.read()
        var entries = [GlanceEntry(date: Date(), glance: g)]
        // once the deadline has passed the countdown has nothing to count: draw the widget again without it
        if let g = g, let at = g.nextAt, at > Date() {
            var after = g
            after.next = ""; after.nextAt = nil
            entries.append(GlanceEntry(date: at, glance: after))
        }
        completion(Timeline(entries: entries, policy: .never))
    }
}

private func hexColor(_ hex: String) -> Color {
    var s = hex.trimmingCharacters(in: .whitespaces)
    if s.hasPrefix("#") { s.removeFirst() }
    var v: UInt64 = 0
    guard s.count == 6, Scanner(string: s).scanHexInt64(&v) else { return Color(red: 0.97, green: 0.77, blue: 0.28) }
    return Color(red: Double((v >> 16) & 0xff) / 255, green: Double((v >> 8) & 0xff) / 255, blue: Double(v & 0xff) / 255)
}

private func link(_ g: Glance?) -> URL? {
    let route = g?.route ?? "/"
    return URL(string: "https://app.superpoolsai.com/#" + (route.hasPrefix("/") ? route : "/"))
}

private let night = Color(red: 0.04, green: 0.07, blue: 0.13)

private extension View {
    // iOS 17 wants the background named as the widget's container; before that it is just a background
    @ViewBuilder func widgetBack(_ color: Color) -> some View {
        if #available(iOS 17.0, *) { self.containerBackground(for: .widget) { color } } else { self.background(color) }
    }
}

struct GlanceView: View {
    @Environment(\.widgetFamily) private var family
    let entry: GlanceEntry

    var body: some View {
        Group {
            if let g = entry.glance {
                switch family {
                case .accessoryInline: inline(g)
                case .accessoryRectangular: rectangular(g)
                case .systemMedium: medium(g)
                default: small(g)
                }
            } else {
                empty
            }
        }
        .widgetURL(link(entry.glance))
    }

    private var empty: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Super Pools").font(.caption).fontWeight(.heavy)
            Text("Open the app to see your pool here.").font(.caption2).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .widgetBack(night)
    }

    @ViewBuilder private func countdown(_ g: Glance, size: CGFloat) -> some View {
        if let at = g.nextAt, at > entry.date, !g.next.isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                Text(g.next).font(.caption2).fontWeight(.semibold).foregroundStyle(.white.opacity(0.65)).lineLimit(1)
                Text(at, style: .relative).font(.system(size: size, weight: .heavy, design: .rounded)).monospacedDigit()
                    .foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.6)
            }
        }
    }

    private func small(_ g: Glance) -> some View {
        let c = hexColor(g.color)
        return VStack(alignment: .leading, spacing: 6) {
            Text(g.league.uppercased()).font(.caption2).fontWeight(.heavy).kerning(1).foregroundStyle(c).lineLimit(1)
            if !g.place.isEmpty {
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(g.place).font(.system(size: 34, weight: .heavy, design: .rounded)).foregroundStyle(.white)
                    Text(g.of).font(.caption).foregroundStyle(.white.opacity(0.65))
                }
            } else if !g.score.isEmpty {
                Text(g.score).font(.system(size: 24, weight: .heavy, design: .rounded)).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.6)
            }
            Spacer(minLength: 0)
            countdown(g, size: 20)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .widgetBack(night)
    }

    private func medium(_ g: Glance) -> some View {
        let c = hexColor(g.color)
        return HStack(alignment: .top, spacing: 16) {
            VStack(alignment: .leading, spacing: 4) {
                Text(g.league.uppercased()).font(.caption2).fontWeight(.heavy).kerning(1).foregroundStyle(c).lineLimit(1)
                if !g.place.isEmpty {
                    Text(g.place).font(.system(size: 40, weight: .heavy, design: .rounded)).foregroundStyle(.white)
                    Text(g.of).font(.caption).foregroundStyle(.white.opacity(0.65))
                }
                Spacer(minLength: 0)
                if !g.score.isEmpty { Text(g.score).font(.subheadline).fontWeight(.semibold).foregroundStyle(.white).lineLimit(1) }
            }
            Spacer(minLength: 0)
            VStack(alignment: .leading, spacing: 4) {
                countdown(g, size: 26)
                Spacer(minLength: 0)
                Text("As of \(g.asOf, style: .time)").font(.caption2).foregroundStyle(.white.opacity(0.5))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .widgetBack(night)
    }

    private func rectangular(_ g: Glance) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(g.league).font(.headline).lineLimit(1)
            if let at = g.nextAt, at > entry.date, !g.next.isEmpty {
                Text("\(g.next) in \(at, style: .relative)").font(.caption).lineLimit(1)
            }
            if !g.place.isEmpty { Text("\(g.place) \(g.of)\(g.score.isEmpty ? "" : " · \(g.score)")").font(.caption).foregroundStyle(.secondary).lineLimit(1) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .widgetBack(.clear)
    }

    @ViewBuilder private func inline(_ g: Glance) -> some View {
        if let at = g.nextAt, at > entry.date, !g.next.isEmpty {
            Text("\(g.next) in \(at, style: .relative)")
        } else if !g.place.isEmpty {
            Text("\(g.league): \(g.place) \(g.of)")
        } else {
            Text(g.league)
        }
    }
}

struct GlanceWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "SuperPoolsGlance", provider: GlanceProvider()) { entry in
            GlanceView(entry: entry)
        }
        .configurationDisplayName("My pool")
        .description("Your place, and a countdown to the next deadline or puck drop.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
    }
}
