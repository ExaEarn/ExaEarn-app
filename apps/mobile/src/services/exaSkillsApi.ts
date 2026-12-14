type MobileRequest = <T>(path: string, options?: RequestInit & { headers?: Record<string, string> }) => Promise<T>;

export type ExaSkillsLesson = {
  id: number;
  title?: string;
  content?: string;
  duration_seconds?: number;
  minimum_watch_seconds?: number;
  order_index?: number;
  lesson_type?: string;
  metadata?: Record<string, unknown>;
  mediaAssets?: Array<Record<string, unknown>>;
  media_assets?: Array<Record<string, unknown>>;
};

export type ExaSkillsQuestion = {
  id: number;
  question?: string;
  options?: string[] | Record<string, string>;
};

export type ExaSkillsCourse = {
  id: number | string;
  slug?: string;
  title?: string;
  description?: string;
  price?: string | number;
  settlement_asset?: string;
  difficulty?: string;
  category?: { name?: string; slug?: string };
  instructor_name?: string;
  duration?: number;
  enrollments_count?: number;
  thumbnail_url?: string;
  credential_available?: boolean;
  lessons?: ExaSkillsLesson[];
  quiz?: {
    questions?: ExaSkillsQuestion[];
    passing_score?: number;
    max_attempts?: number;
  };
};

export type ExaSkillsHome = {
  summary?: Record<string, unknown>;
  continue_learning?: Array<Record<string, unknown>>;
  categories?: Array<{ id: number | string; name?: string; slug?: string }>;
  featured_courses?: ExaSkillsCourse[];
  challenges?: Array<Record<string, unknown>>;
  opportunities?: Array<Record<string, unknown>>;
  instructor_profile?: Record<string, unknown> | null;
  credentials?: Array<Record<string, unknown>>;
  supported?: Record<string, boolean>;
};

function unwrapArray(payload: unknown): ExaSkillsCourse[] {
  const data = (payload as { data?: unknown })?.data;
  if (Array.isArray((data as { data?: unknown })?.data)) return (data as { data: ExaSkillsCourse[] }).data;
  if (Array.isArray(data)) return data as ExaSkillsCourse[];
  return [];
}

export async function fetchExaSkillsHome(request: MobileRequest) {
  const payload = await request<{ data?: ExaSkillsHome }>("/api/exaskills/home");
  if (!payload.data) throw new Error("ExaSkills returned an empty home response.");
  return payload.data;
}

export async function fetchExaSkillsCourses(request: MobileRequest, query = "") {
  const payload = await request(`/api/exaskills/courses${query ? `?search=${encodeURIComponent(query)}` : "?per_page=30"}`);
  return unwrapArray(payload);
}

export async function fetchExaSkillsCourse(request: MobileRequest, course: string | number) {
  const payload = await request<{ data?: ExaSkillsCourse }>(`/api/exaskills/courses/${encodeURIComponent(String(course))}`);
  if (!payload.data) throw new Error("Course details were empty.");
  return payload.data;
}

export async function enrollExaSkillsCourse(request: MobileRequest, course: string | number) {
  return request<Record<string, unknown>>(`/api/exaskills/courses/${encodeURIComponent(String(course))}/enroll`, {
    method: "POST",
    headers: { "Idempotency-Key": `mobile-exaskills-enroll-${course}-${Date.now()}` },
  });
}

export async function purchaseExaSkillsCourse(request: MobileRequest, course: string | number) {
  return request<Record<string, unknown>>(`/api/exaskills/courses/${encodeURIComponent(String(course))}/purchase`, {
    method: "POST",
    headers: { "Idempotency-Key": `mobile-exaskills-purchase-${course}-${Date.now()}` },
  });
}

export async function completeExaSkillsLesson(request: MobileRequest, course: string | number, lesson: number, watchSeconds = 0) {
  return request<Record<string, unknown>>(`/api/exaskills/courses/${encodeURIComponent(String(course))}/lessons/${lesson}/complete`, {
    method: "POST",
    body: JSON.stringify({ watch_seconds: watchSeconds }),
  });
}

export async function submitExaSkillsAssessment(request: MobileRequest, course: string | number, answers: Record<string, string>) {
  return request<Record<string, unknown>>(`/api/exaskills/courses/${encodeURIComponent(String(course))}/assessment/attempts`, {
    method: "POST",
    headers: { "Idempotency-Key": `mobile-exaskills-assessment-${course}-${Date.now()}` },
    body: JSON.stringify({ answers }),
  });
}

export async function submitExaSkillsChallenge(
  request: MobileRequest,
  challenge: string | number,
  body: { description: string; repository_url?: string; demo_url?: string },
) {
  return request<Record<string, unknown>>(`/api/exaskills/challenges/${encodeURIComponent(String(challenge))}/submissions`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function applyExaSkillsOpportunity(
  request: MobileRequest,
  opportunity: string | number,
  body: { cover_note: string; portfolio_url?: string },
) {
  return request<Record<string, unknown>>(`/api/exaskills/opportunities/${encodeURIComponent(String(opportunity))}/applications`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function submitExaSkillsInstructorApplication(
  request: MobileRequest,
  body: {
    display_name: string;
    headline?: string;
    bio?: string;
    expertise?: string[];
    portfolio_links?: string[];
  },
) {
  return request<Record<string, unknown>>("/api/exaskills/instructors/apply", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function fetchExaSkillsDashboard(request: MobileRequest) {
  return request<Record<string, unknown>>("/api/exaskills/dashboard");
}

export async function fetchExaSkillsSubscription(request: MobileRequest) {
  return request<Record<string, unknown>>("/api/exaskills/subscriptions/current");
}

export async function subscribeExaSkills(request: MobileRequest, planCode: string) {
  return request<Record<string, unknown>>("/api/exaskills/subscriptions", {
    method: "POST",
    headers: { "Idempotency-Key": `mobile-exaskills-subscription-${planCode}-${Date.now()}` },
    body: JSON.stringify({ plan_code: planCode, billing_cycle: "monthly" }),
  });
}
