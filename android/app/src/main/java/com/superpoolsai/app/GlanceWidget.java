package com.superpoolsai.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.SystemClock;
import android.text.format.DateFormat;
import android.view.View;
import android.widget.RemoteViews;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import org.json.JSONObject;

// The Home Screen widget: your place in the league or pool you last had open, and a countdown to the next thing with a
// time on it. Between visits it keeps itself right (docs/DEVELOPMENT.md §9.99, §9.104): every half hour it reads the
// seat's own address, which answers the same few words the app hands over, and nothing else. A starter who is out
// tonight, or a pick still to make, is a line in amber and a tap opens the page that fixes it; otherwise a tap opens
// the page the deadline belongs to. The same card as the iPhone's (ios/App/Widgets/GlanceWidget.swift), fed by
// GlancePlugin.java.
public class GlanceWidget extends AppWidgetProvider {

    static final String PREFS = "sp_glance";
    private static final long DAY = 24L * 60 * 60 * 1000;

    // drawn again whenever the site hands over new numbers
    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, GlanceWidget.class));
        for (int id : ids) manager.updateAppWidget(id, draw(context));
    }

    // The half-hourly update: draw what is kept at once, then ask the seat's address and draw again. Off the main
    // thread, with the broadcast held open for it (a few seconds at most).
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, draw(context));
        final Context app = context.getApplicationContext();
        final String feed = app.getSharedPreferences(PREFS, 0).getString("feed", "");
        if (feed == null || !feed.matches("[0-9a-f]{64}")) return;
        final PendingResult held = goAsync();
        new Thread(() -> {
            try {
                if (read(app, feed)) refresh(app);
            } catch (Exception e) {
                // offline, or an answer that can't be read: what is kept stays on screen
            } finally {
                held.finish();
            }
        }).start();
    }

    // a missing or null field is an empty one (optString alone answers the word "null" for a null)
    private static String str(JSONObject w, String key) {
        return w.isNull(key) ? "" : w.optString(key, "");
    }

    // Reads the address and keeps the answer; true when something changed. An address that no longer works (the seat
    // changed hands) is let go of, and the widget goes on drawing what it had until the app is opened.
    private static boolean read(Context context, String feed) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL("https://app.superpoolsai.com/api/glance/" + feed).openConnection();
        c.setConnectTimeout(5000);
        c.setReadTimeout(5000);
        c.setUseCaches(false);
        c.setRequestProperty("Accept", "application/json");
        try {
            int status = c.getResponseCode();
            SharedPreferences p = context.getSharedPreferences(PREFS, 0);
            // the app may have written another league's numbers while this was away: those are newer, leave them
            if (!feed.equals(p.getString("feed", ""))) return false;
            if (status == 404) {
                p.edit().remove("feed").apply();
                return false;
            }
            if (status != 200) return false;
            StringBuilder body = new StringBuilder();
            try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
                char[] buf = new char[2048];
                int n;
                while ((n = r.read(buf)) > 0 && body.length() < 16384) body.append(buf, 0, n);
            }
            JSONObject w = new JSONObject(body.toString());
            String league = str(w, "league");
            if (league.isEmpty()) return false;
            String route = str(w, "route");
            p.edit()
                .putString("league", league)
                .putString("color", str(w, "color").isEmpty() ? p.getString("color", "#f7c548") : str(w, "color"))
                .putString("place", str(w, "place"))
                .putString("of", str(w, "of"))
                .putString("score", str(w, "score"))
                .putString("next", str(w, "next"))
                .putLong("nextAt", (long) w.optDouble("nextAt", 0))
                .putString("route", route.startsWith("/") ? route : p.getString("route", "/"))
                .putString("alert", str(w, "alert"))
                .putString("alertRoute", str(w, "alertRoute"))
                .putLong("alertUntil", (long) w.optDouble("alertUntil", 0))
                .apply();
            return true;
        } finally {
            c.disconnect();
        }
    }

    private static int brand(String hex) {
        try { return Color.parseColor(hex); } catch (Exception e) { return Color.parseColor("#f7c548"); }
    }

    private static RemoteViews draw(Context context) {
        SharedPreferences p = context.getSharedPreferences(PREFS, 0);
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_glance);
        String league = p.getString("league", "");
        String route = p.getString("route", "/");
        if (route == null || !route.startsWith("/")) route = "/";

        if (league == null || league.isEmpty()) {
            // signed out, or never opened: say how to fill it
            v.setTextViewText(R.id.glance_league, context.getString(R.string.app_name));
            v.setTextColor(R.id.glance_league, brand("#f7c548"));
            v.setTextViewText(R.id.glance_place, "");
            v.setTextViewText(R.id.glance_of, "");
            v.setTextViewText(R.id.glance_score, context.getString(R.string.widget_empty));
            v.setViewVisibility(R.id.glance_next_row, View.GONE);
            v.setViewVisibility(R.id.glance_alert, View.GONE);
        } else {
            String place = p.getString("place", "");
            v.setTextViewText(R.id.glance_league, league.toUpperCase());
            v.setTextColor(R.id.glance_league, brand(p.getString("color", "#f7c548")));
            v.setTextViewText(R.id.glance_place, place);
            v.setTextViewText(R.id.glance_of, p.getString("of", ""));
            v.setTextViewText(R.id.glance_score, p.getString("score", ""));
            v.setViewVisibility(R.id.glance_place_row, place == null || place.isEmpty() ? View.GONE : View.VISIBLE);

            // tonight's heads-up, until its moment has passed: a tap then opens the page that fixes it
            String alert = p.getString("alert", "");
            long until = p.getLong("alertUntil", 0L);
            boolean warn = alert != null && !alert.isEmpty() && (until == 0L || until > System.currentTimeMillis());
            v.setViewVisibility(R.id.glance_alert, warn ? View.VISIBLE : View.GONE);
            if (warn) {
                v.setTextViewText(R.id.glance_alert, alert);
                String to = p.getString("alertRoute", "");
                if (to != null && to.startsWith("/")) route = to;
            }

            long at = p.getLong("nextAt", 0L);
            long left = at - System.currentTimeMillis();
            String next = p.getString("next", "");
            if (at > 0 && left > 0 && next != null && !next.isEmpty()) {
                v.setViewVisibility(R.id.glance_next_row, View.VISIBLE);
                v.setTextViewText(R.id.glance_next, next);
                if (left < DAY) {
                    // inside a day the phone counts it down by itself
                    v.setViewVisibility(R.id.glance_clock, View.VISIBLE);
                    v.setViewVisibility(R.id.glance_when, View.GONE);
                    v.setChronometerCountDown(R.id.glance_clock, true);
                    v.setChronometer(R.id.glance_clock, SystemClock.elapsedRealtime() + left, null, true);
                } else {
                    v.setViewVisibility(R.id.glance_clock, View.GONE);
                    v.setViewVisibility(R.id.glance_when, View.VISIBLE);
                    v.setTextViewText(R.id.glance_when, DateFormat.format("EEE h:mm a", new Date(at)));
                }
            } else {
                // once the deadline has passed there is nothing to count
                v.setViewVisibility(R.id.glance_next_row, View.GONE);
            }
        }

        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("https://app.superpoolsai.com/#" + route), context, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        v.setOnClickPendingIntent(R.id.glance_root, PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        return v;
    }
}
