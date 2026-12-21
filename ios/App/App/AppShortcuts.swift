import AppIntents
import UIKit
import Capacitor

// Siri, Spotlight and the Shortcuts app (docs/DEVELOPMENT.md §9.76). Each of these is a place in the app a member can
// ask for by voice ("Hey Siri, my lineup in Super Pools"), find by typing in Spotlight, or put in a shortcut of their
// own, with nothing to set up: the phone learns them when the app is installed. Each opens the app at its page the
// way a Home Screen quick action does (SceneDelegate.swift), as an address on the app's own host, so the site's one
// link reader (src/lib/native.ts, linkToRoute) takes it from there. None of them sends anything by itself, and only
// "Where I stand" reads: the same few words the widget shows, from the seat's own address (§9.99).

@MainActor
private func go(_ route: String) {
    guard let url = URL(string: "https://app.superpoolsai.com/#" + route) else { return }
    _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
}

struct OpenLineupIntent: AppIntent {
    static var title: LocalizedStringResource = "Set my lineup"
    static var description = IntentDescription("Opens your team with tonight's lineup.")
    static var openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { go("/team"); return .result() }
}

struct OpenScoresIntent: AppIntent {
    static var title: LocalizedStringResource = "Tonight's scores"
    static var description = IntentDescription("Opens the live scoreboard: tonight's games and your points.")
    static var openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { go("/scoreboard"); return .result() }
}

struct OpenPicksIntent: AppIntent {
    static var title: LocalizedStringResource = "Make my picks"
    static var description = IntentDescription("Opens your pool's open questions and picks.")
    static var openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { go("/picks"); return .result() }
}

struct OpenChatIntent: AppIntent {
    static var title: LocalizedStringResource = "Open the chat"
    static var description = IntentDescription("Opens your league's or pool's chat.")
    static var openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { go("/chat"); return .result() }
}

struct OpenPoolsIntent: AppIntent {
    static var title: LocalizedStringResource = "My pools"
    static var description = IntentDescription("Opens every league and pool you're in.")
    static var openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { go("/pools"); return .result() }
}

// "Ask Super Pools" (docs/DEVELOPMENT.md §9.97): Siri takes the question, and the app opens on the member's private
// line with the league's voice with the question written in the box. The member reads it and sends it; nothing is
// asked, posted or paid for until they do, so a shortcut or a stray phrase can't speak for them.
struct AskVoiceIntent: AppIntent {
    static var title: LocalizedStringResource = "Ask the league's voice"
    static var description = IntentDescription("Opens your private line with your league's or pool's voice, with your question written and ready to send.")
    static var openAppWhenRun = true

    @Parameter(title: "Question", requestValueDialog: "What do you want to ask?")
    var question: String

    @MainActor func perform() async throws -> some IntentResult {
        let asked = String(question.trimmingCharacters(in: .whitespacesAndNewlines).prefix(500))
        let words = asked.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
        go("/chat?f=garry" + (words.isEmpty ? "" : "&ask=" + words))
        return .result()
    }
}

// "Where do I stand in Super Pools" (docs/DEVELOPMENT.md §9.99): Siri says the member's place in the league or pool
// they last had open, what's next and whether tonight needs them, without opening the app. It reads what the widget
// reads (Shared/Glance.swift): the seat's own address when the app has handed one over, otherwise what the app last
// wrote. Nothing is changed and nothing is sent.
struct MyPlaceIntent: AppIntent {
    static var title: LocalizedStringResource = "Where I stand"
    static var description = IntentDescription("Says your place in the league or pool you last had open, what's next, and whether tonight needs you.")
    static var openAppWhenRun = false

    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let g = await Glance.fresh() else {
            return .result(dialog: "Open Super Pools once, and then I can tell you where you stand.")
        }
        let words = MyPlaceIntent.words(g.at(Date()), now: Date())
        return .result(dialog: "\(words)")
    }

    // "In SaK you're 3rd of 8 with 1,412.5 pts. Puck drops in 3 hours. 1 starter is out tonight."
    static func words(_ g: Glance, now: Date) -> String {
        var out: [String] = []
        if !g.place.isEmpty {
            out.append("In \(g.league) you're \(g.place)\(g.of.isEmpty ? "" : " " + g.of)\(g.score.isEmpty ? "" : " with " + g.score).")
        } else if !g.score.isEmpty {
            out.append("In \(g.league) you have \(g.score).")
        } else {
            out.append("\(g.league) has no table yet.")
        }
        if let at = g.nextAt, at > now, !g.next.isEmpty {
            let f = RelativeDateTimeFormatter()
            f.unitsStyle = .full
            out.append("\(g.next) \(f.localizedString(for: at, relativeTo: now)).")
        }
        if let a = g.alert, !a.isEmpty { out.append(a + ".") }
        return out.joined(separator: " ")
    }
}

struct SuperPoolsShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: OpenLineupIntent(),
                    phrases: ["Set my lineup in \(.applicationName)", "My lineup in \(.applicationName)", "Open my team in \(.applicationName)"],
                    shortTitle: "My lineup", systemImageName: "person.3.fill")
        AppShortcut(intent: OpenScoresIntent(),
                    phrases: ["Tonight's scores in \(.applicationName)", "How is my team doing in \(.applicationName)", "Live scores in \(.applicationName)"],
                    shortTitle: "Live scores", systemImageName: "sportscourt.fill")
        AppShortcut(intent: OpenPicksIntent(),
                    phrases: ["Make my picks in \(.applicationName)", "My picks in \(.applicationName)", "Open my pool in \(.applicationName)"],
                    shortTitle: "My picks", systemImageName: "checklist")
        AppShortcut(intent: OpenChatIntent(),
                    phrases: ["Open the chat in \(.applicationName)", "\(.applicationName) chat"],
                    shortTitle: "Chat", systemImageName: "bubble.left.and.bubble.right.fill")
        AppShortcut(intent: OpenPoolsIntent(),
                    phrases: ["My pools in \(.applicationName)", "Show my pools in \(.applicationName)"],
                    shortTitle: "My pools", systemImageName: "square.grid.2x2.fill")
        AppShortcut(intent: MyPlaceIntent(),
                    phrases: ["Where do I stand in \(.applicationName)", "My place in \(.applicationName)", "How am I doing in \(.applicationName)"],
                    shortTitle: "Where I stand", systemImageName: "list.number")
        AppShortcut(intent: AskVoiceIntent(),
                    phrases: ["Ask \(.applicationName)", "Ask \(.applicationName) a question", "Ask the voice in \(.applicationName)"],
                    shortTitle: "Ask the voice", systemImageName: "mic.fill")
    }
}
