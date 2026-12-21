import {
  StaleEvidenceNotice,
  readDegradedMetadata,
} from "@/components/dashboard/StaleEvidenceNotice";
import type { ReputationApiDetailResult } from "@/types/api/reputation";

/**
 * Says when one anchor's reputation evidence is a saved older copy. Such a copy
 * is served as an ordinary 200, so without this notice it looks like a new
 * read. Renders nothing for a normal or failed read.
 */
export function RetainedReputationNotice({
  result,
}: Readonly<{ result: ReputationApiDetailResult }>) {
  const degraded = result.status === 200 ? readDegradedMetadata(result) : null;
  if (!degraded) return null;

  return (
    <div className="mt-5">
      <StaleEvidenceNotice metadata={degraded} subject="reputation evidence" />
    </div>
  );
}
