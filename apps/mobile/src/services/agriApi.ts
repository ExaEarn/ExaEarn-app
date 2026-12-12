type AgriRequest = <T>(path: string, options?: RequestInit & { headers?: Record<string, string> }) => Promise<T>;

export async function fetchAgriProjects(request: AgriRequest) {
  return request<unknown>("/api/agriculture/projects?per_page=50", { method: "GET" });
}

export async function fetchAgriProject(request: AgriRequest, projectId: string | number) {
  return request<unknown>(`/api/agriculture/projects/${encodeURIComponent(String(projectId))}`, { method: "GET" });
}

export async function investInAgriProject(
  request: AgriRequest,
  projectId: string | number,
  sharesOwned: number,
  idempotencyKey: string,
) {
  return request<unknown>(`/api/agriculture/projects/${encodeURIComponent(String(projectId))}/invest`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({ shares_owned: sharesOwned }),
  });
}

export async function applyAsFarmer(
  request: AgriRequest,
  payload: {
    name?: string;
    location: string;
    experience_years: number;
    bio?: string;
    equipment_details: { tractor: boolean; irrigation: boolean };
  },
) {
  return request<unknown>("/api/agriculture/farmers/apply", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
