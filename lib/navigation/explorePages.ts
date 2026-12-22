export type ExploreGroup = Readonly<{
  title: string;
  pages: readonly Readonly<{ href: string; route?: string; title: string; description: string }>[];
}>;

/** Public route inventory. Keep every app page route represented below. */
export const EXPLORE_GROUPS: readonly ExploreGroup[] = Object.freeze([
  {
    title: "Compare",
    pages: [
      { href: "/compare/anchors", title: "Compare anchors", description: "Compare reviewed identities and advertised interfaces." },
      { href: "/compare/corridors", title: "Compare corridors", description: "Compare reviewed assets, countries, and associated anchors." },
    ],
  },
  {
    title: "Rates and history",
    pages: [
      { href: "/dashboard", route: "/corridors/[slug]", title: "Corridor detail", description: "Open corridor details from the dashboard to review persisted rate observations and their history." },
      { href: "/insights/historical-amount-pairs", title: "Historical amount pairs", description: "Inspect recorded source and destination amount pairs." },
      { href: "/insights/historical-fee-records", title: "Historical fee records", description: "Inspect captured fee evidence and its availability." },
      { href: "/insights/historical-source-counts", title: "Historical source counts", description: "Review observed source coverage over time." },
      { href: "/insights/history-capture-offsets", title: "History capture offsets", description: "Inspect timing offsets in stored history captures." },
      { href: "/insights/median-evidence-summary", title: "Median evidence summary", description: "Review evidence used for persisted median summaries." },
      { href: "/insights/median-exclusions", title: "Median exclusions", description: "Inspect observations excluded from median evidence." },
      { href: "/insights/median-extrema", title: "Median extrema", description: "Review the observed bounds around median evidence." },
      { href: "/insights/observed-rate-range", title: "Observed rate range", description: "Inspect persisted rate ranges by reviewed corridor." },
      { href: "/insights/rate-changes", title: "Recorded rate changes", description: "Compare each anchor's first and last recorded rate within a reviewed corridor and window." },
      { href: "/insights/rate-evidence", title: "Rate evidence", description: "Review the persisted rate evidence behind each reviewed corridor." },
      { href: "/insights/response-consistency", title: "Response consistency", description: "Check that a corridor's latest rate and history responses agree with themselves." },
      { href: "/insights/rate-history-coverage", title: "Rate history coverage", description: "Review the availability of stored rate history." },
      { href: "/insights/rate-history-table", title: "Rate history table", description: "Browse stored rate history rows." },
      { href: "/insights/rate-observation-breakdown", title: "Rate observation breakdown", description: "Inspect the state and coverage of rate observations." },
      { href: "/insights/rate-source-coverage", title: "Rate source coverage", description: "Review source coverage configured for rate evidence." },
      { href: "/insights/snapshot-source-overlap", title: "Snapshot source overlap", description: "Compare which sources appear in stored snapshots." },
    ],
  },
  {
    title: "Anchors and corridors",
    pages: [
      { href: "/dashboard", route: "/anchors/[slug]", title: "Anchor detail", description: "Open anchor details from the dashboard to review its directory record and advertised interfaces." },
      { href: "/insights/anchor-asset-pairs", title: "Anchor asset pairs", description: "Inspect reviewed anchor asset combinations." },
      { href: "/insights/anchor-sync-status-groups", title: "Anchor sync status groups", description: "Group anchors by their last recorded sync status." },
      { href: "/insights/anchor-corridor-matrix", title: "Anchor corridor matrix", description: "Review configured relationships between anchors and corridors." },
      { href: "/insights/reverse-corridor-lookup", title: "Reverse corridor lookup", description: "Check whether a corridor in the opposite direction is also reviewed." },
      { href: "/insights/corridor-evidence-coverage", title: "Corridor evidence coverage", description: "Inspect which reviewed corridors have stored evidence." },
      { href: "/insights/reviewed-corridor-membership-counts", title: "Corridor membership counts", description: "Review membership counts for configured corridors." },
      { href: "/insights/reviewed-geography", title: "Reviewed geography", description: "Explore country names and reviewed corridor directions." },
      { href: "/insights/sep-capability-matrix", title: "SEP capability matrix", description: "Compare SEP interfaces advertised in stored anchor records." },
    ],
  },
  {
    title: "Reputation",
    pages: [
      { href: "/insights/reputation-metric-availability", title: "Metric availability", description: "Review which reputation metrics have evidence." },
      { href: "/insights/reputation-readiness", title: "Reputation readiness", description: "Inspect the evidence state needed for reputation evaluation." },
      { href: "/insights/reputation-state-distribution", title: "Reputation state distribution", description: "Review counts of persisted reputation states." },
      { href: "/insights/settlement-percentile-inspector", title: "Settlement percentile inspector", description: "Inspect the recorded settlement percentile inputs." },
    ],
  },
  {
    title: "Monitoring and watchlist",
    pages: [
      { href: "/monitoring", title: "Monitoring", description: "Review the last persisted anchor synchronization states." },
      { href: "/watchlist", title: "Watchlist", description: "Keep a browser-local list of reviewed anchors and corridors." },
      { href: "/insights/current-freshness-breakdown", title: "Current freshness breakdown", description: "Review how recently evidence was stored." },
      { href: "/insights/daily-snapshot-inventory", title: "Daily snapshot inventory", description: "Inspect the inventory of stored daily snapshots." },
    ],
  },
  {
    title: "Developers",
    pages: [
      { href: "/developers/contracts", title: "Contract fixtures", description: "Browse checked-in read-only API examples." },
      { href: "/developers/explorer", title: "API explorer", description: "Explore documented read-only API endpoints." },
      { href: "/exports/directory", title: "Directory export", description: "Export reviewed directory records as CSV." },
    ],
  },
  {
    title: "Learn",
    pages: [
      { href: "/about", title: "About", description: "Read what StellarCore records, what it does not do, and where its evidence comes from." },
      { href: "/learn/evidence-states", title: "Evidence states", description: "Learn how persisted evidence states are distinguished." },
      { href: "/learn/reputation-methodology", title: "Reputation methodology", description: "Read how persisted reputation evidence is interpreted." },
      { href: "/learn/stellar-seps", title: "Stellar SEP guide", description: "Read what the six recorded Stellar SEP labels mean and what they do not establish." },
    ],
  },
  {
    title: "Home and dashboard",
    pages: [
      { href: "/", title: "Home", description: "Read the product overview and its evidence boundaries." },
      { href: "/dashboard", title: "Dashboard", description: "Review persisted anchor, corridor, and rate evidence." },
      { href: "/explore", title: "Explore", description: "Browse every public StellarCore page." },
      { href: "/status", title: "Data status", description: "Review the age and overdue state of stored rates, reputation evaluations, and anchor syncs." },
    ],
  },
]);
