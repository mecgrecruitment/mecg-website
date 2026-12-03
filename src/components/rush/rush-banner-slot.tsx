import { fetchPublicRecruitment, isApplicationWindowOpen } from "@/lib/public-recruitment";
import RushBanner from "./rush-banner";

// Server half of the banner: renders nothing unless the published cycle is taking applications.
export default async function RushBannerSlot() {
  const recruitment = await fetchPublicRecruitment();
  const cycle = recruitment.cycle;
  if (!cycle || !isApplicationWindowOpen(cycle)) return null;
  return <RushBanner closesAt={cycle.closesAt ?? null} cycleName={cycle.name} />;
}
