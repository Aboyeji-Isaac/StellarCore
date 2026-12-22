import assert from "node:assert/strict";
import test from "node:test";
import { GET as getFavicon } from "../../../app/favicon.ico/route";

test("favicon.ico returns the inspectable StellarCore SVG icon", async () => {
  const response = getFavicon();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^image\/svg\+xml/);
  const svg = await response.text();
  assert.match(svg, /<svg\b/);
  assert.match(svg, /#16c9ae/);
});
