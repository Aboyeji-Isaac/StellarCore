import {
  getRateHistoryApiResult,
  type RateHistoryApiDependencies,
} from "@/lib/api/rateHistory";
import { publicApiErrorResult } from "@/lib/api/errors";
import type { PublicApiErrorEnvelope } from "@/types/api/errors";
import type { StaleEvidenceMetadata } from "@/types/api/staleEvidence";
import type {
  PublicRateHistoryObservation,
  PublicRateHistoryResponse,
} from "@/types/api/rateHistory";

export const MAX_FEED_ENTRIES = 50;
export const ATOM_CONTENT_TYPE = "application/atom+xml; charset=utf-8";

const INDICATIVE_NOTICE =
  "A recorded indicative rate captured from the anchor's published quote service. It is not an offer or a firm quote.";

export type CorridorFeedResult =
  | Readonly<{ status: 200; body: string; degraded?: StaleEvidenceMetadata }>
  | Readonly<{ status: 404 | 500; body: PublicApiErrorEnvelope }>;

/**
 * Builds the Atom feed of a corridor's recorded observations from the same
 * read the public history API uses, with its default 30-day window.
 */
export async function getCorridorFeedResult(
  corridorSlug: string,
  origin: string,
  dependencies: RateHistoryApiDependencies = {},
): Promise<CorridorFeedResult> {
  const history = await getRateHistoryApiResult(corridorSlug, null, dependencies);

  if (history.status === 200) {
    return Object.freeze({
      status: 200,
      body: buildCorridorFeed(history.body, origin, history.degraded),
      ...(history.degraded ? { degraded: history.degraded } : {}),
    });
  }

  // A malformed slug can never name a corridor, so it is "not found" here.
  if (history.status === 404 || history.status === 400) {
    return Object.freeze({
      status: 404,
      body: publicApiErrorResult("corridor_not_found", "Corridor not found.").body,
    });
  }

  return Object.freeze({
    status: 500,
    body: publicApiErrorResult("internal_error", "Unable to read rate history.").body,
  });
}

export function buildCorridorFeed(
  history: PublicRateHistoryResponse,
  origin: string,
  degraded?: StaleEvidenceMetadata,
): string {
  const { corridor } = history;
  const corridorUrl = `${origin}/corridors/${corridor.slug}`;
  const feedUrl = `${corridorUrl}/feed.xml`;
  const pair = `${corridor.sourceAsset} to ${corridor.destinationAsset}`;
  const entries = selectEntries(history);
  // Stable between reads: it only moves when a new observation is recorded.
  const updated = entries[0]?.capturedAt ?? history.evaluatedAt;
  const subtitle = degraded
    ? `Served from a saved older copy generated at ${degraded.generatedAt}; it may not include the newest observations. Recorded indicative rates only, not offers or firm quotes.`
    : "Recorded indicative rates only, not offers or firm quotes.";

  const lines = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `  <id>${escapeXml(`urn:stellarcore:corridor:${corridor.slug}:observations`)}</id>`,
    `  <title>${escapeXml(`StellarCore: ${pair} rate observations`)}</title>`,
    `  <subtitle>${escapeXml(subtitle)}</subtitle>`,
    `  <updated>${escapeXml(updated)}</updated>`,
    `  <link rel="self" type="application/atom+xml" href="${escapeXml(feedUrl)}"/>`,
    `  <link rel="alternate" type="text/html" href="${escapeXml(corridorUrl)}"/>`,
    "  <author><name>StellarCore</name></author>",
    ...entries.flatMap((entry) => renderEntry(entry, corridor, corridorUrl)),
    "</feed>",
  ];

  return `${lines.join("\n")}\n`;
}

function selectEntries(
  history: PublicRateHistoryResponse,
): readonly PublicRateHistoryObservation[] {
  const unique = new Map<string, PublicRateHistoryObservation>();

  for (const point of history.points) {
    for (const observation of point.observations) {
      const key = observationKey(observation);
      if (!unique.has(key)) unique.set(key, observation);
    }
  }

  return [...unique.values()]
    .sort(
      (left, right) =>
        Date.parse(right.capturedAt) - Date.parse(left.capturedAt)
        || compareText(left.anchor.slug, right.anchor.slug),
    )
    .slice(0, MAX_FEED_ENTRIES);
}

function renderEntry(
  observation: PublicRateHistoryObservation,
  corridor: PublicRateHistoryResponse["corridor"],
  corridorUrl: string,
): readonly string[] {
  // The stored rate is the amount of the source asset for one unit of the
  // destination asset, e.g. "5.10 USDC per 1 BRL".
  const rate = `${observation.rate} ${corridor.sourceAsset} per 1 ${corridor.destinationAsset}`;
  const summary = `${observation.anchor.name} recorded ${rate} at ${observation.capturedAt}. ${INDICATIVE_NOTICE}`;

  return [
    "  <entry>",
    `    <id>${escapeXml(observationId(corridor.slug, observation))}</id>`,
    `    <title>${escapeXml(`${observation.anchor.name}: ${rate}`)}</title>`,
    `    <link rel="alternate" type="text/html" href="${escapeXml(corridorUrl)}"/>`,
    `    <published>${escapeXml(observation.capturedAt)}</published>`,
    `    <updated>${escapeXml(observation.capturedAt)}</updated>`,
    `    <summary type="text">${escapeXml(summary)}</summary>`,
    "  </entry>",
  ];
}

/** One recorded observation: the same anchor capturing at the same instant. */
function observationKey(observation: PublicRateHistoryObservation): string {
  return `${observation.anchor.slug}\0${observation.capturedAt}`;
}

function observationId(
  corridorSlug: string,
  observation: PublicRateHistoryObservation,
): string {
  return `urn:stellarcore:corridor:${corridorSlug}:observation:${observation.anchor.slug}:${observation.capturedAt}`;
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

// Characters that are not allowed anywhere in an XML 1.0 document.
const INVALID_XML_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export function escapeXml(value: string): string {
  return value
    .replace(INVALID_XML_CHARACTERS, "�")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
