import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronRight, Headset, LifeBuoy, MessageCircle, Minus, Search, Send, ShieldAlert, Ticket, X } from "lucide-react";
import "./SupportWidget.css";

const tabs = [
  { id: "home", label: "Home", icon: Headset },
  { id: "messages", label: "Messages", icon: MessageCircle },
  { id: "help", label: "Help Center", icon: BookOpen },
  { id: "tickets", label: "My Tickets", icon: Ticket },
];

function unwrap(result) {
  return result?.data?.data ?? result?.data ?? result ?? [];
}

function readLastSeen(userId, chatId) {
  try { return Number(localStorage.getItem(`exaearn-support-chat-seen:${userId}:${chatId}`) || 0); } catch { return 0; }
}

function resolveSupportLocale(explicitLocale, user) {
  let storedLocale = "";
  try { storedLocale = localStorage.getItem("exaearn.language") || ""; } catch { /* use document or browser preference */ }
  const preferences = user?.preferences || {};
  const raw = String(explicitLocale || user?.preferred_language || preferences.language_code || preferences.language_region?.locale || storedLocale || document.documentElement.lang || navigator.language || "en").trim().replaceAll("_", "-");
  if (/^zh-(tw|hk|mo|hant)$/i.test(raw)) return "zh-TW";
  if (/^zh-/i.test(raw)) return "zh-CN";
  return raw.split("-")[0].toLowerCase().match(/^[a-z]{2,3}$/)?.[0] || "en";
}

function SupportWidget({ request, user = null, locale = "", loginHref = "/login?returnTo=%2Fsupport", hidden = false }) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("home");
  const [query, setQuery] = useState("");
  const queryRef = useRef(query);
  useEffect(() => { queryRef.current = query; }, [query]);
  const [articles, setArticles] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [chats, setChats] = useState([]);
  const [availability, setAvailability] = useState(null);
  const [selectedArticle, setSelectedArticle] = useState(null);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [selectedChat, setSelectedChat] = useState(null);
  const [creatingTicket, setCreatingTicket] = useState(false);
  const [ticketDraft, setTicketDraft] = useState({ category: "Account", product: "", subject: "", description: "", file: null });
  const [createdTicket, setCreatedTicket] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const panelRef = useRef(null);
  const closeRef = useRef(null);
  const priorFocusRef = useRef(null);
  const idempotencyRef = useRef("");
  const ticketIdempotencyRef = useRef("");
  const isAuthenticated = Boolean(user?.id && !user?.demo);

  useEffect(() => {
    if (hidden) setOpen(false);
  }, [hidden]);

  const navigate = useCallback((page) => {
    window.dispatchEvent(new CustomEvent("exaearn:support:navigate", { detail: { page } }));
    setOpen(false);
  }, []);

  const loadArticles = useCallback(async (search = "") => {
    if (!request) return;
    setLoading(true);
    try {
      const result = await request(`/api/v1/support/knowledge-base?q=${encodeURIComponent(search)}&locale=${encodeURIComponent(resolveSupportLocale(locale, user))}`);
      const payload = unwrap(result);
      setArticles(Array.isArray(payload) ? payload : payload?.data || []);
      setError("");
    } catch {
      setArticles([]);
      setError("Help articles are temporarily unavailable. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [locale, request, user]);

  const loadTickets = useCallback(async () => {
    if (!request || !isAuthenticated) return;
    try {
      const result = await request("/api/v1/support/tickets?per_page=10");
      const payload = unwrap(result);
      setTickets(Array.isArray(payload) ? payload : payload?.data || []);
    } catch (cause) { setError(cause?.message || "Your tickets could not be loaded."); }
  }, [isAuthenticated, request]);

  const loadChats = useCallback(async () => {
    if (!request || !isAuthenticated) return;
    try {
      const result = await request("/api/v1/support/chat/conversations?per_page=10");
      const payload = unwrap(result);
      setChats(Array.isArray(payload) ? payload : payload?.data || []);
      const meta = unwrap(await request("/api/v1/support/chat/availability?source=WEB"));
      setAvailability(meta);
    } catch (cause) { setError(cause?.message || "Messages could not be loaded."); }
  }, [isAuthenticated, request]);

  useEffect(() => {
    const handleOpen = (event) => {
      setOpen(true);
      setActiveTab(event.detail?.tab === "Messages" ? "messages" : event.detail?.tab === "Tickets" ? "tickets" : "home");
    };
    window.addEventListener("exaearn:support:open", handleOpen);
    return () => window.removeEventListener("exaearn:support:open", handleOpen);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    priorFocusRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
      if (event.key !== "Tab" || !panelRef.current) return;
      const controls = [...panelRef.current.querySelectorAll("button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [contenteditable='true'], [tabindex='0']")];
      if (!controls.length) return;
      const first = controls[0]; const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); document.body.style.overflow = previousOverflow; priorFocusRef.current?.focus?.(); };
  }, [open]);

  useEffect(() => {
    if (!open || (activeTab !== "home" && activeTab !== "help")) return undefined;
    void loadArticles(queryRef.current);
  }, [activeTab, open, loadArticles]);
  useEffect(() => { if (open && activeTab === "tickets") void loadTickets(); }, [activeTab, open, loadTickets]);
  useEffect(() => { if (open && activeTab === "messages") void loadChats(); }, [activeTab, open, loadChats]);

  const openArticle = async (article) => {
    try {
      const result = unwrap(await request(`/api/v1/support/articles/${encodeURIComponent(article.slug)}?locale=${encodeURIComponent(article.locale || "en")}`));
      setSelectedArticle(result);
      setFeedback("");
    } catch (cause) { setError(cause?.message || "This article could not be opened."); }
  };

  const openTicket = async (ticket) => {
    try { setSelectedTicket(unwrap(await request(`/api/v1/support/tickets/${ticket.id}`))); }
    catch (cause) { setError(cause?.message || "Ticket details could not be loaded."); }
  };

  const openChat = async (chat) => {
    setSelectedChat(chat);
    try {
      const result = unwrap(await request(`/api/v1/support/chat/conversations/${chat.id}/replay?after_sequence=0`));
      setMessages(result?.messages || []);
      const seen = (result?.messages || []).reduce((max, message) => Math.max(max, Number(message.sequence || 0)), 0);
      try { localStorage.setItem(`exaearn-support-chat-seen:${user?.id}:${chat.id}`, String(seen)); } catch { /* keep the thread usable when storage is unavailable */ }
      setError("");
    } catch (cause) { setError(cause?.message || "Conversation history could not be loaded."); }
  };

  useEffect(() => {
    if (!open || activeTab !== "messages" || !selectedChat) return undefined;
    const timer = window.setInterval(async () => {
      try {
        const last = messages.reduce((max, message) => Math.max(max, Number(message.sequence || 0)), 0);
        const result = unwrap(await request(`/api/v1/support/chat/conversations/${selectedChat.id}/replay?after_sequence=${last}`));
        if (result?.messages?.length) {
          setMessages((rows) => [...rows, ...result.messages]);
          const latestSequence = result.messages.reduce((max, message) => Math.max(max, Number(message.sequence || 0)), last);
          try { localStorage.setItem(`exaearn-support-chat-seen:${user?.id}:${selectedChat.id}`, String(latestSequence)); } catch { /* keep polling even when local storage is unavailable */ }
        }
      } catch { /* The transcript stays available for manual retry after a connection issue. */ }
    }, 8000);
    return () => window.clearInterval(timer);
  }, [activeTab, messages, open, request, selectedChat]);

  const startChat = async () => {
    setLoading(true); setError("");
    try {
      const result = unwrap(await request("/api/v1/support/chat/conversations", { method: "POST", body: JSON.stringify({ source: "WEB", topic: "Support request" }) }));
      setChats((rows) => [result, ...rows]);
      await openChat(result);
    } catch (cause) { setError(cause?.message || "Live chat is unavailable. You can create a support ticket instead."); }
    finally { setLoading(false); }
  };

  const sendMessage = async () => {
    const body = draft.trim();
    if (!body || !selectedChat || sending) return;
    if (!idempotencyRef.current) idempotencyRef.current = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
    setSending(true); setError("");
    try {
      const result = unwrap(await request(`/api/v1/support/chat/conversations/${selectedChat.id}/messages`, { method: "POST", headers: { "Idempotency-Key": idempotencyRef.current }, body: JSON.stringify({ body }) }));
      setMessages((rows) => [...rows, result]); setDraft(""); idempotencyRef.current = "";
    } catch (cause) { setError(cause?.message || "Message could not be sent. Your text is still here; retry safely."); }
    finally { setSending(false); }
  };

  const submitFeedback = async (helpful) => {
    if (!selectedArticle) return;
    try {
      await request(`/api/v1/support/articles/${selectedArticle.id}/feedback`, { method: "POST", body: JSON.stringify({ helpful }) });
      setFeedback("Thank you for your feedback.");
    } catch (cause) { setFeedback(cause?.message || "Feedback could not be saved right now."); }
  };

  const submitTicket = async (event) => {
    event.preventDefault();
    if (!isAuthenticated || !ticketDraft.subject.trim() || ticketDraft.description.trim().length < 10 || sending) return;
    if (!ticketIdempotencyRef.current) ticketIdempotencyRef.current = globalThis.crypto?.randomUUID?.() || `support-${Date.now()}`;
    setSending(true); setError(""); setCreatedTicket(null);
    let ticketWasCreated = false;
    try {
      const ticket = unwrap(await request("/api/v1/support/tickets", { method: "POST", headers: { "Idempotency-Key": ticketIdempotencyRef.current }, body: JSON.stringify({ category: ticketDraft.category, product: ticketDraft.product || undefined, subject: ticketDraft.subject.trim(), description: ticketDraft.description.trim(), source: "WEB" }) }));
      ticketWasCreated = true;
      setCreatedTicket(ticket);
      if (ticketDraft.file && ticket?.id) {
        const body = new FormData(); body.append("file", ticketDraft.file);
        await request(`/api/v1/support/tickets/${ticket.id}/attachments`, { method: "POST", body });
      }
      ticketIdempotencyRef.current = "";
      setTicketDraft({ category: "Account", product: "", subject: "", description: "", file: null });
      await loadTickets();
    } catch (cause) { setError(cause?.message || (ticketWasCreated ? "Ticket saved, but its attachment could not be uploaded. Open the ticket to retry." : "Ticket could not be submitted.")); }
    finally { setSending(false); }
  };

  const recentArticles = useMemo(() => articles.slice(0, 4), [articles]);
  const unreadChats = chats.filter((chat) => {
    const last = chat.messages?.[0];
    return last?.sender_type === "AGENT" && Number(last.sequence || 0) > readLastSeen(user?.id, chat.id);
  }).length;

  if (hidden) return null;

  return <>
    <button className="exa-support-launcher" type="button" aria-label="Open ExaEarn support" aria-expanded={open} onClick={() => setOpen(true)}>
      <LifeBuoy size={21} aria-hidden="true"/><span>Support</span>
    </button>
    {open ? <div className="exa-support-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section className="exa-support-panel" ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="exa-support-title">
        <header className="exa-support-header">
          {(selectedArticle || selectedTicket || selectedChat) && <button type="button" aria-label="Back" className="exa-support-icon-button" onClick={() => { setSelectedArticle(null); setSelectedTicket(null); setSelectedChat(null); }}><ArrowLeft size={18}/></button>}
          <div className="exa-support-brand"><span className="exa-support-mark"><Headset size={17}/></span><div><h2 id="exa-support-title">{selectedArticle?.title || selectedTicket?.ticket_number || selectedChat?.conversation_number || "ExaEarn Support"}</h2><p>{selectedChat ? selectedChat.status : "Here when you need us"}</p></div></div>
          <button ref={closeRef} type="button" aria-label="Close support" className="exa-support-icon-button" onClick={() => setOpen(false)}><X size={18}/></button>
        </header>
        {error ? <p className="exa-support-alert" role="alert">{error}</p> : null}
        <div className="exa-support-body">
          {selectedArticle ? <article className="exa-support-article"><p className="exa-support-eyebrow">{selectedArticle.category || "HELP ARTICLE"}</p><h3>{selectedArticle.title}</h3><p className="exa-support-summary">{selectedArticle.summary}</p><div className="exa-support-copy">{String(selectedArticle.body || "").split(/\n+/).map((line, index) => <p key={`${index}-${line.slice(0, 20)}`}>{line}</p>)}</div><div className="exa-support-feedback"><span>Was this helpful?</span><button type="button" onClick={() => void submitFeedback(true)} aria-label="This article was helpful"><Check size={15}/> Yes</button><button type="button" onClick={() => void submitFeedback(false)} aria-label="This article was not helpful"><Minus size={15}/> No</button>{feedback ? <small role="status">{feedback}</small> : null}</div></article> : null}
          {selectedTicket ? <article className="exa-support-article"><span className="exa-support-status">{selectedTicket.status}</span><h3>{selectedTicket.subject}</h3><p className="exa-support-summary">{selectedTicket.category} · {selectedTicket.priority} · {selectedTicket.ticket_number}</p><div className="exa-support-thread">{(selectedTicket.messages || []).map((message) => <div key={message.id} className={`exa-support-message ${message.sender_type === "USER" ? "is-user" : ""}`}><p>{message.body}</p><small>{message.sender_type === "USER" ? "You" : "ExaEarn Support"} · {new Date(message.created_at).toLocaleString()}</small></div>)}</div><button type="button" className="exa-support-primary" onClick={() => navigate("supportCenter")}>Open full ticket center<ArrowRight size={15}/></button></article> : null}
          {selectedChat ? <section className="exa-support-chat"><div className="exa-support-thread">{messages.map((message) => <div key={message.message_uuid || message.id} className={`exa-support-message ${message.sender_type === "USER" ? "is-user" : ""}`}><p>{message.body}</p><small>{message.sender_type === "USER" ? "You" : "Support"} · #{message.sequence}</small></div>)}{!messages.length && <p className="exa-support-empty">No messages yet.</p>}</div><p className="exa-support-safety"><ShieldAlert size={15}/> We never ask for passwords, OTPs, PINs or recovery phrases.</p><form onSubmit={(event) => { event.preventDefault(); void sendMessage(); }} className="exa-support-compose"><textarea value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={4000} rows={2} aria-label="Write a support message" placeholder="Write a message…"/><button className="exa-support-send" type="submit" disabled={sending || !draft.trim()} aria-label="Send message"><Send size={17}/></button></form></section> : null}
          {!selectedArticle && !selectedTicket && !selectedChat && activeTab === "home" ? <>
            <div className="exa-support-welcome"><p className="exa-support-eyebrow">CUSTOMER CARE</p><h3>How can we help?</h3><p>Search verified help articles or connect with the support team.</p></div>
            <form className="exa-support-search" role="search" onSubmit={(event) => { event.preventDefault(); setActiveTab("help"); }}><Search size={17}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search help articles" aria-label="Search support"/><button type="submit" aria-label="Search"><ArrowRight size={16}/></button></form>
            <div className="exa-support-quick-actions"><button type="button" onClick={() => setActiveTab("messages")}><MessageCircle size={18}/><span>Messages</span><ChevronRight size={16}/></button><button type="button" onClick={() => setActiveTab("tickets")}><Ticket size={18}/><span>My tickets</span><ChevronRight size={16}/></button></div>
            <div className="exa-support-section-head"><h3>Popular help</h3><button type="button" onClick={() => setActiveTab("help")}>Browse all</button></div>
            {loading ? <p className="exa-support-empty">Loading verified articles…</p> : recentArticles.map((article) => <button type="button" className="exa-support-row" key={article.id} onClick={() => void openArticle(article)}><BookOpen size={17}/><span><strong>{article.title}</strong><small>{article.category?.name || article.category || "Help article"}</small></span><ChevronRight size={16}/></button>)}
            <div className="exa-support-safety"><ShieldAlert size={15}/><span>Never share your password, one-time code, PIN, private key or recovery phrase with anyone.</span></div>
          </> : null}
          {!selectedArticle && !selectedTicket && !selectedChat && activeTab === "help" ? <>
            <form className="exa-support-search" role="search" onSubmit={(event) => { event.preventDefault(); void loadArticles(query); }}><Search size={17}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search the Help Center" aria-label="Search the Help Center"/><button type="submit" aria-label="Search"><ArrowRight size={16}/></button></form>
            {loading ? <p className="exa-support-empty">Searching…</p> : articles.map((article) => <button type="button" className="exa-support-row" key={article.id} onClick={() => void openArticle(article)}><BookOpen size={17}/><span><strong>{article.title}</strong><small>{article.category?.name || article.category || "Help article"}</small></span><ChevronRight size={16}/></button>)}
            {!loading && !articles.length ? <div className="exa-support-empty">{error ? <><span>Published help articles could not be loaded.</span><button type="button" className="exa-support-link" onClick={() => void loadArticles(query)}>Retry</button></> : <span>No published articles match this search.</span>}</div> : null}
            <button type="button" className="exa-support-link" onClick={() => navigate("helpSupportCenter")}>Open Help Center <ArrowRight size={15}/></button>
          </> : null}
          {!selectedArticle && !selectedTicket && !selectedChat && activeTab === "messages" ? <>
            {!isAuthenticated ? <div className="exa-support-auth"><h3>Sign in to view your conversations</h3><p>Your secure support messages are linked to your ExaEarn account.</p><a href={loginHref}>Sign in</a></div> : <>
              <div className="exa-support-section-head"><h3>Your conversations</h3><button type="button" onClick={() => void loadChats()}>Refresh</button></div>
              {(availability?.status === "ONLINE" || availability?.status === "BUSY") && <button type="button" className="exa-support-primary" onClick={() => void startChat()} disabled={loading}><MessageCircle size={16}/>{loading ? "Starting…" : "Start a conversation"}</button>}
              {chats.map((chat) => <button type="button" key={chat.id} className="exa-support-row" onClick={() => void openChat(chat)}><MessageCircle size={17}/><span><strong>{chat.conversation_number || "Support conversation"}</strong><small>{chat.status} · {chat.messages?.[0]?.body || "Open conversation"}</small></span><ChevronRight size={16}/></button>)}
              {!chats.length && <p className="exa-support-empty">{availability?.message || "No support messages yet."}</p>}
              {availability?.status === "OFFLINE" && <p className="exa-support-empty">Live support is currently unavailable. Create a ticket and the team will follow up.</p>}
              <button type="button" className="exa-support-link" onClick={() => navigate("supportCenter")}>Create a support ticket <ArrowRight size={15}/></button>
            </>}
          </> : null}
          {!selectedArticle && !selectedTicket && !selectedChat && activeTab === "tickets" ? <>
            {!isAuthenticated ? <div className="exa-support-auth"><h3>Sign in to manage support tickets</h3><p>Ticket information is private to your account.</p><a href={loginHref}>Sign in</a></div> : <>
              <div className="exa-support-section-head"><h3>Your tickets</h3><button type="button" onClick={() => void loadTickets()}>Refresh</button></div>
              {tickets.map((ticket) => <button type="button" key={ticket.id} className="exa-support-row" onClick={() => void openTicket(ticket)}><Ticket size={17}/><span><strong>{ticket.ticket_number} · {ticket.subject}</strong><small>{ticket.status} · {ticket.priority}</small></span><ChevronRight size={16}/></button>)}
              {!tickets.length && !creatingTicket && <p className="exa-support-empty">{loading ? "Loading tickets…" : "You have no support tickets yet."}</p>}
              {createdTicket ? <p className="exa-support-success" role="status">Ticket {createdTicket.ticket_number} was created and saved to your account.</p> : null}
              {!creatingTicket ? <button type="button" className="exa-support-primary" onClick={() => setCreatingTicket(true)}>Create a ticket <ArrowRight size={15}/></button> : <form className="exa-support-ticket-form" onSubmit={(event) => void submitTicket(event)}>
                <label>Category<select value={ticketDraft.category} onChange={(event) => setTicketDraft((value) => ({ ...value, category: event.target.value }))}>{["Account","KYC / Verification","Security","Deposit","Withdrawal","Spot","Futures","Convert","P2P","Staking / Earn","Gift Cards","ExaCard","ExaPay","ExaAI","Copy Trading","NFT","Crowdfunding","ExaSkills","AgriTech","Affiliate / Rewards","Developer API","Institutional","Technical Issue","Other"].map((item) => <option key={item}>{item}</option>)}</select></label>
                <label>Product<select value={ticketDraft.product} onChange={(event) => setTicketDraft((value) => ({ ...value, product: event.target.value }))}><option value="">General</option>{["WALLET","SPOT","FUTURES","CONVERT","P2P","STAKING","GIFT_CARDS","EXACARD","EXAPAY","EXAAI","DEVELOPER_API"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</select></label>
                <label>Subject<input required minLength={4} maxLength={180} value={ticketDraft.subject} onChange={(event) => setTicketDraft((value) => ({ ...value, subject: event.target.value }))}/></label>
                <label>How can we help?<textarea required minLength={10} maxLength={5000} rows={4} value={ticketDraft.description} onChange={(event) => setTicketDraft((value) => ({ ...value, description: event.target.value }))}/></label>
                <label>Attachment (optional)<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf,text/plain" onChange={(event) => setTicketDraft((value) => ({ ...value, file: event.target.files?.[0] || null }))}/><small>Images, PDF or text · up to 10 MB. Never upload passwords, OTPs or wallet recovery phrases.</small></label>
                <div className="exa-support-form-actions"><button type="button" onClick={() => setCreatingTicket(false)}>Cancel</button><button type="submit" className="exa-support-primary" disabled={sending}>{sending ? "Submitting…" : "Submit ticket"}</button></div>
              </form>}
            </>}
          </> : null}
        </div>
        {!selectedArticle && !selectedTicket && !selectedChat ? <nav className="exa-support-tabs" aria-label="Support sections">{tabs.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-current={activeTab === id ? "page" : undefined} onClick={() => { setSelectedArticle(null); setSelectedTicket(null); setSelectedChat(null); setActiveTab(id); }}><span className="exa-support-tab-icon"><Icon size={18}/>{id === "messages" && unreadChats > 0 ? <i className="exa-support-unread" aria-label={`${unreadChats} unread conversations`}/> : null}</span><span>{label}</span></button>)}</nav> : null}
      </section>
    </div> : null}
  </>;
}

export default SupportWidget;

