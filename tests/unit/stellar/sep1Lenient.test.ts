import assert from "node:assert/strict";
import test from "node:test";

import { fetchSep1Toml, parseSep1Toml, Sep1DiscoveryError } from "@/lib/stellar/sep1";

const URL_FOR_ERRORS = "https://anchor.example/.well-known/stellar.toml";
const CORE = `
NETWORK_PASSPHRASE = "Public Global Stellar Network ; September 2015"
[DOCUMENTATION]
ORG_NAME = "Reference Anchor"
`;

function withTopLevel(extra: string): string {
  // Top-level keys must precede the [DOCUMENTATION] table.
  return `${extra}\n${CORE}`;
}

function assertRejected(source: string, code: string): void {
  assert.throws(
    () => parseSep1Toml(source, URL_FOR_ERRORS),
    (error) => error instanceof Sep1DiscoveryError && error.code === code,
  );
}

test("an empty optional service address is ignored and the rest of the file is kept", () => {
  const data = parseSep1Toml(
    withTopLevel('KYC_SERVER = ""\nWEB_AUTH_ENDPOINT = "https://anchor.example/auth"'),
  );

  assert.equal(data.endpoints.kycServer, undefined);
  assert.equal(data.endpoints.webAuthEndpoint, "https://anchor.example/auth");
  assert.deepEqual(data.seps, [1, 10]);
  assert.equal(data.organizationName, "Reference Anchor");
});

test("an organization website that uses http:// is accepted and kept", () => {
  const data = parseSep1Toml(`${CORE.trim()}\nORG_URL = "http://anchor.example/"`);

  assert.equal(data.organizationUrl, "http://anchor.example/");
  assert.deepEqual(data.ignored, []);
});

test("an organization website with an unusable scheme is ignored, not fatal", () => {
  const data = parseSep1Toml(`${CORE.trim()}\nORG_URL = "javascript:alert(1)"`);

  assert.equal(data.organizationUrl, undefined);
  assert.deepEqual(data.ignored, [
    { scope: "FIELD", field: "ORG_URL", reason: "UNSUPPORTED_SCHEME" },
  ]);
});

test("currencies described by code_template or a linked file are skipped and valid ones kept", () => {
  const data = parseSep1Toml(`${CORE}
[[CURRENCIES]]
code_template = "CORN????????"
issuer = "GAOO3LWBC4XF6VWRP5ESJ6IBHAISVJMSBTALHOQM2EZG7Q477UWA6L7U"

[[CURRENCIES]]
toml = "https://anchor.example/.well-known/USDC.toml"

[[CURRENCIES]]
code = "USDC"
issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"
`);

  assert.deepEqual(data.assets, [
    { code: "USDC", issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" },
  ]);
  assert.deepEqual(data.ignored, [
    { scope: "CURRENCY", index: 0, reason: "CODE_TEMPLATE" },
    { scope: "CURRENCY", index: 1, reason: "LINKED_CURRENCY_FILE" },
  ]);
});

test("a currency with an empty status is kept without a status", () => {
  const data = parseSep1Toml(`${CORE}
[[CURRENCIES]]
code = "USDC"
status = ""
`);

  assert.deepEqual(data.assets, [{ code: "USDC" }]);
  assert.deepEqual(data.ignored, []);
});

test("optional currency fields of the wrong type are dropped without losing the currency", () => {
  const data = parseSep1Toml(`${CORE}
[[CURRENCIES]]
code = "USDC"
issuer = 5
is_asset_anchored = "yes"
anchor_asset_type = "fiat"
`);

  assert.deepEqual(data.assets, [{ code: "USDC", anchorAssetType: "fiat" }]);
  assert.deepEqual(data.ignored, [
    { scope: "FIELD", field: "issuer", index: 0, reason: "INVALID_VALUE" },
    { scope: "FIELD", field: "is_asset_anchored", index: 0, reason: "INVALID_VALUE" },
  ]);
});

test("several problems in one file are all survived and reported", () => {
  const data = parseSep1Toml(`
NETWORK_PASSPHRASE = "Test SDF Network ; September 2015"
KYC_SERVER = ""
TRANSFER_SERVER = "http://anchor.example/sep6"
WEB_AUTH_ENDPOINT = "https://anchor.example/auth"
SIGNING_KEY = ""

[DOCUMENTATION]
ORG_NAME = "Reference Anchor"
ORG_URL = "http://anchor.example"

[[CURRENCIES]]
code_template = "X?"
[[CURRENCIES]]
code = "BRL"
status = ""
`);

  assert.equal(data.organizationUrl, "http://anchor.example/");
  assert.equal(data.endpoints.transferServer, undefined);
  assert.equal(data.endpoints.webAuthEndpoint, "https://anchor.example/auth");
  assert.equal(data.signingKey, undefined);
  assert.deepEqual(data.seps, [1, 10]);
  assert.deepEqual(data.assets, [{ code: "BRL" }]);
  assert.deepEqual(data.ignored, [
    { scope: "FIELD", field: "TRANSFER_SERVER", reason: "UNSUPPORTED_SCHEME" },
    { scope: "CURRENCY", index: 0, reason: "CODE_TEMPLATE" },
  ]);
});

test("a file whose currencies are all invalid is still accepted with no assets", () => {
  const data = parseSep1Toml(`${CORE}
[[CURRENCIES]]
code_template = "A?"
[[CURRENCIES]]
name = "no code"
[[CURRENCIES]]
code = ""
`);

  assert.deepEqual(data.assets, []);
  assert.deepEqual(
    data.ignored.map((item) => item.reason),
    ["CODE_TEMPLATE", "MISSING_CODE", "MISSING_CODE"],
  );
});

test("CURRENCIES that is not an array of tables is ignored as a whole", () => {
  const data = parseSep1Toml(`${withTopLevel('CURRENCIES = "USDC"')}`);

  assert.deepEqual(data.assets, []);
  assert.deepEqual(data.ignored, [
    { scope: "FIELD", field: "CURRENCIES", reason: "INVALID_VALUE" },
  ]);
});

test("a non-HTTPS service address is never advertised and never implies its SEP", () => {
  const data = parseSep1Toml(
    withTopLevel(
      [
        'TRANSFER_SERVER = "http://anchor.example/sep6"',
        'TRANSFER_SERVER_SEP0024 = "ftp://anchor.example/sep24"',
        'ANCHOR_QUOTE_SERVER = "not a url"',
        'DIRECT_PAYMENT_SERVER = "https://anchor.example/sep31"',
      ].join("\n"),
    ),
  );

  assert.deepEqual(data.endpoints, { directPaymentServer: "https://anchor.example/sep31" });
  assert.deepEqual(data.seps, [1, 31]);
  assert.deepEqual(
    data.ignored.map((item) => `${item.field}:${item.reason}`),
    [
      "TRANSFER_SERVER:UNSUPPORTED_SCHEME",
      "TRANSFER_SERVER_SEP0024:UNSUPPORTED_SCHEME",
      "ANCHOR_QUOTE_SERVER:INVALID_VALUE",
    ],
  );
});

test("the ignored list is bounded and never contains text supplied by the anchor", () => {
  const SENTINEL = "ANCHOR-SUPPLIED-SENTINEL";
  const many = Array.from(
    { length: 200 },
    (_, index) => `[[CURRENCIES]]\ncode_template = "${SENTINEL}${index}?"`,
  ).join("\n");
  const data = parseSep1Toml(
    `${withTopLevel(`TRANSFER_SERVER = "http://${SENTINEL}.example"`)}\n${many}`,
  );

  assert.equal(data.ignored.length, 25);
  assert.equal(JSON.stringify(data.ignored).includes(SENTINEL), false);
  assert.equal(Object.isFrozen(data.ignored), true);
  assert.ok(data.ignored.every((item) => Object.isFrozen(item)));
});

test("the SEP-1 specification sample parses and keeps its currencies and services", () => {
  const data = parseSep1Toml(`
VERSION="2.0.0"

NETWORK_PASSPHRASE="Public Global Stellar Network ; September 2015"
FEDERATION_SERVER="https://api.domain.com/federation"
TRANSFER_SERVER="https://api.domain.com"
SIGNING_KEY="GBBHQ7H4V6RRORKYLHTCAWP6MOHNORRFJSDPXDFYDGJB2LPZUFPXUEW3"
HORIZON_URL="https://horizon.domain.com"
ACCOUNTS=[
"GD5DJQDDBKGAYNEAXU562HYGOOSYAEOO6AS53PZXBOZGCP5M2OPGMZV3"
]

[DOCUMENTATION]
ORG_NAME="Organization Name"
ORG_URL="https://www.domain.com"
ORG_PHONE_NUMBER="+14155552671"

[[PRINCIPALS]]
name="Jane Jedidiah Johnson"

[[CURRENCIES]]
code="USD"
issuer="GCZJM35NKGVK47BB4SPBDV25477PZYIYPVVG453LPYFNXLS3FGHDXOCM"
display_decimals=2

[[CURRENCIES]]
code="GOAT"
issuer="GD5T6IPRNCKFOHQWT264YPKOZAWUMMZOLZBJ6BNQMUGPWGRLBK3U7ZNP"
fixed_number=10000

[[VALIDATORS]]
ALIAS="domain-au"
HISTORY="http://history.domain.com/prd/core-live/core_live_001/"
`);

  assert.deepEqual(data.seps, [1, 6]);
  assert.deepEqual(data.assets.map((asset) => asset.code), ["USD", "GOAT"]);
  assert.deepEqual(data.ignored, []);
});

test("a real-world reference anchor file with CRLF line endings parses", () => {
  const body = [
    "ACCOUNTS = [\"GCSGSR6KQQ5BP2FXVPWRL6SWPUSFWLVONLIBJZUKTVQB5FYJFVL6XOXE\"]",
    "VERSION = \"0.1.0\"",
    "NETWORK_PASSPHRASE = \"Test SDF Network ; September 2015\"",
    "WEB_AUTH_ENDPOINT = \"https://testanchor.stellar.org/auth\"",
    "KYC_SERVER = \"https://testanchor.stellar.org/sep12\"",
    "TRANSFER_SERVER_SEP0024 = \"https://testanchor.stellar.org/sep24\"",
    "[[CURRENCIES]]",
    "code = \"native\"",
    "status = \"test\"",
    "[DOCUMENTATION]",
    "ORG_NAME = \"Stellar Development Foundation\"",
    "ORG_URL = \"https://stellar.org\"",
  ].join("\r\n");
  const data = parseSep1Toml(body);

  assert.deepEqual(data.seps, [1, 10, 24]);
  assert.deepEqual(data.assets, [{ code: "native", status: "test" }]);
});

test("invalid TOML, a missing required field and a bad required type are still rejected", () => {
  assertRejected("invalid = [", "INVALID_TOML");
  assertRejected('ORG = "x"\n[DOCUMENTATION]\nORG_NAME = "n"', "MISSING_REQUIRED_DATA");
  assertRejected(
    'NETWORK_PASSPHRASE = "p"\n[DOCUMENTATION]\nORG_URL = "https://a.example"',
    "MISSING_REQUIRED_DATA",
  );
  assertRejected('NETWORK_PASSPHRASE = "p"', "MISSING_REQUIRED_DATA");
  assertRejected('NETWORK_PASSPHRASE = ""\n[DOCUMENTATION]\nORG_NAME = "n"', "MISSING_REQUIRED_DATA");
  assertRejected('NETWORK_PASSPHRASE = 5\n[DOCUMENTATION]\nORG_NAME = "n"', "MISSING_REQUIRED_DATA");
});

test("an oversized file is still rejected", async () => {
  const oversized = `${CORE}\n# ${"x".repeat(100_001)}`;

  await assert.rejects(
    fetchSep1Toml("anchor.example", { fetcher: async () => new Response(oversized) }),
    (error) => error instanceof Sep1DiscoveryError && error.code === "RESPONSE_TOO_LARGE",
  );
});
