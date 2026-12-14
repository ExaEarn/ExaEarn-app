import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowRight, LockKeyhole, ShieldCheck } from "lucide-react";
import { allocationsAreValid, validateTokenDraft } from "../../web/src/pages/ExaLaunch/exaLaunchModel.js";
import { REAL_MONEY_ACTIONS_ENABLED } from "./launchpadRoutes.js";
import { buildProjectDraftPayload, isSandboxDraftAvailable, PROJECT_DRAFT_ENDPOINT } from "./projectDraft.js";

const APP_URL = "https://app.exaearn.com";

const initialAllocations = [
  { name: "Community", percentage: "40", vestingNotes: "" },
  { name: "Liquidity", percentage: "30", vestingNotes: "" },
  { name: "Team", percentage: "20", vestingNotes: "" },
  { name: "Treasury", percentage: "10", vestingNotes: "" },
];

function ApplicationPage({ authReady, user, request }) {
  const [capabilities, setCapabilities] = useState(null);
  const [capabilityError, setCapabilityError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [createdProject, setCreatedProject] = useState(null);
  const [draft, setDraft] = useState({
    name: "",
    symbol: "",
    description: "",
    category: "",
    supply: "1000000000",
  });
  const [allocations, setAllocations] = useState(initialAllocations);

  useEffect(() => {
    if (!authReady || !user) return undefined;
    let active = true;
    setCapabilityError("");
    request("/api/exalaunch/capabilities")
      .then((payload) => {
        if (active) setCapabilities(payload?.data ?? payload);
      })
      .catch((reason) => {
        if (active) setCapabilityError(reason instanceof Error ? reason.message : "ExaLaunch capabilities are unavailable.");
      });
    return () => { active = false; };
  }, [authReady, request, user]);

  const validationErrors = useMemo(
    () => validateTokenDraft({ ...draft, network: "SOL", mode: "sandbox" }),
    [draft],
  );
  const allocationsValid = allocationsAreValid(allocations, draft.supply);
  const sandboxAvailable = isSandboxDraftAvailable(capabilities);
  const canSave = Boolean(user && sandboxAvailable && !capabilityError && !Object.keys(validationErrors).length && allocationsValid);

  function updateAllocation(index, field, value) {
    setAllocations((current) => current.map((allocation, row) => (
      row === index ? { ...allocation, [field]: value } : allocation
    )));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!canSave || busy) return;
    setBusy(true);
    try {
      const payload = await request(PROJECT_DRAFT_ENDPOINT, {
        method: "POST",
        body: JSON.stringify(buildProjectDraftPayload(draft, allocations)),
      });
      setCreatedProject(payload?.data ?? payload);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Project draft could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="public-launchpad-page">
      <header className="launchpad-standalone-header">
        <a href="/launchpad" className="public-launchpad-brand" aria-label="ExaLaunch home">
          <span><ShieldCheck size={18} aria-hidden="true" /></span>
          <div><strong>ExaLaunch</strong><small>PROJECT APPLICATION</small></div>
        </a>
        <nav aria-label="ExaLaunch navigation" className="public-launchpad-nav">
          <a href="/launchpad">Overview</a>
          <a href="/launchpad/projects">My Projects</a>
          <a href="/launchpad/participations">My Participations</a>
          <a href="/launchpad/claims">Claims</a>
        </nav>
        <a className="public-launchpad-sign-in" href={user ? `${APP_URL}/` : `${APP_URL}/login`}>
          {user ? "ExaEarn Account" : "Sign in"}
        </a>
      </header>
      <main className="public-launchpad-main">
        <section className="public-launchpad-page-heading">
          <p>PROJECT APPLICATION</p>
          <h1>Create a sandbox project draft</h1>
          <span>This saves a draft to your existing ExaEarn account. It is not a listing approval, token deployment, fundraising approval, or subscription.</span>
        </section>
        {!authReady ? <div className="public-launchpad-loading" role="status">Checking your ExaEarn account…</div> : null}
        {!user && authReady ? (
          <section className="public-launchpad-empty">
            <LockKeyhole size={26} aria-hidden="true" />
            <h2>Sign in to apply</h2>
            <p>Use your existing ExaEarn authentication. No Launchpad account or wallet is created.</p>
            <a className="public-launchpad-primary" href={`${APP_URL}/login`}>Sign in <ArrowRight size={15} /></a>
          </section>
        ) : null}
        {user ? (
          <>
            {capabilityError ? <div className="public-launchpad-error" role="alert">{capabilityError}</div> : null}
            {capabilities && !sandboxAvailable ? (
              <div className="public-launchpad-error" role="status">
                Sandbox draft creation is disabled by the ExaLaunch backend. No project will be submitted.
              </div>
            ) : null}
            {!capabilities && !capabilityError ? <div className="public-launchpad-loading" role="status">Checking backend eligibility…</div> : null}
            {createdProject ? (
              <section className="public-launchpad-empty" role="status">
                <ShieldCheck size={28} aria-hidden="true" />
                <h2>Project draft saved</h2>
                <p>{createdProject.name || draft.name} is saved as a draft. It has not been approved, deployed, or opened for fundraising.</p>
                <a className="public-launchpad-primary" href="/launchpad/projects">View my projects <ArrowRight size={15} /></a>
              </section>
            ) : null}
            {!createdProject && sandboxAvailable ? (
              <form className="launchpad-application-form" onSubmit={(event) => void submit(event)}>
                <div className="launchpad-application-grid">
                  <label><span>Project and token name</span><input required minLength={2} maxLength={80} value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} />{validationErrors.name ? <small>{validationErrors.name}</small> : null}</label>
                  <label><span>Token symbol</span><input required maxLength={12} value={draft.symbol} onChange={(event) => setDraft((current) => ({ ...current, symbol: event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") }))} />{validationErrors.symbol ? <small>{validationErrors.symbol}</small> : null}</label>
                  <label><span>Project category</span><input maxLength={80} value={draft.category} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))} /></label>
                  <label><span>Total token supply</span><input required inputMode="decimal" value={draft.supply} onChange={(event) => setDraft((current) => ({ ...current, supply: event.target.value.replace(/[^\d.]/g, "") }))} />{validationErrors.supply ? <small>{validationErrors.supply}</small> : null}</label>
                  <label className="launchpad-application-wide"><span>Project description</span><textarea maxLength={500} value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} /></label>
                </div>
                <fieldset className="launchpad-vesting-fieldset">
                  <legend>Tokenomics and applicant-declared vesting</legend>
                  <p>Allocation percentages must total 100%. Vesting notes are draft disclosures only; no schedule is verified or executed.</p>
                  {allocations.map((allocation, index) => (
                    <div className="launchpad-vesting-row" key={allocation.name}>
                      <strong>{allocation.name}</strong>
                      <label><span>Allocation %</span><input inputMode="decimal" value={allocation.percentage} onChange={(event) => updateAllocation(index, "percentage", event.target.value.replace(/[^\d.]/g, ""))} /></label>
                      <label><span>Vesting notes</span><input maxLength={240} value={allocation.vestingNotes} onChange={(event) => updateAllocation(index, "vestingNotes", event.target.value)} placeholder="Optional, unverified draft notes" /></label>
                    </div>
                  ))}
                  <div className="launchpad-allocation-total"><span>Allocation total</span><strong className={allocationsValid ? "is-valid" : "is-invalid"}>{allocations.reduce((total, item) => total + (Number(item.percentage) || 0), 0)}%</strong></div>
                </fieldset>
                {error ? <div className="public-launchpad-error" role="alert">{error}</div> : null}
                {!REAL_MONEY_ACTIONS_ENABLED ? (
                  <p className="launchpad-application-disclosure">This form creates a sandbox-only project draft. No wallet signature, token deployment, subscription, payment, or fundraising action is available.</p>
                ) : null}
                <button className="public-launchpad-primary" type="submit" disabled={!canSave || busy}>
                  {busy ? "Saving draft…" : "Save sandbox project draft"} <ArrowRight size={15} />
                </button>
              </form>
            ) : null}
          </>
        ) : null}
      </main>
      <footer className="public-launchpad-footer">
        <div><strong>ExaLaunch</strong><p>Uses your existing ExaEarn account and project records.</p></div>
        <nav aria-label="ExaLaunch navigation"><a href="/launchpad">Overview</a><a href={`${APP_URL}/assets`}>ExaEarn Wallet</a></nav>
        <p>Formal listing and compliance review remains in the <a href="https://listing.exaearn.com">ExaEarn Listing Portal</a>. Administration and eligibility remain centralized in ExaEarn services.</p>
      </footer>
    </div>
  );
}

export default ApplicationPage;
