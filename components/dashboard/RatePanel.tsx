import {
  getRatesApiResult,
  type RatesApiDependencies,
} from "@/lib/api/rates";
import {
  resolveSelectedCorridor,
  REVIEWED_CORRIDOR_OPTIONS,
} from "@/lib/rates/corridorSelection";
import { RatePanelInteractive } from "@/components/dashboard/RatePanelInteractive";

export { RatePanelView } from "@/components/dashboard/RatePanelView";

export async function RatePanel({
  corridor,
  dependencies,
}: {
  corridor?: string | readonly string[];
  dependencies?: RatesApiDependencies;
} = {}) {
  const selection = resolveSelectedCorridor(corridor);

  if (selection.kind === "unknown") {
    return (
      <RatePanelInteractive
        options={REVIEWED_CORRIDOR_OPTIONS}
        initialSelection={selection}
        initialResult={null}
      />
    );
  }

  const result = await getRatesApiResult(
    selection.slug,
    dependencies,
  );

  return (
    <RatePanelInteractive
      options={REVIEWED_CORRIDOR_OPTIONS}
      initialSelection={selection}
      initialResult={result}
    />
  );
}
