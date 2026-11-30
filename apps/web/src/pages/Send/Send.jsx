import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, CheckCircle2, CircleAlert, LoaderCircle, Link2, Search, ShieldCheck, UserRound, Wallet } from "lucide-react";
import { useAuth } from "../../context/AuthContext";

const METHODS = [
  { id: "internal", title: "Send to ExaEarn user", description: "Send directly to a verified ExaEarn account. No network fee.", icon: UserRound, enabled: true },
  { id: "external", title: "Send to external wallet", description: "External wallet dispatch is not currently configured.", icon: ArrowUpRight, enabled: false },
  { id: "cross_chain", title: "Cross-chain transfer", description: "No supported bridge route is currently configured.", icon: Link2, enabled: false },
];
const unwrap = (payload) => payload?.data ?? payload ?? {};
const makeKey = () => globalThis.crypto?.randomUUID?.() || `send-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export default function Send({ onBack }) {
  const { request } = useAuth();
  const [view, setView] = useState("methods");
  const [meta, setMeta] = useState(null);
  const [asset, setAsset] = useState("");
  const [recipientType, setRecipientType] = useState("email");
  const [recipient, setRecipient] = useState("");
  const [verifiedRecipient, setVerifiedRecipient] = useState(null);
  const [amount, setAmount] = useState("");
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const selectedAsset = useMemo(() => meta?.assets?.find((item) => item.symbol === asset) || null, [meta, asset]);

  const loadMeta = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = unwrap(await request("/api/wallet/send/meta", { method: "GET", timeoutMs: 20000 }));
      setMeta(data);
      setAsset((current) => data.assets?.some((item) => item.symbol === current) ? current : (data.assets?.[0]?.symbol || ""));
    } catch (cause) {
      setError(cause?.message || "We could not load your current wallet balances.");
    } finally { setLoading(false); }
  }, [request]);

  useEffect(() => { void loadMeta(); }, [loadMeta]);
  useEffect(() => {
    setVerifiedRecipient(null);
    setPreview(null);
    setIdempotencyKey("");
  }, [asset, recipient, recipientType]);

  useEffect(() => {
    if (!selectedAsset || !amount || !Number.isFinite(Number(amount)) || Number(amount) <= 0) { setPreview(null); return undefined; }
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const data = unwrap(await request("/api/wallet/send/preview", { method: "POST", body: JSON.stringify({ currency: selectedAsset.symbol, amount }) }));
        if (active) setPreview(data);
      } catch (cause) { if (active) { setPreview(null); setError(cause?.message || "Unable to quote this transfer."); } }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [amount, request, selectedAsset]);

  const verifyRecipient = async () => {
    setBusy(true); setError(""); setVerifiedRecipient(null);
    try {
      const data = unwrap(await request("/api/wallet/send/recipient-lookup", { method: "POST", body: JSON.stringify({ identifier_type: recipientType, identifier: recipient.trim() }) }));
      if (!data.recipient_token) throw new Error("The server did not return a verified recipient reference.");
      setVerifiedRecipient(data);
    } catch (cause) { setError(cause?.message || "Recipient verification failed."); }
    finally { setBusy(false); }
  };

  const canReview = Boolean(selectedAsset && verifiedRecipient?.recipient_token && preview && Number(amount) > 0 && Number(amount) <= Number(selectedAsset.available_balance));
  const send = async () => {
    if (!canReview || busy) return;
    const stableKey = idempotencyKey || makeKey();
    setIdempotencyKey(stableKey);
    setBusy(true); setError(""); setNotice(null);
    try {
      const payload = await request("/api/wallet/send/internal-transfer", {
        method: "POST",
        headers: { "Idempotency-Key": stableKey },
        body: JSON.stringify({ currency: selectedAsset.symbol, amount, recipient_token: verifiedRecipient.recipient_token }),
        timeoutMs: 30000,
      });
      const data = unwrap(payload);
      setNotice({ reference: data.reference, status: data.status, amount: data.amount, currency: data.currency });
      setIdempotencyKey("");
      setAmount("");
      setPreview(null);
      await loadMeta();
      setView("result");
    } catch (cause) {
      // Keep the key: a retry after a timeout must resolve to the same server operation.
      setError(cause?.message || "We could not confirm the transfer result. Retry safely with the same request.");
    } finally { setBusy(false); }
  };

  const back = () => {
    setError("");
    if (view === "methods") onBack?.();
    else setView(view === "review" ? "details" : "methods");
  };

  return <main className="min-h-[100dvh] bg-[var(--exa-bg-primary)] px-3 pb-24 pt-3 text-slate-100 sm:px-4 lg:px-6">
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4">
      <header className="rounded-[24px] border border-[var(--exa-border)] bg-[var(--exa-surface)] px-4 py-4 shadow-[0_22px_55px_rgba(0,0,0,.28)] sm:px-5">
        <div className="flex items-start gap-3"><button type="button" onClick={back} aria-label={view === "methods" ? "Back" : "Back to previous step"} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--exa-border)] bg-[var(--exa-surface-hover)] hover:border-[var(--exa-border-active)]"><ArrowLeft size={17}/></button>
          <div><p className="text-xs uppercase tracking-[0.18em] text-slate-500">Wallet</p><h1 className="text-2xl font-semibold tracking-tight text-white">{view === "methods" ? "Send" : view === "result" ? "Transfer status" : METHODS.find((item) => item.id === "internal")?.title}</h1><p className="mt-2 text-sm text-slate-400">{view === "methods" ? "Choose how you want to send assets." : "Review verified wallet information before confirming."}</p></div>
        </div>
      </header>
      {error ? <div role="alert" className="flex items-start gap-2 rounded-2xl border border-rose-400/20 bg-rose-400/10 p-4 text-sm text-rose-100"><CircleAlert size={18}/><span>{error}</span></div> : null}
      {view === "methods" ? <section className="rounded-[28px] border border-[var(--exa-border)] bg-[var(--exa-surface)] p-4 sm:p-6"><div className="mb-4"><h2 className="text-lg font-semibold text-white">Choose a send method</h2><p className="mt-1 text-sm text-slate-400">Available methods open their own transfer flow.</p></div><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{METHODS.map((method) => { const Icon = method.icon; return <button key={method.id} type="button" disabled={!method.enabled} onClick={() => { setError(""); setNotice(null); setView("details"); }} className="flex min-h-28 items-start justify-between gap-3 rounded-[22px] border border-[var(--exa-border)] bg-[var(--exa-surface-elevated)] p-4 text-left transition hover:border-[var(--exa-border-active)] hover:bg-white/[0.04] disabled:cursor-not-allowed disabled:opacity-60"><span className="flex gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/[0.05] text-slate-200"><Icon size={20}/></span><span><span className="block text-sm font-semibold text-white">{method.title}</span><span className="mt-1 block text-xs leading-5 text-slate-400">{method.description}</span><span className="mt-2 block text-[11px] font-semibold text-slate-500">{method.enabled ? "Available" : "Unavailable"}</span></span></span>{method.enabled ? <ArrowRight className="mt-1 h-4 w-4 text-slate-500"/> : null}</button>; })}</div></section> : null}
      {view === "details" && !loading && selectedAsset ? <section className="grid gap-4 xl:grid-cols-[1fr_0.8fr]"><div className="space-y-4"><article className="rounded-[24px] border border-[var(--exa-border)] bg-[var(--exa-surface)] p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs uppercase tracking-[0.16em] text-slate-500">Verified wallet balance</p><p className="mt-1 text-2xl font-semibold text-white">{selectedAsset.available_balance} {asset}</p></div><label className="text-xs text-slate-400">Asset<select value={asset} onChange={(event) => setAsset(event.target.value)} className="mt-1 block h-11 min-w-32 rounded-xl border border-[var(--exa-border)] bg-[var(--exa-bg-tertiary)] px-3 text-sm text-white">{meta.assets.map((item) => <option key={item.symbol} value={item.symbol}>{item.symbol} · {item.name}</option>)}</select></label></div></article>
        <article className="rounded-[24px] border border-[var(--exa-border)] bg-[var(--exa-surface)] p-4 sm:p-5"><label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Recipient type<select value={recipientType} onChange={(event) => setRecipientType(event.target.value)} className="mt-2 block h-11 w-full rounded-xl border border-[var(--exa-border)] bg-[var(--exa-bg-tertiary)] px-3 text-sm normal-case tracking-normal text-white">{(meta.recipient_types || []).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label><div className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto]"><label className="text-xs font-semibold uppercase tracking-wider text-slate-500">Recipient<input value={recipient} onChange={(event) => setRecipient(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[var(--exa-border)] bg-[var(--exa-bg-tertiary)] px-3 text-sm normal-case tracking-normal text-white" placeholder="Email, ExaEarn ID or username" autoComplete="off"/></label><button type="button" onClick={() => void verifyRecipient()} disabled={!recipient.trim() || busy} className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[var(--exa-border)] px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? <LoaderCircle className="animate-spin" size={16}/> : <Search size={16}/>}Verify</button></div>{verifiedRecipient ? <div className="mt-3 rounded-2xl border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-100"><p className="font-semibold"><CheckCircle2 className="mr-2 inline" size={16}/>Recipient verified</p><p className="mt-1">{verifiedRecipient.display_name} · {verifiedRecipient.exaearn_id}</p><p className="text-xs text-emerald-100/70">{verifiedRecipient.masked_email}</p></div> : null}
        <label className="mt-4 block text-xs font-semibold uppercase tracking-wider text-slate-500">Amount<input type="number" min="0" step="any" value={amount} onChange={(event) => setAmount(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[var(--exa-border)] bg-[var(--exa-bg-tertiary)] px-3 text-sm normal-case tracking-normal text-white" placeholder="0.00" inputMode="decimal"/></label><button type="button" onClick={() => setAmount(String(selectedAsset.available_balance))} className="mt-2 text-xs font-semibold text-[var(--exa-gold-light)]">Use available balance</button></article></div>
        <aside className="h-fit rounded-[24px] border border-[var(--exa-border)] bg-[var(--exa-surface)] p-4 sm:p-5"><h2 className="text-base font-semibold text-white">Transfer summary</h2><div className="mt-4 space-y-3 text-sm"><Line label="Recipient" value={verifiedRecipient?.display_name || "Verify recipient"}/><Line label="Amount" value={amount ? `${amount} ${asset}` : "—"}/><Line label="Transfer fee" value={preview ? `${preview.fee} ${asset}` : "Enter an amount"}/><Line label="Total" value={preview ? `${preview.total} ${asset}` : "—"}/><Line label="Available after send" value={preview ? `${Math.max(0, Number(preview.available_balance) - Number(preview.total)).toFixed(8)} ${asset}` : "—"}/></div><p className="mt-4 rounded-xl border border-amber-400/20 bg-amber-400/10 p-3 text-xs leading-5 text-amber-100">Confirm the verified recipient and amount carefully. Internal transfers settle immediately and may not be reversible.</p><button type="button" disabled={!canReview || busy} onClick={() => setView("review")} className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl exa-button-primary text-sm font-semibold disabled:opacity-45"><ShieldCheck size={17}/>Review transfer</button></aside></section> : null}
      {view === "details" && loading ? <div className="p-10 text-center text-slate-400"><LoaderCircle className="mx-auto animate-spin"/>Loading verified wallet data…</div> : null}
      {view === "details" && !loading && !selectedAsset ? <div className="rounded-2xl border border-[var(--exa-border)] bg-[var(--exa-surface)] p-6 text-slate-300">No sendable assets are currently returned by the wallet API.</div> : null}
      {view === "review" ? <section className="mx-auto w-full max-w-2xl rounded-[28px] border border-[var(--exa-border)] bg-[var(--exa-surface)] p-5 sm:p-7"><h2 className="text-xl font-semibold text-white">Confirm internal transfer</h2><p className="mt-2 text-sm text-slate-400">Check the recipient and amount before submitting.</p><div className="mt-5 space-y-3 rounded-2xl bg-[var(--exa-bg-tertiary)] p-4"><Line label="To" value={`${verifiedRecipient?.display_name} (${verifiedRecipient?.exaearn_id})`}/><Line label="Asset" value={asset}/><Line label="Amount" value={`${preview?.amount} ${asset}`}/><Line label="Fee" value={`${preview?.fee} ${asset}`}/><Line label="Total debit" value={`${preview?.total} ${asset}`}/></div><p className="mt-4 text-xs text-slate-500">Your transfer is posted through ExaEarn’s existing wallet ledger. Repeated submissions use the same idempotency key.</p><button type="button" disabled={busy || !canReview} onClick={() => void send()} className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl exa-button-primary text-sm font-semibold disabled:opacity-45">{busy ? <LoaderCircle className="animate-spin" size={17}/> : <ShieldCheck size={17}/>}Confirm and send</button></section> : null}
      {view === "result" && notice ? <section className="mx-auto w-full max-w-xl rounded-[28px] border border-emerald-400/20 bg-[var(--exa-surface)] p-6 text-center"><CheckCircle2 className="mx-auto text-emerald-400" size={38}/><h2 className="mt-3 text-xl font-semibold text-white">Transfer recorded</h2><p className="mt-2 text-sm text-slate-300">{notice.amount} {notice.currency} · {notice.status}</p><p className="mt-2 break-all text-xs text-slate-500">Reference: {notice.reference}</p><button type="button" onClick={() => { setView("methods"); setNotice(null); }} className="mt-5 h-11 rounded-xl border border-[var(--exa-border)] px-5 text-sm font-semibold">Done</button></section> : null}
    </div>
  </main>;
}

function Line({ label, value }) { return <div className="flex items-start justify-between gap-4 border-b border-[var(--exa-border)] pb-2 last:border-0 last:pb-0"><span className="text-slate-500">{label}</span><span className="max-w-[65%] break-words text-right font-medium text-white">{value}</span></div>; }
