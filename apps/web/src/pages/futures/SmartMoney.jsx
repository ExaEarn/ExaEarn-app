import { useEffect, useState } from "react";
import { ArrowLeft, ExternalLink, Flame, RefreshCw, Wallet } from "lucide-react";
import { useAuth } from "../../context/AuthContext";

const ACTIVITY_URL = "/api/v1/smart-money/solana/activity";
const amountLabel = (amount) => {
  if (amount === null || amount === undefined || amount === "") return "—";
  return String(amount);
};
const dateLabel = (timestamp) => timestamp ? new Date(Number(timestamp) * 1000).toLocaleString() : "Timestamp unavailable";

function SmartMoney({ onBack, onOpenOptions }) {
  const { request } = useAuth();
  const [activity, setActivity] = useState(null);
  const [section, setSection] = useState("whales");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshSequence, setRefreshSequence] = useState(0);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const payload = await request(ACTIVITY_URL, { method: "GET", timeoutMs: 20000 });
        if (active) {
          setActivity(payload?.data || null);
          setError("");
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load Helius Solana activity.");
      } finally {
        if (active) setLoading(false);
      }
    };
    setLoading(true);
    void load();
    const timer = window.setInterval(() => { void load(); }, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [refreshSequence, request]);

  const rows = section === "whales"
    ? activity?.whale_activity || []
    : section === "activity"
      ? activity?.on_chain_activity || []
      : activity?.verified_smart_money || [];
  const isConfigured = activity?.status === "healthy" || activity?.status === "stale";

  return (
    <main className="min-h-screen bg-[#0B0F1A] px-4 pb-8 text-white">
      <div className="mx-auto w-full max-w-5xl pt-4">
        <header className="sticky top-0 z-20 mb-4 rounded-2xl border border-white/10 bg-[#0B0F1A]/95 p-3 backdrop-blur">
          <div className="flex items-center justify-between gap-3">
            <button type="button" onClick={onBack} aria-label="Back" className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#111827] text-[#d7dde8]"><ArrowLeft className="h-4 w-4" /></button>
            <div className="text-center"><h1 className="text-lg font-semibold">Smart Money</h1><p className="text-xs text-[#9CA3AF]">Verified on-chain data · Solana · Helius</p></div>
            <button type="button" onClick={onOpenOptions} className="rounded-lg border border-[#ffb900]/35 bg-[#ffb900]/10 px-3 py-2 text-xs font-semibold text-[#ffde7a]">Options</button>
          </div>
        </header>

        <section className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#111827] p-4">
          <div><p className="text-sm font-semibold">Solana provider: {activity?.status || "connecting"}</p><p className="mt-1 text-xs text-[#9CA3AF]">Tracked wallets: {activity?.tracked_wallet_count ?? "—"} · {activity?.source || "Helius Enhanced Transactions API"}</p></div>
          <button type="button" onClick={() => setRefreshSequence((value) => value + 1)} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm text-[#d7dde8]"><RefreshCw className="h-4 w-4" />Refresh</button>
        </section>
        {error ? <div role="alert" className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</div> : null}
        {activity?.stale ? <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">Showing cached on-chain results. Provider data is stale.</div> : null}

        <div className="mb-4 flex flex-wrap gap-2">
          {[["whales", "Whale Activity"], ["activity", "On-Chain Activity"], ["verified", "Verified Smart Money"]].map(([key, label]) => <button type="button" key={key} onClick={() => setSection(key)} className={`rounded-xl px-4 py-2 text-sm font-semibold ${section === key ? "bg-[#ffb900] text-[#17120a]" : "border border-white/10 bg-[#111827] text-[#d7dde8]"}`}>{label}</button>)}
        </div>

        <section className="rounded-2xl border border-white/10 bg-[#111827] p-4">
          <div className="mb-4 flex items-center gap-2">
            {section === "whales" ? <Flame className="h-4 w-4 text-[#ffb900]" /> : <Wallet className="h-4 w-4 text-[#ffb900]" />}
            <h2 className="text-sm font-semibold">{section === "whales" ? "Whale Activity" : section === "activity" ? "On-Chain Activity" : "Verified Smart Money"}</h2>
          </div>
          {loading && !activity ? <p className="py-8 text-center text-sm text-[#9CA3AF]">Loading confirmed Helius transactions…</p> : null}
          {!loading && rows.length === 0 ? <div className="rounded-xl border border-white/10 bg-[#0D1424] p-5 text-center">
            <p className="text-sm font-semibold">{section === "verified" ? "No verified Smart Money wallets" : section === "whales" ? "No qualifying whale transactions" : "No on-chain activity available"}</p>
            <p className="mt-2 text-sm text-[#9CA3AF]">{section === "verified"
              ? activity?.verification?.message || "Wallet rankings require independently verified historical realized P&L."
              : !isConfigured
                ? "Configure HELIUS_API_KEY and SMART_MONEY_SOLANA_WALLETS on the API server to load confirmed activity."
                : section === "whales"
                  ? `Whale Activity requires a confirmed native SOL transfer of at least ${activity?.whale_threshold?.amount ?? 10} SOL. Token transfers are not converted to USD.`
                  : "The configured wallet addresses have no confirmed transactions in the current Helius result window."}</p>
          </div> : null}
          <div className="space-y-3">
            {rows.map((row) => <article key={`${row.wallet_address}-${row.signature}`} className="rounded-xl border border-white/10 bg-[#0D1424] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-sm font-semibold">{row.type === "SWAP" ? `Token ${row.classification}` : row.native_sol_direction || "Transfer"}</p><p className="mt-1 break-all font-mono text-xs text-[#9CA3AF]">{row.wallet_address}</p></div>
                <div className="text-right"><p className="text-xs text-[#cbd5e1]">{dateLabel(row.timestamp)}</p><p className="mt-1 text-xs text-[#9CA3AF]">{row.native_sol_amount == null ? "SOL amount unavailable" : `${amountLabel(row.native_sol_amount)} SOL moved`}</p></div>
              </div>
              {row.type === "SWAP" ? <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                <TokenAmounts label="Inputs" items={row.token_inputs} /><TokenAmounts label="Outputs" items={row.token_outputs} />
              </div> : null}
              {row.type !== "SWAP" && row.token_transfers?.length ? <TokenAmounts label="Token transfers" items={row.token_transfers} /> : null}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-3">
                <p className="break-all font-mono text-xs text-[#8390a1]">Tx: {row.signature}</p>
                <a href={row.explorer_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-[#ffde7a]">View on Solscan <ExternalLink className="h-3 w-3" /></a>
              </div>
            </article>)}
          </div>
        </section>

        {section === "verified" ? <section className="mt-4 rounded-2xl border border-white/10 bg-[#111827] p-4">
          <h2 className="text-sm font-semibold">Classification criteria</h2>
          <ul className="mt-3 space-y-2 text-sm text-[#9CA3AF]">{(activity?.verification?.criteria || [
            "Requires complete historical swap inventory and realized P&L after fees.",
            "Requires at least 180 days of history and 50 independently valued swaps.",
            "Requires positive realized P&L and consistent profitable periods.",
          ]).map((criterion) => <li key={criterion}>• {criterion}</li>)}</ul>
          <p className="mt-3 text-xs text-[#8390a1]">Wallet size or transfer volume alone is never treated as proof of profitability. Confidence is shown only when the full historical evidence is available.</p>
        </section> : null}

        <section className="mt-4 grid gap-3 sm:grid-cols-4">
          {Object.entries(activity?.networks || { solana: { provider: "Helius", status: "not_configured" }, ethereum: { provider: "Alchemy", status: "not_configured" }, bnb: { provider: "Alchemy", status: "not_configured" }, base: { provider: "Alchemy", status: "not_configured" } }).map(([network, provider]) => <div key={network} className="rounded-xl border border-white/10 bg-[#111827] p-3"><p className="text-xs uppercase text-[#9CA3AF]">{network}</p><p className="mt-1 text-sm font-semibold">{provider.provider} · {provider.status}</p></div>)}
        </section>
      </div>
    </main>
  );
}

function TokenAmounts({ label, items = [] }) {
  return <div className="rounded-lg border border-white/5 bg-[#111827] p-2"><p className="mb-1 text-[#8390a1]">{label}</p>{items.length ? items.map((item, index) => <p key={`${item.mint}-${index}`} className="break-all text-[#cbd5e1]">{amountLabel(item.amount)} {item.symbol || item.mint || "token"}</p>) : <p className="text-[#64748b]">Not provided by Helius</p>}</div>;
}

export default SmartMoney;
