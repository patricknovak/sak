package com.superpoolsai.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.webkit.MimeTypeMap;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

// Sent to Super Pools from another app (docs/DEVELOPMENT.md §9.96, the iPhone's is ios/App/Share): Android hands the
// app the share itself (the manifest's SEND filter), whether it starts the app or brings it forward. The words are
// kept as they came and the picture is copied into the app's own cache, where the page can read it; the site asks for
// both when it is in front (src/lib/shareIn.ts) and shows the sheet that sends them to the chat. A share is offered
// once. Nothing is sent anywhere from here.
@CapacitorPlugin(name = "ShareIn")
public class ShareInPlugin extends Plugin {

    // a picture bigger than this isn't copied (the site shrinks what it sends, but it has to read it first)
    private static final long MAX_BYTES = 25L * 1024 * 1024;
    private JSObject held;

    @Override
    public void load() {
        read(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        read(intent);
    }

    @PluginMethod
    public void take(PluginCall call) {
        // the share that started the app, if it wasn't read when this piece loaded
        if (held == null) read(getActivity().getIntent());
        JSObject out = held == null ? new JSObject() : held;
        held = null;
        call.resolve(out);
    }

    private void read(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        // the app reopened from the recents list carries the old share again: it was offered once already
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        JSObject out = new JSObject();
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        StringBuilder words = new StringBuilder();
        // a page shared from a browser comes as its title and its address
        if (subject != null && !subject.trim().isEmpty() && (text == null || !text.toString().contains(subject.trim()))) words.append(subject.trim());
        if (text != null && !text.toString().trim().isEmpty()) {
            if (words.length() > 0) words.append('\n');
            words.append(text.toString().trim());
        }
        if (words.length() > 0) out.put("text", words.length() > 2000 ? words.substring(0, 2000) : words.toString());

        String type = intent.getType();
        if (type != null && type.startsWith("image/")) {
            Uri uri = Build.VERSION.SDK_INT >= 33 ? intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class) : legacyStream(intent);
            if (uri != null) {
                String real = getContext().getContentResolver().getType(uri);
                if (real == null || !real.startsWith("image/")) real = type.contains("*") ? "image/jpeg" : type;
                File file = copy(uri, real);
                if (file != null) {
                    out.put("path", file.getAbsolutePath());
                    out.put("type", real);
                }
            }
        }
        if (out.length() > 0) held = out;
        // read once: the activity rebuilt (a turn of the phone) mustn't offer it again
        intent.setAction(Intent.ACTION_MAIN);
        intent.removeExtra(Intent.EXTRA_TEXT);
        intent.removeExtra(Intent.EXTRA_SUBJECT);
        intent.removeExtra(Intent.EXTRA_STREAM);
        getActivity().setIntent(intent);
    }

    @SuppressWarnings("deprecation")
    private static Uri legacyStream(Intent intent) {
        return intent.getParcelableExtra(Intent.EXTRA_STREAM);
    }

    // the picture, copied while the share's permission to read it lasts; one share's file at a time
    private File copy(Uri uri, String type) {
        File dir = new File(getContext().getCacheDir(), "share-in");
        if (!dir.exists() && !dir.mkdirs()) return null;
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) f.delete();
        String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(type);
        File file = new File(dir, "shared-" + System.currentTimeMillis() + "." + (ext == null ? "jpg" : ext));
        try (InputStream in = getContext().getContentResolver().openInputStream(uri); OutputStream to = new FileOutputStream(file)) {
            if (in == null) return null;
            byte[] buf = new byte[64 * 1024];
            long total = 0;
            int n;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > MAX_BYTES) { to.close(); file.delete(); return null; }
                to.write(buf, 0, n);
            }
            return total > 0 ? file : null;
        } catch (Exception e) {
            file.delete();
            return null;
        }
    }
}
