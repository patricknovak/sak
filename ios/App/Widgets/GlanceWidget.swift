import WidgetKit
import SwiftUI

// The Home Screen and Lock Screen widget (see Shared/Glance.swift for what it carries): your place in the league or
// pool you last had open, and a countdown to the next thing with a time on it. Once the app has handed over the
// seat's own address (§9.99) the widget reads its numbers by itself about every half hour, so the place is right
// without the app being opened, and it says when tonight needs you: a starter who is out, picks that aren't in.
// Until then the place is as fresh as the last time the app was open, and the countdown is always right.
// A tap opens the page the deadline belongs to, or the page that fixes what tonight needs.

struct GlanceEntry: TimelineEntry {
    let date: Date
    let glance: Glance?

    // How much this moment matters, for a Smart Stack choosing which widget to turn to the front (§9.107): tonight
    // needs the member (a starter out, picks not in) above everything, then a deadline inside three hours, then one
    // inside a day. With nothing coming the widget asks for no attention.
    var relevance: TimelineEntryRelevance? {
        guard let g = glance else { return TimelineEntryRelevance(score: 0) }
        if g.alert != nil { return TimelineEntryRelevance(score: 100) }
        if let t = g.nextAt {
            let left = t.timeIntervalSince(date)
            if left > 0 && left <= 3 * 3600 { return TimelineEntryRelevance(score: 80, duration: left) }
            if left > 0 && left <= 24 * 3600 { return TimelineEntryRelevance(score: 40) }
        }
        return TimelineEntryRelevance(score: 10)
    }
}

struct GlanceProvider: TimelineProvider {
    private static let sample = Glance(league: "Super Pools", color: "#f7c548", place: "2nd", of: "of 8", score: "412.5 pts",
                                       next: "Picks lock", nextAt: Date().addingTimeInterval(5 * 3600), route: "/", asOf: Date())

    func placeholder(in context: Context) -> GlanceEntry { GlanceEntry(date: Date(), glance: GlanceProvider.sample) }

    func getSnapshot(in context: Context, completion: @escaping (GlanceEntry) -> Void) {
        completion(GlanceEntry(date: Date(), glance: context.isPreview ? GlanceProvider.sample : (Glance.read() ?? GlanceProvider.sample)))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<GlanceEntry>) -> Void) {
        Glance.refresh { g in completion(GlanceProvider.timeline(g, now: Date())) }
    }

    // One entry for now and one for each moment something on the widget stops being true (the countdown runs out, a
    // warning's moment passes) or starts to matter more (a deadline three hours off). With an address to read, the phone is asked to come back in half an hour; without
    // one there is nothing new to learn until the app writes again.
    static func timeline(_ g: Glance?, now: Date) -> Timeline<GlanceEntry> {
        guard let g = g else { return Timeline(entries: [GlanceEntry(date: now, glance: nil)], policy: .never) }
        let first = g.at(now)
        var entries = [GlanceEntry(date: now, glance: first)]
        // three hours before the deadline the card says nothing new, but it starts to matter more (relevance, above)
        let soon = first.nextAt.map { $0.addingTimeInterval(-3 * 3600) }
        for t in [soon, first.nextAt, first.alert == nil ? nil : first.alertUntil].compactMap({ $0 }).sorted() where t > now {
            if entries.last?.date != t { entries.append(GlanceEntry(date: t, glance: g.at(t))) }
        }
        return Timeline(entries: entries, policy: g.feed == nil ? .never : .after(now.addingTimeInterval(30 * 60)))
    }
}

private func hexColor(_ hex: String) -> Color {
    var s = hex.trimmingCharacters(in: .whitespaces)
    if s.hasPrefix("#") { s.removeFirst() }
    var v: UInt64 = 0
    guard s.count == 6, Scanner(string: s).scanHexInt64(&v) else { return Color(red: 0.97, green: 0.77, blue: 0.28) }
    return Color(red: Double((v >> 16) & 0xff) / 255, green: Double((v >> 8) & 0xff) / 255, blue: Double(v & 0xff) / 255)
}

// a warning opens the page that fixes it
private func link(_ g: Glance?) -> URL? {
    let route = (g?.alert == nil ? nil : g?.alertRoute) ?? g?.route ?? "/"
    return URL(string: "https://app.superpoolsai.com/#" + (route.hasPrefix("/") ? route : "/"))
}

private let night = Color(red: 0.04, green: 0.07, blue: 0.13)
private let amber = Color(red: 1.0, green: 0.76, blue: 0.28)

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

    // what tonight needs from you, when it needs something
    @ViewBuilder private func warning(_ g: Glance, lines: Int) -> some View {
        if let a = g.alert, !a.isEmpty {
            Label(a, systemImage: "exclamationmark.triangle.fill").font(.caption2).fontWeight(.bold).foregroundStyle(amber)
                .lineLimit(lines).minimumScaleFactor(0.8).fixedSize(horizontal: false, vertical: true)
        }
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
            // a small widget has room for one or the other: the warning, with its countdown under it on one line
            if g.alert != nil {
                warning(g, lines: 2)
                if let at = g.nextAt, at > entry.date {
                    Text(at, style: .relative).font(.system(size: 15, weight: .heavy, design: .rounded)).monospacedDigit()
                        .foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.6)
                }
            } else {
                countdown(g, size: 20)
            }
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
                warning(g, lines: 2)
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
            if let a = g.alert, !a.isEmpty { Label(a, systemImage: "exclamationmark.triangle.fill").font(.caption).fontWeight(.semibold).lineLimit(1).minimumScaleFactor(0.8) }
            if let at = g.nextAt, at > entry.date, !g.next.isEmpty {
                Text("\(g.next) in \(at, style: .relative)").font(.caption).lineLimit(1)
            } else if g.alert != nil, !g.place.isEmpty {
                Text("\(g.place) \(g.of)\(g.score.isEmpty ? "" : " · \(g.score)")").font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
            if g.alert == nil, !g.place.isEmpty { Text("\(g.place) \(g.of)\(g.score.isEmpty ? "" : " · \(g.score)")").font(.caption).foregroundStyle(.secondary).lineLimit(1) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .widgetBack(.clear)
    }

    @ViewBuilder private func inline(_ g: Glance) -> some View {
        if let a = g.alert, !a.isEmpty {
            Label(a, systemImage: "exclamationmark.triangle.fill")
        } else if let at = g.nextAt, at > entry.date, !g.next.isEmpty {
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
        .description("Your place, a countdown to the next deadline or puck drop, and a heads-up when tonight needs you.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
    }
}
