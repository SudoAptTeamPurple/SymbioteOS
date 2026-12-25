package os.symbiote.browser;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.List;
import org.mozilla.geckoview.BuildConfig;
import org.mozilla.geckoview.ContentBlocking;
import org.mozilla.geckoview.GeckoPreferenceController;
import org.mozilla.geckoview.GeckoPreferenceController.SetGeckoPreference;
import org.mozilla.geckoview.GeckoRuntime;
import org.mozilla.geckoview.GeckoRuntimeSettings;

/** GeckoView, Firefox's engine, with the same choices as the desktop browser's profile/user.js. */
final class Engine {
  static final String VERSION = BuildConfig.MOZILLA_VERSION;
  private static GeckoRuntime runtime;
  private Engine() {}

  /** There is one engine for the whole app, however often Android remakes the window. */
  static GeckoRuntime get(Context c) {
    if (runtime != null) return runtime;
    ContentBlocking.Settings blocking = new ContentBlocking.Settings.Builder()
        .enhancedTrackingProtectionLevel(ContentBlocking.EtpLevel.STRICT)
        .enhancedTrackingProtectionCategory(ContentBlocking.EtpCategory.STRICT)
        .antiTracking(ContentBlocking.AntiTracking.STRICT)
        .strictSocialTrackingProtection(true)
        .cookieBehavior(ContentBlocking.CookieBehavior.ACCEPT_FIRST_PARTY_AND_ISOLATE_OTHERS)
        .cookieBehaviorPrivateMode(ContentBlocking.CookieBehavior.ACCEPT_FIRST_PARTY_AND_ISOLATE_OTHERS)
        .queryParameterStrippingEnabled(true)
        .queryParameterStrippingPrivateBrowsingEnabled(true)
        .safeBrowsing(ContentBlocking.SafeBrowsing.DEFAULT)
        .build();
    runtime = GeckoRuntime.create(c.getApplicationContext(), new GeckoRuntimeSettings.Builder()
        .contentBlocking(blocking)
        .globalPrivacyControlEnabled(true)
        // The phone's own DNS, so tailnet names work and a VPN's DNS is never walked around.
        .trustedRecursiveResolverMode(GeckoRuntimeSettings.TRR_MODE_DISABLED)
        .preferredColorScheme(GeckoRuntimeSettings.COLOR_SCHEME_DARK)
        .loginAutofillEnabled(false)
        .extensionsWebAPIEnabled(false)
        .remoteDebuggingEnabled(false)
        .aboutConfigEnabled(false)
        .automaticFontSizeAdjustment(false)
        .build());
    List<SetGeckoPreference<?>> prefs = new ArrayList<>();
    // Nothing is fetched or looked up before it is asked for.
    flag(prefs, "network.dns.disablePrefetch", true);
    flag(prefs, "network.dns.disablePrefetchFromHTTPS", true);
    flag(prefs, "network.prefetch-next", false);
    flag(prefs, "network.predictor.enabled", false);
    prefs.add(SetGeckoPreference.setIntPref("network.http.speculative-parallel-limit", 0, GeckoPreferenceController.PREF_BRANCH_USER));
    flag(prefs, "network.captive-portal-service.enabled", false);
    flag(prefs, "network.connectivity-service.enabled", false);
    // Calls use the route the VPN set up and do not hand out the phone's other addresses.
    flag(prefs, "media.peerconnection.ice.default_address_only", true);
    flag(prefs, "media.peerconnection.ice.no_host", true);
    flag(prefs, "media.peerconnection.ice.proxy_only_if_behind_proxy", true);
    flag(prefs, "geo.enabled", false);
    // Sites that have a dark look use it.
    prefs.add(SetGeckoPreference.setIntPref("layout.css.prefers-color-scheme.content-override", 0, GeckoPreferenceController.PREF_BRANCH_USER));
    prefs.add(SetGeckoPreference.setIntPref("network.http.referer.XOriginTrimmingPolicy", 2, GeckoPreferenceController.PREF_BRANCH_USER));
    GeckoPreferenceController.setGeckoPrefs(prefs);
    return runtime;
  }
  private static void flag(List<SetGeckoPreference<?>> to, String name, boolean on) { to.add(SetGeckoPreference.setBoolPref(name, on, GeckoPreferenceController.PREF_BRANCH_USER)); }

  static void textSize(Context c, SharedPreferences prefs) { get(c).getSettings().setFontSizeFactor(prefs.getInt("text", 100) / 100f); }

  /** The engine is packed inside this app, so its security fixes only arrive with a new version of the app. */
  static long weeksOld() { return Math.max(0, (System.currentTimeMillis() - os.symbiote.browser.BuildConfig.BUILT) / (7L * 24 * 3600 * 1000)); }
  static boolean old() { return weeksOld() >= 6; }
}
