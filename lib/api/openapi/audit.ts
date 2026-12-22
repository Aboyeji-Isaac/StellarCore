import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkValue, lintSchema, type JsonSchema } from "./schemaCheck";

/**
 * Checks public/openapi.json (#777):
 * - it is a structurally valid OpenAPI 3.1 document using only the schema
 *   features this project's checker understands;
 * - it describes exactly the public read-only routes, never internal ones;
 * - every committed API contract fixture matches its described response, with
 *   closed objects, so a field gained, lost or changed fails the check.
 */
export const PUBLIC_OPENAPI_PATHS = Object.freeze([
  "/api/anchors",
  "/api/anchors/{slug}",
  "/api/corridors",
  "/api/corridors/{slug}",
  "/api/health",
  "/api/rates",
  "/api/rates/history",
  "/api/reputation",
  "/api/reputation/{slug}",
]);

const HTTP_METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"] as const;

type ManifestEntry = Readonly<{ name: string; path: string }>;
type Fixture = Readonly<{
  name: string;
  endpoint: string;
  method: string;
  expectedStatus: number;
  body: unknown;
}>;

export type OpenApiAuditResult = Readonly<{
  ok: boolean;
  checkedFixtures: number;
  problems: readonly string[];
}>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** "GET /api/anchors/:slug" -> "/api/anchors/{slug}"; a query string is dropped. */
export function fixtureEndpointToPath(endpoint: string): string {
  const path = endpoint.replace(/^[A-Z]+\s+/, "").split("?", 1)[0]!;
  return path.replace(/:([A-Za-z]+)/g, "{$1}");
}

export function auditOpenApiDocument(
  spec: unknown,
  fixtures: readonly Fixture[],
): OpenApiAuditResult {
  const problems: string[] = [];
  if (!isRecord(spec)) return { ok: false, checkedFixtures: 0, problems: ["spec is not a JSON object"] };
  const root = spec as JsonSchema;

  if (typeof spec.openapi !== "string" || !/^3\.1\.\d+$/.test(spec.openapi)) {
    problems.push(`openapi must be 3.1.x, got ${String(spec.openapi)}`);
  }
  if (!isRecord(spec.info) || typeof spec.info.title !== "string" || typeof spec.info.version !== "string") {
    problems.push("info.title and info.version are required");
  }
  if (!isRecord(spec.paths)) {
    problems.push("paths is required");
    return { ok: false, checkedFixtures: 0, problems };
  }

  const paths = Object.keys(spec.paths).sort();
  const expected = [...PUBLIC_OPENAPI_PATHS].sort();
  for (const path of paths) {
    if (path.startsWith("/api/internal")) problems.push(`internal route must not be described: ${path}`);
    else if (!expected.includes(path)) problems.push(`unexpected path: ${path}`);
  }
  for (const path of expected) if (!paths.includes(path)) problems.push(`missing public path: ${path}`);

  const operationIds = new Set<string>();
  for (const [path, item] of Object.entries(spec.paths)) {
    if (!isRecord(item)) {
      problems.push(`${path}: path item must be an object`);
      continue;
    }
    for (const method of HTTP_METHODS) {
      const operation = item[method];
      if (operation === undefined) continue;
      if (method !== "get") problems.push(`${path}: only GET is public, found ${method}`);
      if (!isRecord(operation)) continue;
      if (typeof operation.operationId !== "string") problems.push(`${path}: operationId is required`);
      else if (operationIds.has(operation.operationId)) problems.push(`duplicate operationId ${operation.operationId}`);
      else operationIds.add(operation.operationId);
      if (Array.isArray(operation.parameters)) {
        for (const parameter of operation.parameters) {
          if (!isRecord(parameter) || typeof parameter.name !== "string"
            || !["query", "path", "header"].includes(String(parameter.in)) || !isRecord(parameter.schema)) {
            problems.push(`${path}: each parameter needs name, in and schema`);
          }
        }
      }
      const pathParams = [...path.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
      for (const name of pathParams) {
        const declared = Array.isArray(operation.parameters) && operation.parameters.some(
          (parameter) => isRecord(parameter) && parameter.in === "path" && parameter.name === name && parameter.required === true,
        );
        if (!declared) problems.push(`${path}: path parameter "${name}" must be declared and required`);
      }
      if (!isRecord(operation.responses) || Object.keys(operation.responses).length === 0) {
        problems.push(`${path}: responses are required`);
        continue;
      }
      for (const [status, response] of Object.entries(operation.responses)) {
        if (!/^[1-5]\d\d$/.test(status)) problems.push(`${path}: response key ${status} must be an HTTP status`);
        if (!isRecord(response) || typeof response.description !== "string") {
          problems.push(`${path} ${status}: description is required`);
          continue;
        }
        const schema = isRecord(response.content) && isRecord(response.content["application/json"])
          ? response.content["application/json"].schema
          : undefined;
        if (isRecord(schema)) lintSchema(root, schema, `${path} ${status}`, problems);
      }
    }
  }

  const schemas = isRecord(spec.components) && isRecord(spec.components.schemas) ? spec.components.schemas : {};
  for (const [name, schema] of Object.entries(schemas)) {
    if (isRecord(schema)) lintSchema(root, schema, `#/components/schemas/${name}`, problems);
    else problems.push(`#/components/schemas/${name}: not a schema`);
  }

  const rateText = JSON.stringify([schemas.RatesResponse, schemas.RateHistoryResponse]).toLowerCase();
  if (!rateText.includes("indicative") || !rateText.includes("not an executable quote")) {
    problems.push("rate schemas must say rates are indicative and not an executable quote");
  }

  let checkedFixtures = 0;
  for (const fixture of fixtures) {
    const path = fixtureEndpointToPath(fixture.endpoint);
    const operation = isRecord(spec.paths[path]) ? (spec.paths[path] as Record<string, unknown>)[fixture.method.toLowerCase()] : undefined;
    const response = isRecord(operation) && isRecord(operation.responses)
      ? operation.responses[String(fixture.expectedStatus)]
      : undefined;
    const schema = isRecord(response) && isRecord(response.content) && isRecord(response.content["application/json"])
      ? response.content["application/json"].schema
      : undefined;
    if (!isRecord(schema)) {
      problems.push(`${fixture.name}: no ${fixture.expectedStatus} JSON response described for ${fixture.method} ${path}`);
      continue;
    }
    checkedFixtures += 1;
    for (const error of checkValue(root, schema, fixture.body)) problems.push(`${fixture.name}: ${error}`);
  }

  return Object.freeze({ ok: problems.length === 0, checkedFixtures, problems: Object.freeze(problems) });
}

/** Reads the committed spec and every fixture listed in the contract manifest. */
export function auditOpenApi(baseDir: string = process.cwd()): OpenApiAuditResult {
  const spec: unknown = JSON.parse(readFileSync(join(baseDir, "public", "openapi.json"), "utf8"));
  const contractDir = join(baseDir, "contracts", "api", "v1");
  const manifest = JSON.parse(readFileSync(join(contractDir, "manifest.json"), "utf8")) as { fixtures: ManifestEntry[] };
  const fixtures = manifest.fixtures.map(
    (entry) => JSON.parse(readFileSync(join(contractDir, entry.path), "utf8")) as Fixture,
  );
  return auditOpenApiDocument(spec, fixtures);
}
