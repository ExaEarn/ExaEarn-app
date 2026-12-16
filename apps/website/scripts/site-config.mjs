import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

const siteMetadata = JSON.parse(readFileSync(resolve(root, "src/siteMetadata.json"), "utf8"));
export const siteOrigin = siteMetadata.origin;
export const publicPages = siteMetadata.pages;

const i18nSource = readFileSync(resolve(root, "src/i18n.ts"), "utf8");
export const supportedLanguages = [...i18nSource.matchAll(/\{ code: "([^"]+)", name:/g)].map((match) => match[1]);
if (supportedLanguages.length !== 35 || supportedLanguages[0] !== "en") {
  throw new Error(`Expected 35 runtime-supported languages with English first; found ${supportedLanguages.length}`);
}
const completeLanguageMatch = i18nSource.match(/export const completeLanguageCodes = \[([\s\S]*?)\] as const/);
if (!completeLanguageMatch) throw new Error("Runtime complete-language codes are missing.");
export const completeLanguageCodes = [...completeLanguageMatch[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
if (!completeLanguageCodes.includes("en") || new Set(completeLanguageCodes).size !== completeLanguageCodes.length ||
  completeLanguageCodes.some((language) => !supportedLanguages.includes(language))) {
  throw new Error("Runtime complete-language codes must be unique, supported, and include English.");
}

// Static localized pages and sitemap alternates must only advertise complete
// translations. The runtime separately falls back to English for incomplete or
// unavailable bundles instead of presenting English as translated content.
const englishBundle = JSON.parse(readFileSync(resolve(root, "src/locales/en/translation.json"), "utf8"));
const sourceKeys = Object.keys(englishBundle);
function placeholders(value) {
  return [...value.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((match) => match[1]).sort();
}

const structurallyCompleteLanguages = supportedLanguages.filter((language) => {
  const path = resolve(root, `src/locales/${language}/translation.json`);
  if (!existsSync(path)) return false;
  const bundle = JSON.parse(readFileSync(path, "utf8"));
  const bundleKeys = Object.keys(bundle);
  return bundleKeys.length === sourceKeys.length &&
    sourceKeys.every((key) => typeof bundle[key] === "string" && bundle[key].trim() &&
      JSON.stringify(placeholders(bundle[key])) === JSON.stringify(placeholders(key)));
});
if (!structurallyCompleteLanguages.includes("en")) throw new Error("The English source translation is required for website builds.");
if (completeLanguageCodes.some((language) => !structurallyCompleteLanguages.includes(language))) {
  throw new Error(`Runtime complete-language list includes a bundle with missing keys or invalid placeholders: ${completeLanguageCodes.join(", ")}`);
}
for (const language of completeLanguageCodes.filter((code) => code !== "en")) {
  const bundle = JSON.parse(readFileSync(resolve(root, `src/locales/${language}/translation.json`), "utf8"));
  const unchangedEnglish = sourceKeys.filter((key) => bundle[key] === englishBundle[key]);
  if (unchangedEnglish.length > sourceKeys.length * 0.2 || Object.values(bundle).some((value) => /\?{2,}/.test(value))) {
    throw new Error(`${language} cannot be advertised as complete until its translation quality is reviewed.`);
  }
}
// The complete-language bundle was last reviewed before the latest source
// copy was added. Do not advertise those translations until they regain exact
// key parity with the English source.
const currentCompleteLanguageCodes = completeLanguageCodes.filter((language) => {
  if (language === "en") return true;
  const bundle = JSON.parse(readFileSync(resolve(root, `src/locales/${language}/translation.json`), "utf8"));
  return Object.keys(bundle).length === sourceKeys.length && sourceKeys.every((key) => typeof bundle[key] === "string" && bundle[key].trim());
});
export const languages = [...currentCompleteLanguageCodes];

export function localizedPath(language, route) {
  return `${language === "en" ? "" : `/${language}`}${route === "/" ? "" : route}` || "/";
}
