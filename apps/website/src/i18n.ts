import i18next from "i18next";
import { initReactI18next } from "react-i18next";

export const LANGUAGE_STORAGE_KEY = "exaearn.website.language.v1";

export const languages = [
  { code: "en", name: "English", nativeName: "English", flag: "gb", direction: "ltr" },
  { code: "fr", name: "French", nativeName: "Français", flag: "fr", direction: "ltr" },
  { code: "es", name: "Spanish", nativeName: "Español", flag: "es", direction: "ltr" },
  { code: "pt", name: "Portuguese", nativeName: "Português", flag: "pt", direction: "ltr" },
  { code: "ar", name: "Arabic", nativeName: "العربية", flag: "sa", direction: "rtl" },
  { code: "zh-CN", name: "Simplified Chinese", nativeName: "简体中文", flag: "cn", direction: "ltr" },
  { code: "zh-TW", name: "Traditional Chinese", nativeName: "繁體中文", flag: "tw", direction: "ltr" },
  { code: "de", name: "German", nativeName: "Deutsch", flag: "de", direction: "ltr" },
  { code: "ru", name: "Russian", nativeName: "Русский", flag: "ru", direction: "ltr" },
  { code: "ja", name: "Japanese", nativeName: "日本語", flag: "jp", direction: "ltr" },
  { code: "ko", name: "Korean", nativeName: "한국어", flag: "kr", direction: "ltr" },
  { code: "tr", name: "Turkish", nativeName: "Türkçe", flag: "tr", direction: "ltr" },
  { code: "hi", name: "Hindi", nativeName: "हिन्दी", flag: "in", direction: "ltr" },
  { code: "id", name: "Indonesian", nativeName: "Bahasa Indonesia", flag: "id", direction: "ltr" },
  { code: "vi", name: "Vietnamese", nativeName: "Tiếng Việt", flag: "vn", direction: "ltr" },
  { code: "th", name: "Thai", nativeName: "ไทย", flag: "th", direction: "ltr" },
  { code: "it", name: "Italian", nativeName: "Italiano", flag: "it", direction: "ltr" },
  { code: "nl", name: "Dutch", nativeName: "Nederlands", flag: "nl", direction: "ltr" },
  { code: "uk", name: "Ukrainian", nativeName: "Українська", flag: "ua", direction: "ltr" },
  { code: "pl", name: "Polish", nativeName: "Polski", flag: "pl", direction: "ltr" },
  { code: "fil", name: "Filipino", nativeName: "Filipino", flag: "ph", direction: "ltr" },
  { code: "ms", name: "Malay", nativeName: "Bahasa Melayu", flag: "my", direction: "ltr" },
  { code: "ur", name: "Urdu", nativeName: "اردو", flag: "pk", direction: "rtl" },
  { code: "bn", name: "Bengali", nativeName: "বাংলা", flag: "bd", direction: "ltr" },
  { code: "sw", name: "Swahili", nativeName: "Kiswahili", flag: "ke", direction: "ltr" },
  { code: "el", name: "Greek", nativeName: "Ελληνικά", flag: "gr", direction: "ltr" },
  { code: "ta", name: "Tamil", nativeName: "தமிழ்", flag: "in", direction: "ltr" },
  { code: "fa", name: "Persian", nativeName: "فارسی", flag: "ir", direction: "rtl" },
  { code: "sv", name: "Swedish", nativeName: "Svenska", flag: "se", direction: "ltr" },
  { code: "no", name: "Norwegian", nativeName: "Norsk", flag: "no", direction: "ltr" },
  { code: "da", name: "Danish", nativeName: "Dansk", flag: "dk", direction: "ltr" },
  { code: "fi", name: "Finnish", nativeName: "Suomi", flag: "fi", direction: "ltr" },
  { code: "cs", name: "Czech", nativeName: "Čeština", flag: "cz", direction: "ltr" },
  { code: "ro", name: "Romanian", nativeName: "Română", flag: "ro", direction: "ltr" },
  { code: "he", name: "Hebrew", nativeName: "עברית", flag: "il", direction: "rtl" },
] as const;

export type LanguageCode = (typeof languages)[number]["code"];

// Only reviewed, complete bundles can be activated or published in localized SEO.
export const completeLanguageCodes = ["en"] as const satisfies readonly LanguageCode[];
const completeLanguageSet = new Set<string>(completeLanguageCodes);
export const completeLanguages = languages.filter((language) => completeLanguageSet.has(language.code));

const languageByCode = new Map<string, (typeof languages)[number]>(
  languages.map((language) => [language.code.toLowerCase(), language]),
);
const localeModules = import.meta.glob<{ default: Record<string, string> }>("./locales/*/translation.json");
const i18n = i18next.createInstance();
let sourceKeys: string[] = [];
let ready = false;

export function normalizeLanguage(value: string | null | undefined): LanguageCode | null {
  const normalized = String(value || "").trim().replaceAll("_", "-");
  if (!normalized) return null;
  const exact = languageByCode.get(normalized.toLowerCase());
  if (exact) return exact.code;
  const parts = normalized.toLowerCase().split("-");
  if (parts[0] === "zh") {
    return parts.includes("tw") || parts.includes("hk") || parts.includes("mo") || parts.includes("hant")
      ? "zh-TW"
      : "zh-CN";
  }
  if (parts[0] === "tl") return "fil";
  return languageByCode.get(parts[0])?.code || null;
}

export function isLanguageAvailable(language: string | null | undefined): language is LanguageCode {
  const normalized = normalizeLanguage(language);
  return Boolean(normalized && completeLanguageSet.has(normalized));
}

export function localeFromPath(pathname: string): LanguageCode | null {
  return normalizeLanguage(pathname.split("/").filter(Boolean)[0]);
}

export function routeFromPath(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length && localeFromPath(pathname)) segments.shift();
  return segments.length ? `/${segments.join("/")}` : "/";
}

export function localizedPath(language: LanguageCode, path: string): string {
  const match = path.match(/^([^?#]*)(.*)$/);
  const route = routeFromPath(match?.[1] || "/");
  const suffix = match?.[2] || "";
  const prefix = language === "en" ? "" : `/${language}`;
  return `${prefix}${route === "/" ? "" : route}${suffix}` || "/";
}

export function getIntlLocale(language: string = i18n.resolvedLanguage || "en"): string {
  if (language === "zh-CN") return "zh-CN";
  if (language === "zh-TW") return "zh-TW";
  if (language === "fil") return "fil-PH";
  if (language === "sw") return "sw-KE";
  return language;
}

function preferredLanguage(): LanguageCode {
  const pathLocale = localeFromPath(window.location.pathname);
  if (pathLocale) return isLanguageAvailable(pathLocale) ? pathLocale : "en";
  try {
    const saved = normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
    if (saved && isLanguageAvailable(saved)) return saved;
    if (saved) window.localStorage.removeItem(LANGUAGE_STORAGE_KEY);
  } catch {
    // Browser language detection remains available when storage is disabled.
  }
  for (const preference of navigator.languages || [navigator.language]) {
    const detected = normalizeLanguage(preference);
    if (detected && isLanguageAvailable(detected)) return detected;
  }
  return "en";
}

function placeholders(value: string): string[] {
  return [...value.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((match) => match[1]).sort();
}

async function loadBundle(language: LanguageCode): Promise<Record<string, string>> {
  const path = `./locales/${language}/translation.json`;
  const loader = localeModules[path];
  if (!loader) throw new Error(`Missing translation resource for ${language}`);
  const module = await loader();
  const bundle = module.default;
  if (language !== "en") {
    const bundleKeys = Object.keys(bundle);
    const missing = sourceKeys.filter((key) => typeof bundle[key] !== "string" || !bundle[key].trim());
    const extra = bundleKeys.filter((key) => !sourceKeys.includes(key));
    const placeholderMismatches = sourceKeys.filter(
      (key) => typeof bundle[key] === "string" && placeholders(bundle[key]) !== placeholders(key),
    );
    if (missing.length || extra.length || placeholderMismatches.length) {
      throw new Error(
        `${language} translation is incomplete or inconsistent (missing: ${missing.length}, extra: ${extra.length}, placeholder mismatches: ${placeholderMismatches.length})`,
      );
    }
  }
  return bundle;
}

function updateDocumentLanguage(language: string) {
  const selected = languages.find((item) => item.code === language) || languages[0];
  document.documentElement.lang = language;
  document.documentElement.dir = selected.direction;
}

export async function initializeI18n(): Promise<LanguageCode> {
  if (ready) return normalizeLanguage(i18n.resolvedLanguage) || "en";
  const english = await loadBundle("en");
  sourceKeys = Object.keys(english);
  await i18n.use(initReactI18next).init({
    lng: "en",
    fallbackLng: "en",
    supportedLngs: [...completeLanguageCodes],
    resources: { en: { translation: english } },
    keySeparator: false,
    nsSeparator: false,
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  let selected = preferredLanguage();
  if (selected !== "en") {
    try {
      const bundle = await loadBundle(selected);
      i18n.addResourceBundle(selected, "translation", bundle, true, true);
    } catch (error) {
      console.error(`The ${selected} translation bundle is unavailable; using English instead`, error);
      selected = "en";
      try {
        window.localStorage.removeItem(LANGUAGE_STORAGE_KEY);
      } catch {
        // The English fallback still works when storage is disabled.
      }
    }
  }
  await i18n.changeLanguage(selected);
  updateDocumentLanguage(selected);
  const initialUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  const localizedUrl = localizedPath(selected, initialUrl);
  if (initialUrl !== localizedUrl) window.history.replaceState(window.history.state, "", localizedUrl);
  ready = true;
  window.addEventListener("storage", (event) => {
    if (event.key !== LANGUAGE_STORAGE_KEY || !event.newValue) return;
    const synchronized = normalizeLanguage(event.newValue);
    const language = synchronized && isLanguageAvailable(synchronized) ? synchronized : "en";
    void activateLanguage(language, false).catch((error: unknown) => {
      console.error("Language preference could not be synchronized", error);
    });
  });
  return selected;
}

export async function activateLanguage(language: LanguageCode, persist = true): Promise<void> {
  if (!completeLanguageSet.has(language)) {
    throw new Error(`${language} is unavailable until its translations are complete`);
  }
  if (language !== "en") {
    const bundle = await loadBundle(language);
    i18n.addResourceBundle(language, "translation", bundle, true, true);
  }
  await i18n.changeLanguage(language);
  updateDocumentLanguage(language);
  const destination = localizedPath(language, `${window.location.pathname}${window.location.search}${window.location.hash}`);
  if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== destination) {
    window.history.replaceState(window.history.state, "", destination);
  }
  if (persist) {
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      // The selected language remains active for the current page.
    }
  }
  window.dispatchEvent(new Event("exaearn:localechange"));
}

export function tx(key: string, values?: Record<string, string | number>): string {
  return i18n.t(key, { defaultValue: key, ...values });
}

export { i18n };
