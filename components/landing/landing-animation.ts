import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export function animateLanding(root: HTMLElement) {
  const mm = gsap.matchMedia(root);
  mm.add(
    {
      motion: "(prefers-reduced-motion: no-preference)",
      desktop: "(min-width: 900px)",
    },
    (context) => {
      const { motion, desktop } = context.conditions as {
        motion: boolean;
        desktop: boolean;
      };
      if (!motion) return;
      if (desktop) root.classList.add("landing-animations-ready");

      const introText = gsap.utils.toArray<HTMLElement>(
        ".hero h1, .hero-kicker span, .hero-bottom p, .hero-bottom a, .evidence-note",
        root,
      );
      const intro = gsap.timeline({ defaults: { ease: "power4.out" } });
      intro
        .from(introText, { y: 16, autoAlpha: 0, duration: 0.8, stagger: 0.06 })
        .from(".network-map", { scale: 0.92, autoAlpha: 0, duration: 1.2 }, "-=0.55")
        .from(".reveal-item", { y: 18, autoAlpha: 0, duration: 0.7, stagger: 0.08 }, "-=0.65")
        .from("[data-nav]", { y: -20, autoAlpha: 0, duration: 0.7 }, "-=0.5");

      const scrollText = gsap.utils.toArray<HTMLElement>(
        [
          ".rate-section .eyebrow",
          ".section-intro p",
          ".rate-item > *",
          ".system-section .eyebrow",
          ".system-heading h2 > *",
          ".system-heading p",
          ".step-top span",
          ".system-step h3",
          ".system-step > p",
          ".anchors-section .eyebrow",
          ".anchors-heading h2 > *",
          ".anchor-copy > *",
          ".card-footer span:last-child",
          ".stats-section .eyebrow",
          ".stats-copy h2 > *",
          ".contract-grid article > *",
          "footer p",
          "footer > div a",
          "footer > span",
        ].join(", "),
        root,
      );

      scrollText.forEach((element) => {
        gsap.from(element, {
          y: 16,
          autoAlpha: 0,
          duration: 0.7,
          ease: "power3.out",
          scrollTrigger: { trigger: element, start: "top 88%", once: true },
        });
      });

      const mapIntro = gsap.timeline({ delay: 0.35 });
      mapIntro
        .from(".map-graticule path", { autoAlpha: 0, duration: 0.8, ease: "power2.out" })
        .from(".world-land path", { y: 4, autoAlpha: 0, duration: 0.9, ease: "power2.out" }, "-=0.5")
        .from(
          ".configuration-country circle, .configuration-country line",
          {
            scale: 0,
            transformOrigin: "center",
            duration: 0.5,
            stagger: 0.06,
            ease: "back.out(1.4)",
          },
          "-=0.25",
        )
        .from(
          ".local-corridor",
          {
            scale: 0,
            transformOrigin: "center",
            duration: 0.55,
            stagger: 0.08,
            ease: "back.out(1.35)",
          },
          "-=0.2",
        )
        .fromTo(
          ".corridor-cross-country",
          { strokeDasharray: 420, strokeDashoffset: 420 },
          { strokeDashoffset: 0, duration: 1.2, ease: "power2.inOut" },
          "-=0.15",
        )
        .from(
          ".map-country-label, .map-evidence-key, .map-corridor-list, .route-readout",
          { y: 5, autoAlpha: 0, duration: 0.55, stagger: 0.04, ease: "power2.out" },
          "-=0.45",
        );

      const ticker = root.querySelector<HTMLElement>(".ticker-track");
      if (ticker) gsap.to(ticker, { xPercent: -50, duration: 25, repeat: -1, ease: "none" });

      root.querySelectorAll<HTMLElement>(".system-step").forEach((step) => {
        gsap.from(step.children, {
          y: 44,
          autoAlpha: 0,
          stagger: 0.08,
          duration: 0.8,
          ease: "power3.out",
          scrollTrigger: { trigger: step, start: "top 78%", once: true },
        });
      });

      if (desktop) {
        const track = root.querySelector<HTMLElement>(".anchor-track");
        const viewport = root.querySelector<HTMLElement>(".anchor-viewport");
        if (track && viewport) {
          const travel = () => Math.max(0, track.scrollWidth - viewport.clientWidth);
          gsap.to(track, {
            x: () => -travel(),
            ease: "none",
            scrollTrigger: {
              trigger: root.querySelector(".anchors-section"),
              start: "top top",
              end: () => `+=${Math.max(850, travel() + 280)}`,
              scrub: 0.8,
              pin: true,
              invalidateOnRefresh: true,
            },
          });
        }

        const cursor = root.querySelector<HTMLElement>(".cursor");
        let removeCursorListeners = () => {};
        if (cursor) {
          const xTo = gsap.quickTo(cursor, "x", { duration: 0.35, ease: "power3.out" });
          const yTo = gsap.quickTo(cursor, "y", { duration: 0.35, ease: "power3.out" });
          const move = (event: PointerEvent) => {
            xTo(event.clientX);
            yTo(event.clientY);
          };
          window.addEventListener("pointermove", move);
          const interactive = gsap.utils.toArray<HTMLElement>("a, .anchor-card", root);
          const enter = () => cursor.classList.add("is-active");
          const leave = () => cursor.classList.remove("is-active");
          interactive.forEach((item) => {
            item.addEventListener("pointerenter", enter);
            item.addEventListener("pointerleave", leave);
          });
          removeCursorListeners = () => {
            window.removeEventListener("pointermove", move);
            interactive.forEach((item) => {
              item.removeEventListener("pointerenter", enter);
              item.removeEventListener("pointerleave", leave);
            });
          };
        }
        return () => {
          root.classList.remove("landing-animations-ready");
          removeCursorListeners();
        };
      }
      return () => root.classList.remove("landing-animations-ready");
    },
  );

  return () => {
    mm.revert();
    root.classList.remove("landing-animations-ready");
  };
}
