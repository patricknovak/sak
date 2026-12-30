import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            CapacitorView()
                .ignoresSafeArea()
                .onOpenURL { url in
                    SceneDelegateProxy.shared.handle(openURL: url)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
        }
        .commands { PageMenus() }
    }
}

// The pages of the league or pool that is open, as the site's own dock and More list them (LiveNightPlugin.places,
// src/components/Layout.tsx): the ones with no group are the dock's. None until somebody has signed in.
struct Place: Equatable { let title: String; let route: String; let symbol: String; let group: String? }
final class Places: ObservableObject {
    static let shared = Places()
    @Published var list: [Place] = []
}

// An iPad's menu bar, and what a keyboard does (docs/DEVELOPMENT.md §9.173). The dock's places are in View, where Apple
// keeps an app's tabs, on Command 1 to 5. Every other page is in Go, under the heading it has in More.
struct PageMenus: Commands {
    @ObservedObject private var places = Places.shared

    private var dock: [Place] { Array(places.list.filter { $0.group == nil }.prefix(9)) }
    private var groups: [String] {
        places.list.reduce(into: [String]()) { all, p in if let g = p.group, !all.contains(g) { all.append(g) } }
    }
    // My Profile stands under Settings. UIKit names a menu item by its words, and drops a whole menu without a word when
    // one in it is already somewhere else in the bar.
    private func under(_ g: String) -> [Place] {
        places.list.enumerated().filter { i, p in p.group == g && p.route != "/profile" && !places.list[..<i].contains { $0.title == p.title } }.map(\.element)
    }
    private var out: Bool { places.list.isEmpty }
    private func page(_ p: Place) -> some View { Button(p.title, systemImage: p.symbol) { go(p.route) } }

    var body: some Commands {
        CommandGroup(before: .toolbar) {
            // in sections: loose items put before another come out the last one first
            Section {
                ForEach(Array(dock.enumerated()), id: \.offset) { i, p in
                    page(p).keyboardShortcut(KeyEquivalent(Character("\(i + 1)")), modifiers: .command)
                }
            }
            Section {
                Button("Update Now", systemImage: "arrow.clockwise") { AppViewController.current?.press("r") }
                    .keyboardShortcut("r", modifiers: .command).disabled(out)
            }
        }
        CommandMenu("Go") {
            Button("Back", systemImage: "chevron.backward") { AppViewController.current?.webView?.goBack() }
                .keyboardShortcut("[", modifiers: .command).disabled(out)
            Button("Forward", systemImage: "chevron.forward") { AppViewController.current?.webView?.goForward() }
                .keyboardShortcut("]", modifiers: .command).disabled(out)
            Divider()
            Button("Find Anything", systemImage: "magnifyingglass") { AppViewController.current?.press("k") }
                .keyboardShortcut("k", modifiers: .command).disabled(out)
            Divider()
            ForEach(groups, id: \.self) { g in
                if !under(g).isEmpty { Menu(g) { ForEach(under(g), id: \.route) { page($0) } } }
            }
        }
        CommandGroup(after: .appSettings) {
            Button("My Profile", systemImage: "person.crop.circle") { go("/profile") }.disabled(out)
        }
    }
}
