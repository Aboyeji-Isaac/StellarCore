type BadgeTone = "positive" | "warning" | "negative" | "neutral";

const TONE_CLASSES: Record<BadgeTone, string> = {
  positive:
    "bg-[color-mix(in_srgb,var(--accent)_18%,transparent)] text-[var(--accent)] border-[color-mix(in_srgb,var(--accent)_45%,transparent)]",
  warning: "bg-[color-mix(in_srgb,var(--warn)_14%,transparent)] text-[var(--warn)] border-[color-mix(in_srgb,var(--warn)_40%,transparent)]",
  negative: "bg-[color-mix(in_srgb,var(--danger)_14%,transparent)] text-[var(--danger)] border-[color-mix(in_srgb,var(--danger)_40%,transparent)]",
  neutral: "bg-[var(--ghost)] text-[var(--muted)] border-[color-mix(in_srgb,var(--line-base)_14%,transparent)]",
};

export function Badge({
  tone,
  label,
  wrap = false,
}: {
  tone: BadgeTone;
  label: string;
  wrap?: boolean;
}) {
  const wrapClass = wrap
    ? "max-w-full whitespace-normal break-words text-left leading-snug"
    : "whitespace-nowrap";

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[0.65rem] font-medium uppercase tracking-wide ${wrapClass} ${TONE_CLASSES[tone]}`}
    >
      {label}
    </span>
  );
}
