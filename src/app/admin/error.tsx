"use client";

import { useEffect } from "react";
import { WorkspaceError } from "@/components/workspace-state";

export default function AdminError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error("admin workspace error", error);
  }, [error]);

  return <WorkspaceError title="This board workspace could not be loaded." retry={retry} backHref="/member" backLabel="My work" />;
}
