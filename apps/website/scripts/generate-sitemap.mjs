import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { languages, localizedPath, publicPages, siteOrigin } from "./site-config.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

const entries = [];
for (const { path } of publicPages) {
  for (const language of languages) {
    const location = `${siteOrigin}${localizedPath(language, path)}`;
    const alternates = languages.map((alternate) =>
      `      <xhtml:link rel="alternate" hreflang="${alternate}" href="${siteOrigin}${localizedPath(alternate, path)}" />`,
    );
    alternates.push(`      <xhtml:link rel="alternate" hreflang="x-default" href="${siteOrigin}${localizedPath("en", path)}" />`);
    entries.push([
      "  <url>",
      `    <loc>${location}</loc>`,
      ...alternates,
      "  </url>",
    ].join("\n"));
  }
}

const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
  ...entries,
  "</urlset>",
  "",
].join("\n");
writeFileSync(resolve(root, "public/sitemap.xml"), sitemap, "utf8");
console.log(`Generated ${entries.length} localized sitemap URLs for ${publicPages.length} public routes and ${languages.length} languages.`);
