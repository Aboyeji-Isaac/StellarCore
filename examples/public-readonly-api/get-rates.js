#!/usr/bin/env node

/**
 * Example: Fetching FX exchange rates via the public read-only API.
 * Usage:
 *   node get-rates.js [corridor]
 *
 * Demonstrates:
 * - Querying live corridor rates without secrets or mutations
 * - Inspecting median rate, anchor quotes, and observation timestamps
 * - Interpreting degraded headers and nullable median rates honestly
 */

import { getRates } from './client.js';
import { pathToFileURL } from 'node:url';

async function main() {
  const corridor = process.argv[2];

  if (!corridor) {
    console.error('[ERROR] corridor parameter is required');
    console.error('Usage: node get-rates.js <corridor>');
    console.error('Example: node get-rates.js usdc-us-brl-br');
    process.exitCode = 1;
    return;
  }

  try {
    console.log(`[INFO] Querying current rates for corridor: ${corridor}...`);
    const { data, status, degraded } = await getRates({ corridor });
    console.log(`[SUCCESS] Status: ${status}`);

    if (degraded) {
      console.warn(
        '[WARNING] Response indicates stale or degraded evidence.',
      );
    }

    if (data && typeof data === 'object') {
      const corridorData = data.corridor || {};
      const medianDisplay =
        data.medianRate !== null && data.medianRate !== undefined
          ? data.medianRate
          : '(null - insufficient evidence)';
      console.log(`  - Corridor: ${corridorData.slug || corridor}`);
      console.log(`    Median Rate: ${medianDisplay}`);
      console.log(`    Source Count: ${data.sourceCount ?? 'N/A'}`);
      console.log(`    Fresh Source Count: ${data.freshSourceCount ?? 'N/A'}`);
      console.log(`    State: ${data.state || 'unknown'}`);
    }

    console.log('\nFull JSON Payload:');
    console.log(JSON.stringify(data, null, 2));
  } catch (err) {
    console.error(`[ERROR] Failed to fetch rates: ${err.message}`);
    if (err.status) console.error(`  Status code: ${err.status} (${err.code})`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}

export { main };
