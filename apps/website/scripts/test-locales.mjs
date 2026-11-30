import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { completeLanguageCodes, languages, publicPages } from "./site-config.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const localesDirectory = resolve(root, "src/locales");
const supported = [...readFileSync(resolve(root, "src/i18n.ts"), "utf8").matchAll(/\{ code: "([^"]+)", name:/g)]
  .map((match) => match[1]);
assert.deepEqual(
  supported,
  ["en", "fr", "es", "pt", "ar", "zh-CN", "zh-TW", "de", "ru", "ja", "ko", "tr", "hi", "id", "vi", "th", "it", "nl", "uk", "pl", "fil", "ms", "ur", "bn", "sw", "el", "ta", "fa", "sv", "no", "da", "fi", "cs", "ro", "he"],
  "The runtime language list must exactly match the requested 35 languages",
);
assert.ok(!supported.some((language) => ["ig", "ha", "yo"].includes(language)), "Nigerian indigenous languages must not be added");
const rtlLanguages = [...readFileSync(resolve(root, "src/i18n.ts"), "utf8").matchAll(/\{ code: "([^"]+)", name: "[^"]+", nativeName: "[^"]+", flag: "[^"]+", direction: "rtl" \}/g)]
  .map((match) => match[1]);
assert.deepEqual(rtlLanguages, ["ar", "ur", "fa", "he"], "Arabic, Urdu, Persian, and Hebrew must use RTL direction");
assert.ok(languages.length > 0, "At least one complete locale bundle must be available for static pages");
assert.equal(languages[0], "en", "English must remain the default static locale");
assert.ok(languages.every((language) => supported.includes(language)), "Static locales must be runtime-supported");
assert.deepEqual([...completeLanguageCodes].sort(), [...languages].sort(), "Runtime availability must match complete translation bundles");

const english = JSON.parse(readFileSync(resolve(localesDirectory, "en/translation.json"), "utf8"));
const sourceKeys = Object.keys(english).sort();
assert.ok(sourceKeys.length >= 400, "The English source catalog should cover the public website");
const bundledLanguages = readdirSync(localesDirectory, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const localeReports = new Map();
for (const language of bundledLanguages) {
  const file = resolve(localesDirectory, language, "translation.json");
  if (!existsSync(file)) continue;
  const decoded = new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(file));
  const bundle = JSON.parse(decoded);
  const keys = Object.keys(bundle).sort();
  assert.deepEqual(keys, sourceKeys, `${language} must have exact key parity with English`);
  for (const key of sourceKeys) {
    assert.equal(typeof bundle[key], "string", `${language}.${key} must be a string`);
    assert.ok(bundle[key].trim(), `${language}.${key} must not be empty`);
  }
  localeReports.set(language, bundle);
}
const structurallyCompleteBundles = [...localeReports.keys()].sort();
assert.ok(
  languages.every((language) => structurallyCompleteBundles.includes(language)),
  "Every advertised locale must have a structurally complete translation bundle",
);
for (const page of publicPages) {
  assert.ok(english[page.title], `Missing source title for ${page.path}`);
  assert.ok(english[page.description], `Missing source description for ${page.path}`);
}

for (const sourcePath of ["src/main.tsx", "src/components/LanguageSelector.tsx"]) {
  const source = readFileSync(resolve(root, sourcePath), "utf8");
  const sourceFile = ts.createSourceFile(sourcePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const uncovered = [];
  function visit(node) {
    if (ts.isCallExpression(node) && node.expression.getText(sourceFile) === "tx" &&
      node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
      assert.ok(english[node.arguments[0].text], `Uncatalogued message in ${sourcePath}: ${node.arguments[0].text}`);
    }
    if (ts.isJsxText(node) && node.text.trim() && /\p{L}/u.test(node.text)) {
      uncovered.push(node.text.trim().replace(/\s+/g, " "));
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  assert.deepEqual(uncovered, [], `${sourcePath} must translate all static JSX text`);
}

function placeholders(value) {
  return [...value.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((match) => match[1]).sort();
}

for (const [language, bundle] of localeReports) {
  for (const key of sourceKeys) {
    assert.deepEqual(placeholders(bundle[key]), placeholders(key), `${language}.${key} must preserve placeholders`);
    assert.ok(!/[\uFFFD]/u.test(bundle[key]), `${language}.${key} must not contain replacement characters`);
    assert.ok(!/\?{2,}/u.test(bundle[key]), `${language}.${key} must not contain corrupted question-mark sequences`);
  }
}

for (const language of supported) {
  const bundle = localeReports.get(language);
  const approved = completeLanguageCodes.includes(language);
  if (!bundle) {
    console.log(`${language}: ${approved ? "approved but missing bundle" : "no bundle"}`);
    continue;
  }
  if (language === "en") {
    console.log(`${language}: source catalog; ${Object.keys(bundle).length} messages`);
    continue;
  }
  const distinctFromEnglish = sourceKeys.filter((key) => bundle[key] !== english[key]).length;
  console.log(
    `${language}: ${approved ? "publishable" : "disabled pending review"}; ${Object.keys(bundle).length}/${sourceKeys.length} messages; ${distinctFromEnglish}/${sourceKeys.length} differ from English`,
  );
}

console.log(
  `Locale checks passed: ${languages.length} publishable locales across ${supported.length} configured languages; ${localeReports.size} UTF-8 bundles have exact key parity and placeholders.`,
);
