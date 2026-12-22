import { auditOpenApi } from "@/lib/api/openapi/audit";

/** Checks public/openapi.json against the contract fixtures (#777). */
const result = auditOpenApi();
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
if (!result.ok) process.exitCode = 1;
