#!/usr/bin/env node

/**
 * Example: Fetching anchor reputation scores via the public read-only API.
 * Usage:
 *   node get-reputation.js [anchor-slug]
 *
 * Demonstrates:
 * - Querying global reputation summary or a specific anchor's reputation score
 * - Validating anchor slug parameter when provided
 * - Interpreting reputation scores, confidence tiers, and evidence counts honestly
 * - Handling missing evidence, null scores, rate limits (429), and degraded states
 */

import { getReputation, getReputationBySlug } from './client.js';
import { pathToFileURL } from 'node:url';

async function main() {
  const slug = process.argv[2];

  try {
    if (slug) {
      console.log(`[INFO] Querying reputation for anchor '${slug}'...`);
      const { data, status, degraded } = await getReputationBySlug(slug);
      console.log(`[SUCCESS] Status: ${status}`);

      if (degraded) {
        console.warn(
          '[WARNING] Response indicates degraded or stale reputation evidence.',
        );
      }

      const rep = data?.reputation;
      if (!rep) {
        console.error('[ERROR] No reputation data in response');
        process.exitCode = 1;
        return;
      }

      const score = rep.score;
      const scoreDisplay = score !== null ? `${score}/100` : '(insufficient evidence)';
      const evidenceCount = rep.evidence?.outcomeCount ?? 'N/A';
      const scoreBand = rep.scoreBand || 'unrated';
      const state = rep.state || 'unknown';

      console.log(`Anchor: ${rep.anchor?.slug || slug}`);
      console.log(`  Name: ${rep.anchor?.name || 'N/A'}`);
      console.log(`  State: ${state}`);
      console.log(`  Reputation Score: ${scoreDisplay}`);
      console.log(`  Score Band: ${scoreBand}`);
      console.log(`  Evidence Outcome Count: ${evidenceCount}`);

      if (rep.metrics) {
        console.log('  Metrics:');
        console.log(`    Fill Rate (7d): ${rep.metrics.fillRate7d ?? 'N/A'}`);
        console.log(`    Fill Rate (30d): ${rep.metrics.fillRate30d ?? 'N/A'}`);
        console.log(`    Settle P50 (ms): ${rep.metrics.settleP50Ms ?? 'N/A'}`);
        console.log(`    Settle P95 (ms): ${rep.metrics.settleP95Ms ?? 'N/A'}`);
      }

      console.log('\nFull JSON Payload:');
      console.log(JSON.stringify(data, null, 2));
    } else {
      console.log('[INFO] Querying global reputation directory...');
      const { data, status, degraded } = await getReputation();
      console.log(`[SUCCESS] Status: ${status}`);

      if (degraded) {
        console.warn(
          '[WARNING] Response indicates degraded or stale reputation evidence.',
        );
      }

      const items = Array.isArray(data?.reputation) ? data.reputation : [];

      console.log(`Retrieved ${items.length} reputation entry/entries:`);
      if (items.length === 0) {
        console.log('  (No reputation entries available)');
      } else {
        items.slice(0, 5).forEach((item) => {
          const name = item.anchor?.slug || item.anchor?.name || 'Unknown';
          const score = item.score;
          const scoreDisplay = score !== null ? `${score}/100` : '(insufficient evidence)';
          const scoreBand = item.scoreBand || 'unrated';
          const state = item.state || 'unknown';
          console.log(`  - ${name}: Score: ${scoreDisplay}, Band: ${scoreBand}, State: ${state}`);
        });
        if (items.length > 5) {
          console.log(`  ... and ${items.length - 5} more entry/entries`);
        }
      }

      console.log('\nFull JSON Payload:');
      console.log(JSON.stringify(data, null, 2));
    }
  } catch (err) {
    console.error(`[ERROR] Failed to fetch reputation data: ${err.message}`);
    if (err.status) console.error(`  Status code: ${err.status} (${err.code})`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}

export { main };
