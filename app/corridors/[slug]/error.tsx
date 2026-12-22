"use client";

import { DetailErrorBoundary } from "@/components/ui/DetailErrorBoundary";

export default function CorridorDetailError({
  reset,
}: Readonly<{
  error: Error & { digest?: string };
  reset: () => void;
}>) {
  return <DetailErrorBoundary resource="corridor" reset={reset} />;
}
