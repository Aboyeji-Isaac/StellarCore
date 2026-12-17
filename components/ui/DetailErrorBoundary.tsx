"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { DetailErrorView } from "@/components/ui/DetailErrorView";
import type { DetailResourceKind } from "@/lib/api/detailPageHelpers";

type DetailErrorBoundaryProps = Readonly<{
  resource: DetailResourceKind;
  reset: () => void;
}>;

export function DetailErrorBoundary({
  resource,
  reset,
}: DetailErrorBoundaryProps) {
  const router = useRouter();
  const [isRetrying, startTransition] = useTransition();

  function handleRetry() {
    startTransition(() => {
      router.refresh();
      reset();
    });
  }

  return (
    <DetailErrorView
      resource={resource}
      onRetry={handleRetry}
      isRetrying={isRetrying}
    />
  );
}
