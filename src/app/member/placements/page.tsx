// design-owner: client:mecg because the internal workspace follows docs/DESIGN.md tokens and admin patterns
import type { Metadata } from "next";
import { requireMember } from "@/lib/auth";
import { selectWorkspaceMembership } from "@/lib/workspace-cycle";
import WorkspaceHeader from "@/components/workspace-header";
import WorkspaceNav from "@/components/workspace-nav";
import { PlacementsExplorer, type ViewKey, type ViewFrame } from "@/components/placements-map";
import { canUseAlumniDirectory } from "@/lib/alumni/access";
import { loadPlacementsMap } from "@/lib/placement-map/server";
import { MICHIGAN_VIEW, US_VIEW, WORLD_VIEW, type MapView } from "@/lib/placement-map/geometry";
import { CITIES, HOME_CITY_KEY } from "@/lib/placement-map/cities";
import "./placements.css";

export const metadata: Metadata = { title: "Where we work", robots: { index: false, follow: false } };

const VIEWS: Record<ViewKey, MapView> = { us: US_VIEW, michigan: MICHIGAN_VIEW, world: WORLD_VIEW };

// The land is drawn here, on the server, so its path data never reaches the
// client bundle. The client draws arcs and pins in the same coordinates.
function BaseMap({ view }: { view: MapView }) {
  return (
    <svg viewBox={`0 0 ${view.width} ${view.height}`} className="pm-layer" aria-hidden="true" focusable="false">
      <path d={view.dots} className="pm-dots" style={{ strokeWidth: view.width / 330 }} />
      {view.borders && <path d={view.borders} className="pm-borders" style={{ strokeWidth: view.width / 1300 }} />}
    </svg>
  );
}

export default async function PlacementsPage() {
  // The map is org-wide; the cycle only keeps the workspace navigation in
  // context. The database re-checks membership on every read and write.
  const user = await requireMember();
  const membership = await selectWorkspaceMembership(user);
  if (!membership) return null;
  const eligible = canUseAlumniDirectory(user.memberships);
  const data = eligible ? await loadPlacementsMap() : null;
  // Positions for every listed city (the form can pick any of them) and home.
  const frames = Object.fromEntries(Object.entries(VIEWS).map(([key, view]) => [key, {
    width: view.width, height: view.height,
    positions: Object.fromEntries(CITIES.filter((city) => view.cities[city.key]).map((city) => [city.key, view.cities[city.key]])),
  }])) as Record<ViewKey, ViewFrame>;
  return (
    <main className="workspace-stack mx-auto flex max-w-6xl flex-col">
      <WorkspaceHeader
        eyebrow="Club network"
        title="Where we work"
        description="Where members spent their summers and where alumni work now, from what members added and what alumni share in the directory."
      />
      <WorkspaceNav user={user} cycleId={membership.cycleId} current="/member/placements" />
      {eligible ? (
        <PlacementsExplorer
          data={data}
          frames={frames}
          homeKey={HOME_CITY_KEY}
          baseMaps={{ us: <BaseMap view={US_VIEW} />, michigan: <BaseMap view={MICHIGAN_VIEW} />, world: <BaseMap view={WORLD_VIEW} /> }}
        />
      ) : (
        <p className="rounded-xl bg-white p-4 text-sm text-muted inset-ring inset-ring-line">
          The map is for club members. Panel-only access doesn&apos;t include it.
        </p>
      )}
    </main>
  );
}
