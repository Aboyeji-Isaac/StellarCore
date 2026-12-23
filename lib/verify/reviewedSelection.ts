import { parseArgs } from "node:util";

/** A problem with the command line, safe to print in full. */
export class CommandArgumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CommandArgumentError";
  }
}

/**
 * Resolves which reviewed items a command covers: all of them by default, or
 * the single one named by `--<option> <slug>`. Unknown names are refused with
 * the list of valid ones, before the caller touches a database.
 */
export function selectReviewedSlugs(
  args: readonly string[],
  option: "anchor" | "corridor",
  reviewedSlugs: readonly string[],
): readonly string[] {
  let requested: string | undefined;
  try {
    const { values } = parseArgs({
      args: [...args],
      options: { [option]: { type: "string" } },
    });
    requested = values[option] as string | undefined;
  } catch (error) {
    throw new CommandArgumentError(
      error instanceof Error ? error.message : "Invalid arguments",
    );
  }

  if (requested === undefined) return Object.freeze([...reviewedSlugs]);
  if (!reviewedSlugs.includes(requested)) {
    throw new CommandArgumentError(
      `Unknown ${option} "${requested}". Reviewed ${option}s: ${reviewedSlugs.join(", ")}.`,
    );
  }
  return Object.freeze([requested]);
}
