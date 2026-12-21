import type { Metadata } from "next";
import Link from "next/link";
import { ANCHOR_REGISTRY } from "@/constants/anchors";
import { CORRIDOR_REGISTRY } from "@/constants/corridors";
import { ProductHeader } from "@/components/ui/ProductHeader";

export const metadata: Metadata = {
  title: "About — StellarCore",
  description:
    "What StellarCore does, where its data comes from, and what it never does.",
};

const REPORT_URL =
  "https://github.com/Aboyeji-Isaac/StellarCore/issues/new?template=report-incorrect-data.md";
const ADD_ANCHOR_URL =
  "https://github.com/Aboyeji-Isaac/StellarCore/issues/new?template=add-anchor.md";
const ADD_CORRIDOR_URL =
  "https://github.com/Aboyeji-Isaac/StellarCore/issues/new?template=add-corridor.md";

export default function AboutPage() {
  const anchorCount = ANCHOR_REGISTRY.length;
  const corridorCount = CORRIDOR_REGISTRY.length;

  return (
    <>
      <ProductHeader current="detail" />
      <main id="main-content" className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-bold sm:text-4xl">About StellarCore</h1>
      <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
        StellarCore is a read-only intelligence layer for Stellar anchors. It
        organizes and presents anchor metadata, reviewed corridor relationships,
        stored SEP-38 indicative-rate observations, and reputation evaluations
        derived from evidence persisted by StellarCore.
      </p>

      <h2 className="mt-6 text-xl font-semibold">What StellarCore does</h2>
      <ul className="mt-2 list-disc space-y-1 pl-6 text-sm leading-relaxed">
        <li>
          Maintains a reviewed registry of {anchorCount} anchors and{" "}
          {corridorCount} corridors.
        </li>
        <li>
          Synchronizes configured anchors using each anchor&apos;s SEP-1
          stellar.toml metadata.
        </li>
        <li>
          Stores SEP-38 indicative-rate observations as timestamped snapshots.
        </li>
        <li>
          Publishes reputation evaluations derived from persisted evidence.
        </li>
        <li>Exposes a read-only public dashboard and public API.</li>
      </ul>

      <h2 className="mt-6 text-xl font-semibold">What StellarCore does not do</h2>
      <p className="mt-2 text-sm leading-relaxed">
        StellarCore never sends, receives, holds, or exchanges money, and gives
        no financial advice. It does not execute transfers, provide firm quotes,
        or guarantee that an anchor is currently accepting customers.
      </p>

      <h2 className="mt-6 text-xl font-semibold">Where the data comes from</h2>
      <p className="mt-2 text-sm leading-relaxed">
        Anchor metadata comes from each anchor&apos;s SEP-1 stellar.toml. Corridor
        relationships are reviewed and stored by maintainers. Rate observations
        come from reviewed SEP-38 candidate configuration. Reputation scores are
        computed from persisted evidence.
      </p>

      <h2 className="mt-6 text-xl font-semibold">How anchors and corridors are reviewed</h2>
      <p className="mt-2 text-sm leading-relaxed">
        Registry inclusion is a maintainer decision. Proposals are reviewed
        before any registry change is merged. A reviewed entry means the
        relationship is represented in StellarCore&apos;s data; it does not prove
        a live, available, or executable transfer route.
      </p>

      <h2 className="mt-6 text-xl font-semibold">Known limits</h2>
      <ul className="mt-2 list-disc space-y-1 pl-6 text-sm leading-relaxed">
        <li>
          Persisted status and advertised capabilities are not real-time health
          checks.
        </li>
        <li>
          Indicative-rate observations are records of past prices, not firm
          quotes.
        </li>
        <li>
          Reputation scores require sufficient persisted evidence and may be
          null.
        </li>
        <li>
          Trusted production outcome ingestion is not currently available.
        </li>
      </ul>

      <h2 className="mt-6 text-xl font-semibold">Report incorrect data</h2>
      <p className="mt-2 text-sm leading-relaxed">
        Found something wrong about an anchor or corridor?{" "}
        <Link href={REPORT_URL} className="underline">
          Report incorrect data
        </Link>
        . You can also propose changes:
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-6 text-sm leading-relaxed">
        <li>
          <Link href={ADD_ANCHOR_URL} className="underline">
            Propose a new anchor
          </Link>
        </li>
        <li>
          <Link href={ADD_CORRIDOR_URL} className="underline">
            Propose a new corridor
          </Link>
        </li>
      </ul>

      <p className="mt-6 text-xs text-[var(--muted)]">
        StellarCore does not partner with, or hold approval from, any anchor or
        the Stellar Development Foundation.
      </p>
      </main>
    </>
  );
}