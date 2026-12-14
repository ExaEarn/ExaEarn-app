import { useEffect, useState } from "react";
import { ArrowRight, CalendarDays, CircleDollarSign, ExternalLink, LockKeyhole, Rocket, ShieldCheck } from "lucide-react";
import ExaLaunchApp from "../../web/src/pages/ExaLaunch/ExaLaunchApp.jsx";
import PublicExaLaunchPage from "../../web/src/pages/PublicExaLaunch/PublicExaLaunchPage.jsx";
import { useAuth } from "../../web/src/context/AuthContext.jsx";
import ApplicationPage from "./ApplicationPage";
import { resolveLaunchpadPage } from "./launchpadRoutes.js";

const APP_URL = "https://app.exaearn.com";
const ADMIN_URL = "https://admin.exaearn.com/admin/launchpad";

function DeploymentNotice() {
  return (
    <aside className="launchpad-safety-banner" role="note">
      <ShieldCheck size={16} aria-hidden="true" />
      <span>Sandbox and verified information only. Token deployment, subscriptions, and real-money fundraising are disabled.</span>
    </aside>
  );
}

function StandaloneHeader({ user }) {
  return (
    <header className="launchpad-standalone-header">
      <a href="/launchpad" className="public-launchpad-brand" aria-label="ExaLaunch home">
        <span><Rocket size={18} aria-hidden="true" /></span>
        <div><strong>ExaLaunch</strong><small>EXAEARN LAUNCHPAD</small></div>
      </a>
      <nav aria-label="ExaLaunch navigation" className="public-launchpad-nav">
        <a href="/launchpad">Overview</a>
        <a href="/launchpad/launches">Launches</a>
        <a href="/launchpad/discover">Discover</a>
        <a href="/launchpad/launchpool">Launchpool</a>
        <a href="/launchpad/calendar">Calendar</a>
        <a href="/launchpad/projects">My Projects</a>
        <a href="/launchpad/participations">My Participations</a>
        <a href="/launchpad/claims">Claims</a>
      </nav>
      <a className="public-launchpad-sign-in" href={user ? APP_URL : `${APP_URL}/login`}>
        {user ? "ExaEarn Account" : "Sign in"}
      </a>
    </header>
  );
}

function StandaloneShell({ user, children }) {
  return (
    <div className="public-launchpad-page">
      <StandaloneHeader user={user} />
      <main className="public-launchpad-main">{children}</main>
      <footer className="public-launchpad-footer">
        <div><strong>ExaLaunch</strong><p>One ExaEarn account. Shared backend. Sandbox-first workflows.</p></div>
        <nav aria-label="ExaLaunch administration">
          <a href={ADMIN_URL}>Administration <ExternalLink size={13} aria-hidden="true" /></a>
          <a href={`${APP_URL}/assets`}>ExaEarn Wallet <ExternalLink size={13} aria-hidden="true" /></a>
        </nav>
        <p>Administration and eligibility controls remain centralized in ExaEarn services.</p>
      </footer>
    </div>
  );
}

function EmptyFeaturePage({ page, user }) {
  const details = {
    launchpool: {
      icon: CircleDollarSign,
      eyebrow: "LAUNCHPOOL",
      title: "Launchpool campaigns",
      description: "Campaign discovery and participation require an authoritative backend and approved eligibility controls.",
      status: "No approved campaigns are connected. Funding and subscriptions are disabled.",
    },
    calendar: {
      icon: CalendarDays,
      eyebrow: "LAUNCH CALENDAR",
      title: "Upcoming launch dates",
      description: "Dates appear only when supplied by an authoritative, approved launch schedule.",
      status: "No verified launch schedule is available yet.",
    },
    participations: {
      icon: ShieldCheck,
      eyebrow: "MY PARTICIPATIONS",
      title: "Your launch activity",
      description: "This app does not yet have an authoritative participation or allocation endpoint.",
      status: "Participation, eligibility, and allocation records are not available here.",
    },
    claims: {
      icon: LockKeyhole,
      eyebrow: "TOKEN CLAIMS",
      title: "Claims are not enabled",
      description: "Token claims require verified allocations, audited claim contracts, and operational approval.",
      status: "No claim balances or claim actions are shown or enabled.",
    },
  };
  const content = details[page];
  const Icon = content.icon;

  return (
    <StandaloneShell user={user}>
      <section className="public-launchpad-page-heading">
        <p>{content.eyebrow}</p>
        <h1>{content.title}</h1>
        <span>{content.description}</span>
      </section>
      <section className="public-launchpad-empty" role="status">
        <Icon size={28} aria-hidden="true" />
        <h2>{content.status}</h2>
        <p>No campaign, schedule, eligibility, or financial data is fabricated by this page.</p>
        <a className="public-launchpad-primary" href="/launchpad">Return to ExaLaunch <ArrowRight size={15} /></a>
      </section>
    </StandaloneShell>
  );
}

function LaunchRows({ title, rows }) {
  return (
    <section className="launchpad-launch-status-column">
      <h2>{title}</h2>
      {rows.length ? rows.map((token, index) => {
        const mint = token?.mint_address;
        const network = String(token?.network || "solana").toLowerCase();
        return (
          <article key={mint || `${token?.symbol || title}-${index}`}>
            <strong>{token?.name || "Verified token"}</strong>
            <span>{[token?.symbol, token?.network].filter(Boolean).join(" · ") || "Token information unavailable"}</span>
            {mint ? <a href={`/launchpad/token/${encodeURIComponent(network)}/${encodeURIComponent(mint)}`}>View verified details <ArrowRight size={14} /></a> : <small>No verified token address is available.</small>}
          </article>
        );
      }) : <p>No verified records are available in this category.</p>}
    </section>
  );
}

function LaunchesPage({ user, request }) {
  const [pulse, setPulse] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    request("/api/v1/public/launchpad/pulse")
      .then((payload) => {
        if (active) setPulse(payload?.data ?? payload);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Verified launch records are unavailable.");
      });
    return () => { active = false; };
  }, [request]);

  const ongoing = [
    ...(Array.isArray(pulse?.newly_launched) ? pulse.newly_launched : []),
    ...(Array.isArray(pulse?.near_graduation) ? pulse.near_graduation : []),
  ];
  const completed = Array.isArray(pulse?.graduated) ? pulse.graduated : [];

  return (
    <StandaloneShell user={user}>
      <section className="public-launchpad-page-heading">
        <p>VERIFIED LAUNCH ACTIVITY</p>
        <h1>Upcoming, ongoing, and completed launches</h1>
        <span>Ongoing and completed records use ExaLaunch's public pulse API. Upcoming entries require an authoritative launch schedule.</span>
      </section>
      {error ? <div className="public-launchpad-error" role="alert">{error}</div> : null}
      {!pulse && !error ? <div className="public-launchpad-loading" role="status">Loading verified launch records…</div> : null}
      {pulse ? (
        <div className="launchpad-launch-status-grid">
          <LaunchRows title="Upcoming" rows={[]} />
          <LaunchRows title="Ongoing" rows={ongoing} />
          <LaunchRows title="Completed" rows={completed} />
        </div>
      ) : null}
      <p className="launchpad-application-disclosure">No scheduled date is inferred. Market metrics, eligibility, or allocations are never estimated from launch status.</p>
    </StandaloneShell>
  );
}

function MyProjectsPage({ user, authReady, request }) {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!authReady || !user) return undefined;
    let active = true;
    setLoading(true);
    setError("");
    request("/api/exalaunch/projects")
      .then((payload) => {
        if (active) setProjects(Array.isArray(payload?.data) ? payload.data : []);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Project data is unavailable.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [authReady, request, user]);

  return (
    <StandaloneShell user={user}>
      <section className="public-launchpad-page-heading">
        <p>CREATOR WORKSPACE</p>
        <h1>My project drafts</h1>
        <span>Project data comes from your authenticated ExaEarn account. Draft tokenomics and vesting notes are applicant-provided and are not approvals.</span>
      </section>
      {!authReady || loading ? <div className="public-launchpad-loading" role="status">Loading your project drafts…</div> : null}
      {!user && authReady ? (
        <section className="public-launchpad-empty">
          <LockKeyhole size={26} aria-hidden="true" />
          <h2>Sign in with your ExaEarn account</h2>
          <p>Launchpad uses the existing ExaEarn authentication and project records.</p>
          <a className="public-launchpad-primary" href={`${APP_URL}/login`}>Sign in <ArrowRight size={15} /></a>
        </section>
      ) : null}
      {error ? <div className="public-launchpad-error" role="alert">{error}</div> : null}
      {user && !loading && !error && !projects.length ? (
        <section className="public-launchpad-empty">
          <Rocket size={26} aria-hidden="true" />
          <h2>No project drafts found</h2>
          <p>Creating a sandbox project draft does not publish a token or authorize fundraising.</p>
          <a className="public-launchpad-primary" href="/launchpad/apply">Create a project draft <ArrowRight size={15} /></a>
        </section>
      ) : null}
      {user && projects.length ? (
        <section className="launchpad-project-list" aria-label="Your ExaLaunch project drafts">
          {projects.map((project) => {
            const allocations = Array.isArray(project?.token?.allocations) ? project.token.allocations : [];
            return (
              <article className="launchpad-project-card" key={project.public_id || project.id}>
                <header>
                  <div><span className="public-launchpad-status">{project.status || "DRAFT"}</span><h2>{project.name || "Untitled project"}</h2></div>
                  <span>{project.network || "Network unavailable"} · {project.launch_mode || "Mode unavailable"}</span>
                </header>
                <p>{project.project_metadata?.description || "No project description provided."}</p>
                <div className="launchpad-project-tokenomics">
                  <strong>{project.token?.name || "Token configuration"}</strong>
                  <span>{project.token?.symbol || "No symbol"} · Supply: {project.token?.total_supply || "Not provided"}</span>
                </div>
                {allocations.length ? (
                  <div className="launchpad-project-allocations">
                    {allocations.map((allocation, index) => (
                      <div key={`${allocation.name || "allocation"}-${index}`}>
                        <strong>{allocation.name || "Allocation"}</strong>
                        <span>{allocation.percentage ?? "Unspecified"}% · {allocation.quantity ?? "Quantity unavailable"}</span>
                        <small>{allocation.vesting?.notes || "No vesting notes recorded."}</small>
                      </div>
                    ))}
                  </div>
                ) : <p>No token allocations are recorded on this draft.</p>}
                <small className="launchpad-project-disclosure">Draft only. No deployment, subscription, fundraising, or claim is enabled.</small>
              </article>
            );
          })}
        </section>
      ) : null}
    </StandaloneShell>
  );
}

function App() {
  const { authReady, user, request } = useAuth();
  const page = resolveLaunchpadPage(window.location.pathname);

  useEffect(() => {
    const path = window.location.pathname;
    const normalizedPath = path.replace(/\/+$/, "") || "/";
    const canonicalPath = normalizedPath === "/launchpad" ? "/" : normalizedPath;
    const description = page === "public"
      ? "Explore verified ExaLaunch token information and sandbox-only project workflows. Fundraising and subscriptions are not enabled."
      : "ExaLaunch project information and sandbox-only tools, connected to your existing ExaEarn account.";
    const pageTitle = page === "private"
      ? "Sandbox"
      : page === "apply"
        ? "Project Application"
        : page === "projects"
          ? "My Projects"
          : page[0].toUpperCase() + page.slice(1);
    document.title = page === "public" ? "ExaLaunch | ExaEarn" : `${pageTitle} | ExaLaunch`;
    let descriptionTag = document.querySelector('meta[name="description"]');
    if (!descriptionTag) {
      descriptionTag = document.createElement("meta");
      descriptionTag.setAttribute("name", "description");
      document.head.appendChild(descriptionTag);
    }
    descriptionTag.setAttribute("content", description);
    let canonicalTag = document.querySelector('link[rel="canonical"]');
    if (!canonicalTag) {
      canonicalTag = document.createElement("link");
      canonicalTag.setAttribute("rel", "canonical");
      document.head.appendChild(canonicalTag);
    }
    canonicalTag.setAttribute("href", `https://launchpad.exaearn.com${canonicalPath}`);
  }, [page]);

  if (page === "public") {
    return <><DeploymentNotice /><PublicExaLaunchPage /></>;
  }
  if (page === "private") {
    return <><DeploymentNotice /><ExaLaunchApp onBack={() => window.location.assign(APP_URL)} request={request} /></>;
  }
  if (page === "apply") {
    return <><DeploymentNotice /><ApplicationPage authReady={authReady} user={user} request={request} /></>;
  }
  if (page === "projects") {
    return <><DeploymentNotice /><MyProjectsPage authReady={authReady} user={user} request={request} /></>;
  }
  if (page === "launches") {
    return <><DeploymentNotice /><LaunchesPage user={user} request={request} /></>;
  }
  if (page === "launchpool" || page === "calendar" || page === "participations" || page === "claims") {
    return <><DeploymentNotice /><EmptyFeaturePage page={page} user={user} /></>;
  }

  return <><DeploymentNotice /><PublicExaLaunchPage /></>;
}

export default App;
