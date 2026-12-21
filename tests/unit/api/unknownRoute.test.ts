import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";

import {
  DELETE,
  dynamic,
  GET,
  PATCH,
  POST,
  PUT,
} from "@/app/api/[...path]/route";

test("catch-all API route is force-dynamic and returns standard 404 JSON without echoing path", async () => {
  assert.equal(dynamic, "force-dynamic");

  const paths = ["/api/nope", "/api/nested/unknown/deep/path?secret=1"];
  for (const path of paths) {
    assert.ok(path.startsWith("/api/"));
    const response = GET();
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(response.headers.get("content-type") ?? "", /application\/json/);

    const body = await response.json();
    assert.deepEqual(body, {
      error: {
        code: "route_not_found",
        message: "API route not found.",
      },
    });
    const serialized = JSON.stringify(body);
    assert.equal(serialized.includes("nope"), false);
    assert.equal(serialized.includes("nested"), false);
    assert.equal(serialized.includes("secret"), false);
  }
});

test("unsupported HTTP methods on unknown API paths also return JSON 404", async () => {
  for (const handler of [POST, PUT, PATCH, DELETE]) {
    const response = handler();
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error.code, "route_not_found");
  }
});

test("existing API routes remain present alongside the catch-all handler", () => {
  const existingRoutes = [
    "../../../app/api/anchors/route.ts",
    "../../../app/api/anchors/[slug]/route.ts",
    "../../../app/api/corridors/route.ts",
    "../../../app/api/corridors/[slug]/route.ts",
    "../../../app/api/rates/route.ts",
    "../../../app/api/rates/history/route.ts",
    "../../../app/api/reputation/route.ts",
    "../../../app/api/reputation/[slug]/route.ts",
    "../../../app/api/internal/cron/refresh/route.ts",
  ];
  for (const relative of existingRoutes) {
    assert.equal(
      existsSync(new URL(relative, import.meta.url)),
      true,
      `Missing expected route: ${relative}`,
    );
  }
});
