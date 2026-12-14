export function readXsrfHeader(cookieString?: string): Record<string, string>;
export function primeCsrfCookie(apiBaseUrl: string, fetchImpl?: typeof fetch): Promise<void>;
