function normalizedBase(apiBaseUrl) {
  return String(apiBaseUrl || "").trim().replace(/\/+$/, "");
}

export function readXsrfHeader(cookieString = document.cookie) {
  const xsrfCookie = cookieString.split(";").map(part => part.trim()).find(part => part.startsWith("XSRF-TOKEN="));
  if (!xsrfCookie) return {};
  const value = xsrfCookie.slice("XSRF-TOKEN=".length);
  try { return { "X-XSRF-TOKEN": decodeURIComponent(value) }; }
  catch { return {}; }
}

export async function primeCsrfCookie(apiBaseUrl, fetchImpl = fetch) {
  const base = normalizedBase(apiBaseUrl);
  if (!base) throw new Error("The ExaEarn API is not configured.");
  const response = await fetchImpl(`${base}/sanctum/csrf-cookie`, {
    method: "GET",
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error("Unable to initialize secure ExaEarn session protection.");
}
