package com.superpoolsai.app;

import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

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
}
