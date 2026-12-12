import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  CircleDollarSign,
  Gift,
  Info,
  Search,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { tx } from "./i18n";
import "./styles/rewards.css";

type PublicRewardsPageProps = {
  apiBaseUrl: string;
  appUrl: (path: string) => string;
};

type RewardActivity = {
  activity_type: string;
  reward_rate: string;
  daily_limit: string;
  status: string;
  mode: string;
  min_activity_value: string;
};

type ActivityView = RewardActivity & {
  title: string;
  description: string;
  category: string;
  icon: ReactNode;
};

function extractActivities(payload: unknown): RewardActivity[] {
  if (!payload || typeof payload !== "object") return [];
  const data = (payload as { data?: unknown }).data;
  if (!data || typeof data !== "object") return [];
  const activities = (data as { activities?: unknown }).activities;
  return Array.isArray(activities) ? activities as RewardActivity[] : [];
}

const activityCopy: Record<string, { title: string; description: string; category: string }> = {
  trade_volume: { title: "Trading Volume", description: "Eligible trading activity can earn configured ExaPoints.", category: "Trading" },
  referral_activity: { title: "Referral Activity", description: "Eligible referral activity can earn configured ExaPoints.", category: "Referrals" },
  staking_participation: { title: "Staking Participation", description: "Eligible staking activity can earn configured ExaPoints.", category: "Trading" },
  education_completion: { title: "Education Completion", description: "Complete an eligible learning activity to earn configured ExaPoints.", category: "Learning" },
  sports_competition: { title: "Sports Competition", description: "Eligible sports competition activity may earn configured ExaPoints.", category: "Special Events" },
  sports_sponsorship_milestone: { title: "Sports Sponsorship Milestone", description: "Eligible sponsorship milestones may earn configured ExaPoints.", category: "Special Events" },
  sports_community_vote: { title: "Sports Community Vote", description: "Eligible community voting activity may earn configured ExaPoints.", category: "Special Events" },
  game_reward: { title: "Game Reward", description: "Eligible game activity may earn configured ExaPoints.", category: "Special Events" },
  agriculture_reward: { title: "Agriculture Reward", description: "Eligible agriculture activity may earn configured ExaPoints.", category: "Special Events" },
  daily_check_in: { title: "Daily Check-In", description: "A verified daily check-in can earn the configured ExaPoints reward.", category: "Daily Tasks" },
};

function activityIcon(category: string) {
  if (category === "Trading") return <CircleDollarSign size={19}/>;
  if (category === "Referrals") return <Users size={19}/>;
  if (category === "Learning") return <BookOpen size={19}/>;
  if (category === "Daily Tasks") return <Zap size={19}/>;
  return <Sparkles size={19}/>;
}

function SectionHeading({ eyebrow, title, copy, action }: { eyebrow: string; title: string; copy: string; action?: ReactNode }) {
  return (
    <div className="rewards-section-heading">
      <div>
        <span>{tx(eyebrow)}</span>
        <h2>{tx(title)}</h2>
        <p>{tx(copy)}</p>
      </div>
      {action ? <div className="rewards-section-action">{action}</div> : null}
    </div>
  );
}

function RewardIllustration() {
  return (
    <div className="rewards-illustration" aria-label={tx("ExaEarn rewards product demonstration")}>
      <svg viewBox="0 0 520 320" role="img" aria-label={tx("Metallic reward gift box with coins and achievement tokens")}>
        <defs>
          <linearGradient id="rewardGold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#F1D08A"/>
            <stop offset=".48" stopColor="#C79B43"/>
            <stop offset="1" stopColor="#785622"/>
          </linearGradient>
          <linearGradient id="rewardCoin" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#E8C86F"/>
            <stop offset="1" stopColor="#9A742F"/>
          </linearGradient>
        </defs>
        <ellipse cx="260" cy="286" rx="154" ry="18" fill="#151F30"/>
        <circle cx="260" cy="166" r="126" fill="none" stroke="#253247" strokeDasharray="4 7"/>
        <circle cx="260" cy="166" r="94" fill="none" stroke="#6F8FAF" strokeOpacity=".25"/>
        <g transform="rotate(-18 112 92)">
          <ellipse cx="112" cy="92" rx="34" ry="42" fill="#94702F" stroke="#E8B94F" strokeWidth="2"/>
          <ellipse cx="107" cy="89" rx="27" ry="35" fill="url(#rewardCoin)" stroke="#F1D08A"/>
          <text x="107" y="98" fill="#5B421D" fontSize="30" fontWeight="800" textAnchor="middle">₿</text>
        </g>
        <g transform="rotate(16 420 78)">
          <ellipse cx="420" cy="78" rx="27" ry="36" fill="url(#rewardGold)" stroke="#E8B94F" strokeWidth="2"/>
          <text x="420" y="87" fill="#5B421D" fontSize="24" fontWeight="800" textAnchor="middle">E</text>
        </g>
        <path d="M142 181L250 142L389 181L280 220Z" fill="#F1D08A" stroke="#C79B43"/>
        <path d="M142 181L280 220V286L142 247Z" fill="#94702F" stroke="#E8B94F"/>
        <path d="M280 220L389 181V247L280 286Z" fill="url(#rewardGold)" stroke="#E8B94F"/>
        <path d="M194 162L316 200L316 276" fill="none" stroke="#E8B94F" strokeWidth="14"/>
        <path d="M218 216V268" stroke="#D2AE61" strokeWidth="14"/>
        <path d="M249 143C176 82 201 39 244 96L249 143C291 44 349 75 249 143Z" fill="none" stroke="#E8B94F" strokeWidth="11"/>
        <g transform="translate(390 205)">
          <rect width="92" height="54" rx="8" fill="#151F30" stroke="#253247"/>
          <text x="46" y="21" fill="#A6B3C6" fontSize="10" textAnchor="middle" letterSpacing="2">REWARD</text>
          <text x="46" y="40" fill="#E8B94F" fontSize="12" fontWeight="800" textAnchor="middle">CONFIGURED</text>
        </g>
        <path d="M90 185H68M79 174V196M445 154H468M456 143V165M155 51H178M166 40V62" stroke="#E8B94F" strokeWidth="3"/>
      </svg>
      <small>{tx("Product demonstration")}</small>
    </div>
  );
}

export default function PublicRewardsPage({ apiBaseUrl, appUrl }: PublicRewardsPageProps) {
  const [activities, setActivities] = useState<RewardActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All Tasks");
  const [activeSection, setActiveSection] = useState("overview");
  const [selectedActivity, setSelectedActivity] = useState<ActivityView | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const base = apiBaseUrl.replace(/\/+$/, "");
        const response = await fetch(`${base}/api/v1/rewards/activities`, {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Reward activity catalogue unavailable");
        const rows = extractActivities(await response.json());
        if (active) setActivities(rows);
      } catch (loadError) {
        if (active && !(loadError instanceof DOMException && loadError.name === "AbortError")) {
          setActivities([]);
          setError("Reward activity information is temporarily unavailable.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [apiBaseUrl]);

  useEffect(() => {
    if (!selectedActivity) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedActivity(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [selectedActivity]);

  useEffect(() => {
    const sections = ["overview", "welcome", "tasks", "trading", "referrals", "campaigns", "faqs"]
      .map((id) => document.getElementById(id))
      .filter((section): section is HTMLElement => Boolean(section));
    if (!sections.length || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (visible?.target.id) setActiveSection(visible.target.id);
    }, { rootMargin: "-20% 0px -65% 0px", threshold: [0.1, 0.25, 0.5] });
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  const activityViews = useMemo<ActivityView[]>(() => activities.map((activity) => {
    const copy = activityCopy[activity.activity_type] || {
      title: activity.activity_type.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
      description: "Configured reward activity.",
      category: "Special Events",
    };
    return {
      ...activity,
      ...copy,
      icon: activityIcon(copy.category),
    };
  }), [activities]);

  const activeActivities = activityViews.filter((item) => item.status === "active");
  const categories = ["All Tasks", "Daily Tasks", "Trading", "Learning", "Referrals", "Special Events"];
  const filteredActivities = activityViews.filter((item) => {
    const matchesCategory = category === "All Tasks" || item.category === category;
    const search = query.trim().toLocaleLowerCase();
    const matchesSearch = !search || `${item.title} ${item.description} ${item.activity_type}`.toLocaleLowerCase().includes(search);
    return matchesCategory && matchesSearch;
  });

  const authUrl = (action: string, activityType = "") => {
    const params = new URLSearchParams({ returnTo: "/rewards", action });
    if (activityType) params.set("activity", activityType);
    return appUrl(`/login?${params.toString()}`);
  };

  const scrollTo = (id: string) => {
    setActiveSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  const rewardValue = (activity: RewardActivity) => activity.mode === "fixed"
    ? `${activity.reward_rate} ExaPoints`
    : `${activity.reward_rate} × eligible activity`;

  return (
    <div className="rewards-page">
      <nav className="rewards-product-nav" aria-label={tx("ExaEarn Rewards products")}>
        {[
          ["overview", "Overview"],
          ["welcome", "Welcome Rewards"],
          ["tasks", "Task Center"],
          ["trading", "Trading Rewards"],
          ["referrals", "Referral Rewards"],
          ["campaigns", "Campaigns"],
          ["faqs", "FAQs"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={activeSection === id ? "active" : ""}
            aria-current={activeSection === id ? "page" : undefined}
            onClick={() => scrollTo(id)}
          >
            {tx(label)}
          </button>
        ))}
      </nav>

      <section className="rewards-hero" id="overview">
        <div>
          <span>{tx("EXAEARN REWARDS HUB")}</span>
          <h1>{tx("More Opportunities. More Rewards.")}</h1>
          <p>{tx("Discover eligible campaigns, complete verified activities and unlock rewarding opportunities across the ExaEarn ecosystem.")}</p>
          <div>
            <a href="#tasks" onClick={(event) => { event.preventDefault(); scrollTo("tasks"); }}>{tx("Explore Rewards")}<ArrowRight size={16}/></a>
            <a href={authUrl("signin")}>{tx("Sign In")}</a>
          </div>
          <a className="rewards-create-link" href={appUrl("/register")}>{tx("New to ExaEarn? Create an Account")}</a>
        </div>
        <RewardIllustration/>
      </section>

      <section className="rewards-stats" aria-label={tx("Rewards availability")}>
        {[
          ["Available Campaigns", "—"],
          ["Active Reward Opportunities", loading ? "—" : String(activeActivities.length)],
          ["Rewards Distributed", "—"],
          ["Participating Users", "—"],
        ].map(([label, value]) => <article key={label}><strong>{value}</strong><span>{tx(label)}</span></article>)}
      </section>

      <section className="rewards-featured" id="campaigns">
        <SectionHeading
          eyebrow="FEATURED REWARDS"
          title="Featured Rewards"
          copy="Configuration-backed reward opportunities currently published by the reward service."
          action={<button type="button" className="rewards-view-all" onClick={() => scrollTo("tasks")}>{tx("View All")}<ArrowRight size={14}/></button>}
        />
        {loading ? <p className="rewards-state">{tx("Loading reward activity…")}</p> : error ? <p className="rewards-state is-error">{tx(error)}</p> : activeActivities.length === 0 ? <p className="rewards-state">{tx("No active reward opportunities are currently published.")}</p> : (
          <div>
            {activeActivities.slice(0, 3).map((activity) => (
              <article key={activity.activity_type}>
                <span className="rewards-feature-icon">{activity.icon}</span>
                <small>{tx("CONFIGURATION-BACKED")}</small>
                <h3>{tx(activity.title)}</h3>
                <p>{tx(activity.description)}</p>
                <strong>{tx(rewardValue(activity))}</strong>
                <div><span>{tx("Minimum activity")}: {activity.min_activity_value}</span><span>{tx("Daily limit")}: {activity.daily_limit}</span></div>
                <button type="button" onClick={() => setSelectedActivity(activity)}>{tx("View Details")}<ArrowRight size={14}/></button>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="rewards-welcome" id="welcome">
        <SectionHeading eyebrow="WELCOME REWARDS" title="Start Your ExaEarn Journey With Rewards" copy="Welcome rewards are shown only when a verified campaign is published by the backend."/>
        <div className="rewards-unavailable">
          <Gift size={24}/>
          <div><strong>{tx("No verified welcome campaign is currently published")}</strong><p>{tx("The public reward service does not expose a configured welcome bonus, so no reward amount or eligibility claim is displayed.")}</p></div>
        </div>
      </section>

      <section className="rewards-task-center" id="tasks">
        <SectionHeading eyebrow="TASK CENTER" title="Complete Tasks. Unlock Rewards." copy="Search and filter the verified activity catalogue. Eligibility and completion are checked by the backend."/>
        <div className="rewards-task-tools">
          <label><Search size={16}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tx("Search reward activities")}/></label>
          <div>{categories.map((item) => <button key={item} type="button" className={category === item ? "active" : ""} onClick={() => setCategory(item)}>{tx(item)}</button>)}</div>
        </div>
        {loading ? <p className="rewards-state">{tx("Loading reward activity…")}</p> : error ? <p className="rewards-state is-error">{tx(error)}</p> : filteredActivities.length === 0 ? <p className="rewards-state">{tx("No reward activities match the selected filters.")}</p> : (
          <div className="rewards-task-grid">
            {filteredActivities.map((activity) => (
              <article key={activity.activity_type}>
                <span>{activity.icon}</span>
                <small>{tx(activity.category)}</small>
                <h3>{tx(activity.title)}</h3>
                <p>{tx(activity.description)}</p>
                <strong>{tx(rewardValue(activity))}</strong>
                <div><span>{tx("Minimum")}: {activity.min_activity_value}</span><span>{tx("Status")}: {activity.status}</span></div>
                <button type="button" onClick={() => setSelectedActivity(activity)}>{tx("View Task")}<ArrowRight size={14}/></button>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="rewards-campaigns">
        <SectionHeading eyebrow="ACTIVE CAMPAIGNS" title="Explore Active Campaigns" copy="The public campaign marketplace is unavailable until a verified campaign endpoint is published."/>
        <div className="rewards-unavailable">
          <Info size={24}/>
          <div><strong>{tx("No verified campaign catalogue is available")}</strong><p>{tx("Campaign dates, reward pools, country eligibility and countdowns are intentionally hidden until supplied by an approved backend service.")}</p></div>
        </div>
      </section>

      <section className="rewards-check-in">
        <SectionHeading eyebrow="DAILY CHECK-IN" title="A Verified Daily Reward Activity" copy="The existing reward engine supports a daily check-in. Availability and duplicate protection are enforced by the backend."/>
        {activeActivities.find((item) => item.activity_type === "daily_check_in") ? (
          <div className="rewards-calendar">
            {Array.from({ length: 7 }, (_, index) => <article key={index}><span>{tx(`Day ${index + 1}`)}</span><strong>{activeActivities.find((item) => item.activity_type === "daily_check_in")?.reward_rate} XP</strong><small>{tx("Configured reward")}</small></article>)}
            <a href={authUrl("check-in")}>{tx("Sign In to Check In")}<ArrowRight size={15}/></a>
          </div>
        ) : <p className="rewards-state">{tx("Daily check-in is not currently active.")}</p>}
      </section>

      <section className="rewards-trading" id="trading">
        <SectionHeading eyebrow="TRADING REWARDS" title="Unlock Rewards Through Eligible Trading Activities" copy="Only verified reward activity configurations are shown. Trading fees, market risk and losses may exceed promotional rewards."/>
        <div>
          {activeActivities.filter((item) => item.category === "Trading").map((activity) => (
            <article key={activity.activity_type}><span>{activity.icon}</span><h3>{tx(activity.title)}</h3><p>{tx(activity.description)}</p><strong>{tx(rewardValue(activity))}</strong><button type="button" onClick={() => setSelectedActivity(activity)}>{tx("View Activity")}<ArrowRight size={14}/></button></article>
          ))}
          {!activeActivities.some((item) => item.category === "Trading") ? <p className="rewards-state">{tx("No active trading reward activity is currently published.")}</p> : null}
        </div>
      </section>

      <section className="rewards-referrals" id="referrals">
        <SectionHeading eyebrow="REFERRAL & AFFILIATE" title="Grow Together. Earn Together." copy="The existing reward engine exposes referral activity. Commission rates, private statistics and guaranteed income are not shown."/>
        <div>
          <article><Users size={24}/><h3>{tx("Referral activity")}</h3><p>{tx("Eligible referral activity is verified by the backend and can earn configured ExaPoints.")}</p><a href={authUrl("referral")}>{tx("Start Referring")}<ArrowRight size={15}/></a></article>
          <article><Trophy size={24}/><h3>{tx("Affiliate programme")}</h3><p>{tx("Use the authenticated affiliate interface for programme terms and account-specific tools.")}</p><a href={appUrl("/referral")}>{tx("Explore Affiliate Programme")}<ArrowRight size={15}/></a></article>
        </div>
      </section>

      <section className="rewards-categories">
        <SectionHeading eyebrow="REWARD TYPES" title="Supported Reward Categories" copy="The current engine issues ExaPoints. Restricted vouchers and withdrawable token rewards are not claimed without backend support."/>
        <div>
          <article><Sparkles size={20}/><h3>{tx("ExaPoints")}</h3><p>{tx("Configured reward points issued by the verified reward engine.")}</p></article>
          <article><CircleDollarSign size={20}/><h3>{tx("Trading activity")}</h3><p>{tx("Formula-based rewards for eligible trading volume.")}</p></article>
          <article><BookOpen size={20}/><h3>{tx("Learning rewards")}</h3><p>{tx("Fixed rewards for eligible education completion.")}</p></article>
          <article><ShieldCheck size={20}/><h3>{tx("Restricted rewards")}</h3><p>{tx("Vouchers, credits and promotional bonuses require a separately published redemption configuration.")}</p></article>
        </div>
      </section>

      <section className="rewards-dashboard">
        <SectionHeading eyebrow="MY REWARDS" title="Track Your Rewards in One Place" copy="This is a product demonstration. No personal reward information is displayed."/>
        <div>
          <article><header><span>{tx("Rewards overview")}</span><small>{tx("Illustrative")}</small></header><div><span>{tx("Total rewards")}</span><strong>•••• XP</strong></div><div><span>{tx("Available")}</span><strong>•••• XP</strong></div><div><span>{tx("Pending")}</span><strong>•••• XP</strong></div><div><span>{tx("Claimed")}</span><strong>•••• XP</strong></div></article>
          <article><h3>{tx("Reward history")}</h3><p>{tx("Task progress, reward vouchers and account history appear only after authentication.")}</p><a href={authUrl("mine")}>{tx("View My Rewards")}<ArrowRight size={15}/></a></article>
        </div>
      </section>

      <section className="rewards-how">
        <SectionHeading eyebrow="HOW IT WORKS" title="How ExaEarn Rewards Works" copy="Complete eligible activities and let the backend verify every reward decision."/>
        <div>
          {[
            ["01", "Discover Opportunities", "Explore verified activities and reward programmes."],
            ["02", "Participate", "Complete eligible actions according to the conditions."],
            ["03", "Unlock Rewards", "Receive eligible rewards through your ExaEarn account."],
          ].map(([step, title, copy]) => <article key={step}><span>{step}</span><h3>{tx(title)}</h3><p>{tx(copy)}</p></article>)}
        </div>
      </section>

      <section className="rewards-ecosystem">
        <SectionHeading eyebrow="REWARDS ECOSYSTEM" title="More Ways to Be Rewarded" copy="Only services with a configured reward activity are shown as active."/>
        <div>
          {[
            ["Spot Trading", activeActivities.some((item) => item.activity_type === "trade_volume")],
            ["ExaAI", false],
            ["Earn", activeActivities.some((item) => item.activity_type === "staking_participation")],
            ["P2P", false],
            ["ExaPay", false],
            ["ExaCard", false],
            ["Gift Cards", false],
            ["ExaSkills", activeActivities.some((item) => item.activity_type === "education_completion")],
            ["Affiliate", activeActivities.some((item) => item.activity_type === "referral_activity")],
            ["EXA Token", false],
          ].map(([title, active]) => <article key={String(title)} className={active ? "is-active" : ""}><span>{active ? <Check size={16}/> : <Info size={16}/>}</span><strong>{tx(String(title))}</strong><small>{active ? tx("Configured activity") : tx("No published activity")}</small></article>)}
        </div>
      </section>

      <section className="rewards-faq" id="faqs">
        <SectionHeading eyebrow="FAQ" title="Frequently Asked Questions" copy="Answers reflect the current reward engine and published configuration."/>
        <div>
          {[
            ["What is ExaEarn Rewards Hub?", "It is a public overview of verified reward activities and account-based reward functionality."],
            ["How do I earn rewards?", "Complete eligible backend-verifiable activities and sign in to an account where the activity is available."],
            ["How do welcome rewards work?", "No welcome campaign is currently published by the public reward service."],
            ["How do I participate in campaigns?", "Campaign participation requires a published campaign and authenticated account eligibility."],
            ["How do I claim my rewards?", "Eligible rewards are issued through the authenticated reward engine. Claim availability depends on the activity."],
            ["Can rewards be withdrawn?", "The current engine issues ExaPoints. Withdrawable token distribution is disabled."],
            ["What are reward vouchers?", "Voucher functionality requires separately published redemption configuration."],
            ["When will my rewards be distributed?", "Distribution timing depends on the verified activity and server-side processing."],
            ["Do rewards expire?", "Expiry depends on the published programme terms and is not assumed here."],
            ["How does the referral programme work?", "Referral activity is verified by the backend. Account-specific programme terms are available after authentication."],
            ["Why am I not eligible for a campaign?", "Eligibility can depend on account verification, activity thresholds, country, risk controls and campaign terms."],
            ["Where can I view my reward history?", "Authenticated reward history is available through the ExaEarn Rewards dashboard."],
          ].map(([question, answer]) => <details key={question}><summary>{tx(question)}<ChevronDown size={16}/></summary><p>{tx(answer)}</p></details>)}
        </div>
      </section>

      <section className="rewards-final">
        <div><span>{tx("YOUR NEXT REWARD")}</span><h2>{tx("Your Next Reward Starts Here")}</h2><p>{tx("Discover rewarding opportunities across the ExaEarn ecosystem.")}</p><small>{tx("Rewards are subject to eligibility, programme terms and backend verification.")}</small></div>
        <div><a href={appUrl("/register")}>{tx("Create an Account")}<ArrowRight size={15}/></a><a href={authUrl("signin")}>{tx("Sign In")}</a></div>
      </section>

      {selectedActivity ? (
        <div className="rewards-modal-backdrop" role="presentation" onMouseDown={() => setSelectedActivity(null)}>
          <section role="dialog" aria-modal="true" aria-labelledby="reward-detail-title" onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" aria-label={tx("Close details")} onClick={() => setSelectedActivity(null)}>×</button>
            <span>{tx("REWARD ACTIVITY")}</span>
            <h2 id="reward-detail-title">{tx(selectedActivity.title)}</h2>
            <p>{tx(selectedActivity.description)}</p>
            <dl><div><dt>{tx("Reward")}</dt><dd>{tx(rewardValue(selectedActivity))}</dd></div><div><dt>{tx("Minimum activity")}</dt><dd>{selectedActivity.min_activity_value}</dd></div><div><dt>{tx("Daily limit")}</dt><dd>{selectedActivity.daily_limit}</dd></div><div><dt>{tx("Status")}</dt><dd>{selectedActivity.status}</dd></div></dl>
            <a href={authUrl("participate", selectedActivity.activity_type)}>{tx("Sign In to Participate")}<ArrowRight size={15}/></a>
          </section>
        </div>
      ) : null}
    </div>
  );
}
