import { useEffect, useState } from "react";
import { ArrowRight, BookOpen, ChevronRight, Search, ShieldAlert, ThumbsDown, ThumbsUp } from "lucide-react";
import { getApiBaseUrl } from "../../web/src/config/apiConfig.js";
import SupportWidget from "../../web/src/components/support/SupportWidget.jsx";
import { useTranslation } from "react-i18next";
import { localizedPath, normalizeLanguage, routeFromPath } from "./i18n";
import "./support.css";

const configuredWebApp = String(import.meta.env.VITE_WEB_APP_URL || "").trim();
const webAppBase = configuredWebApp && (import.meta.env.DEV || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(configuredWebApp))
  ? configuredWebApp.replace(/\/+$/, "")
  : import.meta.env.DEV ? "http://127.0.0.1:5173" : "https://app.exaearn.com";

export async function publicSupportRequest(path: string, options: RequestInit = {}) {
  const base = getApiBaseUrl();
  if (!base) throw new Error("ExaEarn Support is temporarily unavailable. Please try again later.");
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`${base}${path.startsWith("/") ? path : `/${path}`}`, {
      ...options,
      credentials: "omit",
      signal: options.signal || controller.signal,
      headers: { Accept: "application/json", ...(options.headers || {}) },
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message || "Support request could not be completed.");
    return payload;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function SiteSupportWidget() {
  const { i18n } = useTranslation();
  const loginHref = `${webAppBase}/login?returnTo=${encodeURIComponent("/support")}`;
  return <SupportWidget request={publicSupportRequest} user={null} locale={i18n.resolvedLanguage || i18n.language || "en"} loginHref={loginHref} />;
}

export function SiteHelpCenter() {
  const { i18n } = useTranslation();
  const [query, setQuery] = useState("");
  const [articles, setArticles] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const locale = normalizeLanguage(i18n.resolvedLanguage || i18n.language || document.documentElement.lang) || "en";
  const supportPath = (path: string) => localizedPath(locale, path);

  const search = async (value = query) => {
    setLoading(true); setError("");
    try {
      const response = await publicSupportRequest(`/api/v1/support/knowledge-base?q=${encodeURIComponent(value)}&locale=${encodeURIComponent(locale)}`);
      const rows = response?.data?.data ?? response?.data ?? [];
      setArticles(Array.isArray(rows) ? rows : []);
    } catch (cause) { setArticles([]); setError(cause instanceof Error ? cause.message : "Help articles could not be loaded."); }
    finally { setLoading(false); }
  };

  useEffect(() => { const timer = window.setTimeout(() => { void search(query); }, 180); return () => window.clearTimeout(timer); }, [query, locale]);
  useEffect(() => {
    let active = true;
    const loadPathArticle = async () => {
      const match = routeFromPath(window.location.pathname).match(/^\/support\/articles\/([^/]+)$/);
      if (!match) { setSelected(null); return; }
      try {
        const response = await publicSupportRequest(`/api/v1/support/articles/${encodeURIComponent(decodeURIComponent(match[1]))}?locale=${encodeURIComponent(locale)}`);
        if (active) setSelected(response?.data?.data ?? response?.data ?? null);
      } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : "This article could not be opened."); }
    };
    const handlePopState = () => { void loadPathArticle(); };
    void loadPathArticle();
    window.addEventListener("popstate", handlePopState);
    return () => { active = false; window.removeEventListener("popstate", handlePopState); };
  }, [locale]);

  useEffect(() => {
    const previousTitle = document.title;
    const description = document.querySelector('meta[name="description"]');
    const previousDescription = description?.getAttribute("content") || "";
    const canonical = document.querySelector('link[rel="canonical"]');
    const previousCanonical = canonical?.getAttribute("href") || "";
    const title = selected?.title ? `${selected.title} | ExaEarn Help Center` : "Help Center | ExaEarn";
    document.title = title;
    if (description) description.setAttribute("content", selected?.summary || "Search verified ExaEarn support guidance and account security information.");
    if (canonical) canonical.setAttribute("href", `${window.location.origin}${window.location.pathname}`);
    return () => {
      document.title = previousTitle;
      if (description) description.setAttribute("content", previousDescription);
      if (canonical && previousCanonical) canonical.setAttribute("href", previousCanonical);
    };
  }, [selected]);

  const open = async (article: any) => {
    try {
      const response = await publicSupportRequest(`/api/v1/support/articles/${encodeURIComponent(article.slug)}?locale=${encodeURIComponent(article.locale || "en")}`);
      const value = response?.data?.data ?? response?.data ?? response;
      setSelected(value); setFeedback("");
      window.history.pushState({}, "", supportPath(`/support/articles/${encodeURIComponent(article.slug)}`));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "This article could not be opened."); }
  };
  const vote = async (helpful: boolean) => {
    if (!selected) return;
    try { await publicSupportRequest(`/api/v1/support/articles/${selected.id}/feedback`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ helpful }) }); setFeedback("Thank you for your feedback."); }
    catch (cause) { setFeedback(cause instanceof Error ? cause.message : "Feedback could not be saved."); }
  };

  return <>
    <section className="site-help"><div className="site-help-wrap">
      <p className="site-help-eyebrow">EXAEARN CUSTOMER CARE</p>
      <h1>{selected?.title || "Help that moves you forward."}</h1>
      <p className="site-help-lead">{selected?.summary || "Search published ExaEarn guidance across accounts, markets, wallets and supported products."}</p>
      {!selected ? <label className="site-help-search"><Search size={18}/><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search Help Center" placeholder="Search articles or topics"/></label> : null}
      {error ? <div className="site-help-error" role="alert">{error}<button type="button" onClick={() => void search()}>Retry</button></div> : null}
      {!selected ? <section className="site-help-content">
        <div className="site-help-articles"><div className="site-help-heading"><h2>{query ? "Search results" : "Published help articles"}</h2><span>{loading ? "Loading" : `${articles.length} articles`}</span></div>
          {loading ? [1,2,3].map((id) => <div key={id} className="site-help-skeleton"/>) : articles.map((article) => <button type="button" className="site-help-row" key={article.id} onClick={() => void open(article)}><BookOpen size={18}/><span><strong>{article.title}</strong><small>{article.category?.name || article.category || "Help article"}</small></span><ChevronRight size={17}/></button>)}
          {!loading && !articles.length && !error ? <p className="site-help-empty">No published articles match your search.</p> : null}
        </div>
        <aside className="site-help-aside"><article><ShieldAlert size={19}/><h3>Protect your account</h3><p>ExaEarn support will never ask for your password, OTP, PIN, private key or recovery phrase.</p><a href={supportPath("/security")}>Security guidance <ArrowRight size={14}/></a></article><article><h3>Need account-specific help?</h3><p>Sign in to create a private support ticket and track replies securely.</p><a href={`${webAppBase}/login?returnTo=${encodeURIComponent(supportPath("/support"))}`}>Open ExaEarn Web App <ArrowRight size={14}/></a></article><a className="site-help-utility" href={supportPath("/status")}>System status <ChevronRight size={15}/></a><a className="site-help-utility" href={supportPath("/roadmap")}>Announcements & product updates <ChevronRight size={15}/></a></aside>
      </section> : <article className="site-help-article"><button className="site-help-back" type="button" onClick={() => { setSelected(null); setError(""); window.history.pushState({}, "", supportPath("/support")); }}>← All help articles</button><p className="site-help-category">{selected.category || "Help article"} · {selected.locale || "en"}</p><div className="site-help-copy">{String(selected.body || "").split(/\n+/).map((line, index) => <p key={`${index}-${line.slice(0,20)}`}>{line}</p>)}</div><div className="site-help-vote"><span>Was this article helpful?</span><button type="button" onClick={() => void vote(true)}><ThumbsUp size={15}/> Yes</button><button type="button" onClick={() => void vote(false)}><ThumbsDown size={15}/> No</button>{feedback ? <small role="status">{feedback}</small> : null}</div></article>}
    </div></section>
  </>;
}
