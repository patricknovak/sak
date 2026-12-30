package com.superpoolsai.app;

import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

// The Home Screen widget's numbers (docs/DEVELOPMENT.md §9.77, the iPhone's is ios/App/Shared/Glance.swift): the site
// hands over the member's place and next deadline whenever it has them on screen (src/lib/glance.ts), they are kept
// on the phone where the widget reads them (GlanceWidget.java), and signing out clears them. With them comes the
// seat's own address (§9.99, `feed`), which the widget reads by itself between visits, and tonight's heads-up.
@CapacitorPlugin(name = "Glance")
public class GlancePlugin extends Plugin {

    @PluginMethod
    public void glance(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(GlanceWidget.PREFS, 0);
        String league = call.getString("league", "");
        if (league == null || league.isEmpty()) {
            prefs.edit().clear().apply();
        } else {
            Double at = call.getDouble("nextAt");
            Double until = call.getDouble("alertUntil");
            String feed = call.getString("feed", "");
            prefs.edit()
                .putString("league", league)
                .putString("color", call.getString("color", "#f7c548"))
                .putString("place", call.getString("place", ""))
                .putString("of", call.getString("of", ""))
                .putString("score", call.getString("score", ""))
                .putString("next", call.getString("next", ""))
                .putLong("nextAt", at == null ? 0L : at.longValue())
                .putString("route", call.getString("route", "/"))
                .putString("alert", call.getString("alert", ""))
                .putString("alertRoute", call.getString("alertRoute", ""))
                .putLong("alertUntil", until == null ? 0L : until.longValue())
                .putString("feed", feed != null && feed.matches("[0-9a-f]{64}") ? feed : "")
                .apply();
        }
        GlanceWidget.refresh(getContext());
        JSObject out = new JSObject();
        out.put("ok", true);
        call.resolve(out);
    }

    // Press and hold the app's icon (docs/DEVELOPMENT.md §9.172, the iPhone's is LiveNightPlugin.actions): the places
    // this member has, worked out by the site (src/lib/iconActions.ts). Each is a link the app already opens. An empty
    // list (signed out) leaves the icon with none.
    @PluginMethod
    public void actions(PluginCall call) {
        JSArray rows = call.getArray("actions", new JSArray());
        List<ShortcutInfoCompat> list = new ArrayList<>();
        for (int i = 0; i < rows.length() && list.size() < 4; i++) {
            JSONObject a = rows.optJSONObject(i);
            if (a == null) continue;
            String id = a.optString("id"), title = a.optString("title"), route = a.optString("route");
            if (id.isEmpty() || title.isEmpty() || !route.startsWith("/")) continue;
            Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("https://app.superpoolsai.com/#" + route), getContext(), MainActivity.class);
            list.add(new ShortcutInfoCompat.Builder(getContext(), id)
                .setShortLabel(title)
                .setLongLabel(title)
                .setIcon(IconCompat.createWithResource(getContext(), picture(id)))
                .setIntent(open)
                .setRank(list.size())
                .build());
        }
        boolean kept = ShortcutManagerCompat.setDynamicShortcuts(getContext(), list);
        JSObject out = new JSObject();
        out.put("ok", kept);
        call.resolve(out);
    }

    private static int picture(String id) {
        switch (id) {
            case "team": return R.drawable.ic_shortcut_team;
            case "scores": return R.drawable.ic_shortcut_scores;
            case "chat": return R.drawable.ic_shortcut_chat;
            case "picks": return R.drawable.ic_shortcut_picks;
            case "table": return R.drawable.ic_shortcut_table;
            case "start": return R.drawable.ic_shortcut_start;
            case "fans": return R.drawable.ic_shortcut_fans;
            default: return R.drawable.ic_shortcut_pools;
        }
    }
}
