import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MonitoringPageView } from "@/components/monitoring/MonitoringPageView";
import type { AnchorsApiResult } from "@/types/api/anchors";
import {
  exposeReactForClassicJsx,
  withTestAppRouter,
} from "../../support/dashboardContracts";

exposeReactForClassicJsx();

test("loaded monitoring state keeps the status totals and anchor details", () => {
  const markup = render({ status: 200, body: {
    count: 1,
    anchors: [{
      slug: "zeam",
      name: "Zeam",
      homeDomain: "zeam.money",
      status: "LIVE",
      seps: [1],
      isTransferCapable: false,
      corridorCount: 0,
    }],
  } });

  assertShell(markup);
  assert.match(markup, /Last sync successful/);
  assert.match(markup, />1<\/p>/);
  assert.match(markup, /Zeam/);
  assert.doesNotMatch(markup, /data-evidence-state=/);
});

test("empty monitoring state keeps the page shell and distinguishes missing data", () => {
  const markup = render({ status: 200, body: { count: 0, anchors: [] } });

  assertShell(markup);
  assert.match(markup, /data-evidence-state="empty"/);
  assert.match(markup, /No anchors are currently persisted\./);
  assert.doesNotMatch(markup, /Anchor detail pages/);
});

test("failed monitoring state keeps the shell without showing zero totals or internal errors", () => {
  const markup = render({ status: 500, body: {
    error: { code: "internal_error", message: "DATABASE_URL=must-not-appear" },
  } });

  assertShell(markup);
  assert.match(markup, /data-evidence-state="unavailable"/);
  assert.match(markup, /Monitoring data could not be loaded\./);
  assert.doesNotMatch(markup, /No anchors are currently persisted/);
  assert.doesNotMatch(markup, /Last sync successful/);
  assert.doesNotMatch(markup, /must-not-appear/);
});

function render(result: AnchorsApiResult): string {
  return renderToStaticMarkup(withTestAppRouter(
    createElement(MonitoringPageView, { result }),
  ));
}

function assertShell(markup: string) {
  assert.equal([...markup.matchAll(/<main\b/g)].length, 1);
  assert.equal([...markup.matchAll(/<h1\b/g)].length, 1);
  assert.match(markup, /href="\/dashboard"/);
  assert.match(markup, /Anchor synchronization overview/);
}
