import Foundation
import Capacitor
#if canImport(FoundationModels)
import FoundationModels
#endif

// Words written on the phone (docs/DEVELOPMENT.md §9.102): on an iPhone or iPad with Apple Intelligence, the chat's
// "What did I miss?" is written by the phone's own model instead of the league's voice on a server. It costs nothing,
// has no daily limit, and the messages it reads go nowhere. The site decides what to read and checks every line of
// the answer the way it checks the server's (src/lib/catchLocal.ts, cleanCatchUp); this half only asks the model and
// hands back what it wrote. On a phone without the model the site is told so and asks the server as before.

#if canImport(FoundationModels)
// the shape of the answer, given to the model as a type so what comes back can always be read
@available(iOS 26.0, *)
@Generable(description: "A short catch-up on a group chat")
struct CaughtUp {
    @Guide(description: "The stretch in one line, under 90 characters")
    var headline: String
    @Guide(description: "Things worth knowing, most important first", .maximumCount(5))
    var points: [CaughtPoint]
    @Guide(description: "Lines about the reader; empty when there are none", .maximumCount(3))
    var forYou: [CaughtPoint]
}

@available(iOS 26.0, *)
@Generable(description: "One thing that happened")
struct CaughtPoint {
    @Guide(description: "Who said or did what, under 150 characters")
    var text: String
    @Guide(description: "The ids of the lines it comes from", .maximumCount(3))
    var ids: [Int]
}
#endif

@objc(OnDeviceModelPlugin)
public class OnDeviceModelPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "OnDeviceModelPlugin"
    public let jsName = "OnDeviceModel"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "catchUp", returnType: CAPPluginReturnPromise)
    ]

    // whether this phone has the model ready, and how much it reads at once (in tokens)
    @objc func available(_ call: CAPPluginCall) {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            if case .available = SystemLanguageModel.default.availability {
                var context = 4096
                if #available(iOS 26.4, *) { context = SystemLanguageModel.default.contextSize }
                call.resolve(["ok": true, "context": context])
                return
            }
        }
        #endif
        call.resolve(["ok": false, "context": 0])
    }

    // one reading: the site's instructions and one part of the lines in, the catch-up's shape out
    @objc func catchUp(_ call: CAPPluginCall) {
        guard let instructions = call.getString("instructions"), let prompt = call.getString("prompt"), !prompt.isEmpty else {
            call.reject("Nothing to read")
            return
        }
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            guard case .available = SystemLanguageModel.default.availability else {
                call.reject("The phone's model isn't ready", "unavailable")
                return
            }
            Task {
                do {
                    let session = LanguageModelSession(instructions: instructions)
                    let response = try await session.respond(to: prompt, generating: CaughtUp.self, options: GenerationOptions(temperature: 0.4))
                    let out = response.content
                    let list = { (points: [CaughtPoint]) in points.map { ["text": $0.text, "ids": $0.ids] as [String: Any] } }
                    call.resolve(["headline": out.headline, "points": list(out.points), "forYou": list(out.forYou)])
                } catch {
                    call.reject("The phone's model didn't answer", "failed", error)
                }
            }
            return
        }
        #endif
        call.reject("The phone's model isn't here", "unavailable")
    }
}
