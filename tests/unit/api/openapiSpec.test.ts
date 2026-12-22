import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { auditOpenApi, auditOpenApiDocument, PUBLIC_OPENAPI_PATHS } from "@/lib/api/openapi/audit";

const spec = JSON.parse(readFileSync(join(process.cwd(), "public", "openapi.json"), "utf8")) as Record<string, unknown>;
const anchorsSuccess = JSON.parse(readFileSync(
  join(process.cwd(), "contracts", "api", "v1", "fixtures", "anchors", "list-success.json"),
  "utf8",
)) as { name: string; endpoint: string; method: string; expectedStatus: number; body: { anchors: Record<string, unknown>[] } };

test("the committed OpenAPI file describes every public route and matches every contract fixture", () => {
  const result = auditOpenApi();
  assert.deepEqual(result.problems, []);
  assert.equal(result.ok, true);
  assert.equal(result.checkedFixtures, 39);
  assert.deepEqual(Object.keys(spec.paths as object).sort(), [...PUBLIC_OPENAPI_PATHS].sort());
});

test("a fixture that gains, loses or changes a field fails the check", () => {
  const anchor = anchorsSuccess.body.anchors[0]!;
  const variants = [
    { ...anchor, unexpected: true },
    Object.fromEntries(Object.entries(anchor).filter(([key]) => key !== "homeDomain")),
    { ...anchor, corridorCount: "2" },
  ];
  for (const changed of variants) {
    const fixture = { ...anchorsSuccess, body: { ...anchorsSuccess.body, anchors: [changed] } };
    const result = auditOpenApiDocument(spec, [fixture]);
    assert.equal(result.ok, false, JSON.stringify(changed));
  }
});

test("an internal route or a missing public route fails the check", () => {
  const paths = { ...(spec.paths as Record<string, unknown>) };
  delete paths["/api/rates"];
  paths["/api/internal/cron/refresh"] = paths["/api/anchors"];
  const result = auditOpenApiDocument({ ...spec, paths }, []);
  assert.ok(result.problems.includes("missing public path: /api/rates"));
  assert.ok(result.problems.includes("internal route must not be described: /api/internal/cron/refresh"));
});

test("rate descriptions say rates are indicative and not executable quotes", () => {
  const schemas = (spec.components as { schemas: Record<string, { description?: string }> }).schemas;
  for (const name of ["RatesResponse", "RateHistoryResponse"]) {
    assert.match(schemas[name]!.description ?? "", /indicative/);
    assert.match(schemas[name]!.description ?? "", /not an executable quote/);
  }
});

test("open objects and unsupported schema keywords are reported", () => {
  const schemas = (spec.components as { schemas: Record<string, unknown> }).schemas;
  const broken = {
    ...spec,
    components: {
      ...(spec.components as object),
      schemas: { ...schemas, Loose: { type: "object", properties: { a: { type: "string" } } }, Odd: { type: "string", nope: 1 } },
    },
  };
  const result = auditOpenApiDocument(broken, []);
  assert.ok(result.problems.some((problem) => problem.includes("Loose") && problem.includes("additionalProperties")));
  assert.ok(result.problems.some((problem) => problem.includes("Odd") && problem.includes("nope")));
});
