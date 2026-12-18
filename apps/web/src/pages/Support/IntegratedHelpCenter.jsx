import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronRight, LifeBuoy, Search, ShieldAlert, ThumbsDown, ThumbsUp } from "lucide-react";

export default function IntegratedHelpCenter({ request, onBack, onOpenTicketCenter }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All topics");
  const [articles, setArticles] = useState([]);
  const [selected, setSelected] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [liveStatus, setLiveStatus] = useState(null);

  const load = async (term = query) => {
    setLoading(true); setError("");
    try {
      const [articleResult, metaResult] = await Promise.allSettled([
        request(`/api/v1/support/knowledge-base?q=${encodeURIComponent(term)}&locale=en`),
        request("/api/v1/support/meta"),
      ]);
      if (articleResult.status === "rejected") throw articleResult.reason;
      const articleResponse = articleResult.value;
      const rows = articleResponse?.data?.data ?? articleResponse?.data ?? [];
      setArticles(Array.isArray(rows) ? rows : []);
      const metaResponse = metaResult.status === "fulfilled" ? metaResult.value : null;
      const meta = metaResponse?.data?.data ?? metaResponse?.data ?? {};
      setCategories(Array.isArray(meta.categories) ? meta.categories : []);
      setLiveStatus(meta.live_chat || null);
    } catch (cause) {
      setArticles([]); setError(cause?.message || "The Help Center is temporarily unavailable. Check your connection and try again.");
    } finally { setLoading(false); }
  };

  useEffect(() => { void load(""); }, [request]);

  const visibleArticles = useMemo(() => category === "All topics" ? articles : articles.filter((article) => (article.category?.name || article.category) === category), [articles, category]);
  const openArticle = async (article) => {
    try {
      const response = await request(`/api/v1/support/articles/${encodeURIComponent(article.slug)}?locale=${encodeURIComponent(article.locale || "en")}`);
      setSelected(response?.data?.data ?? response?.data ?? response); setFeedback("");
      if (window.history?.pushState) window.history.pushState({}, "", `/support/articles/${encodeURIComponent(article.slug)}`);
    } catch (cause) { setError(cause?.message || "This article could not be opened."); }
  };
  const vote = async (helpful) => {
    if (!selected) return;
    try { await request(`/api/v1/support/articles/${selected.id}/feedback`, { method: "POST", body: JSON.stringify({ helpful }) }); setFeedback("Thank you. Your feedback helps us improve this article."); }
    catch (cause) { setFeedback(cause?.message || "Feedback could not be saved right now."); }
  };

  return <main className="min-h-screen bg-[#0b111d] px-4 pb-12 pt-6 text-white sm:px-6 lg:px-8">
    <div className="mx-auto max-w-6xl">
      <button type="button" onClick={selected ? () => { setSelected(null); window.history.pushState({}, "", "/support"); } : onBack} className="mb-5 inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-[#121b29] px-3 text-sm text-slate-200 hover:border-emerald-300/30"><ArrowLeft size={16}/> {selected ? "All help articles" : "Back"}</button>
      <header className="rounded-3xl border border-white/[.08] bg-[#121b29] p-6 sm:p-9">
        <p className="text-xs font-semibold uppercase tracking-[.18em] text-emerald-300">EXAEARN HELP CENTER</p>
        <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">{selected?.title || "Clear answers, from the ExaEarn team."}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400">{selected?.summary || "Search published guidance for your account, wallet, markets and ExaEarn services."}</p>
        {!selected ? <form role="search" onSubmit={(event) => { event.preventDefault(); void load(query); }} className="mt-6 flex min-h-14 max-w-3xl items-center gap-3 rounded-2xl border border-white/10 bg-[#0c1420] px-4"><Search size={18} className="text-emerald-300"/><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search Help Center" placeholder="Search articles, products or questions" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-500"/><button type="submit" disabled={loading} className="min-h-10 rounded-lg bg-white/5 px-3 text-xs text-slate-200 disabled:opacity-50">Search</button></form> : null}
      </header>

      {!selected ? <div className="mt-7 grid gap-7 lg:grid-cols-[220px_1fr]">
        <aside className="space-y-5">
          <div><h2 className="mb-2 text-sm font-semibold text-slate-200">Topics</h2><div className="flex gap-2 overflow-x-auto pb-2 lg:flex-col">{["All topics", ...categories].map((item) => <button type="button" key={item} onClick={() => setCategory(item)} className={`min-h-10 shrink-0 rounded-xl px-3 text-left text-xs ${category === item ? "bg-emerald-300/10 text-emerald-200" : "bg-[#121b29] text-slate-400 hover:text-white"}`}>{item}</button>)}</div></div>
          <section className="rounded-2xl border border-amber-300/15 bg-amber-300/[.04] p-4"><ShieldAlert size={18} className="text-amber-300"/><h3 className="mt-3 text-sm font-semibold">Stay alert to scams</h3><p className="mt-2 text-xs leading-5 text-slate-400">ExaEarn support will never ask for your password, one-time code, PIN, private key or recovery phrase.</p><a href="/security" className="mt-3 inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-emerald-300">Security guidance <ArrowRight size={13}/></a></section>
          <section className="rounded-2xl border border-white/[.08] bg-[#121b29] p-4"><LifeBuoy size={18} className="text-emerald-300"/><h3 className="mt-3 text-sm font-semibold">Need personal help?</h3><p className="mt-2 text-xs leading-5 text-slate-400">Sign in to create a private ticket and view replies linked to your account.</p><button type="button" onClick={onOpenTicketCenter} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-300 px-3 text-xs font-bold text-[#07170f]">Contact support <ArrowRight size={14}/></button></section>
          <a href="/status" className="block rounded-xl border border-white/[.08] px-3 py-3 text-xs text-slate-300 hover:border-white/20">System status <ChevronRight size={14} className="inline"/></a>
          <a href="/roadmap" className="block rounded-xl border border-white/[.08] px-3 py-3 text-xs text-slate-300 hover:border-white/20">Announcements & product updates <ChevronRight size={14} className="inline"/></a>
        </aside>
        <section aria-live="polite">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">{query ? "Search results" : "Published articles"}</h2><span className="text-xs text-slate-500">{liveStatus?.status ? `Support chat ${String(liveStatus.status).toLowerCase()}` : ""}</span></div>
          {error ? <div role="alert" className="rounded-xl border border-red-300/20 bg-red-500/10 p-4 text-sm text-red-100">{error}<button type="button" onClick={() => void load(query)} className="ml-3 underline">Retry</button><p className="mt-2 text-xs text-slate-300">You can still use the security and contact support options on this page.</p></div> : null}
          {loading ? <div className="space-y-2">{[1,2,3].map((key) => <div key={key} className="h-[74px] animate-pulse rounded-xl bg-[#121b29]"/>)}</div> : null}
          {!loading && visibleArticles.length ? <div className="divide-y divide-white/[.07] rounded-2xl border border-white/[.08] bg-[#101925]">{visibleArticles.map((article) => <button type="button" key={article.id} onClick={() => void openArticle(article)} className="flex min-h-[72px] w-full items-center gap-3 px-4 text-left hover:bg-white/[.025]"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-300/10 text-emerald-300"><BookOpen size={17}/></span><span className="min-w-0 flex-1"><strong className="block truncate text-sm font-medium text-slate-100">{article.title}</strong><small className="mt-1 block text-xs text-slate-500">{article.category?.name || article.category || "Help article"} · {article.locale || "en"}</small></span><ChevronRight size={16} className="text-slate-500"/></button>)}</div> : null}
          {!loading && !error && !visibleArticles.length ? <div className="rounded-2xl border border-white/[.08] bg-[#121b29] p-8 text-center"><BookOpen className="mx-auto text-slate-500"/><p className="mt-3 text-sm text-slate-300">No published articles found.</p><p className="mt-1 text-xs text-slate-500">Try a different search or contact support.</p></div> : null}
        </section>
      </div> : <article className="mx-auto mt-7 max-w-3xl rounded-2xl border border-white/[.08] bg-[#101925] p-5 sm:p-8"><div className="mb-5 flex items-center gap-2 text-xs text-emerald-300"><BookOpen size={15}/>{selected.category || "Help article"} · Updated {selected.updated_at ? new Date(selected.updated_at).toLocaleDateString() : ""}</div><div className="whitespace-pre-wrap text-sm leading-7 text-slate-200">{selected.body}</div><div className="mt-8 flex flex-wrap items-center gap-2 border-t border-white/[.08] pt-5"><span className="mr-2 text-xs text-slate-400">Was this article helpful?</span><button type="button" onClick={() => void vote(true)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs hover:border-emerald-300/40"><ThumbsUp size={14}/> Yes</button><button type="button" onClick={() => void vote(false)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs hover:border-emerald-300/40"><ThumbsDown size={14}/> No</button>{feedback ? <span role="status" className="flex items-center gap-1 text-xs text-emerald-200"><Check size={14}/>{feedback}</span> : null}</div></article>}
    </div>
  </main>;
}

