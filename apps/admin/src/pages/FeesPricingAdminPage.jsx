import { useCallback, useEffect, useState } from "react";
import { CircleDollarSign, RefreshCw, Save, Send, ShieldCheck } from "lucide-react";
import { GlassPanel, PageShell, Pill } from "../components/AdminPrimitives";
import { usePermission } from "../hooks/usePermission";
import { adminHttp } from "../services/http";
import { useAdminStore } from "../store/useAdminStore";

const blank = { name: "", product: "SPOT", operation: "MAKER_FEE", fee_type: "PERCENTAGE", value: "0", fixed_value: "0", percentage_bps: "0", spread_bps: "0", min_fee: "", max_fee: "", currency: "", asset: "", network: "", market_symbol: "", country: "", precedence_scope: "PRODUCT_DEFAULT", priority: "0", version: "1", status: "ACTIVE", effective_from: "", effective_until: "", public_disclosure_confirmed: false, reason: "" };
const unwrap = (response) => response?.data?.data?.data ?? response?.data?.data ?? response?.data ?? [];
const errorText = (error) => error?.response?.data?.message || error?.message || "Request could not be completed.";
const localDateTime = (value) => value ? new Date(value).toISOString().slice(0, 16) : "";
const moneyFields = ["value", "fixed_value", "percentage_bps", "spread_bps", "min_fee", "max_fee"];

export function FeesPricingAdminPage() {
  const access = usePermission();
  const admin = useAdminStore((state) => state.admin);
  const [rules, setRules] = useState([]);
  const [changes, setChanges] = useState([]);
  const [form, setForm] = useState(blank);
  const [metadataText, setMetadataText] = useState("{}");
  const [draftUuid, setDraftUuid] = useState("");
  const [activeTab, setActiveTab] = useState("Published rules");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const canRequest = access.can("finance.adjust.request");
  const canApprove = access.can("finance.adjust.approve");

  const load = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const [rulesResponse, changesResponse] = await Promise.all([
        adminHttp.get("/v1/pricing-rewards/rules", { params: { per_page: 100 } }),
        adminHttp.get("/v1/pricing-rewards/changes", { params: { per_page: 100 } }),
      ]);
      setRules(unwrap(rulesResponse));
      setChanges(unwrap(changesResponse));
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const resetForm = () => { setForm(blank); setMetadataText("{}"); setDraftUuid(""); };
  const editRule = (rule) => {
    setDraftUuid("");
    setForm({ ...blank, ...rule, pricing_rule_id: rule.id, version: String(Number(rule.version || 1) + 1), effective_from: localDateTime(rule.effective_from), effective_until: localDateTime(rule.effective_until), public_disclosure_confirmed: Boolean(rule.metadata?.public_disclosure_confirmed), reason: "" });
    setMetadataText(JSON.stringify(rule.metadata || {}, null, 2));
    setActiveTab("Create / edit");
  };
  const editDraft = (change) => {
    const value = change.new_value || {};
    setDraftUuid(change.change_uuid);
    setForm({ ...blank, ...value, pricing_rule_id: change.pricing_rule_id || undefined, effective_from: localDateTime(value.effective_from), effective_until: localDateTime(value.effective_until), public_disclosure_confirmed: Boolean(value.metadata?.public_disclosure_confirmed), reason: change.reason || "" });
    setMetadataText(JSON.stringify(value.metadata || {}, null, 2));
    setActiveTab("Create / edit");
  };

  const payload = () => {
    let metadata;
    try { metadata = JSON.parse(metadataText || "{}"); }
    catch { throw new Error("Rule metadata must be valid JSON."); }
    if (!metadata || Array.isArray(metadata) || typeof metadata !== "object") throw new Error("Rule metadata must be a JSON object.");
    metadata.public_disclosure_confirmed = Boolean(form.public_disclosure_confirmed);
    const result = { ...form, metadata, reason: form.reason.trim(), status: "ACTIVE" };
    if (!result.name.trim()) result.name = `${result.product} ${result.operation} pricing`;
    if (!result.reason || result.reason.length < 8) throw new Error("Provide a change reason of at least 8 characters.");
    for (const field of moneyFields) if (result[field] === "") result[field] = null;
    for (const field of ["currency", "asset", "network", "market_symbol", "country"]) if (!result[field]) result[field] = null;
    if (result.effective_from) result.effective_from = new Date(result.effective_from).toISOString(); else result.effective_from = null;
    if (result.effective_until) result.effective_until = new Date(result.effective_until).toISOString(); else result.effective_until = null;
    return result;
  };

  const saveDraft = async (event) => {
    event?.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const values = payload();
      const response = draftUuid
        ? await adminHttp.put(`/v1/pricing-rewards/changes/${encodeURIComponent(draftUuid)}/draft`, values)
        : await adminHttp.post("/v1/pricing-rewards/rules/drafts", values);
      const draft = response?.data?.data ?? response?.data;
      setDraftUuid(draft.change_uuid); setNotice("Pricing draft saved. It is not active until a separate approver approves it.");
      await load();
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  const submitForReview = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      let uuid = draftUuid;
      if (!uuid) {
        const response = await adminHttp.post("/v1/pricing-rewards/rules/drafts", payload());
        const createdDraft = response?.data?.data ?? response?.data ?? {};
        uuid = createdDraft.change_uuid;
        if (!uuid) throw new Error("The pricing draft was saved without a change reference.");
        setDraftUuid(uuid);
      } else {
        await adminHttp.put(`/v1/pricing-rewards/changes/${encodeURIComponent(uuid)}/draft`, payload());
      }
      await adminHttp.post(`/v1/pricing-rewards/changes/${encodeURIComponent(uuid)}/submit`);
      setNotice("Pricing draft submitted for independent approval. It will not change active pricing until approved and effective.");
      resetForm(); await load();
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  const approve = async (change) => {
    const reason = window.prompt("Approval reason (minimum 8 characters)");
    if (!reason || reason.trim().length < 8) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await adminHttp.post(`/v1/pricing-rewards/rules/changes/${encodeURIComponent(change.change_uuid)}/approve`, { reason: reason.trim() });
      setNotice("Pricing change approved. It applies at its configured effective time."); await load();
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  return <PageShell eyebrow="FINANCE CONTROLS" title="Fees & Pricing" description="Review public fee rules and stage controlled pricing changes. New and updated rules use maker-checker approval, effective dates and transaction snapshots." actions={<button type="button" onClick={() => void load()} disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm"><RefreshCw size={15}/> Refresh</button>}>
    <GlassPanel>
      <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><CircleDollarSign className="text-amber-300"/><div><h2 className="font-semibold">Pricing rule governance</h2><p className="text-xs text-slate-400">Public website fees read approved active rules. Account-specific, network and provider charges remain in their quote flows.</p></div></div><Pill tone="warning">Independent approval required</Pill></div>
      {error ? <p role="alert" className="mt-4 rounded-lg border border-red-300/20 bg-red-500/10 p-3 text-sm text-red-200">{error}</p> : null}
      {notice ? <p role="status" className="mt-4 rounded-lg border border-emerald-300/20 bg-emerald-500/10 p-3 text-sm text-emerald-200">{notice}</p> : null}
      <nav className="my-5 flex flex-wrap gap-2" aria-label="Pricing administration views">{["Published rules", "Change history", "Create / edit"].map((tab) => <button key={tab} type="button" onClick={() => setActiveTab(tab)} className={`rounded-full px-4 py-2 text-xs ${activeTab === tab ? "bg-amber-300 text-slate-950" : "border border-white/15 text-slate-300"}`}>{tab}</button>)}</nav>

      {activeTab === "Published rules" ? <div className="space-y-3">{busy && !rules.length ? <p role="status" className="text-sm text-slate-400">Loading pricing rules…</p> : null}{rules.map((rule) => <article key={rule.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 p-4"><div><div className="flex flex-wrap items-center gap-2"><b>{rule.name}</b><Pill tone={rule.status === "ACTIVE" ? "success" : "warning"}>{rule.status}</Pill><Pill>v{rule.version}</Pill></div><p className="mt-2 text-xs text-slate-400">{rule.product} · {rule.operation} · {rule.fee_type} · {rule.precedence_scope}{rule.country ? ` · ${rule.country}` : ""}{rule.asset ? ` · ${rule.asset}` : ""}{rule.market_symbol ? ` · ${rule.market_symbol}` : ""}</p><p className="mt-1 text-xs text-slate-500">{rule.percentage_bps} bps · fixed {rule.fixed_value} · effective {rule.effective_from || "immediately after approval"}</p></div>{canRequest && <button type="button" onClick={() => editRule(rule)} className="rounded-lg border border-amber-300/30 px-3 py-2 text-xs text-amber-100">Stage a versioned change</button>}</article>)}{!busy && !rules.length ? <p className="rounded-xl border border-white/10 p-6 text-sm text-slate-400">No pricing rules are configured. No fee values are assumed by this module.</p> : null}</div> : null}

      {activeTab === "Change history" ? <div className="space-y-3">{changes.map((change) => <article key={change.change_uuid} className="rounded-xl border border-white/10 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><b>{change.action.replaceAll("_", " ")}</b><span className="ml-2 font-mono text-[10px] text-slate-500">{change.change_uuid}</span></div><Pill tone={change.status === "APPROVED" ? "success" : change.status === "PENDING_APPROVAL" ? "warning" : "default"}>{change.status}</Pill></div><p className="mt-2 text-xs text-slate-300">{change.new_value?.product} · {change.new_value?.operation} · {change.new_value?.fee_type} · v{change.new_value?.version}</p><p className="mt-1 text-xs text-slate-500">{change.reason} · requested by {change.requested_by_admin_id ?? "unknown"}{change.approved_at ? ` · approved ${change.approved_at}` : ""}</p><div className="mt-3 flex flex-wrap gap-2">{change.status === "DRAFT" && canRequest && Number(change.requested_by_admin_id) === Number(admin?.id) ? <button type="button" onClick={() => editDraft(change)} className="rounded border border-white/20 px-3 py-1.5 text-xs">Edit draft</button> : null}{change.status === "PENDING_APPROVAL" && canApprove && Number(change.requested_by_admin_id) !== Number(admin?.id) ? <button type="button" onClick={() => void approve(change)} disabled={busy} className="inline-flex items-center gap-2 rounded bg-amber-300 px-3 py-1.5 text-xs font-semibold text-slate-950"><ShieldCheck size={14}/> Approve change</button> : null}</div></article>)}{!changes.length ? <p className="rounded-xl border border-white/10 p-6 text-sm text-slate-400">No fee changes have been staged.</p> : null}</div> : null}

      {activeTab === "Create / edit" ? <form className="grid gap-4 md:grid-cols-2" onSubmit={(event) => void saveDraft(event)}>
        <label className="text-xs text-slate-300">Rule name<input required maxLength={160} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="admin-fee-input" placeholder="Spot taker general rate"/></label>
        <label className="text-xs text-slate-300">Product<input required maxLength={60} value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value.toUpperCase() })} className="admin-fee-input" placeholder="SPOT"/></label>
        <label className="text-xs text-slate-300">Operation<input required maxLength={80} value={form.operation} onChange={(e) => setForm({ ...form, operation: e.target.value.toUpperCase() })} className="admin-fee-input" placeholder="TAKER_FEE"/></label>
        <label className="text-xs text-slate-300">Fee type<select value={form.fee_type} onChange={(e) => setForm({ ...form, fee_type: e.target.value })} className="admin-fee-input">{["FIXED", "PERCENTAGE", "HYBRID", "SPREAD", "TIERED", "DYNAMIC", "WAIVED"].map((type) => <option key={type}>{type}</option>)}</select></label>
        <label className="text-xs text-slate-300">Public precedence<select value={form.precedence_scope} onChange={(e) => setForm({ ...form, precedence_scope: e.target.value, country: e.target.value === "COUNTRY" ? form.country : "" })} className="admin-fee-input"><option value="PRODUCT_DEFAULT">Global product rule</option><option value="COUNTRY">Country-specific rule</option></select></label>
        <label className="text-xs text-slate-300">Country code<input maxLength={2} disabled={form.precedence_scope !== "COUNTRY"} value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value.toUpperCase() })} className="admin-fee-input" placeholder="NG"/></label>
        {[...["percentage_bps", "fixed_value", "spread_bps", "min_fee", "max_fee"].map((field) => <label key={field} className="text-xs text-slate-300">{field.replaceAll("_", " ")}<input inputMode="decimal" value={form[field] ?? ""} onChange={(e) => setForm({ ...form, [field]: e.target.value })} className="admin-fee-input" placeholder="0"/></label>)]}
        {[...["currency", "asset", "network", "market_symbol"].map((field) => <label key={field} className="text-xs text-slate-300">{field.replaceAll("_", " ")}<input value={form[field] || ""} onChange={(e) => setForm({ ...form, [field]: e.target.value.toUpperCase() })} className="admin-fee-input" placeholder="Optional dimension"/></label>)]}
        <label className="text-xs text-slate-300">Effective from<input type="datetime-local" value={form.effective_from || ""} onChange={(e) => setForm({ ...form, effective_from: e.target.value })} className="admin-fee-input"/></label>
        <label className="text-xs text-slate-300">Effective until<input type="datetime-local" value={form.effective_until || ""} onChange={(e) => setForm({ ...form, effective_until: e.target.value })} className="admin-fee-input"/></label>
        <label className="text-xs text-slate-300 md:col-span-2">Additional pricing dimensions / tiers (JSON object)<textarea rows={4} value={metadataText} onChange={(e) => setMetadataText(e.target.value)} className="admin-fee-input font-mono" placeholder='{"tiers":[{"min_amount":"0","percentage_bps":"10"}]}'/></label>
        <label className="flex items-start gap-2 rounded-lg border border-white/10 p-3 text-xs text-slate-300 md:col-span-2"><input type="checkbox" checked={form.public_disclosure_confirmed} onChange={(e) => setForm({ ...form, public_disclosure_confirmed: e.target.checked })}/><span>Confirm that this fee may be shown publicly. Required to publish an explicit zero-fee disclosure.</span></label>
        <label className="text-xs text-slate-300 md:col-span-2">Reason for change<textarea required minLength={8} maxLength={2000} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="admin-fee-input" placeholder="Document the verified pricing source and business reason."/></label>
        <p className="rounded-lg border border-amber-300/15 bg-amber-300/5 p-3 text-xs leading-5 text-amber-100 md:col-span-2">Saving a draft does not change transaction pricing. After submission, a different authorized approver must approve it. Effective dates govern when the rule is selected; existing orders retain their recorded fee snapshots.</p>
        <div className="flex flex-wrap gap-2 md:col-span-2"><button type="submit" disabled={!canRequest || busy} className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2 text-xs disabled:opacity-50"><Save size={15}/> Save draft</button><button type="button" disabled={!canRequest || busy} onClick={() => void submitForReview()} className="inline-flex items-center gap-2 rounded-lg bg-amber-300 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50"><Send size={15}/> Submit for approval</button><button type="button" onClick={resetForm} className="rounded-lg px-4 py-2 text-xs text-slate-400">Clear</button></div>
      </form> : null}
    </GlassPanel>
  </PageShell>;
}

