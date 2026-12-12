const INTERNAL_ORIGIN = "https://exaearn.invalid";
const BLOCKED_REDIRECT_PARAMETERS = new Set(["next", "redirect", "redirect_uri", "returnto", "url"]);

/** Resolve a same-origin path only when it belongs to an explicitly allowed portal area. */
export function safeInternalRedirect(raw, allowedPrefixes, fallback) {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 1024) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(raw)) return fallback;
  if (/%(?:2f|5c|0[0ad]|1[0-9a-f]|7f)/i.test(raw) || raw.includes("://")) return fallback;

  let target;
  try { target = new URL(raw, INTERNAL_ORIGIN); } catch { return fallback; }
  if (target.origin !== INTERNAL_ORIGIN || target.username || target.password) return fallback;

  const allowed = allowedPrefixes.some(prefix => {
    if (prefix === "/") return target.pathname === "/";
    return target.pathname === prefix || target.pathname.startsWith(`${prefix.replace(/\/$/, "")}/`);
  });
  if (!allowed) return fallback;
  for (const key of target.searchParams.keys()) {
    if (BLOCKED_REDIRECT_PARAMETERS.has(key.toLowerCase())) return fallback;
  }

  return `${target.pathname}${target.search}${target.hash}`;
}
