import { useCallback, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Copy,
  LoaderCircle,
  ShieldCheck,
  UsersRound,
  X,
} from "lucide-react";
import "./copyTrading.css";

const LEADER_CATEGORIES = [
  { id: "top", label: "Top" },
  { id: "trending", label: "Trending" },
  { id: "most_copied", label: "Most copied" },
  { id: "low_risk", label: "Lower risk" },
  { id: "new", label: "New" },
];

function asRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function dataOf(value) {
  return asRecord(value).data;
}

function rowsOf(value) {
  const data = dataOf(value);
  if (Array.isArray(data)) return data.map(asRecord);
  const nested = asRecord(data).data;
  return Array.isArray(nested) ? nested.map(asRecord) : [];
}

function text(value, fallback = "") {
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}

function numeric(value) {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function formatAmount(value, asset = "USDT") {
  return `${numeric(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })} ${asset}`;
}

function prettyReason(value) {
  return value
    .replace(/^TERMS_NOT_ACCEPTED:/, "Terms awaiting acceptance: ")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function messageFrom(error) {
  const message = error instanceof Error ? error.message : "";
  const code = text(asRecord(error).code).toUpperCase();
  if (code === "2FA_REQUIRED" || /2fa|two.factor|authenticator/i.test(message)) {
    return "Enter a current 6-digit authenticator code, or enable 2FA in Security if it is not set up.";
  }
  return message || "The Copy Trading service could not complete this request.";
}

function twoFactorHeaders(code) {
  const trimmedCode = code.trim();
  return trimmedCode ? { "X-2FA-Code": trimmedCode } : {};
}

function Stat({ label, value, accent = false }) {
  return (
    <div className="ct-stat">
      <span>{label}</span>
      <strong className={accent ? "is-accent" : ""}>{value}</strong>
    </div>
  );
}

function EmptyState({ title, children }) {
  return (
    <div className="ct-empty">
      <Copy size={21} aria-hidden="true" />
      <strong>{title}</strong>
      <span>{children}</span>
    </div>
  );
}

export default function CopyTradingPage({ request, onBack }) {
  const requestSequence = useRef(0);
  const [tab, setTab] = useState("discover");
  const [productScope, setProductScope] = useState("spot");
  const [category, setCategory] = useState("top");
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [leaders, setLeaders] = useState([]);
  const [relationships, setRelationships] = useState([]);
  const [positions, setPositions] = useState([]);
  const [orders, setOrders] = useState([]);
  const [terms, setTerms] = useState([]);
  const [eligibility, setEligibility] = useState(null);
  const [pnl, setPnl] = useState({});
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [followLeader, setFollowLeader] = useState(null);
  const [allocation, setAllocation] = useState("");
  const [perTradeLimit, setPerTradeLimit] = useState("");
  const [symbolsInput, setSymbolsInput] = useState("");
  const [maxLeverage, setMaxLeverage] = useState("1");
  const [riskLevel, setRiskLevel] = useState("low");
  const [termsChecked, setTermsChecked] = useState({});
  const [riskAccepted, setRiskAccepted] = useState(false);

  const loadData = useCallback(async (
    scope = productScope,
    code = twoFactorCode,
    nextCategory = category,
  ) => {
    const sequence = ++requestSequence.current;
    const headers = twoFactorHeaders(code);
    setLoading(true);
    setError("");
    setNotice("");

    try {
      const suffix = `product_scope=${encodeURIComponent(scope)}`;
      const [eligibilityPayload, leadersPayload, termsPayload, relationshipsPayload, positionsPayload, ordersPayload, pnlPayload] = await Promise.all([
        request(`/api/v1/copy-trading/eligibility?${suffix}`, { headers, timeoutMs: 20000 }),
        request(`/api/v1/copy-trading/leaders?product=${encodeURIComponent(scope)}&category=${encodeURIComponent(nextCategory)}&per_page=30`, { headers, timeoutMs: 20000 }),
        request(`/api/v1/copy-trading/terms?${suffix}`, { headers, timeoutMs: 20000 }),
        request("/api/v1/copy-trading/relationships", { headers, timeoutMs: 20000 }),
        request("/api/v1/copy-trading/positions", { headers, timeoutMs: 20000 }),
        request("/api/v1/copy-trading/orders?per_page=30", { headers, timeoutMs: 20000 }),
        request("/api/v1/copy-trading/pnl", { headers, timeoutMs: 20000 }),
      ]);

      if (sequence !== requestSequence.current) return;

      const termsData = asRecord(dataOf(termsPayload));
      const termRows = Array.isArray(termsData.terms) ? termsData.terms.map(asRecord) : [];
      setEligibility(asRecord(dataOf(eligibilityPayload)));
      setLeaders(rowsOf(leadersPayload));
      setTerms(termRows.map((term) => ({
        type: text(term.type),
        version: text(term.version),
        summary: text(term.summary),
      })));
      setRelationships(rowsOf(relationshipsPayload));
      setPositions(rowsOf(positionsPayload));
      setOrders(rowsOf(ordersPayload));
      setPnl(asRecord(dataOf(pnlPayload)));
      setLoaded(true);
    } catch (loadError) {
      if (sequence !== requestSequence.current) return;
      setError(messageFrom(loadError));
      setLoaded(false);
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, [category, productScope, request, twoFactorCode]);

  const reasons = Array.isArray(eligibility?.reasons)
    ? eligibility.reasons.filter((reason) => typeof reason === "string")
    : [];
  const missingTerms = reasons
    .filter((reason) => reason.startsWith("TERMS_NOT_ACCEPTED:"))
    .map((reason) => reason.slice("TERMS_NOT_ACCEPTED:".length));
  const hardReasons = reasons.filter((reason) => !reason.startsWith("TERMS_NOT_ACCEPTED:"));
  const isEligible = ["ALLOWED", "ALLOWED_WITH_LIMITS"].includes(text(eligibility?.status));
  const termsReady = missingTerms.length > 0 && missingTerms.every((type) => {
    const term = terms.find((item) => item.type === type);
    return Boolean(term?.version && term.summary.trim() && termsChecked[type]);
  });
  const allocationNumber = Number(allocation);
  const perTradeNumber = Number(perTradeLimit);
  const maxAllowedLeverage = numeric(asRecord(eligibility?.limits).jurisdiction_max_leverage);
  const normalizedSymbols = symbolsInput
    .split(",")
    .map((symbol) => symbol.trim().toUpperCase().replace(/\//g, ""))
    .filter(Boolean);
  const followValidation = !allocation || !Number.isFinite(allocationNumber) || allocationNumber <= 0
    ? "Enter the total amount to allocate."
    : !perTradeLimit || !Number.isFinite(perTradeNumber) || perTradeNumber <= 0 || perTradeNumber > allocationNumber
      ? "Per-trade limit must be above zero and no greater than the allocation."
      : normalizedSymbols.length === 0
        ? "Enter at least one market symbol to copy."
        : productScope === "futures" && (!Number.isInteger(Number(maxLeverage)) || Number(maxLeverage) < 1 || maxAllowedLeverage < 1 || Number(maxLeverage) > maxAllowedLeverage)
          ? `Futures leverage must be between 1x and the server limit of ${maxAllowedLeverage || "—"}x.`
          : "";

  const termFor = (type) => terms.find((term) => term.type === type);
  const leaderLabel = (leader) => text(leader.display_name, text(leader.name, `Lead #${text(leader.id, "—")}`));

  const openFollowModal = (leader) => {
    setFollowLeader(leader);
    setAllocation("");
    setPerTradeLimit("");
    setSymbolsInput("");
    setMaxLeverage("1");
    setRiskLevel("low");
    setTermsChecked({});
    setRiskAccepted(false);
    setError("");
  };

  const closeFollowModal = () => {
    if (busy) return;
    setFollowLeader(null);
    setTermsChecked({});
    setRiskAccepted(false);
    setError("");
  };

  const acceptRequiredTerms = async () => {
    if (!termsReady || hardReasons.length > 0 || busy) return;
    setBusy(true);
    setError("");
    try {
      await request("/api/v1/copy-trading/terms/accept", {
        method: "POST",
        body: JSON.stringify({ types: missingTerms, "2fa_code": twoFactorCode.trim() || undefined }),
        timeoutMs: 20000,
      });
      await loadData();
      setNotice("Terms accepted for their current published versions.");
    } catch (acceptError) {
      setError(messageFrom(acceptError));
    } finally {
      setBusy(false);
    }
  };

  const submitFollow = async () => {
    const traderId = numeric(followLeader?.id);
    if (!followLeader || traderId <= 0 || !isEligible || hardReasons.length > 0 || missingTerms.length > 0 || followValidation || !riskAccepted || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request("/api/v1/copy-trading/follow", {
        method: "POST",
        body: JSON.stringify({
          trader_id: traderId,
          amount_allocated: allocation,
          risk_level: riskLevel,
          product_scope: productScope,
          copy_mode: "fixed_amount",
          fixed_amount_per_trade: perTradeLimit,
          max_amount_per_trade: perTradeLimit,
          ...(productScope === "futures" ? { max_leverage: Number(maxLeverage), margin_preference: "isolated" } : {}),
          allowed_symbols: normalizedSymbols,
          "2fa_code": twoFactorCode.trim() || undefined,
        }),
        timeoutMs: 20000,
      });
      const completedLeader = followLeader;
      setFollowLeader(null);
      setTab("portfolio");
      await loadData();
      setNotice(`Copy relationship created for ${leaderLabel(completedLeader)}. Its current status and positions are shown in My Copy.`);
    } catch (followError) {
      setError(messageFrom(followError));
    } finally {
      setBusy(false);
    }
  };

  const confirmFollow = () => {
    if (!isEligible || missingTerms.length > 0 || hardReasons.length > 0 || followValidation || !riskAccepted || !followLeader) return;
    const confirmed = window.confirm(
      `Allocate ${formatAmount(allocation)} to ${leaderLabel(followLeader)}? Each copied trade is capped at ${formatAmount(perTradeLimit)} and restricted to the markets you selected. The server will recheck eligibility and available balance.`,
    );
    if (confirmed) void submitFollow();
  };

  const relationshipAction = async (relationship) => {
    if (busy) return;
    const relationshipId = numeric(relationship.id);
    if (relationshipId <= 0) return;
    const resume = text(relationship.status).toLowerCase() === "paused";
    const confirmed = window.confirm(resume
      ? "Resume copying? The server will recheck eligibility before copying can resume."
      : "Pause new copied trades? Existing copied positions remain open.");
    if (!confirmed) return;

    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (resume) {
        const scope = text(relationship.product_scope, "spot");
        const eligibilityPayload = await request(
          `/api/v1/copy-trading/eligibility?product_scope=${encodeURIComponent(scope)}`,
          { headers: twoFactorHeaders(twoFactorCode), timeoutMs: 20000 },
        );
        const result = asRecord(dataOf(eligibilityPayload));
        if (!["ALLOWED", "ALLOWED_WITH_LIMITS"].includes(text(result.status))) {
          const safeScope = scope === "futures" ? "futures" : "spot";
          setTab("discover");
          setProductScope(safeScope);
          await loadData(safeScope, twoFactorCode);
          setError("This relationship cannot resume. Resolve the server eligibility requirements shown in Discover first.");
          return;
        }
        await request(`/api/v1/copy-trading/follow/${relationshipId}`, {
          method: "PATCH",
          body: JSON.stringify({ status: "active", "2fa_code": twoFactorCode.trim() || undefined }),
          timeoutMs: 20000,
        });
      } else {
        await request(`/api/v1/copy-trading/follow/${relationshipId}`, {
          method: "DELETE",
          body: JSON.stringify({
            action: "STOP_NEW_TRADES",
            reason: "Follower requested pause from the web app.",
            "2fa_code": twoFactorCode.trim() || undefined,
          }),
          timeoutMs: 20000,
        });
      }

      await loadData();
      setNotice(resume
        ? "Copying resumed after the server rechecked eligibility."
        : "New copied trades are paused. Any existing copied positions remain open.");
    } catch (actionError) {
      setError(messageFrom(actionError));
    } finally {
      setBusy(false);
    }
  };

  const portfolioMetrics = useMemo(() => [
    { label: "Allocated", value: formatAmount(pnl.allocated) },
    { label: "Available", value: formatAmount(pnl.available) },
    { label: "Deployed", value: formatAmount(pnl.deployed) },
    { label: "Realized P&L", value: formatAmount(pnl.realized_pnl) },
  ], [pnl]);

  return (
    <main className="ct-page">
      <div className="ct-content">
        <header className="ct-header">
          <button type="button" className="ct-icon-button" onClick={onBack} aria-label="Back to dashboard">
            <ArrowLeft size={19} aria-hidden="true" />
          </button>
          <div className="ct-title-group">
            <span className="ct-eyebrow">Copy Trading</span>
            <h1>Verified strategies</h1>
          </div>
          <span className="ct-header-icon" aria-hidden="true"><UsersRound size={23} /></span>
        </header>

        <aside className="ct-banner">
          <ShieldCheck size={21} aria-hidden="true" />
          <p>Copying is gated by server-side availability, account eligibility, active terms, market rules, and your limits. No copy action runs until you confirm it.</p>
        </aside>

        <section className="ct-panel ct-access">
          <div>
            <h2>Secure access</h2>
            <p>Enter a current 6-digit authenticator code when your account has 2FA enabled. The code is sent with each API request and is not saved.</p>
          </div>
          <div className="ct-access-controls">
            <label className="ct-sr-only" htmlFor="ct-two-factor-code">Two-factor authentication code</label>
            <input
              id="ct-two-factor-code"
              type="password"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={twoFactorCode}
              onChange={(event) => setTwoFactorCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="2FA code"
            />
            <button type="button" className="ct-button ct-button-primary" onClick={() => void loadData()} disabled={loading}>
              {loading ? <LoaderCircle size={16} className="ct-spinner" aria-hidden="true" /> : null}
              {loaded ? "Refresh access" : "Check access"}
            </button>
          </div>
          {!loaded ? <p className="ct-help">Leaders, terms, balances, and copied activity load after the access check.</p> : null}
        </section>

        {error ? <div className="ct-alert ct-alert-error" role="alert"><CircleAlert size={18} aria-hidden="true" />{error}</div> : null}
        {notice ? <div className="ct-alert ct-alert-success" role="status"><CheckCircle2 size={18} aria-hidden="true" />{notice}</div> : null}

        <section className="ct-panel ct-product-panel">
          <div>
            <h2>Product</h2>
            <p>Eligibility and strategy lists are evaluated for this product.</p>
          </div>
          <div className="ct-segmented" role="group" aria-label="Select copy trading product">
            {["spot", "futures"].map((scope) => (
              <button
                type="button"
                key={scope}
                aria-pressed={productScope === scope}
                onClick={() => {
                  setProductScope(scope);
                  if (loaded) void loadData(scope, twoFactorCode);
                }}
              >
                {scope === "spot" ? "Spot" : "Futures"}
              </button>
            ))}
          </div>
        </section>

        {loaded && eligibility ? (
          <section className="ct-panel ct-eligibility">
            <div className="ct-section-heading">
              <div>
                <h2>Account eligibility</h2>
                <p>{text(eligibility.product_scope, productScope).toUpperCase()} · {text(eligibility.mode, "MODE UNKNOWN").replace(/_/g, " ")}</p>
              </div>
              <span className={`ct-badge ${isEligible ? "is-good" : "is-blocked"}`}>
                {text(eligibility.status, "UNKNOWN").replace(/_/g, " ")}
              </span>
            </div>
            {hardReasons.length ? (
              <ul className="ct-reasons">{hardReasons.map((reason) => <li key={reason}>{prettyReason(reason)}</li>)}</ul>
            ) : missingTerms.length ? (
              <p className="ct-help">Review and accept the current term summaries before starting a copy relationship.</p>
            ) : (
              <p className="ct-help">The server currently allows this product scope. Eligibility is checked again when you start or resume copying.</p>
            )}
            {Object.keys(asRecord(eligibility.limits)).length ? (
              <p className="ct-help">Server limits: {Object.entries(asRecord(eligibility.limits)).map(([key, value]) => `${key.replace(/_/g, " ")} ${text(value)}`).join(" · ")}</p>
            ) : null}
          </section>
        ) : null}

        <nav className="ct-tabs" aria-label="Copy Trading sections">
          <button type="button" aria-pressed={tab === "discover"} onClick={() => setTab("discover")}>Discover</button>
          <button type="button" aria-pressed={tab === "portfolio"} onClick={() => setTab("portfolio")}>My Copy</button>
        </nav>

        {!loaded ? (
          <EmptyState title="Check eligibility to continue">
            Copy Trading data is fetched from the authenticated API only after the access check.
          </EmptyState>
        ) : tab === "discover" ? (
          <section className="ct-discover">
            <div className="ct-section-heading">
              <div>
                <h2>Discover lead traders</h2>
                <p>Only server-listed traders for the selected product are shown.</p>
              </div>
              <span className="ct-count">{leaders.length} leads</span>
            </div>
            <div className="ct-filter-row" aria-label="Filter lead traders">
              {LEADER_CATEGORIES.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  aria-pressed={category === item.id}
                  onClick={() => {
                    setCategory(item.id);
                    void loadData(productScope, twoFactorCode, item.id);
                  }}
                  disabled={loading}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {leaders.length ? (
              <div className="ct-leader-grid">
                {leaders.map((leader) => {
                  const supported = Array.isArray(leader.supported_products)
                    ? leader.supported_products.map((item) => text(item).toLowerCase())
                    : [];
                  const supportsSelected = supported.includes(productScope);
                  return (
                    <article className="ct-panel ct-leader-card" key={text(leader.id, leaderLabel(leader))}>
                      <div className="ct-leader-top">
                        <span className="ct-avatar" aria-hidden="true"><UsersRound size={19} /></span>
                        <div className="ct-leader-name">
                          <h3>{leaderLabel(leader)}</h3>
                          <span>{supported.length ? supported.join(" / ").toUpperCase() : "Product support not listed"}</span>
                        </div>
                        <span className="ct-risk">Risk {numeric(leader.risk_score).toFixed(1)}</span>
                      </div>
                      {text(leader.bio) ? <p className="ct-bio">{text(leader.bio)}</p> : null}
                      <div className="ct-stat-grid">
                        <Stat label="Performance score" value={numeric(leader.performance_score).toFixed(2)} accent />
                        <Stat label="Followers" value={numeric(leader.followers_count).toLocaleString()} />
                        <Stat label="Profit share" value={`${(numeric(leader.profit_share_rate) * 100).toFixed(1)}%`} />
                      </div>
                      <button
                        type="button"
                        className="ct-button ct-button-primary ct-full-button"
                        disabled={loading || !supportsSelected || hardReasons.length > 0}
                        onClick={() => openFollowModal(leader)}
                      >
                        {supportsSelected ? "Review copy setup" : `Not available for ${productScope}`}
                        <ChevronRight size={16} aria-hidden="true" />
                      </button>
                    </article>
                  );
                })}
              </div>
            ) : (
              <EmptyState title="No public leads available">
                The server returned no active lead traders for this product and filter.
              </EmptyState>
            )}
          </section>
        ) : (
          <section className="ct-portfolio">
            <h2>Copy portfolio</h2>
            <div className="ct-panel">
              <div className="ct-stat-grid ct-portfolio-stats">
                {portfolioMetrics.map((metric) => <Stat key={metric.label} {...metric} accent={metric.label === "Realized P&L"} />)}
              </div>
              <p className="ct-help">Portfolio values are reported by the Copy Trading API. Account funds and order availability are verified by the server.</p>
            </div>

            <div className="ct-section-heading">
              <h2>Relationships</h2>
              <span className="ct-count">{relationships.length}</span>
            </div>
            {relationships.length ? relationships.map((relationship) => {
              const trader = asRecord(relationship.trader);
              const status = text(relationship.status, "unknown").toLowerCase();
              const traderName = leaderLabel({
                display_name: trader.display_name,
                name: trader.name,
                id: relationship.trader_id,
              });
              return (
                <article className="ct-panel ct-relationship" key={text(relationship.id, traderName)}>
                  <div className="ct-section-heading">
                    <div>
                      <h3>{traderName}</h3>
                      <p>{text(relationship.product_scope, "spot").toUpperCase()} · {status.replace(/_/g, " ")}</p>
                    </div>
                    <span className={`ct-badge ${status === "active" ? "is-good" : "is-neutral"}`}>{status.toUpperCase()}</span>
                  </div>
                  <div className="ct-stat-grid">
                    <Stat label="Allocated" value={formatAmount(relationship.amount_allocated)} />
                    <Stat label="Available" value={formatAmount(relationship.copy_available)} />
                    <Stat label="Reserved" value={formatAmount(relationship.copy_locked)} />
                  </div>
                  <p className="ct-help">
                    {text(relationship.risk_level, "low").toUpperCase()} risk · {text(relationship.copy_mode, "fixed amount").replace(/_/g, " ")} · Per trade {formatAmount(relationship.max_amount_per_trade || relationship.fixed_amount_per_trade)}
                  </p>
                  {status === "active" || status === "paused" ? (
                    <button type="button" className="ct-button ct-button-secondary" disabled={busy} onClick={() => void relationshipAction(relationship)}>
                      {status === "active" ? "Pause new copied trades" : "Resume copying"}
                      <ArrowUpRight size={16} aria-hidden="true" />
                    </button>
                  ) : null}
                </article>
              );
            }) : <EmptyState title="No copy relationships yet">Discover a lead to review a controlled setup.</EmptyState>}

            <h2>Copied positions</h2>
            {positions.length ? positions.slice(0, 20).map((position, index) => (
              <article className="ct-panel ct-activity" key={text(position.id, `${text(position.symbol)}-${index}`)}>
                <div className="ct-section-heading">
                  <h3>{text(position.symbol, "Market")}</h3>
                  <span>{text(position.product, "spot").toUpperCase()} · {text(position.side, "—").toUpperCase()}</span>
                </div>
                <p>Remaining {text(position.remaining_quantity, "—")} · Entry {formatAmount(position.average_entry_price, text(position.asset, "USDT"))}</p>
                <p>Realized P&L {formatAmount(position.realized_pnl, text(position.asset, "USDT"))} · {text(position.sync_status, "Status pending")}</p>
              </article>
            )) : <EmptyState title="No copied positions">No copied positions are reported.</EmptyState>}

            <h2>Recent copy orders</h2>
            {orders.length ? orders.slice(0, 20).map((order, index) => (
              <article className="ct-panel ct-activity" key={text(order.id, text(order.copy_order_uuid, `order-${index}`))}>
                <div className="ct-section-heading">
                  <h3>{text(order.symbol, "Market")} · {text(order.side, "—").toUpperCase()}</h3>
                  <span>{text(order.status, "UNKNOWN").replace(/_/g, " ").toUpperCase()}</span>
                </div>
                <p>{text(order.product, "spot").toUpperCase()} · Filled {text(order.executed_quantity, "0")} · {text(order.reason_code, "Execution status from server")}</p>
              </article>
            )) : <EmptyState title="No copy orders">No copy orders are reported.</EmptyState>}
          </section>
        )}
      </div>

      {followLeader ? (
        <div className="ct-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeFollowModal();
        }}>
          <section className="ct-modal" role="dialog" aria-modal="true" aria-labelledby="ct-modal-title">
            <div className="ct-modal-heading">
              <div>
                <span className="ct-eyebrow">Copy setup review</span>
                <h2 id="ct-modal-title">{leaderLabel(followLeader)}</h2>
              </div>
              <button type="button" className="ct-icon-button" onClick={closeFollowModal} disabled={busy} aria-label="Close copy setup">
                <X size={19} aria-hidden="true" />
              </button>
            </div>
            <p className="ct-modal-disclaimer">Copying allocates real account funds. This setup caps each copied trade and limits it to selected markets. Copy trading can still lose the full allocation; the risk profile is not a guarantee or a daily-loss stop.</p>

            {missingTerms.length ? (
              <div className="ct-modal-section">
                <h3>Required term summaries</h3>
                {missingTerms.map((type) => {
                  const term = termFor(type);
                  return (
                    <label className="ct-term-row" key={type}>
                      <input
                        type="checkbox"
                        checked={Boolean(termsChecked[type])}
                        disabled={!term?.summary.trim()}
                        onChange={() => setTermsChecked((current) => ({ ...current, [type]: !current[type] }))}
                      />
                      <span>
                        <strong>{type.replace(/_/g, " ")} · {term?.version || "not published"}</strong>
                        <small>{term?.summary?.trim() || "The active term summary is not available. Acceptance is disabled until it is published."}</small>
                      </span>
                    </label>
                  );
                })}
                <button type="button" className="ct-button ct-button-secondary" disabled={!termsReady || hardReasons.length > 0 || busy} onClick={() => void acceptRequiredTerms()}>
                  {busy ? "Saving…" : "Accept selected terms"}
                </button>
              </div>
            ) : (
              <div className="ct-alert ct-alert-success" role="status"><CheckCircle2 size={18} aria-hidden="true" />All current required term versions are accepted for this product.</div>
            )}

            {hardReasons.length ? (
              <div className="ct-alert ct-alert-error" role="alert"><CircleAlert size={18} aria-hidden="true" />{hardReasons.map(prettyReason).join(" · ")}</div>
            ) : null}

            <div className="ct-form-grid">
              <label>
                <span>Total allocation (USDT)</span>
                <input type="number" min="0" step="any" value={allocation} onChange={(event) => setAllocation(event.target.value)} placeholder="0.00" />
              </label>
              <label>
                <span>Maximum per copied trade (USDT)</span>
                <input type="number" min="0" step="any" value={perTradeLimit} onChange={(event) => setPerTradeLimit(event.target.value)} placeholder="0.00" />
              </label>
              <label className="ct-form-wide">
                <span>Markets to copy (comma separated)</span>
                <input type="text" autoCapitalize="characters" value={symbolsInput} onChange={(event) => setSymbolsInput(event.target.value)} placeholder="BTCUSDT, ETHUSDT" />
              </label>
              {productScope === "futures" ? (
                <label>
                  <span>Maximum leverage</span>
                  <input type="number" min="1" step="1" value={maxLeverage} onChange={(event) => setMaxLeverage(event.target.value.replace(/\D/g, "").slice(0, 3))} />
                  <small>Jurisdiction limit: {maxAllowedLeverage || "unavailable"}x. The server applies the strictest market and account leverage cap.</small>
                </label>
              ) : null}
              <fieldset className="ct-form-wide">
                <legend>Risk profile</legend>
                <div className="ct-segmented">
                  {["low", "medium", "high"].map((risk) => (
                    <button type="button" key={risk} aria-pressed={riskLevel === risk} onClick={() => setRiskLevel(risk)}>{risk.toUpperCase()}</button>
                  ))}
                </div>
              </fieldset>
            </div>

            <label className="ct-risk-accept">
              <input type="checkbox" checked={riskAccepted} onChange={(event) => setRiskAccepted(event.target.checked)} />
              <span>I understand copy trading can lose the allocated funds. I have reviewed these limits and authorize the server to create this copy relationship.</span>
            </label>
            {followValidation ? <p className="ct-form-error" role="status">{followValidation}</p> : null}
            {error ? <p className="ct-form-error" role="alert">{error}</p> : null}
            <div className="ct-modal-actions">
              <button type="button" className="ct-button ct-button-secondary" onClick={closeFollowModal} disabled={busy}>Cancel</button>
              <button
                type="button"
                className="ct-button ct-button-primary"
                onClick={confirmFollow}
                disabled={!isEligible || missingTerms.length > 0 || hardReasons.length > 0 || Boolean(followValidation) || !riskAccepted || busy}
              >
                {busy ? <LoaderCircle size={16} className="ct-spinner" aria-hidden="true" /> : null}
                Start copying
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}
