type ScopedPanelUnavailableProps = Readonly<{
  headingId: string;
  eyebrow: string;
  heading: string;
  message: string;
}>;

export function ScopedPanelUnavailable({
  headingId,
  eyebrow,
  heading,
  message,
}: ScopedPanelUnavailableProps) {
  return (
    <section aria-labelledby={headingId} className="mt-10">
      <p className="eyebrow">{eyebrow}</p>
      <h2
        id={headingId}
        className="mt-2 text-2xl"
        style={{ fontFamily: "var(--display)" }}
      >
        {heading}
      </h2>
      <div
        role="alert"
        data-evidence-state="unavailable"
        className="mt-5 rounded-lg border border-[rgba(238,143,129,0.35)] bg-[rgba(238,143,129,0.08)] p-5 text-sm text-[#ee8f81]"
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#ee8f81]">
          Unavailable<span className="sr-only">: </span>
        </p>
        <p className="mt-2">{message}</p>
        <p className="mt-1 text-xs text-[var(--muted)]">
          Evidence could not be loaded. This does not mean it is absent or that the anchor is down.
        </p>
      </div>
    </section>
  );
}
