"use client";

import { WorkspaceError } from "@/components/workspace-state";

export default function ReviewError({ reset }: { reset: () => void }) {
  return <WorkspaceError
    title="Your review could not be loaded."
    description="Try again to check your current assignments."
    retry={reset}
    backHref="/member"
    backLabel="My Work"
  />;
}
