/**
 * A small, dependency-free JSON Schema checker for the subset used in
 * public/openapi.json (#777). It supports: $ref (local), type (including
 * "null" in a type list), enum, const, properties, required,
 * additionalProperties, items, oneOf, anyOf, allOf, minimum, maximum,
 * minLength, maxLength, pattern and minItems. An unknown keyword is reported,
 * so the spec cannot quietly use something this checker ignores.
 */
export type JsonSchema = Readonly<Record<string, unknown>>;

const SUPPORTED_KEYWORDS = new Set([
  "$ref", "type", "enum", "const", "properties", "required", "additionalProperties",
  "items", "oneOf", "anyOf", "allOf", "minimum", "maximum", "minLength", "maxLength",
  "pattern", "minItems", "maxItems", "format",
  // Annotations, ignored for checking.
  "description", "title", "example", "examples", "deprecated", "readOnly",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function typeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value;
}

function typeMatches(expected: string, value: unknown): boolean {
  const actual = typeOf(value);
  return expected === actual || (expected === "number" && actual === "integer");
}

export function resolveRef(root: JsonSchema, ref: string): JsonSchema {
  if (!ref.startsWith("#/")) throw new Error(`Only local $ref values are supported: ${ref}`);
  let node: unknown = root;
  for (const part of ref.slice(2).split("/")) {
    if (!isRecord(node) || !(part in node)) throw new Error(`Unresolved $ref: ${ref}`);
    node = node[part];
  }
  if (!isRecord(node)) throw new Error(`$ref does not point to a schema: ${ref}`);
  return node;
}

/** Problems with the schema itself (unknown keywords, open objects, bad refs). */
export function lintSchema(root: JsonSchema, schema: JsonSchema, path: string, problems: string[]): void {
  for (const key of Object.keys(schema)) {
    if (!SUPPORTED_KEYWORDS.has(key)) problems.push(`${path}: unsupported keyword "${key}"`);
  }
  if (typeof schema.$ref === "string") {
    try {
      resolveRef(root, schema.$ref);
    } catch (error) {
      problems.push(`${path}: ${(error as Error).message}`);
    }
    return;
  }
  if (isRecord(schema.properties)) {
    if (schema.additionalProperties === undefined) {
      problems.push(`${path}: object with properties must declare additionalProperties`);
    }
    for (const [name, child] of Object.entries(schema.properties)) {
      if (isRecord(child)) lintSchema(root, child, `${path}.${name}`, problems);
      else problems.push(`${path}.${name}: not a schema`);
    }
    if (Array.isArray(schema.required)) {
      for (const name of schema.required) {
        if (typeof name !== "string" || !(name in schema.properties)) {
          problems.push(`${path}: required "${String(name)}" is not a declared property`);
        }
      }
    }
  }
  if (isRecord(schema.additionalProperties)) lintSchema(root, schema.additionalProperties, `${path}.*`, problems);
  if (isRecord(schema.items)) lintSchema(root, schema.items, `${path}[]`, problems);
  for (const key of ["oneOf", "anyOf", "allOf"] as const) {
    const list = schema[key];
    if (list === undefined) continue;
    if (!Array.isArray(list) || list.length === 0) {
      problems.push(`${path}: ${key} must be a non-empty list`);
      continue;
    }
    list.forEach((child, index) => {
      if (isRecord(child)) lintSchema(root, child, `${path}.${key}[${index}]`, problems);
      else problems.push(`${path}.${key}[${index}]: not a schema`);
    });
  }
}

/** Checks a value against a schema. Returns human-readable mismatches. */
export function checkValue(root: JsonSchema, schema: JsonSchema, value: unknown, path = "$"): string[] {
  if (typeof schema.$ref === "string") return checkValue(root, resolveRef(root, schema.$ref), value, path);
  const errors: string[] = [];

  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((type) => typeof type === "string" && typeMatches(type, value))) {
      return [`${path}: expected ${types.join(" or ")}, got ${typeOf(value)}`];
    }
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((option) => option === value)) {
    errors.push(`${path}: ${JSON.stringify(value)} is not one of ${JSON.stringify(schema.enum)}`);
  }
  if ("const" in schema && schema.const !== value) {
    errors.push(`${path}: expected ${JSON.stringify(schema.const)}`);
  }
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) errors.push(`${path}: below minimum`);
    if (typeof schema.maximum === "number" && value > schema.maximum) errors.push(`${path}: above maximum`);
  }
  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) errors.push(`${path}: too short`);
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) errors.push(`${path}: too long`);
    if (typeof schema.pattern === "string" && !new RegExp(schema.pattern, "u").test(value)) {
      errors.push(`${path}: does not match ${schema.pattern}`);
    }
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) errors.push(`${path}: too few items`);
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) errors.push(`${path}: too many items`);
    if (isRecord(schema.items)) {
      const itemSchema = schema.items;
      value.forEach((item, index) => errors.push(...checkValue(root, itemSchema, item, `${path}[${index}]`)));
    }
  }
  if (isRecord(value) && (isRecord(schema.properties) || schema.additionalProperties !== undefined)) {
    const properties = isRecord(schema.properties) ? schema.properties : {};
    const required = Array.isArray(schema.required) ? schema.required : [];
    for (const name of required) {
      if (typeof name === "string" && !(name in value)) errors.push(`${path}: missing required "${name}"`);
    }
    for (const [name, child] of Object.entries(value)) {
      const propertySchema = properties[name];
      if (isRecord(propertySchema)) {
        errors.push(...checkValue(root, propertySchema, child, `${path}.${name}`));
      } else if (schema.additionalProperties === false) {
        errors.push(`${path}: unexpected field "${name}"`);
      } else if (isRecord(schema.additionalProperties)) {
        errors.push(...checkValue(root, schema.additionalProperties, child, `${path}.${name}`));
      }
    }
  }
  if (Array.isArray(schema.allOf)) {
    for (const child of schema.allOf) if (isRecord(child)) errors.push(...checkValue(root, child, value, path));
  }
  if (Array.isArray(schema.anyOf)) {
    const ok = schema.anyOf.some((child) => isRecord(child) && checkValue(root, child, value, path).length === 0);
    if (!ok) errors.push(`${path}: matches none of anyOf`);
  }
  if (Array.isArray(schema.oneOf)) {
    const matches = schema.oneOf.filter((child) => isRecord(child) && checkValue(root, child, value, path).length === 0);
    if (matches.length !== 1) errors.push(`${path}: matches ${matches.length} of oneOf, expected exactly 1`);
  }
  return errors;
}
