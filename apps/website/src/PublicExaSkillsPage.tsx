import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Award,
  Blocks,
  BrainCircuit,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  Clock3,
  Code2,
  GraduationCap,
  Layers3,
  Megaphone,
  Palette,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import "./styles/public-exaskills.css";

type PublicExaSkillsPageProps = {
  apiBaseUrl: string;
  appUrl: (path: string) => string;
  routePath: string;
};

type Category = {
  id: number;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  sort_order?: number;
};

type Course = {
  id: number;
  title: string;
  slug: string;
  description?: string;
  thumbnail_url?: string;
  instructor_name?: string;
  difficulty?: string;
  language?: string;
  duration?: number;
  price?: string | number;
  settlement_asset?: string;
  credential_available?: boolean;
  published_at?: string;
  category?: Category;
  lessons?: Array<{ id: number; title: string; duration_seconds?: number }>;
};

type HomePayload = {
  summary?: Record<string, number>;
  categories?: Category[];
  featured_courses?: Course[];
  challenges?: unknown[];
  opportunities?: unknown[];
  supported?: Record<string, boolean>;
};

type CatalogPayload = {
  data?: Course[] | { data?: Course[] };
};

function normalizeCourses(payload: CatalogPayload): Course[] {
  const data = payload.data;
  if (Array.isArray(data)) return data;
  if (data && "data" in data && Array.isArray(data.data)) return data.data;
  return [];
}

function formatPrice(course: Course) {
  const price = Number(course.price || 0);
  if (!Number.isFinite(price) || price <= 0) return "Free";
  return `${price.toLocaleString("en-US", { maximumFractionDigits: 8 })} ${course.settlement_asset || "USDT"}`;
}

function formatDuration(minutes?: number) {
  if (!minutes || minutes <= 0) return "Duration not published";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}

function categoryIcon(category?: Category): ReactNode {
  const slug = category?.slug?.toLowerCase() || "";
  if (slug.includes("block")) return <Blocks size={20} />;
  if (slug.includes("ai") || slug.includes("artificial")) return <BrainCircuit size={20} />;
  if (slug.includes("software") || slug.includes("develop")) return <Code2 size={20} />;
  if (slug.includes("data")) return <ChartNoAxesCombined size={20} />;
  if (slug.includes("market")) return <Megaphone size={20} />;
  if (slug.includes("business")) return <BriefcaseBusiness size={20} />;
  if (slug.includes("design")) return <Palette size={20} />;
  if (slug.includes("security")) return <ShieldCheck size={20} />;
  return <GraduationCap size={20} />;
}

export default function PublicExaSkillsPage({ apiBaseUrl, appUrl, routePath }: PublicExaSkillsPageProps) {
  const [home, setHome] = useState<HomePayload>({});
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [price, setPrice] = useState("");
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [credential, setCredential] = useState("");
  const [credentialResult, setCredentialResult] = useState("");

  const loadCatalogue = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const [homeResponse, coursesResponse] = await Promise.all([
        fetch(`${apiBaseUrl}/api/exaskills/home`, { headers: { Accept: "application/json" }, signal }),
        fetch(`${apiBaseUrl}/api/exaskills/courses?per_page=50`, { headers: { Accept: "application/json" }, signal }),
      ]);
      if (!homeResponse.ok || !coursesResponse.ok) throw new Error("ExaSkills catalogue is unavailable.");
      const homePayload = await homeResponse.json();
      const coursesPayload = await coursesResponse.json();
      setHome(homePayload.data || {});
      setCourses(normalizeCourses(coursesPayload));
    } catch (loadError) {
      if (loadError instanceof DOMException && loadError.name === "AbortError") return;
      setError(loadError instanceof Error ? loadError.message : "ExaSkills catalogue is unavailable.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [apiBaseUrl]);

  useEffect(() => {
    const controller = new AbortController();
    void loadCatalogue(controller.signal);
    return () => controller.abort();
  }, [loadCatalogue]);

  useEffect(() => {
    const slug = routePath.startsWith("/exaskills/")
      ? routePath.slice("/exaskills/".length)
      : "";
    if (!slug) {
      setSelectedCourse(null);
      return;
    }
    const match = courses.find((course) => course.slug === slug);
    if (match) setSelectedCourse(match);
  }, [courses, routePath]);

  const categories = useMemo(() => {
    const fromHome = Array.isArray(home.categories) ? home.categories : [];
    if (fromHome.length) return fromHome;
    const deduplicated = new Map<string, Category>();
    courses.forEach((course) => {
      if (course.category?.slug && !deduplicated.has(course.category.slug)) {
        deduplicated.set(course.category.slug, course.category);
      }
    });
    return Array.from(deduplicated.values());
  }, [courses, home.categories]);

  const filteredCourses = useMemo(() => courses.filter((course) => {
    const term = search.trim().toLowerCase();
    const matchesSearch = !term || `${course.title || ""} ${course.description || ""} ${course.instructor_name || ""}`.toLowerCase().includes(term);
    const matchesCategory = !category || course.category?.slug === category;
    const matchesDifficulty = !difficulty || course.difficulty?.toLowerCase() === difficulty;
    const numericPrice = Number(course.price || 0);
    const matchesPrice = !price || (price === "free" ? numericPrice <= 0 : numericPrice > 0);
    return matchesSearch && matchesCategory && matchesDifficulty && matchesPrice;
  }), [courses, search, category, difficulty, price]);

  async function verifyCredential() {
    const reference = credential.trim();
    if (!reference) {
      setCredentialResult("Enter a certificate verification reference.");
      return;
    }
    setCredentialResult("Checking...");
    try {
      const response = await fetch(`${apiBaseUrl}/api/exaskills/verify/${encodeURIComponent(reference)}`, { headers: { Accept: "application/json" } });
      const payload = await response.json();
      setCredentialResult(response.ok ? "Credential verified." : (payload.message || "Credential not found."));
    } catch {
      setCredentialResult("The verification service is temporarily unavailable.");
    }
  }

  function openCourse(course: Course) {
    window.history.pushState({}, "", `/exaskills/${course.slug}`);
    setSelectedCourse(course);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function closeCourse() {
    window.history.pushState({}, "", "/exaskills");
    setSelectedCourse(null);
  }

  const authUrl = appUrl(`/login?${new URLSearchParams({ returnTo: "/exaskills" }).toString()}`);
  const dashboardUrl = appUrl("/exaskills");

  if (selectedCourse) {
    const courseAuthUrl = appUrl(`/login?${new URLSearchParams({ returnTo: `/exaskills/${selectedCourse.slug}`, course: selectedCourse.slug, mode: "education" }).toString()}`);
    return (
      <div className="skills-public">
        <section className="skills-course-detail">
          <div className="skills-container">
            <button type="button" className="skills-back" onClick={closeCourse}><X size={15} /> Back to courses</button>
            <div className="skills-course-detail-grid">
              <div>
                <div className="skills-eyebrow">{selectedCourse.category?.name || "EXASKILLS COURSE"}</div>
                <h1>{selectedCourse.title}</h1>
                <p className="skills-detail-description">{selectedCourse.description || "Course description not published."}</p>
                <div className="skills-detail-meta">
                  <span><GraduationCap size={15} /> {selectedCourse.instructor_name || "Instructor not published"}</span>
                  <span><Layers3 size={15} /> {selectedCourse.difficulty || "Level not published"}</span>
                  <span><Clock3 size={15} /> {formatDuration(selectedCourse.duration)}</span>
                </div>
                <div className="skills-detail-panel">
                  <h2>Course curriculum</h2>
                  {selectedCourse.lessons?.length ? (
                    <div className="skills-curriculum">
                      {selectedCourse.lessons.map((lesson, index) => (
                        <div key={lesson.id}><span>{String(index + 1).padStart(2, "0")}</span><strong>{lesson.title}</strong></div>
                      ))}
                    </div>
                  ) : <p>No published lesson breakdown is available.</p>}
                </div>
              </div>
              <aside className="skills-enrollment-card">
                <div className="skills-course-thumb">{categoryIcon(selectedCourse.category)}<span>{selectedCourse.category?.name || "ExaSkills"}</span></div>
                <div className="skills-enrollment-price"><span>Course price</span><strong>{formatPrice(selectedCourse)}</strong></div>
                <div className="skills-enrollment-row"><span>Total duration</span><strong>{formatDuration(selectedCourse.duration)}</strong></div>
                <div className="skills-enrollment-row"><span>Lessons</span><strong>{selectedCourse.lessons?.length ?? "Not published"}</strong></div>
                <div className="skills-enrollment-row"><span>Certificate</span><strong>{selectedCourse.credential_available ? "Available" : "Not published"}</strong></div>
                <a className="skills-button skills-button--gold" href={courseAuthUrl}>{Number(selectedCourse.price || 0) > 0 ? "Enroll Now" : "Start Learning"} <ArrowRight size={16} /></a>
                <p>Enrollment requires sign-in. No payment or account action occurs on this public page.</p>
              </aside>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="skills-public">
      <nav className="skills-product-nav" aria-label="ExaSkills navigation">
        <div className="skills-container skills-product-nav__inner">
          <a className="is-active" href="#overview">Overview</a>
          <a href="#courses">Explore Courses</a>
          <a href="#learning-paths">Learning Paths</a>
          <a href="#certifications">Certifications</a>
          <a href="#instructors">Instructors</a>
          <a href="#opportunities">Opportunities</a>
          <a href="#faqs">FAQs</a>
        </div>
      </nav>

      <section className="skills-hero" id="overview">
        <div className="skills-container skills-hero-grid">
          <div>
            <div className="skills-eyebrow"><span /> EXASKILLS — LEARN. BUILD. GROW.</div>
            <h1>Build Your Skills.<br /><em>Shape Your Future.</em></h1>
            <p>Discover practical learning experiences, develop valuable digital skills and explore professional opportunities through the ExaEarn ecosystem.</p>
            <div className="skills-hero-actions">
              <a className="skills-button skills-button--gold" href="#courses">Explore Courses <ArrowRight size={16} /></a>
              <a className="skills-button skills-button--outline" href={appUrl(`/login?${new URLSearchParams({ returnTo: "/exaskills/instructor" }).toString()}`)}>Become an Instructor</a>
            </div>
            <label className="skills-search">
              <Search size={16} />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search courses, skills and learning paths" />
            </label>
            <div className="skills-suggestions">{["Blockchain", "Artificial Intelligence", "Software Development", "Digital Marketing"].map((item) => <button type="button" key={item} onClick={() => setSearch(item)}>{item}</button>)}</div>
          </div>
          <div className="skills-learning-preview" role="img" aria-label="ExaSkills learning dashboard demonstration">
            <div className="skills-laptop">
              <div className="skills-laptop-bar"><span>EXASKILLS</span><small>LEARNING DEMO</small></div>
              <div className="skills-laptop-grid">
                <aside><strong>My Courses</strong><span>Continue</span><span>Certificates</span><span>Assessments</span></aside>
                <main><div className="skills-player"><span><Layers3 size={24} /></span><i /></div><strong>Course progress</strong><div className="skills-progress"><i /></div></main>
              </div>
            </div>
            <div className="skills-certificate"><Award size={19} /><span><strong>Certificate</strong><small>Illustrative</small></span></div>
          </div>
        </div>
      </section>

      <section className="skills-stats">
        <div className="skills-container skills-stats-grid">
          <div><span>Available Courses</span><strong>{loading ? "Checking…" : home.summary?.published_courses ?? "Unavailable"}</strong></div>
          <div><span>Registered Learners</span><strong>{loading ? "Checking…" : home.summary?.active_learners ?? "Unavailable"}</strong></div>
          <div><span>Verified Instructors</span><strong>Unavailable</strong></div>
          <div><span>Certificates Issued</span><strong>Unavailable</strong></div>
        </div>
      </section>

      <section className="skills-section" id="learning-categories">
        <div className="skills-container">
          <div className="skills-section-heading"><div><span>LEARNING CATEGORIES</span><h2>Explore Skills That Shape the Future</h2><p>Categories come only from the active ExaSkills catalogue.</p></div></div>
          {loading ? <div className="skills-category-grid">{[1,2,3,4].map((item) => <div className="skills-skeleton" key={item} />)}</div> : categories.length ? (
            <div className="skills-category-grid">
              {categories.map((item) => (
                <button type="button" key={item.id || item.slug} onClick={() => { setCategory(item.slug); document.getElementById("courses")?.scrollIntoView({ behavior: "smooth" }); }}>
                  <span className="skills-card-icon">{categoryIcon(item)}</span>
                  <strong>{item.name}</strong>
                  <p>{item.description || "Explore published courses in this category."}</p>
                  <small>View catalogue <ArrowRight size={13} /></small>
                </button>
              ))}
            </div>
          ) : <div className="skills-empty">No active learning categories are published.</div>}
        </div>
      </section>

      <section className="skills-section skills-marketplace" id="courses">
        <div className="skills-container">
          <div className="skills-section-heading"><div><span>COURSE MARKETPLACE</span><h2>Discover Your Next Learning Opportunity</h2><p>Search and filter the real published ExaSkills catalogue.</p></div><button type="button" className="skills-refresh" onClick={() => void loadCatalogue()}>Refresh catalogue</button></div>
          {error && <div className="skills-error" role="alert">{error} <button type="button" onClick={() => void loadCatalogue()}>Try again</button></div>}
          <div className="skills-toolbar">
            <label><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search courses" /></label>
            <label><span>Category</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{categories.map((item) => <option value={item.slug} key={item.slug}>{item.name}</option>)}</select></label>
            <label><span>Level</span><select value={difficulty} onChange={(event) => setDifficulty(event.target.value)}><option value="">All levels</option>{["beginner","intermediate","advanced","all levels"].map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
            <label><span>Price</span><select value={price} onChange={(event) => setPrice(event.target.value)}><option value="">All courses</option><option value="free">Free</option><option value="paid">Paid</option></select></label>
          </div>
          {loading ? <div className="skills-course-grid">{[1,2,3,4].map((item) => <div className="skills-course-skeleton" key={item} />)}</div> : filteredCourses.length ? (
            <div className="skills-course-grid">
              {filteredCourses.map((course) => (
                <article className="skills-course-card" key={course.id}>
                  <button type="button" className="skills-course-thumb" onClick={() => openCourse(course)} aria-label={`View ${course.title}`}>
                    {course.thumbnail_url ? <img src={course.thumbnail_url} alt="" loading="lazy" /> : <><span>{course.category?.name || "EXASKILLS"}</span>{categoryIcon(course.category)}</>}
                  </button>
                  <div className="skills-course-card-body">
                    <small>{course.category?.name || "Uncategorised"}</small>
                    <h3>{course.title}</h3>
                    <p>{course.instructor_name || "Instructor not published"}</p>
                    <div className="skills-course-meta"><span>{course.difficulty || "Level not published"}</span><span>{formatDuration(course.duration)}</span></div>
                    <div className="skills-course-footer"><strong>{formatPrice(course)}</strong>{course.credential_available && <span><Award size={12} /> Certificate</span>}</div>
                    <button type="button" className="skills-course-action" onClick={() => openCourse(course)}>View Course <ArrowRight size={14} /></button>
                  </div>
                </article>
              ))}
            </div>
          ) : <div className="skills-empty">No published courses match the selected filters.</div>}
        </div>
      </section>

      <section className="skills-section" id="learning-paths">
        <div className="skills-container">
          <div className="skills-section-heading"><div><span>LEARNING PATHS</span><h2>From Beginner to Professional</h2><p>Structured paths are not published until approved curriculum records exist.</p></div></div>
          <div className="skills-empty">No verified learning paths are available in the ExaSkills catalogue.</div>
        </div>
      </section>

      <section className="skills-section skills-dashboard-section">
        <div className="skills-container skills-dashboard-grid">
          <div className="skills-dashboard-preview">
            <div className="skills-dashboard-preview__head"><span>EXASKILLS · MY LEARNING</span><small>DEMONSTRATION</small></div>
            <div className="skills-dashboard-stats"><div><span>In progress</span><strong>—</strong></div><div><span>Completed</span><strong>—</strong></div><div><span>Certificates</span><strong>—</strong></div></div>
            <div className="skills-dashboard-player"><div className="skills-dashboard-video"><Layers3 size={28} /><span>Lesson player preview</span></div><aside><strong>Course curriculum</strong><span>Lesson navigation</span><span>Resources</span><span>Notes</span></aside></div>
          </div>
          <div><div className="skills-section-heading"><div><span>MY LEARNING</span><h2>Your Learning Journey. One Powerful Dashboard.</h2><p>Sign in to access personal learning progress and eligible certificates.</p></div></div><ul className="skills-feature-list"><li><ShieldCheck size={15} /> Personal course progress</li><li><ShieldCheck size={15} /> Assessments and certificates</li><li><ShieldCheck size={15} /> Saved courses and recommendations</li></ul><a className="skills-button skills-button--gold" href={dashboardUrl}>Access My Learning Dashboard <ArrowRight size={16} /></a></div>
        </div>
      </section>

      <section className="skills-section" id="certifications">
        <div className="skills-container skills-certificate-grid">
          <div className="skills-certificate-preview"><div className="skills-certificate-seal"><GraduationCap size={30} /></div><small>EXASKILLS</small><strong>Certificate of Learning</strong><span>Learner Name</span><p>Course name · Completion date · Verification reference</p></div>
          <div><div className="skills-section-heading"><div><span>CERTIFICATIONS</span><h2>Showcase What You Have Learned</h2><p>Course credentials are issued only through the authenticated ExaSkills service when available.</p></div></div><a className="skills-button skills-button--gold" href="#courses">Explore Certificate Courses <ArrowRight size={16} /></a><div className="skills-verifier"><label><span>Verify certificate</span><input value={credential} onChange={(event) => setCredential(event.target.value)} placeholder="Certificate reference" /></label><button type="button" onClick={() => void verifyCredential()}>Verify</button></div>{credentialResult && <p className="skills-verifier-result" role="status">{credentialResult}</p>}</div>
        </div>
      </section>

      <section className="skills-section" id="instructors">
        <div className="skills-container skills-instructor-grid">
          <div><div className="skills-section-heading"><div><span>INSTRUCTOR MARKETPLACE</span><h2>Learn From Experienced Professionals</h2><p>Instructor applications and approved profiles are managed through the authenticated platform.</p></div></div><a className="skills-button skills-button--gold" href={authUrl}>Become an Instructor <ArrowRight size={16} /></a></div>
          <div className="skills-instructor-preview"><span className="skills-card-icon"><Users size={20} /></span><strong>Verified instructor profiles</strong><p>Published profiles will appear here when available.</p><small>No unverified profiles are displayed.</small></div>
        </div>
      </section>

      <section className="skills-section" id="opportunities">
        <div className="skills-container">
          <div className="skills-section-heading"><div><span>PROFESSIONAL OPPORTUNITIES</span><h2>Move Beyond Learning. Start Building.</h2><p>Only open backend opportunities are shown; there are no advertised jobs or guarantees here.</p></div></div>
          {Array.isArray(home.opportunities) && home.opportunities.length ? <div className="skills-opportunity-grid">{home.opportunities.map((item, index) => <article key={index}><BriefcaseBusiness size={18} /><h3>Published opportunity</h3><p>Open in the authenticated ExaSkills experience for verified details.</p><a href={authUrl}>View opportunity <ArrowRight size={14} /></a></article>)}</div> : <div className="skills-empty">No open professional opportunities are published.</div>}
        </div>
      </section>

      <section className="skills-section" id="faqs">
        <div className="skills-container skills-faq-layout">
          <div><div className="skills-section-heading"><div><span>HELP CENTER</span><h2>Frequently Asked Questions</h2><p>Answers reflect the implemented ExaSkills service.</p></div></div></div>
          <div className="skills-faq-list">
            {[
              ["What is ExaSkills?", "ExaSkills is ExaEarn's learning and course infrastructure with published courses, enrollments, progress, assessments and credentials."],
              ["Are there free courses?", "Yes, courses with a zero price can support free enrollment."],
              ["How do I enroll?", "Sign in to ExaEarn, open ExaSkills and complete the enrollment process for the selected course."],
              ["Can I pay for courses using cryptocurrency?", "Paid course checkout exists in backend infrastructure, but public payment activation depends on the current settlement configuration."],
              ["Do courses include certificates?", "Only courses with credential availability enabled may support credential issuance."],
              ["How can I verify a certificate?", "Use the public verification field if a valid credential reference is available."],
              ["Can I become an instructor?", "Authenticated users can submit an instructor application for review."],
              ["Does ExaSkills guarantee employment?", "No. ExaSkills does not guarantee jobs, placements or instructor income."],
              ["Can I learn on mobile?", "ExaSkills is available through supported ExaEarn web and app experiences."],
            ].map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
          </div>
        </div>
      </section>

      <section className="skills-final">
        <div className="skills-container skills-final-inner"><div><span>EXASKILLS</span><h2>Learning That Opens More Opportunities</h2><p>Build skills and connect learning progress to the ExaEarn ecosystem.</p></div><div><a className="skills-button skills-button--gold" href="#courses">Explore Courses <ArrowRight size={16} /></a><a className="skills-button skills-button--outline" href={appUrl(`/register?${new URLSearchParams({ returnTo: "/exaskills" })}`)}>Create an Account</a></div></div>
      </section>
    </div>
  );
}
