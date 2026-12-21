"use client";

import { useEffect } from "react";

/** Load the decorative animation only after the server-rendered landing page has painted. */
export function LandingAnimationGate() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let cancelled = false;
    let cleanup = () => {};
    const timer = window.setTimeout(() => {
      void import("./landing-animation").then(({ animateLanding }) => {
        if (cancelled) return;
        const root = document.querySelector<HTMLElement>(".landing-page");
        if (root) cleanup = animateLanding(root);
      });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      cleanup();
    };
  }, []);

  return null;
}
