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

private let night = Color(red: 0.03, green: 0.05, blue: 0.10)
private let nightHi = Color(red: 0.07, green: 0.10, blue: 0.19)
private let amber = Color(red: 1.0, green: 0.76, blue: 0.28)

// "3rd" and "of 8" as numbers, for the bar and the ring that show how far up the table the member is
private func standing(_ g: Glance) -> (rank: Int, of: Int)? {
    let r = Int(g.place.filter(\.isNumber)) ?? 0
    let n = Int(g.of.filter(\.isNumber)) ?? 0
    return r > 0 && n > 1 && r <= n ? (r, n) : nil
}
private func climb(_ g: Glance) -> Double {
    guard let s = standing(g) else { return 0 }
    return max(0.06, Double(s.of - s.rank + 1) / Double(s.of))
}

private extension View {
    // iOS 17 wants the background named as the widget's container (the system takes it away in StandBy's night mode,
    // on a tinted Home Screen and on the Lock Screen); before that it is just a background
    @ViewBuilder func widgetBack<B: View>(@ViewBuilder _ back: () -> B) -> some View {
        if #available(iOS 17.0, *) { self.containerBackground(for: .widget, content: back) } else { self.background(back()) }
    }
}

// the card behind a Home Screen widget: the night sky, lit from one corner by the league's colour
private struct Sky: View {
    let tint: Color
    var body: some View {
        ZStack {
            LinearGradient(colors: [nightHi, night], startPoint: .top, endPoint: .bottom)
            RadialGradient(colors: [tint.opacity(0.42), tint.opacity(0)], center: .topTrailing, startRadius: 0, endRadius: 190)
        }
    }
}

// the league's name with its colour bar, the way the app's own cards are headed
private struct Masthead: View {
    let g: Glance
    let tint: Color
    var body: some View {
        HStack(spacing: 5) {
            RoundedRectangle(cornerRadius: 1.5).fill(tint).frame(width: 3, height: 11).widgetAccentable()
            Text(g.league.uppercased()).font(.system(size: 10, weight: .heavy, design: .rounded)).kerning(0.9)
                .foregroundStyle(tint).lineLimit(1).widgetAccentable()
        }
    }
}

// how far up the table, as a short bar under the place
private struct ClimbBar: View {
    let g: Glance
    let tint: Color
    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.white.opacity(0.14))
                Capsule().fill(tint).frame(width: max(4, geo.size.width * climb(g))).widgetAccentable()
            }
        }
        .frame(height: 4)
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
                case .accessoryCircular: circular(g)
                case .systemMedium: medium(g)
                default: small(g)
                }
            } else {
                empty
            }
        }
        .widgetURL(link(entry.glance))
    }

    @ViewBuilder private var empty: some View {
        switch family {
        case .accessoryInline: Text("Super Pools")
        case .accessoryCircular:
            ZStack { AccessoryWidgetBackground(); Image(systemName: "trophy.fill").font(.system(size: 18, weight: .bold)) }
                .widgetBack { Color.clear }
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text("Super Pools").font(.headline)
                Text("Open the app to pin your pool").font(.caption).foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .widgetBack { Color.clear }
        default:
            VStack(alignment: .leading, spacing: 6) {
                Image(systemName: "trophy.fill").font(.system(size: 22, weight: .bold)).foregroundStyle(amber).widgetAccentable()
                Spacer(minLength: 0)
                Text("Super Pools").font(.system(size: 15, weight: .heavy, design: .rounded)).foregroundStyle(.white)
                Text("Open the app and your place shows up here.").font(.system(size: 11, design: .rounded))
                    .foregroundStyle(.white.opacity(0.65)).fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .widgetBack { Sky(tint: amber) }
        }
    }

    // what tonight needs from you, when it needs something
    @ViewBuilder private func warning(_ g: Glance, lines: Int) -> some View {
        if let a = g.alert, !a.isEmpty {
            HStack(alignment: .top, spacing: 5) {
                Image(systemName: "exclamationmark.triangle.fill").font(.system(size: 10, weight: .bold))
                Text(a).font(.system(size: 11, weight: .bold, design: .rounded)).lineLimit(lines).minimumScaleFactor(0.8)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .foregroundStyle(amber)
            .padding(.horizontal, 7).padding(.vertical, 5)
            .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(amber.opacity(0.14)))
            .widgetAccentable()
        }
    }

    @ViewBuilder private func countdown(_ g: Glance, size: CGFloat) -> some View {
        if let at = g.nextAt, at > entry.date, !g.next.isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                Text(g.next.uppercased()).font(.system(size: 9, weight: .bold, design: .rounded)).kerning(0.6)
                    .foregroundStyle(.white.opacity(0.55)).lineLimit(1)
                Text(at, style: .timer).font(.system(size: size, weight: .heavy, design: .rounded)).monospacedDigit()
                    .foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.6)
            }
        }
    }

    private func place(_ g: Glance, size: CGFloat) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text(g.place).font(.system(size: size, weight: .black, design: .rounded)).monospacedDigit().foregroundStyle(.white)
                .lineLimit(1).minimumScaleFactor(0.7)
            Text(g.of).font(.system(size: size * 0.3, weight: .semibold, design: .rounded)).foregroundStyle(.white.opacity(0.6))
        }
    }

    private func small(_ g: Glance) -> some View {
        let c = hexColor(g.color)
        return VStack(alignment: .leading, spacing: 4) {
            Masthead(g: g, tint: c)
            Spacer(minLength: 0)
            if !g.place.isEmpty {
                place(g, size: 44)
                if standing(g) != nil { ClimbBar(g: g, tint: c).padding(.trailing, 8) }
                if !g.score.isEmpty {
                    Text(g.score).font(.system(size: 12, weight: .semibold, design: .rounded)).monospacedDigit()
                        .foregroundStyle(.white.opacity(0.75)).lineLimit(1).padding(.top, 1)
                }
            } else if !g.score.isEmpty {
                Text(g.score).font(.system(size: 26, weight: .black, design: .rounded)).monospacedDigit()
                    .foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.6)
            }
            Spacer(minLength: 0)
            // a small widget has room for one or the other: the warning, or what's next and how long until it
            if g.alert != nil { warning(g, lines: 2) } else { countdown(g, size: 17) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .widgetBack { Sky(tint: c) }
    }

    private func medium(_ g: Glance) -> some View {
        let c = hexColor(g.color)
        return HStack(alignment: .top, spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                Masthead(g: g, tint: c)
                Spacer(minLength: 0)
                if !g.place.isEmpty {
                    place(g, size: 50)
                    if standing(g) != nil { ClimbBar(g: g, tint: c) }
                }
                if !g.score.isEmpty {
                    Text(g.score).font(.system(size: 13, weight: .semibold, design: .rounded)).monospacedDigit()
                        .foregroundStyle(.white.opacity(0.75)).lineLimit(1)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Rectangle().fill(Color.white.opacity(0.1)).frame(width: 1)
            VStack(alignment: .leading, spacing: 6) {
                countdown(g, size: 24)
                warning(g, lines: 3)
                if g.alert == nil && (g.nextAt.map { $0 <= entry.date } ?? true) {
                    Label("Nothing due right now", systemImage: "checkmark.circle.fill")
                        .font(.system(size: 12, weight: .semibold, design: .rounded)).foregroundStyle(.white.opacity(0.7))
                }
                Spacer(minLength: 0)
                Text("Updated \(g.asOf, style: .time)").font(.system(size: 10, design: .rounded)).foregroundStyle(.white.opacity(0.45))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .widgetBack { Sky(tint: c) }
    }

    // the Lock Screen's round one: the place, in a ring that fills as the member climbs
    @ViewBuilder private func circular(_ g: Glance) -> some View {
        if let s = standing(g) {
            Gauge(value: climb(g)) {
                Text("Place")
            } currentValueLabel: {
                Text("\(s.rank)").font(.system(size: 20, weight: .heavy, design: .rounded)).monospacedDigit()
            }
            .gaugeStyle(.accessoryCircularCapacity)
            .widgetBack { Color.clear }
        } else if let at = g.nextAt, at > entry.date {
            ZStack {
                AccessoryWidgetBackground()
                VStack(spacing: 0) {
                    Image(systemName: "clock").font(.system(size: 10, weight: .bold))
                    Text(at, style: .timer).font(.system(size: 12, weight: .heavy, design: .rounded)).monospacedDigit()
                        .multilineTextAlignment(.center).minimumScaleFactor(0.5).padding(.horizontal, 4)
                }
            }
            .widgetBack { Color.clear }
        } else {
            ZStack { AccessoryWidgetBackground(); Image(systemName: "trophy.fill").font(.system(size: 18, weight: .bold)) }
                .widgetBack { Color.clear }
        }
    }

    private func rectangular(_ g: Glance) -> some View {
        let standingLine = g.place.isEmpty ? g.score : "\(g.place) \(g.of)\(g.score.isEmpty ? "" : " · \(g.score)")"
        return VStack(alignment: .leading, spacing: 1) {
            HStack(spacing: 4) {
                Image(systemName: "trophy.fill").font(.system(size: 11, weight: .bold))
                Text(g.league).font(.headline).lineLimit(1)
            }
            .widgetAccentable()
            if let a = g.alert, !a.isEmpty {
                Label(a, systemImage: "exclamationmark.triangle.fill").font(.caption).fontWeight(.semibold).lineLimit(1).minimumScaleFactor(0.8)
            }
            if !standingLine.isEmpty { Text(standingLine).font(.system(.caption, design: .rounded)).fontWeight(.semibold).monospacedDigit().lineLimit(1) }
            if g.alert == nil, let at = g.nextAt, at > entry.date, !g.next.isEmpty {
                Text("\(g.next) in \(at, style: .relative)").font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .widgetBack { Color.clear }
    }

    @ViewBuilder private func inline(_ g: Glance) -> some View {
        if let a = g.alert, !a.isEmpty {
            Label(a, systemImage: "exclamationmark.triangle.fill")
        } else if let at = g.nextAt, at > entry.date, !g.next.isEmpty {
            Label { Text("\(g.next) in \(at, style: .relative)") } icon: { Image(systemName: "clock") }
        } else if !g.place.isEmpty {
            Label("\(g.league): \(g.place) \(g.of)", systemImage: "trophy.fill")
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
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}
