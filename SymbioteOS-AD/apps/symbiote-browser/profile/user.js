// Symbiote Orbweaver preferences (SymbioteOS).
// The launcher copies this file into the Symbiote profile on every start, so
// changes made here win over the settings page. Put personal overrides in
// ~/.config/symbiote-browser/user-overrides.js instead of editing this copy.

// ---- Look and start page -------------------------------------------------
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
user_pref("browser.startup.page", 1);
user_pref("browser.startup.homepage", "file://SYMBIOTE_HOME/start/index.html");
user_pref("browser.newtabpage.enabled", false);
user_pref("browser.newtab.preload", false);
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.aboutwelcome.enabled", false);
user_pref("browser.startup.homepage_override.mstone", "ignore");
user_pref("startup.homepage_welcome_url", "");
user_pref("startup.homepage_welcome_url.additional", "");
user_pref("browser.theme.toolbar-theme", 0);
user_pref("browser.theme.content-theme", 0);
user_pref("layout.css.prefers-color-scheme.content-override", 0);
user_pref("browser.tabs.inTitlebar", 1);
user_pref("browser.compactmode.show", true);
user_pref("browser.uidensity", 0);
user_pref("sidebar.revamp", true);
user_pref("sidebar.verticalTabs", false);

// ---- VPN friendly networking (Tailscale, WireGuard, ProtonVPN) -----------
// Use the system resolver, never DNS over HTTPS. Tailscale MagicDNS
// (100.100.100.100, *.ts.net and short host names), WireGuard DNS= lines and
// ProtonVPN's own DNS and leak protection all live in the system resolver.
// Browser DoH would go around them.
user_pref("network.trr.mode", 5);
user_pref("network.trr.uri", "");
user_pref("doh-rollout.disable-heuristics", true);
user_pref("network.dns.disablePrefetch", true);
user_pref("network.dns.disablePrefetchFromHTTPS", true);
user_pref("network.prefetch-next", false);
user_pref("network.predictor.enabled", false);
user_pref("network.http.speculative-parallel-limit", 0);
user_pref("browser.places.speculativeConnect.enabled", false);
user_pref("browser.urlbar.speculativeConnect.enabled", false);
// Traffic follows the system routes the VPN sets up. The launcher switches
// this to a SOCKS proxy only when SYMBIOTE_SOCKS is set (Tailscale
// userspace networking).
user_pref("network.proxy.type", 0);
user_pref("network.proxy.socks_remote_dns", true);
// Short names such as "nas" or "pihole" are tried as tailnet hosts first.
user_pref("browser.fixup.dns_first_for_single_words", true);
user_pref("browser.urlbar.dnsResolveSingleWordsAfterSearch", 0);
// Tailscale captive portal checks and network change detection.
user_pref("network.captive-portal-service.enabled", false);
user_pref("network.connectivity-service.enabled", false);
user_pref("network.notify.changed", true);
// WebRTC: only the VPN's default route is used, the real LAN and ISP
// addresses are not handed to websites.
user_pref("media.peerconnection.ice.default_address_only", true);
user_pref("media.peerconnection.ice.no_host", true);
user_pref("media.peerconnection.ice.proxy_only_if_behind_proxy", true);
// HTTPS first, with a one click fallback for plain http tailnet services.
user_pref("dom.security.https_first", true);
user_pref("dom.security.https_only_mode", false);
// Geolocation from the VPN exit would be wrong anyway.
user_pref("geo.enabled", false);
user_pref("geo.provider.network.url", "");
user_pref("browser.region.network.url", "");
user_pref("browser.region.update.enabled", false);

// ---- Privacy -------------------------------------------------------------
user_pref("privacy.trackingprotection.enabled", true);
user_pref("privacy.trackingprotection.socialtracking.enabled", true);
user_pref("privacy.globalprivacycontrol.enabled", true);
user_pref("privacy.donottrackheader.enabled", true);
user_pref("network.cookie.cookieBehavior", 5);
user_pref("browser.contentblocking.category", "strict");
user_pref("signon.rememberSignons", false);
user_pref("signon.management.page.breach-alerts.enabled", false);
user_pref("browser.formfill.enable", false);
user_pref("extensions.formautofill.addresses.enabled", false);
user_pref("extensions.formautofill.creditCards.enabled", false);
user_pref("browser.safebrowsing.downloads.remote.enabled", false);
user_pref("network.http.referer.XOriginTrimmingPolicy", 2);

// ---- Quiet: no telemetry, studies, sponsored content or Pocket -----------
user_pref("datareporting.healthreport.uploadEnabled", false);
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("datareporting.usage.uploadEnabled", false);
user_pref("toolkit.telemetry.enabled", false);
user_pref("toolkit.telemetry.unified", false);
user_pref("toolkit.telemetry.archive.enabled", false);
user_pref("toolkit.telemetry.server", "data:,");
user_pref("toolkit.telemetry.newProfilePing.enabled", false);
user_pref("toolkit.telemetry.shutdownPingSender.enabled", false);
user_pref("toolkit.telemetry.updatePing.enabled", false);
user_pref("toolkit.telemetry.bhrPing.enabled", false);
user_pref("toolkit.telemetry.firstShutdownPing.enabled", false);
user_pref("toolkit.coverage.opt-out", true);
user_pref("app.shield.optoutstudies.enabled", false);
user_pref("app.normandy.enabled", false);
user_pref("app.normandy.api_url", "");
user_pref("breakpad.reportURL", "");
user_pref("browser.tabs.crashReporting.sendReport", false);
user_pref("browser.crashReports.unsubmittedCheck.autoSubmit2", false);
user_pref("extensions.pocket.enabled", false);
user_pref("browser.newtabpage.activity-stream.showSponsored", false);
user_pref("browser.newtabpage.activity-stream.showSponsoredTopSites", false);
user_pref("browser.newtabpage.activity-stream.feeds.section.topstories", false);
user_pref("browser.newtabpage.activity-stream.feeds.telemetry", false);
user_pref("browser.newtabpage.activity-stream.telemetry", false);
user_pref("browser.urlbar.suggest.quicksuggest.sponsored", false);
user_pref("browser.urlbar.suggest.quicksuggest.nonsponsored", false);
user_pref("browser.urlbar.quicksuggest.enabled", false);
user_pref("browser.urlbar.trending.featureGate", false);
user_pref("browser.discovery.enabled", false);
user_pref("extensions.htmlaboutaddons.recommendations.enabled", false);
user_pref("extensions.getAddons.showPane", false);
user_pref("browser.ml.chat.enabled", false);
user_pref("browser.vpn_promo.enabled", false);
user_pref("browser.promo.focus.enabled", false);
user_pref("identity.fxaccounts.enabled", true);
