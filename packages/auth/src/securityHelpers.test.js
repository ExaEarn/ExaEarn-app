import test from "node:test";
import assert from "node:assert/strict";
import { safeInternalRedirect } from "./redirects.js";
import { primeCsrfCookie, readXsrfHeader } from "./csrf.js";

test("portal redirects allow only same-origin paths inside the portal allowlist", () => {
  assert.equal(safeInternalRedirect("/developers/console/projects", ["/developers/console", "/developers/onboarding"], "/developers/console"), "/developers/console/projects");
  assert.equal(safeInternalRedirect("/invite?code=abc", ["/invite", "/"], "/"), "/invite?code=abc");
  assert.equal(safeInternalRedirect("//evil.example/path", ["/"], "/"), "/");
  assert.equal(safeInternalRedirect("/\\evil.example", ["/"], "/"), "/");
  assert.equal(safeInternalRedirect("/%2f%2fevil.example", ["/"], "/"), "/");
  assert.equal(safeInternalRedirect("/developers/console?redirect=https://evil.example", ["/developers/console"], "/developers/console"), "/developers/console");
  assert.equal(safeInternalRedirect("/developers/console-other", ["/developers/console"], "/developers/console"), "/developers/console");
});

test("XSRF cookie is decoded for the Laravel request header", () => {
  assert.deepEqual(readXsrfHeader("other=value; XSRF-TOKEN=abc%3D%2Fdef"), { "X-XSRF-TOKEN": "abc=/def" });
  assert.deepEqual(readXsrfHeader("session=value"), {});
});

test("CSRF initialization uses credentialed Sanctum cookie request", async () => {
  const calls = [];
  await primeCsrfCookie("https://api.exaearn.com/", async (...args) => {
    calls.push(args);
    return { ok: true };
  });
  assert.equal(calls[0][0], "https://api.exaearn.com/sanctum/csrf-cookie");
  assert.equal(calls[0][1].credentials, "include");
  assert.equal(calls[0][1].method, "GET");
});
