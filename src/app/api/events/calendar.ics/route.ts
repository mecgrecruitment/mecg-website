import { NextResponse } from "next/server";
import { fetchPublicRecruitment } from "@/lib/public-recruitment";
import { publicRushSchedule } from "@/lib/public-rush-schedule";
import { buildCalendar } from "@/lib/ics";
import { SITE_URL } from "@/lib/seo";

// The whole public rush calendar as one subscribable feed. Calendar apps poll it, so new or
// moved events show up without anyone downloading a file again. Reads no session.
export async function GET() {
  const schedule = publicRushSchedule(await fetchPublicRecruitment());
  if (schedule.kind === "unavailable") return NextResponse.json({ error: "Calendar is unavailable, try again" }, { status: 503 });
  const ics = buildCalendar(
    schedule.events.map((event) => ({ ...event, description: "Open to every Michigan student. No experience needed.", url: `${SITE_URL}/join` })),
    { name: schedule.name ? `MECG ${schedule.name}` : "MECG rush" },
  );
  return new NextResponse(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="mecg-rush.ics"',
      "Cache-Control": "public, max-age=900, s-maxage=900",
    },
  });
}
