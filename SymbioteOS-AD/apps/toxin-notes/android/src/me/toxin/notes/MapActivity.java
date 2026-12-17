/*
 * Toxin Maps: a private Google Maps view.
 * Adapted from GMaps WV by Divested Computing Group (gitlab.com/divested-mobile/maps, MainActivity.java),
 * licensed GNU AGPL-3.0-or-later. This file stays under the AGPL-3.0; its source is shipped with the
 * Toxin apps in project files (apps/toxin-notes/android/). Changes: Toxin's orchid colours, one class
 * without layout resources, runtime location prompt, geo: and maps links from Toxin, no clipboard hook.
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU
 * Affero General Public License as published by the Free Software Foundation, either version 3 of the
 * License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY; see
 * <https://www.gnu.org/licenses/>.
 */
package me.toxin.notes;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Random;

public class MapActivity extends Activity {
    static final List<String> ALLOWED = Arrays.asList("apis.google.com", "consent.google.com", "fonts.gstatic.com", "google.com",
        "khms0.google.com", "khms1.google.com", "khms2.google.com", "khms3.google.com", "maps.app.goo.gl", "maps.google.com",
        "maps.gstatic.com", "ssl.gstatic.com", "streetviewpixels-pa.googleapis.com", "www.google.com", "www.gstatic.com");
    static final List<String> BLOCKED = Arrays.asList("analytics.google.com", "clientmetrics-pa.googleapis.com", "doubleclick.com",
        "doubleclick.net", "googleadservices.com", "google-analytics.com", "googlesyndication.com", "pagead.l.google.com",
        "partnerad.l.google.com", "video-stats.video.google.com", "www-google-analytics.l.google.com", "gstaticadssl.l.google.com",
        "csp.withgoogle.com", "google.com/maps/preview/log204", "google.com/gen_204", "play.google.com/log", "/gen_204?", "/log204?");
    static final int LOC = 7;
    WebView web; CookieManager cookies;
    GeolocationPermissions.Callback pendingGeo; String pendingOrigin;

    static boolean allowed(Uri u) {
        if (u == null || !"https".equals(u.getScheme()) || u.getHost() == null) return false;
        String h = u.getHost().toLowerCase(Locale.ROOT);
        return ALLOWED.contains(h) || h.startsWith("consent.google.") || h.endsWith(".googleusercontent.com");
    }
    static boolean blocked(String url) { for (String b : BLOCKED) if (url.contains(b)) return true; return false; }

    static String startUrl(Intent i) {
        String url = "https://www.google.com/maps";
        Uri d = i == null ? null : i.getData();
        if (d == null && i != null) { String s = i.getStringExtra("url"); if (s != null) d = Uri.parse(s); }
        if (d != null) {
            String s = d.toString();
            if (s.startsWith("https://") && allowed(d)) url = s;
            else if (s.startsWith("geo:")) {
                String q = d.getQueryParameter("q");
                url = q != null && q.length() > 0 ? "https://www.google.com/maps/search/?api=1&query=" + Uri.encode(q) : "https://www.google.com/maps/place/" + s.substring(4).replaceAll("\\?.*$", "");
            }
        }
        return url;
    }

    @Override protected void onCreate(Bundle b) {
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        super.onCreate(b);
        getWindow().setStatusBarColor(Color.parseColor("#2a0f33"));
        getWindow().setNavigationBarColor(Color.parseColor("#130a1c"));
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#1f1330"));
        setContentView(web);
        cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, false);
        reset(false);
        consentCookie();
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
                if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                    || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) { cb.invoke(origin, true, false); return; }
                pendingGeo = cb; pendingOrigin = origin;
                requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, LOC);
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!allowed(u) || blocked(u.toString())) return new WebResourceResponse("text/javascript", "UTF-8", null);
                return null;
            }
            /* String form: the WebResourceRequest form is API 24, and newer Androids call this one from it */
            @Override public boolean shouldOverrideUrlLoading(WebView v, String s) {
                Uri u = Uri.parse(s);
                if (s.equals("about:blank") || blocked(s)) return true;
                if (!allowed(u)) {
                    // links that leave Google Maps (a business's website, a phone number) open in their own apps
                    if (s.startsWith("https://") || s.startsWith("tel:") || s.startsWith("mailto:")) { try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { } }
                    return true;
                }
                return false;
            }
        });
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setGeolocationEnabled(true);
        s.setAllowContentAccess(false);
        s.setAllowFileAccess(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setDatabaseEnabled(false);
        s.setDomStorageEnabled(false);
        s.setSaveFormData(false);
        s.setUserAgentString("Mozilla/5.0 (Linux; Android 12; Unspecified Device) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0.4896.79 Mobile Safari/537.36");
        web.loadUrl(startUrl(getIntent()));
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); if (web != null) web.loadUrl(startUrl(i)); }

    public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        if (code != LOC || pendingGeo == null) return;
        boolean ok = false; for (int r : res) if (r == PackageManager.PERMISSION_GRANTED) ok = true;
        pendingGeo.invoke(pendingOrigin, ok, false); pendingGeo = null;
    }

    @Override public boolean onKeyDown(int keyCode, KeyEvent e) {
        if (keyCode == KeyEvent.KEYCODE_BACK && web != null && web.canGoBack() && !"about:blank".equals(web.getUrl())) { web.goBack(); return true; }
        return super.onKeyDown(keyCode, e);
    }

    @Override protected void onDestroy() { reset(true); super.onDestroy(); }

    /* clears cookies, history and storage so Google can't follow you between visits */
    void reset(boolean exit) {
        if (web == null) return;
        if (exit) { web.loadUrl("about:blank"); web.getSettings().setJavaScriptEnabled(false); }
        web.clearFormData(); web.clearHistory(); web.clearMatches(); web.clearSslPreferences();
        cookies.removeAllCookies(null); cookies.flush();
        WebStorage.getInstance().deleteAllData();
        if (exit) { web.destroy(); web = null; }
    }

    void consentCookie() {
        String d = new SimpleDateFormat("yyyyMMdd", Locale.ROOT).format(System.currentTimeMillis());
        Random r = new Random();
        cookies.setCookie(".google.com", "CONSENT=YES+cb." + d + "-" + (r.nextInt(2) + 15) + "-p1.en+F+" + r.nextInt(999) + ";");
        cookies.setCookie(".google.com", "ANID=OPT_OUT;");
    }
}
