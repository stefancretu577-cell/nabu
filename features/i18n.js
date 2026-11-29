/* English / Romanian UI strings for the Nabu features. L("Start", "Începe") returns the string for the current language.
   The language is kept in localStorage "nabu.lang" ("en" default, or "ro") and can be switched in the Lab. */
const KEY = "nabu.lang";
export const lang = () => { try { return localStorage.getItem(KEY) === "ro" ? "ro" : "en"; } catch { return "en"; } };
export const L = (en, ro) => (lang() === "ro" && ro ? ro : en);
export function setLang(l) {
  try { localStorage.setItem(KEY, l === "ro" ? "ro" : "en"); } catch {}
  document.documentElement.lang = lang();
  window.dispatchEvent(new CustomEvent("nabu:lang", { detail: { lang: lang() } }));
}
if (typeof document !== "undefined") document.documentElement.lang = lang();
