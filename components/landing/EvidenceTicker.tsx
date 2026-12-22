"use client";

import { useState } from "react";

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

export function EvidenceTicker() {
  const [manuallyPaused, setManuallyPaused] = useState(false);

  return (
    <section
      className="rate-section"
      id="evidence-model"
      aria-label="StellarCore evidence model"
      data-manually-paused={manuallyPaused}
    >
      <div className="section-intro">
        <span className="eyebrow">What you can inspect</span>
        <p>Four read-only views of persisted Stellar network evidence.</p>
      </div>
      <div className="ticker-controls">
        <button
          type="button"
          aria-controls="evidence-ticker"
          aria-label={manuallyPaused ? "Play evidence strip" : "Pause evidence strip"}
          onClick={() => setManuallyPaused((paused) => !paused)}
        >
          {manuallyPaused ? "Play" : "Pause"}
        </button>
      </div>
      <div
        className="ticker-window"
        id="evidence-ticker"
        role="region"
        aria-label="Evidence strip. Focus or hover to pause; scroll to read all four items."
        tabIndex={0}
      >
        <div className="ticker-track">
          {INSPECTION_AREAS.map((item, index) => (
            <article className="rate-item" key={`${item.area}-${index}`}>
              <span>{item.area}</span>
              <strong>{item.title}</strong>
              <small>{item.detail}</small>
            </article>
          ))}
          <div aria-hidden="true" className="contents">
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
