import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test, { mock } from "node:test";

import { NextRequest } from "next/server";

import { getRateLimiter } from "@/lib/api/rateLimiter";
import { isRateLimitedPage, PAGE_RATE_LIMIT } from "@/lib/security/pageRateLimit";
import { middleware } from "@/middleware";

const MINUTE = 60_000;
const START = 1_800_000_000_000 - (1_800_000_000_000 % MINUTE);

function load(path: string, headers: Record<string, string>) {
  return middleware(new NextRequest(`https://stellarcore.example${path}`, { headers }));
}

/** Loads the page `times` times and returns the last response. */
function loadRepeatedly(times: number, path: string, headers: Record<string, string>) {
  let response = load(path, headers);
  for (let i = 1; i < times; i += 1) response = load(path, headers);
  return response;
}

test("page requests are allowed up to the limit, refused over it, and allowed again in a new minute", async () => {
  mock.timers.enable({ apis: ["Date"], now: START + 15_000 });
  try {
    const visitor = { "x-forwarded-for": "198.51.100.1" };
    assert.equal(loadRepeatedly(PAGE_RATE_LIMIT - 1, "/dashboard", visitor).status, 200);
    assert.equal(load("/dashboard", visitor).status, 200, "at the limit");

    const refused = load("/dashboard", visitor);
    assert.equal(refused.status, 429);
    assert.equal(refused.headers.get("retry-after"), "45");
    assert.equal(refused.headers.get("cache-control"), "no-store");
    assert.equal(load("/insights/rate-changes", visitor).status, 429, "one budget for all limited pages");
    assert.equal(load("/dashboard", { "x-forwarded-for": "198.51.100.2" }).status, 200);

    mock.timers.setTime(START + MINUTE);
    assert.equal(load("/dashboard", visitor).status, 200);
  } finally {
    mock.timers.reset();
  }
});

test("the refused page is plain, nonce-bound and reveals nothing about the server", async () => {
  mock.timers.enable({ apis: ["Date"], now: START + 2 * MINUTE });
  try {
    const address = "203.0.113.77";
    const refused = loadRepeatedly(PAGE_RATE_LIMIT + 1, "/status", { "x-forwarded-for": address });
    assert.equal(refused.status, 429);
    assert.match(refused.headers.get("content-type") ?? "", /^text\/html/);
    assert.equal(refused.headers.get("x-frame-options"), "DENY");

    const html = await refused.text();
    const nonce = refused.headers.get("content-security-policy")?.match(/'nonce-([^']+)'/)?.[1];
    assert.ok(nonce);
    assert.ok(html.includes(`<style nonce="${nonce}">`));
    assert.match(html, /<h1>Too many requests<\/h1>/);
    assert.equal(html.includes(address), false);
    assert.equal(html.includes(String(PAGE_RATE_LIMIT)), false);
    assert.doesNotMatch(html, /database|postgres|prisma|next\.js|vercel|instance/i);
  } finally {
    mock.timers.reset();
  }
});

test("addresses are read by the same rule as the API", () => {
  mock.timers.enable({ apis: ["Date"], now: START + 4 * MINUTE });
  try {
    loadRepeatedly(PAGE_RATE_LIMIT, "/dashboard", { "x-forwarded-for": "198.51.100.7, 10.0.0.1" });
    assert.equal(load("/dashboard", { "x-forwarded-for": "198.51.100.7, 10.9.9.9" }).status, 429);
    loadRepeatedly(PAGE_RATE_LIMIT, "/dashboard", { "x-real-ip": "2001:db8:1:2::1" });
    assert.equal(load("/dashboard", { "x-real-ip": "2001:db8:1:2::ffff" }).status, 429, "same /64");
  } finally {
    mock.timers.reset();
  }
});

test("page requests do not use up the API limit", async () => {
  mock.timers.enable({ apis: ["Date"], now: START + 6 * MINUTE });
  try {
    const headers = { "x-forwarded-for": "198.51.100.20" };
    loadRepeatedly(PAGE_RATE_LIMIT + 1, "/dashboard", headers);
    const decision = await getRateLimiter().check(
      new Request("https://stellarcore.example/api/rates", { headers }),
      Date.now(),
    );
    assert.equal(decision.allowed, true);
  } finally {
    mock.timers.reset();
  }
});

test("only pages that read the database are limited", () => {
  for (const path of [
    "/dashboard", "/dashboard/", "/%64ashboard", "/anchors/zeam", "/anchors/zeam.png",
    "/corridors/usdc-us-brl-br", "/insights/rate-changes", "/monitoring", "/status",
  ]) {
    assert.equal(isRateLimitedPage(path), true, path);
  }
  for (const path of [
    "/", "/about", "/learn/stellar-seps", "/dashboards", "/StellarCore-logo.png", "/favicon.ico",
    "/_next/static/chunks/main.js", "/_next/image", "/api/rates", "/api/anchors/zeam",
    "/corridors/usdc-us-brl-br/feed.xml", "/%",
  ]) {
    assert.equal(isRateLimitedPage(path), false, path);
  }
});

test("every page rendered from the database on request is limited", () => {
  const pages = readdirSync("app", { recursive: true, encoding: "utf8" })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => file.endsWith("page.tsx"))
    .filter((file) => readFileSync(join("app", file), "utf8").includes("force-dynamic"));
  assert.ok(pages.length > 0);
  for (const file of pages) {
    const path = `/${file.replace(/\/?page\.tsx$/, "")}`;
    assert.equal(isRateLimitedPage(path), true, `${path} reads the database but is not limited`);
  }
});
