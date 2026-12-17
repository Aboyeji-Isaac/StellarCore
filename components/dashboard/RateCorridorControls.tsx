import Link from "next/link";
import { SectionEmpty } from "@/components/dashboard/SectionStates";
import {
  DEFAULT_RATE_CORRIDOR_SLUG,
  type CorridorSelection,
  type ReviewedCorridorOption,
} from "@/lib/rates/corridorSelectionShared";

type RateCorridorControlsProps = Readonly<{
  options: readonly ReviewedCorridorOption[];
  selection: CorridorSelection;
  isLoading: boolean;
  onSelectCorridor: (slug: string) => void;
}>;

export function RateCorridorControls({
  options,
  selection,
  isLoading,
  onSelectCorridor,
}: RateCorridorControlsProps) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 flex-1 space-y-1.5">
        <label
          htmlFor="rate-corridor-select"
          className="block text-xs uppercase tracking-[0.16em] text-[var(--muted)]"
        >
          Corridor
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <select
            id="rate-corridor-select"
            name="corridor"
            value={selection.kind === "selected" ? selection.slug : ""}
            onChange={(event) => onSelectCorridor(event.target.value)}
            aria-busy={isLoading || undefined}
            className="w-full max-w-xs rounded-md border border-[var(--ghost)] bg-[var(--black)] px-3 py-2 text-sm text-[var(--white)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)] sm:w-auto sm:min-w-[240px]"
          >
            {selection.kind === "unknown" ? (
              <option value="" disabled>
                Select a reviewed corridor…
              </option>
            ) : null}
            {options.map((option) => (
              <option key={option.slug} value={option.slug}>
                {option.label}
              </option>
            ))}
          </select>
          {isLoading ? (
            <span role="status" className="text-xs text-[var(--muted)]">
              Loading rates…
            </span>
          ) : null}
        </div>
      </div>

      {selection.kind === "selected" ? (
        <Link
          href={`/corridors/${selection.slug}`}
          className="inline-flex w-max items-center gap-1.5 py-1 text-xs uppercase tracking-[0.12em] text-[var(--accent)] underline underline-offset-4 hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
        >
          <span>Corridor details</span>
          <span aria-hidden="true">→</span>
        </Link>
      ) : null}
    </div>
  );
}

export function UnknownCorridorNotice({
  requestedSlug,
  onResetToDefault,
}: Readonly<{
  requestedSlug: string;
  onResetToDefault?: () => void;
}>) {
  return (
    <div
      role="status"
      data-evidence-state="empty"
      className="rounded-lg border border-dashed border-[var(--ghost)] bg-[var(--surface)] p-6 text-sm text-[var(--muted)]"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
        Unknown corridor<span className="sr-only">: </span>
      </p>
      <p className="mt-2 text-[var(--white)]">
        {requestedSlug
          ? `"${requestedSlug}" is not a reviewed corridor.`
          : "The requested corridor is not in the reviewed corridor list."}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
        No rates are shown for an unrecognized corridor. Choose one of the reviewed corridors above to
        inspect persisted observations.
      </p>
      {onResetToDefault ? (
        <button
          type="button"
          onClick={onResetToDefault}
          className="mt-4 inline-flex items-center rounded border border-[var(--ghost)] px-3 py-2 text-xs font-medium text-[var(--white)] hover:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
        >
          Show USDC (US) → BRL (BR)
        </button>
      ) : (
        <Link
          href={`/dashboard?corridor=${DEFAULT_RATE_CORRIDOR_SLUG}`}
          className="mt-4 inline-flex items-center rounded border border-[var(--ghost)] px-3 py-2 text-xs font-medium text-[var(--white)] hover:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
        >
          Show USDC (US) → BRL (BR)
        </Link>
      )}
    </div>
  );
}

export function ReviewedCorridorNoRates({
  corridor,
}: Readonly<{
  corridor: ReviewedCorridorOption;
}>) {
  return (
    <div className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-6">
      <h3
        className="text-xl text-[var(--white)]"
        style={{ fontFamily: "var(--display)" }}
      >
        {corridor.label}
      </h3>
      <div className="mt-4">
        <SectionEmpty message="No rate observations are currently persisted for this corridor." />
      </div>
    </div>
  );
}
