import { el } from "./dom.js";
import { icon, type IconName } from "./icons.js";

// The app catalog ships package facts, not verified icon assets. Use quiet, offline
// category glyphs from the shared Tabler pack; never guess brands from the display label.
const BY_PACKAGE = new Map<string, IconName>([
  ["com.android.chrome", "globe"], ["com.chrome.beta", "globe"], ["org.mozilla.firefox", "globe"],
  ["com.microsoft.emmx", "globe"], ["com.brave.browser", "globe"], ["com.sec.android.app.sbrowser", "globe"],
  ["com.google.android.gm", "email"], ["com.google.android.email", "email"], ["com.microsoft.office.outlook", "email"],
  ["com.android.messaging", "chat"], ["com.google.android.apps.messaging", "chat"], ["com.samsung.android.messaging", "chat"],
  ["com.whatsapp", "chat"], ["com.whatsapp.w4b", "chat"], ["org.telegram.messenger", "chat"], ["org.thoughtcrime.securesms", "chat"],
  ["com.discord", "chat"], ["com.Slack", "chat"], ["com.facebook.orca", "chat"], ["com.facebook.katana", "chat"],
  ["com.instagram.android", "camera"], ["com.snapchat.android", "camera"], ["com.android.camera2", "camera"],
  ["com.google.android.GoogleCamera", "camera"], ["com.sec.android.app.camera", "camera"],
  ["com.google.android.apps.photos", "gallery"], ["com.sec.android.gallery3d", "gallery"],
  ["com.google.android.youtube", "video"], ["com.netflix.mediaclient", "video"], ["com.zhiliaoapp.musically", "video"],
  ["com.spotify.music", "play"], ["com.google.android.apps.youtube.music", "play"],
  ["com.google.android.apps.maps", "map"], ["com.waze", "map"],
  ["com.google.android.calendar", "calendar"], ["com.android.calendar", "calendar"], ["com.samsung.android.calendar", "calendar"],
  ["com.android.deskclock", "clock"], ["com.google.android.deskclock", "clock"], ["com.sec.android.app.clockpackage", "clock"],
  ["com.android.calculator2", "calculator"], ["com.google.android.calculator", "calculator"], ["com.sec.android.app.popupcalculator", "calculator"],
  ["com.android.settings", "settings"], ["com.android.vending", "store"], ["com.sec.android.app.samsungapps", "store"],
  ["com.android.documentsui", "folders"], ["com.google.android.documentsui", "folders"],
  ["com.google.android.apps.nbu.files", "folders"], ["com.sec.android.app.myfiles", "folders"], ["com.google.android.apps.docs", "folders"],
  ["com.google.android.apps.docs.editors.docs", "document"], ["com.google.android.apps.docs.editors.sheets", "table"], ["com.google.android.keep", "document"],
  ["com.google.android.dialer", "phone"], ["com.samsung.android.dialer", "phone"], ["com.google.android.contacts", "user"],
]);

export function appIdentityIconName(placeId: string): IconName {
  if (placeId.startsWith("chrome:")) return "globe";
  if (!placeId.startsWith("package:")) return "apps";
  return BY_PACKAGE.get(placeId.slice("package:".length)) ?? "apps";
}

/** App label is always adjacent; the symbol is a decorative orientation cue. */
export function appIdentityIcon(placeId: string, size: "row" | "header" = "row"): HTMLSpanElement {
  const avatar = el("span", `app-avatar${size === "header" ? " lg" : ""}${placeId.startsWith("chrome:") ? " web" : ""}`);
  const glyph = appIdentityIconName(placeId);
  avatar.dataset.appIcon = glyph;
  avatar.setAttribute("aria-hidden", "true");
  avatar.append(icon(glyph, "icon app-identity-icon"));
  return avatar;
}
