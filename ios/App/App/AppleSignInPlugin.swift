import Foundation
import Capacitor
import AuthenticationServices

// Sign in with Apple, the phone's own sheet (docs/DEVELOPMENT.md §9.80): Face ID, no password, no email code. The site
// asks (src/lib/appleNative.ts) with a nonce it made; Apple answers with a signed token carrying that nonce, and the
// site hands the token to Supabase Auth, which checks it and signs the member in. Nothing is kept here. Apple gives
// the member's name only the first time they ever sign in to the app, so it is passed along when it comes.
@objc(AppleSignInPlugin)
public class AppleSignInPlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public let identifier = "AppleSignInPlugin"
    public let jsName = "AppleSignIn"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise)
    ]

    private var waiting: CAPPluginCall?

    @objc func signIn(_ call: CAPPluginCall) {
        guard let nonce = call.getString("nonce"), !nonce.isEmpty else { call.reject("No nonce"); return }
        DispatchQueue.main.async {
            // one sheet at a time: a second ask while the first is up is refused rather than stacked
            if self.waiting != nil { call.reject("Already asking"); return }
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.fullName, .email]
            request.nonce = nonce
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            self.waiting = call
            controller.performRequests()
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        let call = waiting
        waiting = nil
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let data = credential.identityToken, let token = String(data: data, encoding: .utf8) else {
            call?.reject("Apple gave no token"); return
        }
        let name = [credential.fullName?.givenName, credential.fullName?.familyName].compactMap { $0 }.joined(separator: " ")
        call?.resolve(["token": token, "name": name])
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let call = waiting
        waiting = nil
        // closing the sheet is an answer, not a fault
        if (error as? ASAuthorizationError)?.code == .canceled { call?.resolve(["cancelled": true]); return }
        call?.reject(error.localizedDescription)
    }
}
