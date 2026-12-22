import assert from "node:assert/strict";
import test from "node:test";

import * as anchorDetailRoute from "@/app/api/anchors/[slug]/route";
import * as anchorsRoute from "@/app/api/anchors/route";
import * as corridorDetailRoute from "@/app/api/corridors/[slug]/route";
import * as corridorsRoute from "@/app/api/corridors/route";
import * as rateHistoryRoute from "@/app/api/rates/history/route";
import * as ratesRoute from "@/app/api/rates/route";
import * as reputationDetailRoute from "@/app/api/reputation/[slug]/route";
import * as reputationRoute from "@/app/api/reputation/route";
import {
  PUBLIC_API_QUERY_PARAMETERS,
  rejectUnknownQueryParameters,
  type PublicApiRoute,
} from "@/lib/api/queryParameters";

const CORRIDOR = "usdc-us-brl-br";
const SECRET_VALUE = "do-not-echo-this-value";

type RouteCase = Readonly<{
  route: PublicApiRoute;
  path: string;
  validQuery: string;
  call: (url: string) => Promise<Response>;
}>;

const slugContext = (slug: string) => ({
  params: Promise.resolve({ slug }),
});

const ROUTES: readonly RouteCase[] = [
  {
    route: "anchors",
    path: "/api/anchors",
    validQuery: "limit=10&offset=0",
    call: (url) => anchorsRoute.GET(new Request(url)),
  },
  {
    route: "anchorDetail",
    path: "/api/anchors/zeam",
    validQuery: "",
    call: (url) => anchorDetailRoute.GET(new Request(url), slugContext("zeam")),
  },
  {
    route: "corridors",
    path: "/api/corridors",
    validQuery: "limit=10&offset=0",
    call: (url) => corridorsRoute.GET(new Request(url)),
  },
  {
    route: "corridorDetail",
    path: `/api/corridors/${CORRIDOR}`,
    validQuery: "",
    call: (url) =>
      corridorDetailRoute.GET(new Request(url), slugContext(CORRIDOR)),
  },
  {
    route: "rates",
    path: "/api/rates",
    validQuery: `corridor=${CORRIDOR}`,
    call: (url) => ratesRoute.GET(new Request(url)),
  },
  {
    route: "rateHistory",
    path: "/api/rates/history",
    validQuery: `corridor=${CORRIDOR}&days=30`,
    call: (url) => rateHistoryRoute.GET(new Request(url)),
  },
  {
    route: "reputation",
    path: "/api/reputation",
    validQuery: "",
    call: (url) => reputationRoute.GET(new Request(url)),
  },
  {
    route: "reputationDetail",
    path: "/api/reputation/zeam",
    validQuery: "",
    call: (url) =>
      reputationDetailRoute.GET(new Request(url), slugContext("zeam")),
  },
];

test("the shared allowlist documents every public route's parameters", () => {
  assert.deepEqual(PUBLIC_API_QUERY_PARAMETERS, {
    anchors: ["limit", "offset"],
    anchorDetail: [],
    corridors: ["limit", "offset"],
    corridorDetail: [],
    rates: ["corridor"],
    rateHistory: ["corridor", "days"],
    reputation: [],
    reputationDetail: [],
    health: [],
  });
});

for (const { route, path, validQuery } of ROUTES) {
  test(`${path} accepts no parameters and every documented parameter`, () => {
    assert.equal(
      rejectUnknownQueryParameters(route, new URLSearchParams()),
      null,
    );
    assert.equal(
      rejectUnknownQueryParameters(route, new URLSearchParams(validQuery)),
      null,
    );
  });
}

for (const { path, validQuery, call } of ROUTES) {
  test(`${path} refuses an unknown parameter with invalid_query`, async () => {
    const separator = validQuery ? "&" : "";
    const response = await call(
      `http://localhost${path}?${validQuery}${separator}limt=${SECRET_VALUE}`,
    );

    assert.equal(response.status, 400);
    const body = await response.json();
    assert.deepEqual(body, {
      error: {
        code: "invalid_query",
        message: "The query parameters are invalid.",
      },
    });
    assert.equal(JSON.stringify(body).includes(SECRET_VALUE), false);
    assert.equal(JSON.stringify(body).includes("limt"), false);
  });

  test(`${path} refuses a repeated unknown parameter with invalid_query`, async () => {
    const separator = validQuery ? "&" : "";
    const response = await call(
      `http://localhost${path}?${validQuery}${separator}limt=1&limt=2`,
    );

    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, "invalid_query");
  });
}

test("repeated known parameters keep their existing specific errors", async () => {
  const cases: ReadonlyArray<readonly [Promise<Response>, string]> = [
    [
      anchorsRoute.GET(
        new Request("http://localhost/api/anchors?limit=10&limit=10"),
      ),
      "invalid_pagination",
    ],
    [
      corridorsRoute.GET(
        new Request("http://localhost/api/corridors?offset=1&offset=2"),
      ),
      "invalid_pagination",
    ],
    [
      ratesRoute.GET(
        new Request(
          `http://localhost/api/rates?corridor=${CORRIDOR}&corridor=${CORRIDOR}`,
        ),
      ),
      "invalid_query",
    ],
    [
      rateHistoryRoute.GET(
        new Request(
          `http://localhost/api/rates/history?corridor=${CORRIDOR}&corridor=${CORRIDOR}`,
        ),
      ),
      "invalid_corridor",
    ],
    [
      rateHistoryRoute.GET(
        new Request(
          `http://localhost/api/rates/history?corridor=${CORRIDOR}&days=30&days=30`,
        ),
      ),
      "invalid_days",
    ],
  ];

  for (const [pending, code] of cases) {
    const response = await pending;
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, code);
  }
});
