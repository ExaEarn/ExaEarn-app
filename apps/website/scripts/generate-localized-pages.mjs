import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { languages, localizedPath, publicPages, siteOrigin } from "./site-config.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const outputDirectory = resolve(root, "dist");
const baseHtml = readFileSync(resolve(outputDirectory, "index.html"), "utf8");

function escapeAttribute(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function setMeta(html, selector, content) {
  const expression = new RegExp(`<meta\\s+${selector}[\\s\\S]*?\\/>`, "i");
  if (!expression.test(html)) throw new Error(`Missing metadata element: ${selector}`);
  return html.replace(expression, `<meta ${selector} content="${escapeAttribute(content)}" />`);
}

function pageHtml(language, page) {
  const resources = JSON.parse(readFileSync(resolve(root, `src/locales/${language}/translation.json`), "utf8"));
  const translate = (key) => {
    const value = resources[key];
    if (typeof value !== "string" || !value.trim()) throw new Error(`Missing ${language} SEO message: ${key}`);
    return value;
  };
  const title = page.path === "/" ? translate(page.title) : `${translate(page.title)} | ExaEarn`;
  const description = translate(page.description);
  const canonical = `${siteOrigin}${localizedPath(language, page.path)}`;
  let html = baseHtml
    .replace(/<html lang="[^"]*">/i, `<html lang="${language}" dir="${language === "ar" || language === "ur" ? "rtl" : "ltr"}">`)
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeAttribute(title)}</title>`);
  html = setMeta(html, 'name="description"', description);
  html = setMeta(html, 'property="og:title"', title);
  html = setMeta(html, 'property="og:description"', description);
  html = setMeta(html, 'property="og:url"', canonical);
  html = setMeta(html, 'name="twitter:title"', title);
  html = setMeta(html, 'name="twitter:description"', description);
  html = html.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/i, `<link rel="canonical" href="${canonical}" />`);
  const alternates = languages.map((alternate) =>
    `<link rel="alternate" hreflang="${alternate}" href="${siteOrigin}${localizedPath(alternate, page.path)}" />`,
  );
  alternates.push(`<link rel="alternate" hreflang="x-default" href="${siteOrigin}${localizedPath("en", page.path)}" />`);
  return html.replace("</head>", `    ${alternates.join("\n    ")}\n  </head>`);
}

let generated = 0;
for (const language of languages) {
  for (const page of publicPages) {
    const localized = localizedPath(language, page.path);
    const segments = localized.split("/").filter(Boolean);
    const output = resolve(outputDirectory, ...segments, "index.html");
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, pageHtml(language, page), "utf8");
    generated += 1;
  }
}

console.log(`Generated ${generated} localized HTML entry points with translated SEO metadata.`);
