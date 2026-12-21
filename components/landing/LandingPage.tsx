import Image from "next/image";
import Link from "next/link";
import { ProductHeader } from "@/components/ui/ProductHeader";
import type { CorridorRegistryEntry } from "@/types/corridor";
import { LandingAnimationGate } from "./LandingAnimationGate";
import { NetworkMap } from "./NetworkMap";
export { NetworkMap } from "./NetworkMap";

type ReviewedCorridor = Pick<
  CorridorRegistryEntry,
  "slug" | "assetCodeFrom" | "countryFrom" | "assetCodeTo" | "countryTo"
>;

const INSPECTION_AREAS = Object.freeze([
  Object.freeze({
    area: "Anchors",
    title: "Reviewed identities",
    detail: "Advertised interfaces",
  }),
  Object.freeze({
    area: "Corridors",
    title: "Persisted associations",
    detail: "Anchor relationships",
  }),
  Object.freeze({
    area: "Rate evidence",
    title: "Stored observations",
    detail: "Freshness and eligibility",
  }),
  Object.freeze({
    area: "Reputation",
    title: "Evidence-aware evaluation",
    detail: "Null when unsupported",
  }),
]);

const EVIDENCE_PRINCIPLES = Object.freeze([
  Object.freeze({
    kicker: "Reviewed configuration",
    title: "Known, not assumed.",
    copy: "Anchor and corridor candidates are deliberately reviewed before they enter StellarCore's observation boundary.",
    signal: "Configured",
    boundary: "Not operational proof",
    tone: "lime",
  }),
  Object.freeze({
    kicker: "Advertised interfaces",
    title: "Reported, not certified.",
    copy: "Persisted SEP metadata describes what an anchor advertised during synchronization, not what is reachable now.",
    signal: "Synchronized",
    boundary: "Not availability",
    tone: "cyan",
  }),
  Object.freeze({
    kicker: "Rate observations",
    title: "Stored with time.",
    copy: "Indicative observations retain their capture time, freshness, and eligibility instead of becoming an evergreen quote.",
    signal: "Timestamped",
    boundary: "Not a firm quote",
    tone: "violet",
  }),
  Object.freeze({
    kicker: "Reputation evidence",
    title: "Null until supported.",
    copy: "Scores remain unpublished when legitimate transfer-outcome evidence is too sparse for the required threshold.",
    signal: "Evidence-aware",
    boundary: "No synthetic score",
    tone: "amber",
  }),
]);

const PRODUCT_CONTRACT = Object.freeze([
  Object.freeze({ title: "Read only", copy: "Inspect intelligence without initiating transfers." }),
  Object.freeze({ title: "Persisted first", copy: "Public views reflect evidence StellarCore has stored." }),
  Object.freeze({ title: "Freshness shown", copy: "Recent and stale observations remain distinct." }),
  Object.freeze({ title: "Null stays null", copy: "Missing evidence never becomes a fabricated zero." }),
]);

function BrandLogo() {
  return (
    <Image
      className="brand-logo"
      src="/StellarCore-logo.png"
      alt=""
      width={135}
      height={128}
      priority
      aria-hidden="true"
    />
  );
}

function Arrow() {
  return <span aria-hidden="true">↗</span>;
}

function Hero({ reviewedCorridors }: { reviewedCorridors: readonly ReviewedCorridor[] }) {
  return (
    <section className="hero" id="top">
      <div className="hero-kicker reveal-item">
        <span>Read-only Stellar intelligence</span>
        <span>Built on Stellar</span>
      </div>
      <h1 className="hero-title">STELLARCORE</h1>
      <div className="hero-bottom reveal-item">
        <div className="hero-proposition">
          <p className="hero-proposition-lead">
            Inspect anchors, corridors, rate evidence, and reputation.
          </p>
          <p className="hero-proposition-detail">
            See what each stored signal supports—and what it does not prove.
          </p>
          <Link className="hero-cta" href="/dashboard">
            Inspect the dashboard <Arrow />
          </Link>
        </div>
        <div className="evidence-note"><i /> Evidence stays distinct</div>
      </div>
      <NetworkMap reviewedCorridors={reviewedCorridors} />
      <a className="scroll-cue reveal-item" href="#evidence-model" aria-label="Scroll to the evidence model">
        <span>Inspect the model</span>
        <i />
      </a>
    </section>
  );
}

function EvidenceTicker() {
  return (
    <section className="rate-section" id="evidence-model" aria-label="StellarCore evidence model">
      <div className="section-intro">
        <span className="eyebrow">What you can inspect</span>
        <p>Four read-only views of persisted Stellar network evidence.</p>
      </div>
      <div className="ticker-window">
        <div className="ticker-track">
          {INSPECTION_AREAS.map((item, index) => (
            <article className="rate-item" key={`${item.area}-${index}`}>
              <span>{item.area}</span>
              <strong>{item.title}</strong>
              <small>{item.detail}</small>
            </article>
          ))}
          <div aria-hidden="true" style={{ display: "contents" }}>
            {INSPECTION_AREAS.map((item, index) => (
              <article className="rate-item" key={`${item.area}-dup-${index}`}>
                <span>{item.area}</span>
                <strong>{item.title}</strong>
                <small>{item.detail}</small>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function SystemSection() {
  const steps = [
    ["01", "Discover", "Understand anchors and interfaces", "Inspect reviewed Stellar anchors and the interfaces they advertised during synchronization—without treating advertisement as current availability."],
    ["02", "Observe", "Read stored corridor evidence", "Compare persisted indicative rate observations across reviewed corridors, with capture time and eligibility kept visible."],
    ["03", "Evaluate", "See whether evidence is sufficient", "Freshness, independent-source requirements, and reputation evidence stay explicit. Missing evidence remains missing."],
  ];
  return (
    <section className="system-section" id="system">
      <div className="system-heading">
        <span className="eyebrow">How the product works</span>
        <h2><span>Infrastructure,</span><br /><em>made legible.</em></h2>
        <p>From reviewed network metadata to stored observations and evidence-aware evaluation.</p>
      </div>
      <div className="system-steps">
        {steps.map(([number, verb, title, copy]) => (
          <article className="system-step" key={number}>
            <div className="step-top"><span>{number}</span><span>{verb}</span></div>
            <div className="step-orbit" aria-hidden="true"><i /><i /><i /></div>
            <h3>{title}</h3>
            <p>{copy}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function EvidenceBoundariesSection() {
  return (
    <section className="anchors-section" id="evidence">
      <div className="anchors-glass" aria-hidden="true" />
      <div className="anchors-heading">
        <span className="eyebrow">Transparent by design</span>
        <h2><span>Evidence has</span><br /><span>boundaries.</span></h2>
      </div>
      <div className="anchor-viewport">
        <div className="anchor-track">
          {EVIDENCE_PRINCIPLES.map((principle, index) => (
            <article className={`anchor-card ${principle.tone}`} key={principle.title}>
              <div className="card-index">0{index + 1} · Evidence boundary</div>
              <div className="anchor-symbol" aria-hidden="true"><span /><span /><span /></div>
              <div className="anchor-copy">
                <span>{principle.kicker}</span>
                <h3>{principle.title}</h3>
                <p>{principle.copy}</p>
              </div>
              <div className="card-footer">
                <span><i /> {principle.signal}</span>
                <span>{principle.boundary}</span>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function ProductContractSection() {
  return (
    <section className="stats-section" id="product-contract">
      <div className="stats-copy">
        <span className="eyebrow">The product contract</span>
        <h2>Four promises.</h2>
      </div>
      <div className="contract-grid">
        {PRODUCT_CONTRACT.map((item, index) => (
          <article key={item.title}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            <h3>{item.title}</h3>
            <p>{item.copy}</p>
          </article>
        ))}
      </div>
      <div className="closing-cta">
        <p><span>See what is known.</span><br /><span>See what is not.</span></p>
        <Link href="/dashboard">Open dashboard <Arrow /></Link>
      </div>
      <footer>
        <Link className="brand" href="/"><BrandLogo /> StellarCore</Link>
        <p>Read-only evidence for an open financial network.</p>
        <div>
          <Link href="/">Home</Link>
          <Link href="/dashboard">Dashboard</Link>
          <Link href="/api/anchors">Anchor API</Link>
        </div>
        <span>Stellar intelligence · 2026</span>
      </footer>
    </section>
  );
}

function Cursor() {
  return <div className="cursor" aria-hidden="true"><span>View</span></div>;
}

export function LandingPage({ reviewedCorridors }: { reviewedCorridors: readonly ReviewedCorridor[] }) {
  return (
    <div className="landing-page">
      <LandingAnimationGate />
      <ProductHeader current="home" variant="overlay" />
      <main id="main-content">
        <Hero reviewedCorridors={reviewedCorridors} />
        <EvidenceTicker />
        <SystemSection />
        <EvidenceBoundariesSection />
        <ProductContractSection />
      </main>
      <div className="grain" aria-hidden="true" />
      <Cursor />
    </div>
  );
}
