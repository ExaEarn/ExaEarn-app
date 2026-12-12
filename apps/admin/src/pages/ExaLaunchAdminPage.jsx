import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Database, RefreshCw, ShieldCheck } from "lucide-react";
import { DataTable, GlassPanel, GradientButton, OutlineButton, PageShell, Pill, StatCard } from "../components/AdminPrimitives";
import { usePermission } from "../hooks/usePermission";
import { adminHttp } from "../services/http";

const TABS = ["Overview", "Tokens", "Deployments", "Providers", "Verification", "Capabilities"];

function unwrap(response) {
  return response?.data?.data ?? response?.data ?? null;
}

function rowsOf(response) {
  const value = unwrap(response);
  return Array.isArray(value) ? value : value?.data ?? [];
}

function title(value) {
  return String(value ?? "UNKNOWN").replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function tone(status) {
  if (["AVAILABLE", "READ_ONLY_OPERATIONAL", "CONNECTION_VERIFIED", "COMPLETED", "VERIFIED", "APPROVED"].includes(status)) return "success";
  if (["SIGNING_BLOCKED", "CREDENTIALS_REQUIRED", "SECURITY_REVIEW_REQUIRED", "EXTERNAL_APPROVAL_REQUIRED", "FAILED", "REJECTED"].includes(status)) return "warning";
  return "default";
}

function ErrorBox({ children }) {
  return <div role="alert" className="rounded-xl border border-rose-400/25 bg-rose-400/10 p-3 text-sm text-rose-100">{children}</div>;
}

function Empty({ children = "No authoritative records are currently available." }) {
  return <p className="py-10 text-center text-sm text-violet-100/55">{children}</p>;
}

export function ExaLaunchAdminPage() {
  const permission = usePermission();
  const canReview = permission.can("exalaunch.distribution.review");
  const [tab, setTab] = useState("Overview");
  const [overview, setOverview] = useState(null);
  const [capabilities, setCapabilities] = useState([]);
  const [tokens, setTokens] = useState([]);
  const [deployments, setDeployments] = useState([]);
  const [providers, setProviders] = useState([]);
  const [verifications, setVerifications] = useState([]);
  const [scheduler, setScheduler] = useState(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const requests = [
      ["overview", () => adminHttp.get("/v1/launchpad/overview")],
      ["capabilities", () => adminHttp.get("/v1/launchpad/capabilities")],
      ["tokens", () => adminHttp.get("/v1/launchpad/tokens", { params: { search, per_page: 50 } })],
      ["deployments", () => adminHttp.get("/v1/launchpad/deployments", { params: { per_page: 50 } })],
      ["providers", () => adminHttp.get("/v1/launchpad/distribution/providers")],
      ["verifications", () => adminHttp.get("/v1/launchpad/distribution/verifications", { params: { per_page: 50 } })],
      ["scheduler", () => adminHttp.get("/v1/launchpad/distribution/scheduler")],
    ];
    const results = await Promise.allSettled(requests.map(([, request]) => request()));
    const failures = [];
    results.forEach((result, index) => {
      const [key] = requests[index];
      if (result.status === "rejected") {
        failures.push(result.reason?.response?.data?.message || `${key} could not load`);
        return;
      }
      if (key === "overview") setOverview(unwrap(result.value));
      if (key === "capabilities") setCapabilities(rowsOf(result.value));
      if (key === "tokens") setTokens(rowsOf(result.value));
      if (key === "deployments") setDeployments(rowsOf(result.value));
      if (key === "providers") setProviders(rowsOf(result.value));
      if (key === "verifications") setVerifications(rowsOf(result.value));
      if (key === "scheduler") setScheduler(unwrap(result.value));
    });
    if (failures.length) setError([...new Set(failures)].join("; "));
    setLoading(false);
  }, [search]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 250);
    return () => window.clearTimeout(timer);
  }, [load]);

  const metrics = overview?.metrics ?? {};
  const statItems = useMemo(() => [
    ["Projects", metrics.total_projects], ["Deployed tokens", metrics.deployed_tokens],
    ["Active launches", metrics.active_launches], ["Pending deployments", metrics.pending_deployments],
    ["Failed deployments", metrics.failed_deployments], ["Providers registered", metrics.providers_registered],
    ["Connection verified", metrics.providers_connection_verified], ["Pending verification", metrics.pending_verifications],
  ], [metrics]);

  const review = async (verification, decision) => {
    if (!canReview) return;
    const reason = window.prompt(`Document the reason for ${decision.toLowerCase()}ing this verification.`);
    if (!reason || reason.trim().length < 12) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await adminHttp.post(`/v1/launchpad/distribution/verifications/${verification.id}/review`, { decision, reason });
      setNotice("Verification decision recorded and audited.");
      await load();
    } catch (err) {
      setError(err?.response?.data?.message || err.message || "Verification review failed.");
    } finally {
      setBusy(false);
    }
  };

  const tokenColumns = useMemo(() => [
    { header: "Token", accessorKey: "name", cell: ({ row }) => <div><p className="font-medium text-white">{row.original.name}</p><p className="text-xs text-violet-100/45">{row.original.symbol}</p></div> },
    { header: "Mint", accessorKey: "mint_address", cell: ({ getValue }) => <span className="font-mono text-xs">{getValue() || "Not deployed"}</span> },
    { header: "Creator", accessorKey: "project.owner.name", cell: ({ row }) => row.original.project?.owner?.name ?? "Unknown" },
    { header: "Supply", accessorKey: "total_supply" },
    { header: "Status", accessorKey: "status", cell: ({ getValue }) => <Pill tone={tone(getValue())}>{title(getValue())}</Pill> },
  ], []);

  const deploymentColumns = useMemo(() => [
    { header: "Reference", accessorKey: "public_id", cell: ({ getValue }) => <span className="font-mono text-xs">{getValue()}</span> },
    { header: "Project", accessorKey: "project.name" },
    { header: "Provider", accessorKey: "provider" },
    { header: "Status", accessorKey: "status", cell: ({ getValue }) => <Pill tone={tone(getValue())}>{title(getValue())}</Pill> },
    { header: "Created", accessorKey: "created_at", cell: ({ getValue }) => getValue() ? new Date(getValue()).toLocaleString() : "—" },
  ], []);

  return (
    <PageShell
      title="ExaLaunch Control Centre"
      eyebrow="Blockchain project operations"
      description="Authoritative operational oversight for token configuration, launch state, distribution evidence, and gated protocol capabilities."
      actions={<OutlineButton onClick={() => void load()} disabled={loading}><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh</OutlineButton>}
    >
      {!permission.can("exalaunch.view") ? <ErrorBox>Your administrator role lacks ExaLaunch view permission.</ErrorBox> : null}
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      {notice ? <div role="status" className="rounded-xl border border-emerald-400/25 bg-emerald-400/10 p-3 text-sm text-emerald-100">{notice}</div> : null}

      <div className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map((item) => (
          <button key={item} type="button" onClick={() => setTab(item)} className={`rounded-xl border px-4 py-2 text-sm ${tab === item ? "border-auric-300/40 bg-auric-300/10 text-white" : "border-white/10 text-violet-100/60"}`}>
            {item}
          </button>
        ))}
      </div>

      {tab === "Overview" ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {statItems.map(([label, value]) => <StatCard key={label} label={label} value={value ?? "Unavailable"} change="authoritative" />)}
          </div>
          <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
            <GlassPanel>
              <h2 className="text-lg font-semibold">Operational queues</h2>
              <div className="mt-5 space-y-3">
                {(overview?.queues?.pending_verifications ?? []).map((item) => (
                  <div key={item.id} className="exa-admin-panel flex items-center justify-between rounded-xl border border-white/8 p-4">
                    <div><p className="text-sm font-medium text-white">{item.record?.project?.name ?? "Unknown project"}</p><p className="text-xs text-violet-100/45">{item.record?.provider?.name} · {title(item.requested_status)}</p></div>
                    <Pill tone="warning">{title(item.status)}</Pill>
                  </div>
                ))}
                {(overview?.queues?.pending_verifications ?? []).length === 0 ? <Empty>No pending verification requests.</Empty> : null}
              </div>
            </GlassPanel>
            <GlassPanel>
              <h2 className="text-lg font-semibold">Capability states</h2>
              <div className="mt-5 space-y-3">
                {Object.entries(overview?.capability_states ?? {}).map(([name, state]) => (
                  <div key={name} className="flex items-center justify-between gap-3 rounded-xl border border-white/8 p-3">
                    <span className="text-sm text-violet-100/70">{title(name)}</span><Pill tone={tone(state)}>{title(state)}</Pill>
                  </div>
                ))}
              </div>
            </GlassPanel>
          </div>
        </>
      ) : null}

      {tab === "Tokens" ? (
        <GlassPanel>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Token Factory records</h2><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, symbol or exact mint" className="w-full max-w-sm rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm text-white" /></div>
          {tokens.length ? <DataTable columns={tokenColumns} rows={tokens} /> : <Empty />}
        </GlassPanel>
      ) : null}

      {tab === "Deployments" ? (
        <GlassPanel><h2 className="mb-4 text-lg font-semibold">Deployment operations</h2>{deployments.length ? <DataTable columns={deploymentColumns} rows={deployments} /> : <Empty />}</GlassPanel>
      ) : null}

      {tab === "Providers" ? (
        <GlassPanel>
          <h2 className="mb-4 text-lg font-semibold">External provider registry</h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {providers.map((provider) => (
              <article key={provider.id} className="exa-admin-panel rounded-2xl border border-white/8 p-4">
                <div className="flex items-start justify-between gap-3"><div><p className="font-medium text-white">{provider.name}</p><p className="text-xs text-violet-100/45">{title(provider.category)}</p></div><Pill tone={tone(provider.integration_status)}>{title(provider.integration_status)}</Pill></div>
                <p className="mt-4 text-xs text-violet-100/55">Mode: {title(provider.verification_mode)} · Network: {provider.network}</p>
                <p className="mt-2 text-xs text-violet-100/45">Last checked: {provider.last_checked_at ? new Date(provider.last_checked_at).toLocaleString() : "Never"}</p>
              </article>
            ))}
          </div>
          {!providers.length ? <Empty /> : null}
        </GlassPanel>
      ) : null}

      {tab === "Verification" ? (
        <GlassPanel>
          <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">Manual verification queue</h2><Pill tone="warning">Evidence approval only</Pill></div>
          <div className="space-y-3">
            {verifications.map((item) => (
              <article key={item.id} className="exa-admin-panel rounded-2xl border border-white/8 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-medium text-white">{item.record?.project?.name ?? "Unknown project"}</p><p className="text-xs text-violet-100/50">{item.record?.provider?.name} · {title(item.requested_status)}</p></div><Pill tone={tone(item.status)}>{title(item.status)}</Pill></div>
                <p className="mt-3 text-xs text-violet-100/55">Submitted by {item.requester?.name ?? "Unknown"} · {item.created_at ? new Date(item.created_at).toLocaleString() : "Unknown time"}</p>
                {item.external_url ? <a href={item.external_url} target="_blank" rel="noreferrer" className="mt-2 block text-xs text-auric-300 underline">{item.external_url}</a> : null}
                {item.status === "PENDING" ? <div className="mt-4 flex gap-2"><GradientButton disabled={!canReview || busy} onClick={() => void review(item, "APPROVED")}><CheckCircle2 className="mr-2 inline h-4 w-4" />Approve</GradientButton><OutlineButton disabled={!canReview || busy} onClick={() => void review(item, "REJECTED")}><AlertTriangle className="mr-2 inline h-4 w-4" />Reject</OutlineButton></div> : null}
              </article>
            ))}
            {!verifications.length ? <Empty /> : null}
          </div>
        </GlassPanel>
      ) : null}

      {tab === "Capabilities" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {capabilities.map((item) => (
            <GlassPanel key={item.name}>
              <div className="flex items-start justify-between gap-3"><div><p className="font-medium text-white">{item.name}</p><p className="mt-2 text-sm text-violet-100/60">{item.evidence}</p></div><Pill tone={tone(item.state)}>{title(item.state)}</Pill></div>
            </GlassPanel>
          ))}
          <GlassPanel>
            <div className="flex items-start gap-3"><Database className="mt-1 h-5 w-5 text-auric-300" /><div><p className="font-medium text-white">Distribution scheduler</p><p className="mt-2 text-sm text-violet-100/60">{scheduler?.note ?? "Scheduler status unavailable."}</p><div className="mt-3 flex gap-2"><Pill>{scheduler?.expected_interval ?? "Unknown interval"}</Pill><Pill tone={scheduler?.enabled ? "success" : "warning"}>{scheduler?.enabled ? "Enabled" : "Disabled"}</Pill></div></div></div>
          </GlassPanel>
          <GlassPanel>
            <div className="flex items-start gap-3"><ShieldCheck className="mt-1 h-5 w-5 text-auric-300" /><div><p className="font-medium text-white">Execution safety</p><p className="mt-2 text-sm text-violet-100/60">Mainnet deployment, protocol execution, external submissions, and treasury mutations remain disabled unless separately authorized by existing controls.</p></div></div>
          </GlassPanel>
        </div>
      ) : null}
    </PageShell>
  );
}
