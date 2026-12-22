"use client";

import { DetailErrorBoundary } from "@/components/ui/DetailErrorBoundary";

export default function AnchorDetailError({
  reset,
}: Readonly<{
  error: Error & { digest?: string };
  reset: () => void;
}>) {
  return <DetailErrorBoundary resource="anchor" reset={reset} />;
}
