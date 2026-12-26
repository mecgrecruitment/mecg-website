"use client";

import { WorkspaceError } from "@/components/workspace-state";

export default function MemberError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <WorkspaceError
      title="The member workspace could not be loaded."
      description="The problem may be temporary. Try loading your assignments again."
      retry={retry}
      backHref="/member"
      backLabel="My work"
    />
  );
}
