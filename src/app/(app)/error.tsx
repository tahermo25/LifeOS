"use client";

import { ErrorBox } from "@/components/ui";

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="p-6">
      <ErrorBox error={error} onRetry={reset} />
    </div>
  );
}
