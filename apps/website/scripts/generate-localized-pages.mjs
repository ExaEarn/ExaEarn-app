import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { languages, localizedPath, publicPages, siteOrigin } from "./site-config.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const outputDirectory = resolve(root, "dist");
const baseHtml = readFileSync(resolve(outputDirectory, "index.html"), "utf8");
const legalPageTitles = Object.fromEntries([
  ["/legal", "Legal Centre"], ["/terms", "Terms of Service"], ["/privacy", "Privacy Notice"],
  ["/risk-disclosure", "Risk Disclosure"], ["/trading-rules", "Trading Rules"], ["/acceptable-use", "Acceptable Use Policy"],
  ["/legal/aml-kyc", "AML & Identity Verification"], ["/legal/fees", "Fees & Charges"], ["/legal/custody", "Custody & Asset Safeguards"],
  ["/legal/withdrawals", "Withdrawals Policy"], ["/legal/p2p-disputes", "P2P Trading & Disputes"],
  ["/legal/exapay", "ExaPay Service Terms"], ["/legal/exacard", "ExaCard Service Terms"],
  ["/legal/token-creation", "Token Creation & Distribution"], ["/legal/rewards", "Rewards & Earn Disclosure"],
  ["/legal/ai-tools", "AI Tools Disclosure"], ["/legal/third-party-providers", "Third-Party Providers"],
  ["/legal/complaints", "Complaints Procedure"],
]);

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
  const title = legalPageTitles[page.path]
    ? `${legalPageTitles[page.path]} | ExaEarn`
    : page.path === "/p2p"
    ? "ExaEarn P2P — Buy and Sell Crypto"
    : page.path === "/gaming"
      ? "ExaEarn Web3 Gaming — Discover Blockchain Games & Digital Assets"
    : page.path === "/nft"
      ? "ExaEarn NFT Marketplace — Discover, Collect & Create"
    : page.path === "/crowdfunding"
      ? "ExaEarn Crowdfunding — Discover Projects & Support Ideas"
    : page.path === "/agriculture"
      ? "ExaEarn AgriTech — Agriculture & Real-World Asset Tokenization"
    : page.path === "/exaskills"
      ? "ExaSkills — Learn, Build & Grow | ExaEarn"
    : page.path === "/exatoken"
      ? "ExaToken (EXA) — The Native Token of ExaEarn"
    : page.path === "/affiliate"
      ? "ExaEarn Affiliate Programme | Partners & Commissions"
    : page.path === "/bill-payment"
      ? "Pay Bills, Buy Airtime & Mobile Data | ExaEarn"
    : page.path === "/buy-crypto"
      ? "Buy & Sell Cryptocurrency | ExaEarn"
    : page.path === "/convert"
      ? "Convert Cryptocurrency | ExaEarn"
      : page.path === "/earn"
        ? "Earn Crypto Rewards & Staking | ExaEarn"
        : page.path === "/exaai"
          ? "ExaAI — Intelligent Crypto Trading & Automation | ExaEarn"
          : page.path === "/exacard"
              ? "ExaCard — Virtual & Physical Crypto Cards | ExaEarn"
              : page.path === "/exapay"
                ? "ExaPay — Digital Payments & Merchant Solutions | ExaEarn"
                : page.path === "/gift-cards"
                  ? "Buy & Sell Digital Gift Cards | ExaEarn"
                  : page.path === "/copy-trading"
                    ? "Copy Trading — Discover Lead Traders | ExaEarn"
                    : page.path === "/about"
                      ? "About ExaEarn"
    : page.path === "/partners"
      ? "Partnerships | ExaEarn"
    : page.path === "/roadmap"
      ? "Roadmap | ExaEarn"
                    : page.path === "/exalaunch"
                      ? "ExaLaunch | ExaEarn"
                    : page.path === "/" ? translate(page.title) : `${translate(page.title)} | ExaEarn`;
  const description = legalPageTitles[page.path]
    ? `Review ExaEarn's ${legalPageTitles[page.path].toLowerCase()} review draft, version, status and effective-date information. This content requires qualified legal approval before publication.`
    : page.path === "/p2p"
    ? "Compare live peer-to-peer cryptocurrency advertisements from eligible ExaEarn merchants using available local payment methods."
    : page.path === "/gaming"
      ? "Explore ExaEarn Web3 Gaming status, gaming assets, rewards and authenticated gaming access."
    : page.path === "/nft"
      ? "Explore confirmed ExaEarn NFT collections and moderated active listings through the public NFT marketplace."
    : page.path === "/crowdfunding"
      ? "Discover published ExaEarn crowdfunding campaigns, review funding terms and explore responsible project support."
    : page.path === "/agriculture"
      ? "Explore verified agricultural projects, evidence-led participation controls and ExaEarn AgriTech transparency."
    : page.path === "/exaskills"
      ? "Explore published ExaSkills courses, learning categories and certificate verification through ExaEarn."
    : page.path === "/exatoken"
      ? "Explore ExaToken's pre-launch status, proposed tokenomics and verified contract source information."
    : page.path === "/affiliate"
      ? "Explore the ExaEarn Affiliate Programme, verified commission arrangements, partnership benefits and authenticated application flow."
    : page.path === "/bill-payment"
      ? "Explore ExaEarn bill-payment services, check live provider availability and review secure payment steps for supported everyday bills."
    : page.path === "/buy-crypto"
      ? "Buy or sell supported cryptocurrency through ExaEarn's clear, capability-driven purchase experience."
    : page.path === "/convert"
      ? "Exchange supported digital assets through ExaEarn's clear, protected Convert experience."
      : page.path === "/earn"
        ? "Explore supported cryptocurrency earning and staking products through ExaEarn."
        : page.path === "/exaai"
          ? "Explore governed AI-assisted trading strategies and automation through ExaEarn."
          : page.path === "/exacard"
              ? "Explore ExaCard virtual and physical card products, eligibility and supported controls."
              : page.path === "/exapay"
                ? "Explore ExaPay send, receive, merchant, bill and offline payment experiences."
                : page.path === "/gift-cards"
                  ? "Discover supported digital gift cards, available denominations, indicative rates and secure ExaEarn buy, sell and redemption flows."
                  : page.path === "/copy-trading"
                    ? "Discover published lead traders, compare approved historical performance and explore risk-controlled Copy Trading through ExaEarn."
                    : page.path === "/partners"
                      ? "Explore partnership opportunities with ExaEarn across payments, technology, liquidity, institutions and strategic integrations."
                    : page.path === "/roadmap"
                      ? "Discover the strategic roadmap for ExaEarn’s connected financial ecosystem, from foundational infrastructure to responsible global innovation."
                    : page.path === "/exalaunch"
                      ? "Explore verified token details and prepare sandbox project drafts using your existing ExaEarn account. Token deployment, fundraising and subscriptions are not enabled."
                    : translate(page.description);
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
    const output = segments.length
      ? resolve(outputDirectory, ...segments, "index.html")
      : resolve(outputDirectory, "index.html");
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, pageHtml(language, page), "utf8");
    generated += 1;
  }
}

console.log(`Generated ${generated} localized HTML entry points with translated SEO metadata.`);
