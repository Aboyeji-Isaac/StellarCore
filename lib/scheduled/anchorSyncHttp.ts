import { randomUUID } from "node:crypto";

import { hasValidCronAuthorization } from "@/lib/scheduled/cronAuth";
import {
  syncAnchorRegistry,
  type AnchorSyncResult,
} from "@/lib/stellar/anchorSync";

export type ScheduledAnchorSyncResult = Readonly<{
  ok: boolean;
  runId: string;
  startedAt: string;
  completedAt: string;
  anchors: AnchorSyncResult;
}>;

export type ScheduledAnchorSyncDependencies = Readonly<{
  syncAnchors?: () => Promise<AnchorSyncResult>;
  now?: () => Date;
  runId?: string;
}>;

export type ScheduledAnchorSyncHttpDependencies = Readonly<{
  cronSecret?: string | undefined;
  cronPreviousSecret?: string | undefined;
  cronRotationUntil?: string | undefined;
  cronNow?: () => number;
  run?: () => Promise<ScheduledAnchorSyncResult>;
}>;

export async function runScheduledAnchorSync(
  dependencies: ScheduledAnchorSyncDependencies = {},
): Promise<ScheduledAnchorSyncResult> {
  const now = dependencies.now ?? (() => new Date());
  const startedAt = now();
  const runId = dependencies.runId ?? randomUUID();
  const syncAnchors = dependencies.syncAnchors ?? (() => syncAnchorRegistry());
  const anchors = await syncAnchors();
  const completedAt = now();

  return Object.freeze({
    ok: anchors.failed === 0,
    runId,
    startedAt: startedAt.toISOString(),
    completedAt: completedAt.toISOString(),
    anchors,
  });
}

export async function getScheduledAnchorSyncResponse(
  request: Request,
  dependencies: ScheduledAnchorSyncHttpDependencies = {},
): Promise<Response> {
  if (
    !hasValidCronAuthorization(
      request.headers.get("authorization"),
      dependencies.cronSecret,
      dependencies.cronPreviousSecret,
      dependencies.cronRotationUntil,
      dependencies.cronNow,
    )
  ) {
    return json(
      { error: { code: "unauthorized", message: "Unauthorized." } },
      401,
    );
  }

  try {
    const run = dependencies.run ?? runScheduledAnchorSync;
    return json(await run(), 200);
  } catch {
    return json(
      {
        error: {
          code: "internal_error",
          message: "Unable to run scheduled anchor sync.",
        },
      },
      500,
    );
  }
}

function json(body: object, status: 200 | 401 | 500): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
