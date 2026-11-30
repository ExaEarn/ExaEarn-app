import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, BookOpen, LifeBuoy, MessageSquare, RefreshCcw, Send, ShieldAlert, TicketCheck } from "lucide-react";
import { adminHttp } from "../services/http";

const tabs = ["Overview", "Tickets", "Disputes", "Knowledge Base", "Feedback", "Live Chat", "Settings"];

export function SupportOperationsPage() {
  const [active, setActive] = useState("Overview");
  const [overview, setOverview] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [disputes, setDisputes] = useState(null);
  const [kb, setKb] = useState([]);
  const [articleFeedback, setArticleFeedback] = useState([]);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [ticketDetail, setTicketDetail] = useState(null);
  const [ticketBusy, setTicketBusy] = useState(false);
  const [ticketMessage, setTicketMessage] = useState("");
  const [internalNote, setInternalNote] = useState(false);
  const [liveChat, setLiveChat] = useState({ settings: null, agents: [], conversations: [], health: null, cannedReplies: [], manageEnabled: false });
  const [sectionAccess, setSectionAccess] = useState({ knowledgeBase: "", liveChat: "", cannedReplies: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const results = await Promise.allSettled([
        adminHttp("/api/admin/support/overview"),
        adminHttp("/api/admin/support/tickets"),
        adminHttp("/api/admin/support/disputes"),
        adminHttp("/api/admin/support/article-feedback"),
        adminHttp("/api/admin/support/knowledge-base"),
        adminHttp("/api/admin/support/live-chat/settings"),
        adminHttp("/api/admin/support/live-chat/agents"),
        adminHttp("/api/admin/support/live-chat/conversations"),
        adminHttp("/api/admin/support/live-chat/health"),
        adminHttp("/api/admin/support/live-chat/canned-responses?per_page=50"),
      ]);
      const [summaryResult, ticketResult, disputeResult, feedbackResult, kbResult, chatSettingsResult, chatAgentsResult, chatConversationsResult, chatHealthResult, cannedRepliesResult] = results;
      const required = [summaryResult, ticketResult, disputeResult, feedbackResult];
      const failedRequired = required.find((result) => result.status === "rejected");
      if (failedRequired) throw failedRequired.reason;

      const value = (result, fallback = null) => result.status === "fulfilled" ? result.value : fallback;
      const knowledgeBaseError = kbResult.status === "rejected" ? (kbResult.reason?.response?.status === 403 ? "Your role cannot manage the knowledge base." : "Knowledge-base tools are currently unavailable.") : "";
      const liveChatError = [chatConversationsResult, chatHealthResult].some((result) => result.status === "rejected")
        ? "Your role cannot view live-chat conversations, or live chat is unavailable. Ticket operations remain available."
        : "";
      const cannedRepliesError = cannedRepliesResult.status === "rejected"
        ? cannedRepliesResult.reason?.response?.status === 403 ? "Your role cannot view saved replies." : "Saved replies are currently unavailable."
        : "";
      const canManageLiveChat = chatSettingsResult.status === "fulfilled" && chatAgentsResult.status === "fulfilled";
      setSectionAccess({ knowledgeBase: knowledgeBaseError, liveChat: liveChatError, cannedReplies: cannedRepliesError });
      const summary = summaryResult.value;
      const ticketRows = ticketResult.value;
      const disputeRows = disputeResult.value;
      const feedbackRows = feedbackResult.value;
      const articleRows = value(kbResult, { data: [] });
      const chatSettings = value(chatSettingsResult, { data: null });
      const chatAgents = value(chatAgentsResult, { data: [] });
      const chatConversations = value(chatConversationsResult, { data: [] });
      const chatHealth = value(chatHealthResult, { data: null });
      const cannedReplies = value(cannedRepliesResult, { data: [] });
      setOverview(summary?.data ?? summary);
      setTickets(ticketRows?.data?.data ?? ticketRows?.data ?? []);
      setDisputes(disputeRows?.data ?? disputeRows);
      setKb(articleRows?.data?.data ?? articleRows?.data ?? []);
      setArticleFeedback(feedbackRows?.data?.data ?? feedbackRows?.data ?? []);
      setLiveChat({
        settings: chatSettings?.data ?? chatSettings,
        agents: chatAgents?.data?.data ?? chatAgents?.data ?? [],
        conversations: chatConversations?.data?.data ?? chatConversations?.data ?? [],
        health: chatHealth?.data ?? chatHealth,
        cannedReplies: cannedReplies?.data?.data?.data ?? cannedReplies?.data?.data ?? [],
        manageEnabled: canManageLiveChat,
      });
    } catch (err) {
      setError(err?.message || "Support operations could not load.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const openTicket = async (ticket) => {
    setSelectedTicket(ticket);
    setTicketBusy(true);
    try {
      const response = await adminHttp(`/api/admin/support/tickets/${ticket.id}`);
      setTicketDetail(response?.data ?? response);
    } catch (err) { setError(err?.message || "Ticket details could not load."); }
    finally { setTicketBusy(false); }
  };

  const updateTicket = async (path, payload) => {
    if (!selectedTicket) return;
    setTicketBusy(true); setError("");
    try {
      await adminHttp(path, { method: "POST", body: JSON.stringify(payload) });
      await openTicket(selectedTicket);
      await load();
      return true;
    } catch (err) { setError(err?.message || "Support action could not be completed."); }
    finally { setTicketBusy(false); }
    return false;
  };

  return (
    <main className="min-h-screen bg-[#070b14] p-5 text-white">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-col gap-4 border-b border-white/10 pb-5 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#d4af37]">Customer Operations</p>
            <h1 className="mt-2 text-3xl font-semibold text-[#f8f1de]">Support Center</h1>
            <p className="mt-2 max-w-3xl text-sm text-[#aab4c4]">
              Unified ticketing, SLA, disputes and knowledge-base operations. Product disputes remain authoritative in their own domains.
            </p>
          </div>
          <button onClick={load} className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-sm text-[#e6eaf2]">
            <RefreshCcw className="h-4 w-4" /> Refresh
          </button>
        </header>

        {error ? <div className="mt-4 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-100">{error}</div> : null}

        <nav className="mt-5 flex gap-2 overflow-x-auto">
          {tabs.map((tab) => (
            <button key={tab} onClick={() => setActive(tab)} className={`rounded-full px-4 py-2 text-sm ${active === tab ? "bg-[#d4af37] text-[#111827]" : "border border-white/10 text-[#c8d0dd]"}`}>
              {tab}
            </button>
          ))}
        </nav>

        {loading ? <p className="mt-6 text-sm text-[#aab4c4]">Loading support operations...</p> : null}

        {active === "Overview" ? <Overview data={overview} /> : null}
        {active === "Tickets" ? <><TicketTable rows={tickets} onSelect={openTicket} selectedId={selectedTicket?.id} />{selectedTicket ? <TicketWorkspace ticket={ticketDetail} loading={ticketBusy} agents={liveChat.agents} savedReplies={liveChat.cannedReplies} savedRepliesError={sectionAccess.cannedReplies} reply={ticketMessage} setReply={setTicketMessage} internal={internalNote} setInternal={setInternalNote} busy={ticketBusy} onReply={async () => { const sent = await updateTicket(`/api/admin/support/tickets/${selectedTicket.id}/reply`, { body: ticketMessage, internal: internalNote }); if (sent) setTicketMessage(""); }} onAssign={(agentId) => updateTicket(`/api/admin/support/tickets/${selectedTicket.id}/assign`, { agent_id: agentId ? Number(agentId) : null })} onTransition={(status) => updateTicket(`/api/admin/support/tickets/${selectedTicket.id}/transition`, { status, resolution_code: "CUSTOMER_SUPPORT_RESOLVED" })} onEscalate={() => updateTicket(`/api/admin/support/tickets/${selectedTicket.id}/escalate`, { to_queue: "SECURITY", reason: "Escalated by support agent for specialist review." })} /> : null}</> : null}
        {active === "Disputes" ? <DisputePanel data={disputes} /> : null}
        {active === "Knowledge Base" ? sectionAccess.knowledgeBase ? <InfoPanel icon={ShieldAlert} title="Knowledge-base access restricted" body={sectionAccess.knowledgeBase} /> : <KbPanel rows={kb} onPublished={load} /> : null}
        {active === "Feedback" ? <FeedbackPanel rows={articleFeedback} /> : null}
        {active === "Live Chat" ? sectionAccess.liveChat ? <InfoPanel icon={ShieldAlert} title="Live chat access limited" body={sectionAccess.liveChat} /> : <LiveChatPanel data={liveChat} savedRepliesError={sectionAccess.cannedReplies} onReload={load} /> : null}
        {active === "Settings" ? <InfoPanel icon={ShieldAlert} title="Support safety policy" body="Support can assign, reply, escalate and coordinate. It cannot adjust balances, mutate ledgers or override product dispute outcomes." /> : null}
      </div>
    </main>
  );
}

function LiveChatPanel({ data, savedRepliesError, onReload }) {
  const [saving, setSaving] = useState(false);
  const [reply, setReply] = useState("");
  const [actionError, setActionError] = useState("");
  const [selectedChatId, setSelectedChatId] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [newCanned, setNewCanned] = useState({ title: "", body: "", category: "GENERAL" });
  const messageKeyRef = useRef("");
  const messageBodyRef = useRef("");
  const settings = data.settings || {};
  useEffect(() => {
    if (!data.conversations?.length) { setSelectedChatId(null); setChatMessages([]); return; }
    if (!data.conversations.some((chat) => chat.id === selectedChatId)) setSelectedChatId(data.conversations[0].id);
  }, [data.conversations, selectedChatId]);
  const activeConversation = data.conversations?.find((chat) => chat.id === selectedChatId) || data.conversations?.[0];

  const loadChatMessages = useCallback(async (chatId, active = () => true) => {
    if (!chatId) return;
    setChatLoading(true);
    try {
      const response = await adminHttp(`/api/admin/support/live-chat/conversations/${chatId}/replay?after_sequence=0`);
      if (active()) setChatMessages(response?.data?.data?.messages || []);
    } catch (err) {
      if (active()) setActionError(err?.message || "Conversation history could not be loaded.");
    } finally {
      if (active()) setChatLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    if (activeConversation?.id) void loadChatMessages(activeConversation.id, () => active);
    return () => { active = false; };
  }, [activeConversation?.id, loadChatMessages]);

  useEffect(() => {
    if (!activeConversation?.id) return undefined;
    let active = true;
    const timer = window.setInterval(() => { void loadChatMessages(activeConversation.id, () => active); }, 8000);
    return () => { active = false; window.clearInterval(timer); };
  }, [activeConversation?.id, loadChatMessages]);

  const updateSettings = async (patch) => {
    setActionError("");
    setSaving(true);
    try {
      await adminHttp("/api/admin/support/live-chat/settings", {
        method: "PUT",
        body: JSON.stringify(patch),
      });
      await onReload();
    } catch (err) {
      setActionError(err?.response?.status === 403 ? "Your role cannot change live-chat settings." : err?.message || "Live-chat settings could not be updated.");
    } finally {
      setSaving(false);
    }
  };

  const heartbeat = async () => {
    setActionError("");
    try {
      await adminHttp("/api/admin/support/live-chat/heartbeat", {
        method: "POST",
        body: JSON.stringify({ status: "ONLINE", support_enabled: true }),
      });
      await onReload();
    } catch (err) {
      setActionError(err?.response?.status === 403 ? "Your role is not enabled for live-chat staffing." : err?.message || "Staff presence could not be updated.");
    }
  };

  const sendReply = async () => {
    if (!activeConversation || !reply.trim()) return;
    if (!messageKeyRef.current || messageBodyRef.current !== reply.trim()) {
      messageKeyRef.current = globalThis.crypto?.randomUUID?.() || `chat-${activeConversation.id}-${Date.now()}`;
      messageBodyRef.current = reply.trim();
    }
    setActionError("");
    try {
      await adminHttp(`/api/admin/support/live-chat/conversations/${activeConversation.id}/messages`, {
        method: "POST",
        headers: { "Idempotency-Key": messageKeyRef.current },
        body: JSON.stringify({ body: reply }),
      });
      setReply("");
      messageKeyRef.current = "";
      messageBodyRef.current = "";
      await loadChatMessages(activeConversation.id);
      await onReload();
    } catch (err) {
      setActionError(err?.response?.status === 403 ? "Your role cannot reply to live-chat conversations." : err?.message || "The reply could not be sent.");
    }
  };

  const assignConversation = async (agentId) => {
    if (!activeConversation || !agentId) return;
    setActionError("");
    try {
      await adminHttp(`/api/admin/support/live-chat/conversations/${activeConversation.id}/assign`, { method: "POST", body: JSON.stringify({ agent_id: Number(agentId) }) });
      await onReload();
    } catch (err) { setActionError(err?.message || "Conversation assignment could not be changed."); }
  };

  const saveCannedResponse = async (event) => {
    event.preventDefault();
    if (!newCanned.title.trim() || !newCanned.body.trim()) return;
    setActionError("");
    try {
      await adminHttp("/api/admin/support/live-chat/canned-responses", { method: "POST", body: JSON.stringify({ ...newCanned, status: "ACTIVE" }) });
      setNewCanned({ title: "", body: "", category: "GENERAL" });
      await onReload();
    } catch (err) { setActionError(err?.message || "Saved reply could not be added."); }
  };

  const convertToTicket = async () => {
    if (!activeConversation) return;
    setActionError("");
    try {
      await adminHttp(`/api/admin/support/live-chat/conversations/${activeConversation.id}/convert-to-ticket`, {
        method: "POST",
        body: JSON.stringify({ subject: "Live chat follow-up" }),
      });
      await onReload();
    } catch (err) {
      setActionError(err?.response?.status === 403 ? "Your role cannot convert conversations to tickets." : err?.message || "The conversation could not be converted.");
    }
  };

  return (
    <section className="mt-5 grid gap-4 xl:grid-cols-[360px_1fr]">
      <aside className="space-y-4">
        {data.manageEnabled ? <article className="rounded-2xl border border-white/10 bg-[#101827] p-4">
          <MessageSquare className="h-5 w-5 text-[#d4af37]" />
          <h3 className="mt-3 text-lg font-semibold text-[#f8f1de]">Live chat settings</h3>
          <p className="mt-1 text-sm text-[#aab4c4]">Public chat stays off until a supervisor enables it and staffed agents are online.</p>
          <div className="mt-4 space-y-2 text-sm">
            {[
              ["Live chat", "live_chat_enabled"],
              ["Public", "public_chat_enabled"],
              ["Web", "web_chat_enabled"],
              ["Mobile", "mobile_chat_enabled"],
              ["Operating hours", "operating_hours_enabled"],
              ["Maintenance", "maintenance_mode"],
            ].map(([label, key]) => (
              <button key={key} disabled={saving} onClick={() => updateSettings({ [key]: !settings[key] })} className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-left">
                <span className="text-[#d7ddea]">{label}</span>
                <span className={settings[key] ? "text-[#9cf4bd]" : "text-[#8792a5]"}>{settings[key] ? "ON" : "OFF"}</span>
              </button>
            ))}
          </div>
        </article> : <InfoPanel icon={ShieldAlert} title="Live-chat management restricted" body="Your role can view conversations but does not have live-chat management permission." />}
        <article className="rounded-2xl border border-white/10 bg-[#101827] p-4">
          <h3 className="font-semibold text-[#f8f1de]">Health</h3>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-[#aab4c4]">
            <Metric label="Backend" value={data.health?.backend || "-"} />
            <Metric label="Realtime" value={data.health?.realtime || "-"} />
            <Metric label="Waiting" value={data.health?.waiting ?? 0} />
            <Metric label="Online agents" value={data.health?.agents_online ?? 0} />
          </div>
          <button onClick={heartbeat} className="mt-3 w-full rounded-xl bg-[#d4af37] py-2 text-sm font-semibold text-[#111827]">Mark me online</button>
        </article>
      </aside>

      <div className="space-y-4">
        {data.manageEnabled ? <section className="grid gap-3 lg:grid-cols-3">
          {data.agents?.map((agent) => (
            <article key={agent.id} className="rounded-2xl border border-white/10 bg-[#101827] p-4">
              <p className="font-semibold text-[#f8f1de]">{agent.admin?.name || agent.admin?.email || `Admin ${agent.admin_id}`}</p>
              <p className="mt-1 text-xs text-[#aab4c4]">{agent.status} · max {agent.max_concurrent_chats}</p>
            </article>
          ))}
          {!data.agents?.length ? <InfoPanel icon={ShieldAlert} title="No agents configured" body="Create or heartbeat support-agent profiles through Admin. No source-code change is required to staff chat later." /> : null}
        </section> : null}

        {actionError ? <p role="alert" className="rounded-xl border border-red-300/20 bg-red-400/[.06] p-3 text-xs text-red-100">{actionError}</p> : null}

        <section className="rounded-2xl border border-white/10 bg-[#101827] p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-semibold text-[#f8f1de]">Conversations</h3>
            <button onClick={onReload} className="rounded-lg border border-white/10 px-3 py-1 text-xs text-[#d7ddea]">Refresh</button>
          </div>
          <div className="mt-3 space-y-2">
            {data.conversations?.map((chat) => (
              <button type="button" key={chat.id} aria-pressed={activeConversation?.id === chat.id} onClick={() => setSelectedChatId(chat.id)} className={`w-full rounded-xl border p-3 text-left ${activeConversation?.id === chat.id ? "border-emerald-300/40 bg-emerald-300/[.06]" : "border-white/10 bg-white/[0.03]"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-[#f8f1de]">{chat.conversation_number || `Chat ${chat.id}`}</p>
                  <span className="text-xs text-[#d4af37]">{chat.status}</span>
                </div>
                <p className="mt-1 text-xs text-[#aab4c4]">{chat.user?.email || `User ${chat.user_id}`} · {chat.product || "General"}</p>
              </button>
            ))}
            {!data.conversations?.length ? <p className="py-4 text-center text-sm text-[#8792a5]">No live chat conversations yet.</p> : null}
          </div>
          {activeConversation ? (
            <>
              {data.manageEnabled ? <label className="mt-4 grid gap-1 text-xs text-[#aab4c4]">Assigned agent<select value={activeConversation.assigned_agent_id || ""} onChange={(event) => void assignConversation(event.target.value)} className="min-h-10 rounded-lg border border-white/10 bg-[#070b14] px-2 text-white"><option value="">Unassigned</option>{data.agents?.map((agent) => <option key={agent.admin_id} value={agent.admin_id}>{agent.admin?.name || agent.admin?.email || `Agent ${agent.admin_id}`}</option>)}</select></label> : null}
              <div aria-live="polite" className="mt-4 max-h-72 space-y-2 overflow-y-auto rounded-xl border border-white/10 bg-[#070b14] p-3">{chatLoading ? <p className="text-xs text-[#8792a5]">Loading conversation…</p> : chatMessages.map((message) => <article key={message.id || message.message_uuid} className={`rounded-lg p-2 ${message.sender_type === "AGENT" ? "ml-6 bg-emerald-300/[.07]" : "mr-6 bg-white/[.04]"}`}><p className="whitespace-pre-wrap text-sm text-[#d7ddea]">{message.body}</p><small className="mt-1 block text-[10px] text-[#8792a5]">{message.sender_type} · #{message.sequence}{message.visibility === "INTERNAL" ? " · Internal" : ""}</small></article>)}</div>
              <div className="mt-3 flex flex-wrap gap-2">
                {data.cannedReplies?.length ? <select aria-label="Insert saved reply" defaultValue="" onChange={(event) => { const canned = data.cannedReplies.find((row) => String(row.id) === event.target.value); if (canned) setReply((value) => value ? `${value}\n\n${canned.body}` : canned.body); event.target.value = ""; }} className="min-h-10 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#070b14] px-2 text-xs text-white"><option value="">Insert a saved reply</option>{data.cannedReplies.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}</select> : null}
                <button type="button" onClick={convertToTicket} className="min-h-10 rounded-xl border border-white/15 px-3 text-xs text-[#d7ddea]">Convert to ticket</button>
              </div>
              <div className="mt-2 flex items-end gap-2"><textarea aria-label={`Reply to ${activeConversation.conversation_number}`} value={reply} onChange={(event) => setReply(event.target.value)} rows={2} maxLength={4000} placeholder={`Reply to ${activeConversation.conversation_number}`} className="min-h-10 flex-1 resize-y rounded-xl border border-white/10 bg-[#070b14] p-3 text-sm text-white outline-none" /><button type="button" disabled={!reply.trim()} onClick={sendReply} aria-label="Send live-chat reply" className="min-h-10 rounded-xl bg-[#d4af37] px-3 text-[#111827] disabled:opacity-50"><Send className="h-4 w-4" /></button></div>
            </>
          ) : null}
        </section>

        {savedRepliesError ? <p role="status" className="rounded-xl border border-amber-300/20 bg-amber-300/[.05] p-3 text-xs text-amber-100">{savedRepliesError}</p> : null}
        {data.manageEnabled ? <form onSubmit={saveCannedResponse} className="rounded-2xl border border-white/10 bg-[#101827] p-4"><h3 className="font-semibold text-[#f8f1de]">Saved replies</h3><p className="mt-1 text-xs text-[#8792a5]">Create reusable responses for agents. Avoid including private account information.</p><div className="mt-3 grid gap-2"><input aria-label="Saved reply title" required maxLength={120} value={newCanned.title} onChange={(event) => setNewCanned({ ...newCanned, title: event.target.value })} placeholder="Title" className="rounded-lg border border-white/10 bg-[#070b14] p-2 text-sm text-white"/><textarea aria-label="Saved reply text" required minLength={2} maxLength={4000} rows={3} value={newCanned.body} onChange={(event) => setNewCanned({ ...newCanned, body: event.target.value })} placeholder="Approved reply text" className="rounded-lg border border-white/10 bg-[#070b14] p-2 text-sm text-white"/><button type="submit" disabled={saving} className="min-h-10 rounded-lg bg-[#d4af37] px-3 text-sm font-semibold text-[#111827] disabled:opacity-50">{saving ? "Saving…" : "Save reply"}</button></div></form> : null}
      </div>
    </section>
  );
}

function Metric({ label, value }) {
  return <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3"><p className="text-[#8792a5]">{label}</p><p className="mt-1 font-semibold text-[#f8f1de]">{value}</p></div>;
}

function Overview({ data }) {
  const cards = [
    ["Open Tickets", data?.open_tickets ?? 0, LifeBuoy],
    ["Unassigned", data?.unassigned ?? 0, AlertTriangle],
    ["Urgent", data?.urgent ?? 0, ShieldAlert],
    ["Resolved Today", data?.resolved_today ?? 0, TicketCheck],
  ];
  return (
    <section className="mt-5 grid gap-3 md:grid-cols-4">
      {cards.map(([label, value, Icon]) => (
        <article key={label} className="rounded-2xl border border-white/10 bg-[#101827] p-4">
          <Icon className="h-5 w-5 text-[#d4af37]" />
          <p className="mt-3 text-xs uppercase text-[#8792a5]">{label}</p>
          <p className="mt-1 text-2xl font-semibold text-[#f8f1de]">{value}</p>
        </article>
      ))}
      <article className="rounded-2xl border border-white/10 bg-[#101827] p-4 md:col-span-4">
        <p className="text-sm font-semibold text-[#f8f1de]">SLA status: {data?.sla?.status ?? "ON_TRACK"}</p>
        <p className="mt-1 text-sm text-[#aab4c4]">At risk {data?.sla?.at_risk ?? 0} · Breached {data?.sla?.breached ?? 0}</p>
      </article>
    </section>
  );
}

function TicketTable({ rows, onSelect, selectedId }) {
  return (
    <section className="mt-5 overflow-hidden rounded-2xl border border-white/10 bg-[#101827]">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="bg-white/5 text-xs uppercase text-[#8792a5]">
          <tr><th className="p-3">Ticket</th><th>User</th><th>Category</th><th>Product</th><th>Priority</th><th>Status</th><th>SLA</th></tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={`border-t border-white/10 hover:bg-white/[.04] ${selectedId === row.id ? "bg-emerald-300/[.06]" : ""}`}>
              <td className="p-3 font-semibold text-[#f8f1de]"><button type="button" className="min-h-11 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300" aria-current={selectedId === row.id ? "true" : undefined} onClick={() => onSelect?.(row)}>{row.ticket_number}</button></td>
              <td className="p-3 text-[#c8d0dd]">{row.user?.email || row.user_id}</td>
              <td className="p-3 text-[#c8d0dd]">{row.category}</td>
              <td className="p-3 text-[#c8d0dd]">{row.product || "General"}</td>
              <td className="p-3 text-[#d4af37]">{row.priority}</td>
              <td className="p-3 text-[#c8d0dd]">{row.status}</td>
              <td className="p-3 text-[#c8d0dd]">{row.resolution_due_at ? new Date(row.resolution_due_at).toLocaleString() : "-"}</td>
            </tr>
          ))}
          {!rows.length ? <tr><td colSpan="7" className="p-5 text-center text-[#8792a5]">No support tickets yet.</td></tr> : null}
        </tbody>
      </table>
    </section>
  );
}

function TicketWorkspace({ ticket, loading, agents, savedReplies, savedRepliesError, reply, setReply, internal, setInternal, busy, onReply, onAssign, onTransition, onEscalate }) {
  const [nextStatus, setNextStatus] = useState("IN_PROGRESS");
  const [selectedSavedReply, setSelectedSavedReply] = useState("");
  if (loading && !ticket) return <p className="mt-4 text-sm text-[#aab4c4]">Loading ticket…</p>;
  if (!ticket) return null;
  return <section className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
    <article className="rounded-2xl border border-white/10 bg-[#101827] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4"><div><p className="text-xs text-emerald-300">{ticket.ticket_number} · {ticket.category} · {ticket.priority}</p><h2 className="mt-2 text-xl font-semibold text-[#f8f1de]">{ticket.subject}</h2><p className="mt-1 text-sm text-[#aab4c4]">{ticket.user?.email || "Account unavailable"} · {ticket.status}</p></div><select aria-label="Assign to agent" value={ticket.assigned_agent_id || ""} disabled={busy} onChange={(event) => onAssign(event.target.value)} className="rounded-lg border border-white/10 bg-[#0b111d] px-3 py-2 text-sm text-white"><option value="">Unassigned</option>{agents.map((agent) => <option key={agent.admin_id} value={agent.admin_id}>{agent.admin?.name || agent.admin?.email || `Agent ${agent.admin_id}`}</option>)}</select></div>
      <div className="mt-4 max-h-[420px] space-y-3 overflow-y-auto">{(ticket.messages || []).map((message) => <div key={message.id} className={`max-w-[90%] rounded-xl border p-3 ${message.visibility === "INTERNAL" ? "border-amber-300/20 bg-amber-300/[.05]" : "border-white/10 bg-white/[.025]"}`}><div className="flex items-center justify-between gap-2"><strong className="text-xs text-[#d7e0e8]">{message.visibility === "INTERNAL" ? "Internal note" : message.sender_type === "USER" ? "Customer" : "Agent"}</strong><time className="text-[10px] text-[#8392a3]">{message.created_at ? new Date(message.created_at).toLocaleString() : ""}</time></div><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#c7d2dd]">{message.body}</p></div>)}</div>
      {savedRepliesError ? <p role="status" className="mt-3 text-xs text-amber-200">{savedRepliesError}</p> : savedReplies?.length ? <div className="mt-3 flex gap-2"><select aria-label="Select a saved reply" value={selectedSavedReply} onChange={(event) => setSelectedSavedReply(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b111d] px-3 py-2 text-xs text-white"><option value="">Insert a saved reply…</option>{savedReplies.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select><button type="button" disabled={!selectedSavedReply} onClick={() => { const canned = savedReplies.find((item) => String(item.id) === selectedSavedReply); if (canned) setReply((current) => current ? `${current}\n\n${canned.body}` : canned.body); setSelectedSavedReply(""); }} className="rounded-lg border border-white/10 px-3 text-xs text-white disabled:opacity-50">Insert</button></div> : null}
      <label className="mt-4 flex items-center gap-2 text-xs text-[#aab4c4]"><input type="checkbox" checked={internal} onChange={(event) => setInternal(event.target.checked)} /> Add an internal note (not visible to customer)</label>
      <div className="mt-2 flex gap-2"><textarea value={reply} onChange={(event) => setReply(event.target.value)} maxLength={5000} rows={3} placeholder={internal ? "Write an internal note…" : "Reply to customer…"} className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0b111d] p-3 text-sm text-white outline-none focus:border-emerald-300/40"/><button type="button" disabled={busy || !reply.trim()} onClick={onReply} className="self-end rounded-xl bg-emerald-300 px-4 py-3 text-sm font-semibold text-[#07170f] disabled:opacity-50">Send</button></div>
    </article>
    <aside className="space-y-3">
      <article className="rounded-2xl border border-white/10 bg-[#101827] p-4"><h3 className="font-semibold text-[#f8f1de]">Case controls</h3><p className="mt-1 text-xs text-[#8792a5]">Transitions and assignments are checked by the Laravel authorization policy.</p><div className="mt-3 flex gap-2"><select value={nextStatus} onChange={(event) => setNextStatus(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b111d] px-2 text-xs text-white"><option>IN_PROGRESS</option><option>WAITING_FOR_USER</option><option>WAITING_FOR_INTERNAL</option><option>RESOLVED</option><option>CLOSED</option></select><button type="button" disabled={busy} onClick={() => onTransition(nextStatus)} className="rounded-lg border border-white/10 px-3 text-xs text-white">Update</button></div><button type="button" disabled={busy} onClick={onEscalate} className="mt-2 w-full rounded-lg border border-amber-300/20 bg-amber-300/[.05] px-3 py-2 text-xs text-amber-200">Escalate to Security queue</button></article>
      <article className="rounded-2xl border border-white/10 bg-[#101827] p-4"><h3 className="font-semibold text-[#f8f1de]">Attachments</h3>{ticket.attachments?.length ? ticket.attachments.map((file) => <p key={file.id} className="mt-2 text-xs text-[#aab4c4]">{file.original_filename} · {file.scan_status}</p>) : <p className="mt-2 text-xs text-[#8792a5]">No attachments.</p>}</article>
      <article className="rounded-2xl border border-white/10 bg-[#101827] p-4"><h3 className="font-semibold text-[#f8f1de]">Audit events</h3><div className="mt-2 max-h-48 space-y-2 overflow-auto">{ticket.events?.map((event) => <p key={event.id} className="border-l border-emerald-300/30 pl-2 text-[11px] text-[#aab4c4]">{event.event_type} · {new Date(event.created_at).toLocaleString()}</p>)}{!ticket.events?.length ? <p className="text-xs text-[#8792a5]">No recorded events.</p> : null}</div></article>
    </aside>
  </section>;
}

function DisputePanel({ data }) {
  return <InfoPanel icon={AlertTriangle} title="Unified dispute operations" body={`P2P: ${data?.p2p?.length ?? 0} recent · ExaCard: ${data?.exacard?.length ?? 0} recent. Support links and coordinates; product domains remain authoritative.`} />;
}

function KbPanel({ rows, onPublished }) {
  const [form, setForm] = useState({ title: "", summary: "", category: "Account", locale: "en", body: "", status: "DRAFT" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const publish = async (event) => { event.preventDefault(); setSaving(true); setError(""); try { await adminHttp("/api/admin/support/knowledge-base", { method: "POST", body: JSON.stringify(form) }); setForm({ title: "", summary: "", category: "Account", locale: "en", body: "", status: "DRAFT" }); await onPublished?.(); } catch (cause) { setError(cause?.message || "Article could not be saved."); } finally { setSaving(false); } };
  return (
    <section className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(340px,.8fr)]">
      <div className="grid content-start gap-3 md:grid-cols-2">{rows.map((row) => <article key={row.id} className="rounded-2xl border border-white/10 bg-[#101827] p-4"><BookOpen className="h-5 w-5 text-emerald-300" /><h3 className="mt-3 font-semibold text-[#f8f1de]">{row.title}</h3><p className="mt-1 text-sm text-[#aab4c4]">{row.summary || "No summary"}</p><p className="mt-2 text-xs text-[#8792a5]">{row.locale} · {row.status} · v{row.current_version}</p></article>)}
      {!rows.length ? <InfoPanel icon={BookOpen} title="Knowledge base CMS" body="No published support articles yet. Admins can create versioned articles through the support API." /> : null}
      </div>
      <form onSubmit={publish} className="rounded-2xl border border-white/10 bg-[#101827] p-4"><h3 className="text-lg font-semibold text-[#f8f1de]">Create article</h3><p className="mt-1 text-xs text-[#8792a5]">Publishing creates an immutable version in the existing article history.</p>{error ? <p role="alert" className="mt-2 text-xs text-red-200">{error}</p> : null}<div className="mt-3 grid gap-2"><input required maxLength={180} placeholder="Article title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className="rounded-lg border border-white/10 bg-[#0b111d] p-2 text-sm text-white"/><input maxLength={500} placeholder="Short summary" value={form.summary} onChange={(event) => setForm({ ...form, summary: event.target.value })} className="rounded-lg border border-white/10 bg-[#0b111d] p-2 text-sm text-white"/><div className="grid grid-cols-2 gap-2"><input maxLength={80} placeholder="Category" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} className="rounded-lg border border-white/10 bg-[#0b111d] p-2 text-sm text-white"/><select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })} className="rounded-lg border border-white/10 bg-[#0b111d] p-2 text-sm text-white"><option>DRAFT</option><option>PUBLISHED</option></select></div><textarea required rows={8} placeholder="Article content" value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} className="rounded-lg border border-white/10 bg-[#0b111d] p-2 text-sm leading-6 text-white"/><button disabled={saving} className="min-h-10 rounded-lg bg-emerald-300 px-3 text-sm font-semibold text-[#07170f] disabled:opacity-50">{saving ? "Saving…" : form.status === "PUBLISHED" ? "Publish article" : "Save draft"}</button></div></form>
    </section>
  );
}

function FeedbackPanel({ rows }) {
  return <section className="mt-5 overflow-hidden rounded-2xl border border-white/10 bg-[#101827]"><header className="border-b border-white/10 p-4"><h2 className="font-semibold text-[#f8f1de]">Knowledge-base feedback</h2><p className="mt-1 text-xs text-[#8792a5]">Guest feedback is stored using a one-way network identifier hash; raw visitor addresses are not retained.</p></header><div className="divide-y divide-white/10">{rows.map((row) => <article key={row.id} className="flex flex-wrap items-center justify-between gap-2 p-4"><div><p className="text-sm font-medium text-white">{row.article?.title || `Article ${row.article_id}`}</p><p className="mt-1 text-xs text-[#8792a5]">{row.article?.locale} · {row.created_at ? new Date(row.created_at).toLocaleString() : ""}</p>{row.comment ? <p className="mt-2 text-xs text-[#aab4c4]">{row.comment}</p> : null}</div><span className={row.helpful ? "text-xs text-emerald-200" : "text-xs text-amber-200"}>{row.helpful ? "Helpful" : "Needs improvement"}</span></article>)}{!rows.length ? <p className="p-6 text-center text-sm text-[#8792a5]">No feedback has been submitted.</p> : null}</div></section>;
}

function InfoPanel({ icon: Icon, title, body }) {
  return <section className="mt-5 rounded-2xl border border-white/10 bg-[#101827] p-5"><Icon className="h-5 w-5 text-[#d4af37]" /><h3 className="mt-3 text-lg font-semibold text-[#f8f1de]">{title}</h3><p className="mt-2 text-sm text-[#aab4c4]">{body}</p></section>;
}
