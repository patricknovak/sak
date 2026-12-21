package com.superpoolsai.app;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.atomic.AtomicBoolean;

// A fingerprint or face to open the app (docs/DEVELOPMENT.md §9.88): a member's own choice on their profile, the same
// switch as the iPhone's (ios/App/App/AppLockPlugin.swift). The site asks (src/lib/appLock.ts) and draws its cover
// until the phone says yes. The phone's own screen lock (PIN, pattern, password) is the way in when the finger or
// face isn't read. Nothing is kept here and nothing leaves the phone.
@CapacitorPlugin(name = "AppLock")
public class AppLockPlugin extends Plugin {

    private static final int OWNER = BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL;

    @PluginMethod
    public void available(PluginCall call) {
        BiometricManager manager = BiometricManager.from(getContext());
        JSObject out = new JSObject();
        out.put("ok", manager.canAuthenticate(OWNER) == BiometricManager.BIOMETRIC_SUCCESS);
        // Android doesn't say whether it is a finger or a face, only that one is enrolled
        out.put("kind", manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) == BiometricManager.BIOMETRIC_SUCCESS ? "bio" : "code");
        call.resolve(out);
    }

    @PluginMethod
    public void verify(final PluginCall call) {
        final String reason = call.getString("reason", "Open Super Pools");
        final AtomicBoolean answered = new AtomicBoolean(false);
        getActivity().runOnUiThread(() -> {
            try {
                BiometricPrompt prompt = new BiometricPrompt(getActivity(), ContextCompat.getMainExecutor(getContext()), new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        answer(call, answered, true);
                    }

                    // cancelled, locked out, no screen lock left: all a no. A finger that isn't read (onAuthenticationFailed)
                    // leaves the sheet up for another try, so it answers nothing.
                    @Override
                    public void onAuthenticationError(int code, @NonNull CharSequence message) {
                        answer(call, answered, false);
                    }
                });
                prompt.authenticate(new BiometricPrompt.PromptInfo.Builder().setTitle(reason).setAllowedAuthenticators(OWNER).build());
            } catch (Exception e) {
                answer(call, answered, false);
            }
        });
    }

    private static void answer(PluginCall call, AtomicBoolean answered, boolean ok) {
        if (!answered.compareAndSet(false, true)) return;
        JSObject out = new JSObject();
        out.put("ok", ok);
        call.resolve(out);
    }
}
