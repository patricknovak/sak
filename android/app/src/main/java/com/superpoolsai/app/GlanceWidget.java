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
import java.util.Date;

// The Home Screen widget: your place in the league or pool you last had open, and a countdown to the next thing with a
// time on it. The place is as fresh as the last time the app was open, so the widget leads with the countdown, which
// is always right, and says nothing it can't know. A tap opens the page the deadline belongs to. The same card as the
// iPhone's (ios/App/Widgets/GlanceWidget.swift), fed by GlancePlugin.java.
public class GlanceWidget extends AppWidgetProvider {

    static final String PREFS = "sp_glance";
    private static final long DAY = 24L * 60 * 60 * 1000;

    // drawn again whenever the site hands over new numbers
    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, GlanceWidget.class));
        for (int id : ids) manager.updateAppWidget(id, draw(context));
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, draw(context));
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
        } else {
            String place = p.getString("place", "");
            v.setTextViewText(R.id.glance_league, league.toUpperCase());
            v.setTextColor(R.id.glance_league, brand(p.getString("color", "#f7c548")));
            v.setTextViewText(R.id.glance_place, place);
            v.setTextViewText(R.id.glance_of, p.getString("of", ""));
            v.setTextViewText(R.id.glance_score, p.getString("score", ""));
            v.setViewVisibility(R.id.glance_place_row, place == null || place.isEmpty() ? View.GONE : View.VISIBLE);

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
