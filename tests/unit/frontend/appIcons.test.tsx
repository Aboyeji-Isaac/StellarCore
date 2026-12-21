import assert from "node:assert/strict";
import test from "node:test";
import AppleIcon, { contentType, size } from "../../../app/apple-icon";
import { GET as getFavicon } from "../../../app/favicon.ico/route";

test("favicon.ico returns the inspectable StellarCore SVG icon", async () => {
  const response = getFavicon();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^image\/svg\+xml/);
  const svg = await response.text();
  assert.match(svg, /<svg\b/);
  assert.match(svg, /#16c9ae/);
});

test("Apple touch icon renders a 180 by 180 PNG", async () => {
  assert.deepEqual(size, { width: 180, height: 180 });
  assert.equal(contentType, "image/png");
  const response = AppleIcon();
  assert.match(response.headers.get("content-type") ?? "", /^image\/png/);
  const png = Buffer.from(await response.arrayBuffer());
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), 180);
  assert.equal(png.readUInt32BE(20), 180);
});
