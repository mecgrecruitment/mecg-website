import "server-only";
import { createClient } from "@/lib/supabase/server";
import { parsePlacementsMap, type PlacementsMap } from "./model";

// Returns null when the map cannot be read (RPC missing before the migration,
// access refused, or a malformed response) so the page shows an unavailable
// state and no partial pins.
export async function loadPlacementsMap(): Promise<PlacementsMap | null> {
  try {
    const client = await createClient();
    const { data, error } = await client.rpc("placements_map");
    if (error) throw error;
    return parsePlacementsMap(data);
  } catch (error) {
    console.error("placements_map unavailable", error);
    return null;
  }
}
