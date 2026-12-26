import type { PublicProjectDetail } from "@/lib/projects/public-types";

// Fallback case studies, used before rush.projects is seeded or while it is unreachable. Add a record
// only after the client and MECG approve every field and asset it contains.
export const PUBLIC_PROJECTS: readonly PublicProjectDetail[] = [];
