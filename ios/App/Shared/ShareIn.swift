import Foundation

// What a member sent to Super Pools from another app's share sheet (docs/DEVELOPMENT.md §9.96), kept between the two
// halves of the app: the share extension (Share/ShareViewController.swift) writes it into the group both can read, and
// the app hands it to the site the next time it is in front (App/ShareInPlugin.swift, src/lib/shareIn.ts), where the
// member chooses what to say and presses Send. One share at a time, gone once taken or after a day. Compiled into both.
struct ShareInBox {
    struct Item: Codable {
        var text: String          // the words, a shared link among them
        var image: String?        // the picture's file name in the group's share-in folder
        var at: Date
    }

    static let group = "group.com.superpoolsai.app"
    private static let key = "shareIn.v1"

    private static func folder() -> URL? {
        guard let base = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else { return nil }
        let dir = base.appendingPathComponent("share-in", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    // false when there was nothing worth keeping
    static func write(text: String, jpeg: Data?) -> Bool {
        clear()
        var name: String?
        if let jpeg = jpeg, let dir = folder() {
            let file = "shared-\(Int(Date().timeIntervalSince1970)).jpg"
            if (try? jpeg.write(to: dir.appendingPathComponent(file), options: .atomic)) != nil { name = file }
        }
        if text.isEmpty && name == nil { return false }
        guard let data = try? JSONEncoder().encode(Item(text: text, image: name, at: Date())) else { return false }
        UserDefaults(suiteName: group)?.set(data, forKey: key)
        return true
    }

    static func read() -> Item? {
        guard let data = UserDefaults(suiteName: group)?.data(forKey: key),
              let item = try? JSONDecoder().decode(Item.self, from: data) else { return nil }
        // a share nobody came back for isn't sprung on them days later
        if Date().timeIntervalSince(item.at) > 86_400 { clear(); return nil }
        return item
    }

    static func imageURL(_ item: Item) -> URL? {
        guard let name = item.image, let dir = folder() else { return nil }
        let url = dir.appendingPathComponent(name)
        return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }

    static func clear() {
        UserDefaults(suiteName: group)?.removeObject(forKey: key)
        guard let dir = folder(), let files = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil) else { return }
        for f in files { try? FileManager.default.removeItem(at: f) }
    }
}
