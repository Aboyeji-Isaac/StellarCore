import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { PublishedTransferSettings } from "@/components/anchors/PublishedTransferSettings";
import type { PublicAnchorTransferSettings } from "@/types/api/anchors";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

const RECORDED: NonNullable<PublicAnchorTransferSettings["recorded"]> = {
  sourceUrl: "https://zeam.example/sep24/info",
  recordedAt: "2026-12-21T10:00:00.000Z",
  deposit: [
    { asset: "NGNT", enabled: false, minAmount: null, maxAmount: null, feeFixed: null, feePercent: null, feeMinimum: null },
    { asset: "USDC", enabled: true, minAmount: "0.10", maxAmount: "10000", feeFixed: "1.50", feePercent: "0.5", feeMinimum: null },
  ],
  withdraw: [],
};

function render(settings: PublicAnchorTransferSettings | undefined) {
  return renderToStaticMarkup(<PublishedTransferSettings settings={settings} />);
}

test("nothing is shown before any read has been attempted", () => {
  assert.equal(render(undefined), "");
});

test("recorded settings show the source, read time and values as published", () => {
  const markup = render({ latestRead: { status: "recorded", attemptedAt: RECORDED.recordedAt }, recorded: RECORDED });
  assert.match(markup, /Published deposit and withdrawal settings/);
  assert.match(markup, /anchor&#x27;s own published SEP-24 settings/);
  assert.match(markup, /href="https:\/\/zeam.example\/sep24\/info"/);
  assert.match(markup, />0\.10</);
  assert.match(markup, /Switched off/);
  assert.match(markup, /Not published/);
  assert.match(markup, /No withdrawal assets are published/);
  assert.doesNotMatch(markup, /data-published-transfer-settings-notice/);
});

test("a failed later read keeps the saved settings and says why", () => {
  const markup = render({ latestRead: { status: "timeout", attemptedAt: "2026-12-22T10:00:00.000Z" }, recorded: RECORDED });
  assert.match(markup, /data-published-transfer-settings-notice="stale"/);
  assert.match(markup, /did not answer in time/);
  assert.match(markup, />0\.10</);
});

test("with no saved settings, the reason is shown and nothing is presented as switched off", () => {
  const markup = render({ latestRead: { status: "authentication_required", attemptedAt: "2026-12-22T10:00:00.000Z" }, recorded: null });
  assert.match(markup, /No settings have been recorded yet/);
  assert.match(markup, /requires sign-in/);
  assert.doesNotMatch(markup, /Switched off/);
});

test("anchor-supplied text is escaped, not rendered as markup", () => {
  const markup = render({
    latestRead: { status: "recorded", attemptedAt: RECORDED.recordedAt },
    recorded: { ...RECORDED, deposit: [{ ...RECORDED.deposit[1]!, asset: "<b>X</b>" }] },
  });
  assert.doesNotMatch(markup, /<b>X<\/b>/);
});
