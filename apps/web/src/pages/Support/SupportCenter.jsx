import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  Bug,
  ChevronDown,
  Coins,
  CreditCard,
  Headset,
  LockKeyhole,
  MessageCircle,
  Search,
  Shield,
  Sparkles,
  UserCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";

const inputClassName =
  "w-full rounded-xl border border-white/15 bg-[#0C1424] px-3 py-2.5 text-sm text-white outline-none placeholder:text-[#8E98AA] focus:border-[#D4AF37]/70";

const supportCategories = [
  { id: "account", label: "Account & Verification", icon: UserCheck },
  { id: "deposits", label: "Deposits & Withdrawals", icon: Wallet },
  { id: "staking", label: "Staking & Rewards", icon: Coins },
  { id: "swap", label: "Token Swap", icon: Sparkles },
  { id: "security", label: "Security & 2FA", icon: Shield },
  { id: "p2p", label: "P2P & Marketplace", icon: CreditCard },
  { id: "referral", label: "Referral & Affiliate Program", icon: Users },
  { id: "bug", label: "Report a Bug", icon: Bug },
];

const faqItems = [
  {
    id: "faq-1",
    question: "How long does KYC verification take?",
    answer: "Most KYC submissions are reviewed within a few minutes. In rare cases, manual verification may take up to 24 hours.",
  },
  {
    id: "faq-2",
    question: "Why is my withdrawal pending?",
    answer:
      "Withdrawals may be pending due to network congestion, security review, or incomplete account verification. You can track status from Transactions.",
  },
  {
    id: "faq-3",
    question: "How do I enable 2FA?",
    answer: "Go to Settings > Security, choose Authenticator App, scan the QR code, then confirm with your 6-digit verification code.",
  },
  {
    id: "faq-4",
    question: "How does referral commission work?",
    answer: "Referral rewards are distributed based on eligible transactions completed by your invited users, according to the current program terms.",
  },
];

function SupportCenter({ request, onBack }) {
  const [search, setSearch] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [meta, setMeta] = useState(null);
  const [kb, setKb] = useState([]);
  const [loadingKb, setLoadingKb] = useState(false);
  const [ticketForm, setTicketForm] = useState({
    category: "Account & Verification",
    product: "",
    subject: "",
    description: "",
    attachment: null,
  });
  const [openFaqId, setOpenFaqId] = useState(faqItems[0].id);
  const [createdTicket, setCreatedTicket] = useState(null);
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const categories = useMemo(() => meta?.categories?.length ? meta.categories : supportCategories.map((item) => item.label), [meta]);

  useEffect(() => {
    let mounted = true;
    const loadSupport = async () => {
      setLoadingKb(true);
      try {
        const [metaResult, kbResult] = await Promise.allSettled([
          request("/api/v1/support/meta"),
          request(`/api/v1/support/knowledge-base?q=${encodeURIComponent(submittedSearch)}`),
        ]);
        if (!mounted) return;
        if (metaResult.status === "fulfilled") {
          const metaResponse = metaResult.value;
          setMeta(metaResponse?.data ?? metaResponse);
        }
        if (kbResult.status === "fulfilled") {
          const kbResponse = kbResult.value;
          const payload = kbResponse?.data?.data ?? kbResponse?.data ?? [];
          setKb(Array.isArray(payload) ? payload : []);
        } else {
          setKb([]);
        }
      } catch {
        if (mounted) setKb([]);
      } finally {
        if (mounted) setLoadingKb(false);
      }
    };
    if (request) void loadSupport();
    return () => {
      mounted = false;
    };
  }, [request, submittedSearch]);

  const handleInputChange = (field, value) => {
    setTicketForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmitTicket = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setSubmitError("");
    setCreatedTicket(null);
    try {
      const response = await request("/api/v1/support/tickets", {
        method: "POST",
        headers: { "Idempotency-Key": `support-${Date.now()}-${Math.random().toString(16).slice(2)}` },
        body: JSON.stringify({
          category: ticketForm.category,
          product: ticketForm.product || undefined,
          subject: ticketForm.subject,
          description: ticketForm.description,
          source: "WEB",
        }),
      });
      const ticket = response?.data ?? response;
      if (ticketForm.attachment && ticket?.id) {
        const form = new FormData();
        form.append("file", ticketForm.attachment);
        await request(`/api/v1/support/tickets/${ticket.id}/attachments`, {
          method: "POST",
          body: form,
        });
      }
      setCreatedTicket(ticket);
      setTicketForm({ category: categories[0] || "Other", product: "", subject: "", description: "", attachment: null });
    } catch (error) {
      setSubmitError(error?.message || "We could not submit your ticket. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#070B14] text-white">
      <div className="mx-auto w-full max-w-6xl px-4 pb-10 pt-5 sm:px-6 lg:px-8">
        <section className="rounded-2xl border border-[#D4AF37]/25 bg-gradient-to-br from-[#121A2A] via-[#0E1524] to-[#0A0F1D] p-5 shadow-[0_14px_34px_rgba(0,0,0,0.35)]">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold text-[#F8F1DE] sm:text-3xl">ExaEarn Support Center</h1>
              <p className="mt-1 text-sm text-[#D9DEE8]">Create a secure support ticket and track it from your account.</p>
            </div>
            <button
              type="button"
              onClick={onBack}
              className="rounded-xl border border-white/15 bg-[#111827] px-3 py-2 text-sm text-[#E6EAF2] hover:border-[#D4AF37]/60"
            >
              Back
            </button>
          </div>

          <form onSubmit={(event) => { event.preventDefault(); setSubmittedSearch(search); }} role="search" className="block">
            <span className="sr-only">Search help articles</span>
            <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-[#101827]/85 px-3 py-2">
              <Search className="h-4 w-4 text-[#D4AF37]" />
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search help articles..."
                className="w-full bg-transparent text-sm text-white placeholder:text-[#9CA3AF] outline-none"
              />
              <button type="submit" className="min-h-9 rounded-lg bg-white/5 px-3 text-xs text-slate-200">Search</button>
            </div>
          </form>
        </section>

        <section className="mt-5">
          <h2 className="mb-3 text-lg font-semibold text-[#F8F1DE]">Quick Help</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {supportCategories.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="group rounded-2xl border border-[#D4AF37]/20 bg-[#111827]/90 p-4 text-left transition-all duration-300 hover:-translate-y-0.5 hover:border-[#D4AF37]/65 hover:shadow-[0_0_0_1px_rgba(212,175,55,0.32),0_14px_24px_rgba(0,0,0,0.35)]"
                >
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#D4AF37]/25 bg-[#0D1524] text-[#D4AF37] transition group-hover:shadow-[0_0_16px_rgba(212,175,55,0.35)]">
                    <Icon className="h-5 w-5" />
                  </span>
                  <p className="mt-3 text-sm font-semibold leading-snug text-[#E8ECF3]">{item.label}</p>
                </button>
              );
            })}
          </div>
        </section>

        <section className="mt-5 rounded-2xl border border-white/10 bg-[#101827]/85 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-lg font-semibold text-[#F8F1DE]">Live Support</h3>
              <p className="mt-1 text-sm text-[#B8C0CF]">{meta?.live_chat?.message || "Live chat availability is shown from support operations."}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-[#22C55E]/30 bg-[#22C55E]/12 px-3 py-1 text-xs font-semibold text-[#9CF4BD]">
                <BadgeCheck className="h-3.5 w-3.5" />
                {meta?.live_chat?.status || "OFFLINE"}
              </span>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent("exaearn:support:open", { detail: { tab: "Messages" } }))}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#E7C96C] to-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#111827] shadow-[0_8px_20px_rgba(212,175,55,0.3)]"
              >
                <MessageCircle className="h-4 w-4" />
                Open Live Support
              </button>
            </div>
          </div>
        </section>

        <section className="mt-5 rounded-2xl border border-white/10 bg-[#101827]/85 p-5">
          <h3 className="mb-4 text-lg font-semibold text-[#F8F1DE]">Submit Ticket</h3>
          {createdTicket ? (
            <div className="mb-4 rounded-xl border border-[#22C55E]/25 bg-[#22C55E]/10 p-4">
              <p className="text-sm font-semibold text-[#BBF7D0]">Support request received</p>
              <p className="mt-1 text-sm text-[#D9DEE8]">Ticket {createdTicket.ticket_number} is now saved to your account.</p>
            </div>
          ) : null}
          {submitError ? (
            <div className="mb-4 rounded-xl border border-[#EF4444]/25 bg-[#EF4444]/10 p-4 text-sm text-[#FECACA]">{submitError}</div>
          ) : null}
          <form onSubmit={handleSubmitTicket} className="grid gap-3 sm:grid-cols-2">
            <Field label="Category">
              <select
                value={ticketForm.category}
                onChange={(event) => handleInputChange("category", event.target.value)}
                className={inputClassName}
              >
                {categories.map((item) => (
                  <option key={item} value={item} className="bg-[#0B1220]">
                    {item}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Product">
              <select
                value={ticketForm.product}
                onChange={(event) => handleInputChange("product", event.target.value)}
                className={inputClassName}
              >
                <option value="" className="bg-[#0B1220]">General</option>
                {["Wallet", "Spot", "Futures", "P2P", "Staking", "Gift Cards", "ExaCard", "ExaPay", "ExaAI"].map((item) => (
                  <option key={item} value={item.toUpperCase().replaceAll(" ", "_")} className="bg-[#0B1220]">{item}</option>
                ))}
              </select>
            </Field>
            <Field label="Subject" full>
              <input
                type="text"
                value={ticketForm.subject}
                onChange={(event) => handleInputChange("subject", event.target.value)}
                required
                className={inputClassName}
              />
            </Field>
            <Field label="Description" full>
              <textarea
                rows={5}
                value={ticketForm.description}
                onChange={(event) => handleInputChange("description", event.target.value)}
                required
                className={`${inputClassName} resize-none`}
              />
            </Field>
            <Field label="Upload screenshot" full>
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-white/20 bg-[#0C1424] px-3 py-3 text-sm text-[#C5CCDA] hover:border-[#D4AF37]/50">
                <span>{ticketForm.attachment?.name || "Click to upload evidence"}</span>
                <span className="rounded-lg border border-white/15 bg-[#111827] px-2 py-1 text-xs">Upload</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(event) => {
                    handleInputChange("attachment", event.target.files?.[0] || null);
                  }}
                />
              </label>
            </Field>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#E7C96C] to-[#D4AF37] px-4 py-3 text-sm font-semibold text-[#111827] shadow-[0_10px_24px_rgba(212,175,55,0.3)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? "Submitting..." : "Submit Ticket"}
              </button>
            </div>
          </form>
        </section>

        <section className="mt-5 rounded-2xl border border-white/10 bg-[#101827]/85 p-5">
          <h3 className="mb-3 text-lg font-semibold text-[#F8F1DE]">Frequently Asked Questions</h3>
          <div className="space-y-2">
            {(kb.length ? kb.map((article) => ({ id: article.id, question: article.title, answer: article.summary || "Open this article in the Help Center for details." })) : faqItems).map((item) => {
              const isOpen = openFaqId === item.id;
              return (
                <article
                  key={item.id}
                  className={`overflow-hidden rounded-xl border bg-[#0C1424]/80 transition ${
                    isOpen ? "border-[#D4AF37]/55" : "border-white/10"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqId((prev) => (prev === item.id ? "" : item.id))}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                  >
                    <span className="text-sm font-medium text-[#E6EAF2]">{item.question}</span>
                    <ChevronDown className={`h-4 w-4 text-[#D4AF37] transition ${isOpen ? "rotate-180" : ""}`} />
                  </button>
                  <div className={`grid transition-all duration-300 ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                    <div className="overflow-hidden">
                      <p className="px-4 pb-4 text-sm text-[#B8C0CF]">{item.answer}</p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="mt-5 rounded-2xl border border-[#EF4444]/35 bg-[#EF4444]/10 p-4">
          <p className="flex items-start gap-2 text-sm text-[#FECACA]">
            <LockKeyhole className="mt-0.5 h-4 w-4 text-[#F87171]" />
            ExaEarn will never ask for your private key or password.
          </p>
        </section>

        {loadingKb ? <p className="mt-3 text-xs text-[#9CA3AF]">Loading help articles...</p> : null}

        <footer className="mt-6 rounded-2xl border border-white/10 bg-[#0E1524]/90 p-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#B8C0CF]">
            <a href="#" className="hover:text-[#D4AF37]">Terms of Service</a>
            <a href="#" className="hover:text-[#D4AF37]">Privacy Policy</a>
            <a href="#" className="hover:text-[#D4AF37]">Security Center</a>
            <a href="#" className="hover:text-[#D4AF37]">Community</a>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <SocialChip label="Telegram" icon={MessageCircle} />
            <SocialChip label="Twitter/X" icon={X} />
            <SocialChip label="Discord" icon={Headset} />
          </div>
        </footer>
      </div>

    </main>
  );
}

function Field({ label, full = false, children }) {
  return (
    <label className={full ? "sm:col-span-2" : ""}>
      <span className="mb-1.5 block text-xs font-medium text-[#D5DBE8]">{label}</span>
      {children}
    </label>
  );
}

function SocialChip({ label, icon: Icon }) {
  return (
    <a
      href="#"
      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#111827] px-2.5 py-1.5 text-xs text-[#D5DBE8] hover:border-[#D4AF37]/55 hover:text-[#F8F1DE]"
    >
      <Icon className="h-3.5 w-3.5 text-[#D4AF37]" />
      {label}
    </a>
  );
}

export default SupportCenter;

