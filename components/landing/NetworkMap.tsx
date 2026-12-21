import Link from "next/link";
import type { CorridorRegistryEntry } from "@/types/corridor";
import { REVIEWED_COUNTRY_MAP_POINTS, WORLD_GRATICULE_PATH, WORLD_LAND_PATH } from "./worldMapGeometry";

type ReviewedCorridor = Pick<
  CorridorRegistryEntry,
  "slug" | "assetCodeFrom" | "countryFrom" | "assetCodeTo" | "countryTo"
>;

function corridorLabel(corridor: ReviewedCorridor) {
  return `${corridor.assetCodeFrom} · ${corridor.countryFrom} → ${corridor.assetCodeTo} · ${corridor.countryTo}`;
}

function countryPoint(countryCode: string) {
  return REVIEWED_COUNTRY_MAP_POINTS[
    countryCode as keyof typeof REVIEWED_COUNTRY_MAP_POINTS
  ];
}

export function NetworkMap({ reviewedCorridors }: { reviewedCorridors: readonly ReviewedCorridor[] }) {
  const mappedCorridors = reviewedCorridors.flatMap((corridor) => {
    const from = countryPoint(corridor.countryFrom);
    const to = countryPoint(corridor.countryTo);
    return from && to ? [{ corridor, from, to }] : [];
  });
  const reviewedCountries = Array.from(
    new Set(reviewedCorridors.flatMap((corridor) => [corridor.countryFrom, corridor.countryTo])),
  ).flatMap((countryCode) => {
    const point = countryPoint(countryCode);
    return point ? [{ countryCode, ...point }] : [];
  });
  const accessibleSummary = reviewedCorridors.map(corridorLabel).join("; ");
  const omittedCorridors = reviewedCorridors.length - mappedCorridors.length;

  return (
    <figure
      className="network-map"
      aria-labelledby="reviewed-corridor-map-caption"
    >
      <div className="map-glow" aria-hidden="true" />
      <svg viewBox="0 0 1200 500" aria-hidden="true" focusable="false">
        <g className="map-graticule">
          <path d={WORLD_GRATICULE_PATH} />
        </g>
        <g className="world-land">
          <path d={WORLD_LAND_PATH} />
        </g>
        <g className="reviewed-corridor-geography">
          {mappedCorridors.map(({ corridor, from, to }) => {
            if (corridor.countryFrom === corridor.countryTo) {
              return (
                <g className="local-corridor" key={corridor.slug}>
                  <circle cx={from.x} cy={from.y} r="18" />
                  <circle cx={from.x} cy={from.y} r="25" />
                </g>
              );
            }

            const controlX = (from.x + to.x) / 2;
            const controlY = Math.min(from.y, to.y) - 120;
            return (
              <path
                className="corridor corridor-cross-country"
                d={`M${from.x} ${from.y} Q${controlX} ${controlY} ${to.x} ${to.y}`}
                key={corridor.slug}
              />
            );
          })}
          {reviewedCountries.map((country) => (
            <g className="configuration-country" key={country.countryCode}>
              <line x1={country.x - 8} y1={country.y} x2={country.x + 8} y2={country.y} />
              <line x1={country.x} y1={country.y - 8} x2={country.x} y2={country.y + 8} />
              <circle cx={country.x} cy={country.y} r="5" />
              <text className="map-country-label" x={country.labelX} y={country.labelY}>
                {country.label}
              </text>
            </g>
          ))}
        </g>
      </svg>
      {omittedCorridors > 0 && (
        <p className="map-omitted-count" role="status">
          {omittedCorridors} reviewed {omittedCorridors === 1 ? "corridor is" : "corridors are"} not shown on the map because a country position is unavailable.
        </p>
      )}
      <div className="map-evidence-key" aria-label="Evidence key">
        <span><i className="configuration-key" /> Reviewed configuration</span>
        <span><i className="observation-key" /> Persisted observations: dashboard only</span>
      </div>
      <ul className="map-corridor-list" aria-label="Reviewed corridor configuration">
        {reviewedCorridors.map((corridor) => (
          <li key={corridor.slug}>
            <Link
              className="map-corridor-link underline-offset-4 transition-colors hover:text-[var(--accent)] hover:underline focus-visible:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              href={`/corridors/${encodeURIComponent(corridor.slug)}`}
            >
              {corridorLabel(corridor)}
              <span className="sr-only"> — view reviewed corridor evidence</span>
            </Link>
            <small>{corridor.countryFrom === corridor.countryTo ? "local geography" : "cross-country geography"}</small>
          </li>
        ))}
      </ul>
      <div className="route-readout">
        <span>Reviewed configuration geography</span>
        <strong>Configuration ≠ observation</strong>
      </div>
      <figcaption className="map-accessible-summary" id="reviewed-corridor-map-caption">
        Reviewed corridor configuration: {accessibleSummary}. Same-country corridors use local rings,
        while cross-country corridors use geographic arcs. Persisted observations are not plotted on
        this landing-page map and remain available in the dashboard.
      </figcaption>
    </figure>
  );
}
