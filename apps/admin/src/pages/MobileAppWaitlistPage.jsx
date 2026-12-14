import { useEffect, useMemo, useState } from "react";
import { Download, MailCheck, Search, Smartphone, Users } from "lucide-react";
import { GlassPanel, PageShell, Pill } from "../components/AdminPrimitives";
import { usePermission } from "../hooks/usePermission";
import { adminHttp } from "../services/http";

const initialData = { entries: [], current_page: 1, last_page: 1, total: 0 };

function platformLabel(value) {
  return value === "iphone" ? "iPhone" : "Android";
}

function statusTone(value) {
  if (value === "active") return "success";
  if (value === "suppressed") return "danger";
  return "warning";
}

function countForPlatform(counts, platform) {
  return Object.entries(counts || {}).reduce((sum, [key, count]) => (
    key.startsWith(`${platform}.`) ? sum + Number(count || 0) : sum
  ), 0);
}

export function MobileAppWaitlistPage() {
  const permission = usePermission();
  const [entries, setEntries] = useState(initialData);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({});
  const [countries, setCountries] = useState([]);
  const [platform, setPlatform] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const response = await adminHttp.get("/v1/mobile-app-waitlist", {
          params: { platform, status, q: search.trim(), page, per_page: 25 },
        });
        if (!active) return;
        const result = response.data?.data || {};
        const pageData = result.entries || {};
        setEntries({
          entries: Array.isArray(pageData.data) ? pageData.data : [],
          current_page: Number(pageData.current_page || 1),
          last_page: Number(pageData.last_page || 1),
          total: Number(pageData.total || 0),
        });
        setTotal(Number(result.total || 0));
        setCounts(result.counts || {});
        setCountries(Array.isArray(result.country_distribution) ? result.country_distribution : []);
      } catch (requestError) {
        if (active) {
          setError(requestError.response?.data?.message || "Waitlist data could not be loaded.");
          setEntries(initialData);
        }
      } finally {
        if (active) setLoading(false);
      }
    }, search ? 250 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [page, platform, search, status]);

  const platformCounts = useMemo(() => ({
    android: countForPlatform(counts, "android"),
    iphone: countForPlatform(counts, "iphone"),
  }), [counts]);

  async function exportCsv() {
    setExporting(true);
    setError("");
    try {
      const response = await adminHttp.get("/v1/mobile-app-waitlist/export", {
        params: { platform, status, q: search.trim() },
        responseType: "blob",
      });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = "exaearn-mobile-app-waitlist.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "The waitlist export could not be created.");
    } finally {
      setExporting(false);
    }
  }

  async function updateStatus(entry, nextStatus) {
    setBusyId(entry.id);
    setError("");
    setNotice("");
    try {
      await adminHttp.patch(`/v1/mobile-app-waitlist/${entry.id}/status`, { status: nextStatus });
      setNotice(`Waitlist entry status updated to ${nextStatus}.`);
      setEntries(current => ({
        ...current,
        entries: current.entries.map(item => item.id === entry.id ? { ...item, status: nextStatus } : item),
      }));
      setCounts(current => {
        const next = { ...current };
        const oldKey = `${entry.platform}.${entry.status}`;
        const newKey = `${entry.platform}.${nextStatus}`;
        if (next[oldKey]) next[oldKey] = Math.max(0, Number(next[oldKey]) - 1);
        next[newKey] = Number(next[newKey] || 0) + 1;
        return next;
      });
    } catch (requestError) {
      setError(requestError.response?.data?.message || "The entry status could not be updated.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PageShell
      eyebrow="MOBILE APP"
      title="Launch waitlist"
      description="Manage app launch-notification requests. Personal data is available only to admins with explicit waitlist permissions."
      actions={permission.can("app_waitlist.export") ? (
        <button type="button" onClick={exportCsv} disabled={exporting} className="inline-flex items-center gap-2 rounded-2xl border border-auric-300/35 bg-auric-300/10 px-4 py-2 text-sm font-semibold text-auric-100 disabled:opacity-50">
          <Download className="h-4 w-4" />{exporting ? "Preparing..." : "Export CSV"}
        </button>
      ) : null}
    >
      {error ? <div role="alert" className="rounded-2xl border border-rose-400/25 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">{error}</div> : null}
      {notice ? <div role="status" className="rounded-2xl border border-emerald-400/25 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">{notice}</div> : null}

      <div className="grid gap-4 md:grid-cols-3">
        <GlassPanel><p className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-violet-100/45"><Users className="h-4 w-4" />All requests</p><p className="mt-4 font-['Sora'] text-3xl font-semibold text-white">{loading ? "—" : total.toLocaleString()}</p></GlassPanel>
        <GlassPanel><p className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-violet-100/45"><Smartphone className="h-4 w-4" />Android</p><p className="mt-4 font-['Sora'] text-3xl font-semibold text-white">{loading ? "—" : platformCounts.android.toLocaleString()}</p></GlassPanel>
        <GlassPanel><p className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-violet-100/45"><MailCheck className="h-4 w-4" />iPhone</p><p className="mt-4 font-['Sora'] text-3xl font-semibold text-white">{loading ? "—" : platformCounts.iphone.toLocaleString()}</p></GlassPanel>
      </div>

      {countries.length ? <GlassPanel>
        <h2 className="text-sm font-semibold text-white">Top countries</h2>
        <div className="mt-3 flex flex-wrap gap-2">{countries.slice(0, 10).map(item => <Pill key={item.country}>{item.country}: {Number(item.total).toLocaleString()}</Pill>)}</div>
      </GlassPanel> : null}

      <GlassPanel>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">Registrations</h2>
            <p className="mt-1 text-xs text-violet-100/55">{entries.total.toLocaleString()} matching entries</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-[minmax(210px,1fr)_150px_150px]">
            <label className="relative">
              <span className="sr-only">Search name, email or country</span>
              <Search className="absolute left-3 top-3 h-4 w-4 text-violet-100/40" />
              <input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Search name, email or country" className="w-full rounded-xl border border-white/10 bg-white/5 py-2.5 pl-9 pr-3 text-sm text-white outline-none focus:border-auric-300/50" />
            </label>
            <label><span className="sr-only">Filter by platform</span><select value={platform} onChange={event => { setPlatform(event.target.value); setPage(1); }} className="w-full rounded-xl border border-white/10 bg-[#151321] px-3 py-2.5 text-sm text-white"><option value="">All platforms</option><option value="android">Android</option><option value="iphone">iPhone</option></select></label>
            <label><span className="sr-only">Filter by status</span><select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }} className="w-full rounded-xl border border-white/10 bg-[#151321] px-3 py-2.5 text-sm text-white"><option value="">All statuses</option><option value="active">Active</option><option value="unsubscribed">Unsubscribed</option><option value="suppressed">Suppressed</option></select></label>
          </div>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="min-w-[960px] w-full border-separate border-spacing-y-2 text-left text-sm">
            <thead className="text-xs uppercase tracking-[0.16em] text-violet-100/40"><tr><th className="px-3 py-2">Name / Email</th><th className="px-3 py-2">Platform</th><th className="px-3 py-2">Country / Phone</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Verified</th><th className="px-3 py-2">Registered</th>{permission.can("app_waitlist.manage") ? <th className="px-3 py-2">Manage</th> : null}</tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={permission.can("app_waitlist.manage") ? 7 : 6} className="px-3 py-8 text-center text-violet-100/55">Loading registrations...</td></tr>
                : entries.entries.length === 0 ? <tr><td colSpan={permission.can("app_waitlist.manage") ? 7 : 6} className="px-3 py-8 text-center text-violet-100/55">No waitlist entries match these filters.</td></tr>
                  : entries.entries.map(entry => <tr key={entry.id} className="bg-white/[0.035] text-violet-50/85">
                    <td className="rounded-l-xl px-3 py-3"><strong className="block text-white">{entry.full_name}</strong><span className="text-xs text-violet-100/55">{entry.email}</span></td>
                    <td className="px-3 py-3">{platformLabel(entry.platform)}</td>
                    <td className="px-3 py-3"><span className="block">{entry.country || "—"}</span><span className="text-xs text-violet-100/50">{entry.phone || "—"}</span></td>
                    <td className="px-3 py-3"><Pill tone={statusTone(entry.status)}>{entry.status}</Pill></td>
                    <td className="px-3 py-3">{entry.email_verified_at ? <Pill tone="success">Verified</Pill> : <Pill tone="warning">Unverified</Pill>}</td>
                    <td className="px-3 py-3 text-xs text-violet-100/60">{entry.created_at ? new Date(entry.created_at).toLocaleString() : "—"}</td>
                    {permission.can("app_waitlist.manage") ? <td className="rounded-r-xl px-3 py-3">
                      <select aria-label={`Update status for ${entry.email}`} disabled={busyId === entry.id} value={entry.status} onChange={event => void updateStatus(entry, event.target.value)} className="rounded-lg border border-white/10 bg-[#151321] px-2 py-2 text-xs text-white disabled:opacity-50">
                        {entry.status === "active" ? <option value="active">Active</option> : null}<option value="unsubscribed">Unsubscribed</option><option value="suppressed">Suppressed</option>
                      </select>
                    </td> : null}
                  </tr>)}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-xs text-violet-100/50">Page {entries.current_page} of {entries.last_page}</span>
          <div className="flex gap-2"><button type="button" disabled={page <= 1 || loading} onClick={() => setPage(current => current - 1)} className="rounded-xl border border-white/10 px-3 py-2 text-xs text-white disabled:opacity-40">Previous</button><button type="button" disabled={page >= entries.last_page || loading} onClick={() => setPage(current => current + 1)} className="rounded-xl border border-white/10 px-3 py-2 text-xs text-white disabled:opacity-40">Next</button></div>
        </div>
      </GlassPanel>
    </PageShell>
  );
}
