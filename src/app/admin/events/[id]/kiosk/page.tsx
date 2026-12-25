// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import Image from "next/image";
import QRCode from "qrcode";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import Link from "@/components/workspace-link";
import { formatEasternDateTime } from "@/lib/date-time";
import KioskRefresh from "./kiosk-refresh";
import "./kiosk.css";

export const metadata: Metadata = { title: "Check-in screen", robots: { index: false, follow: false } };

// A screen for the door at an event: a large QR code and a running count. It never lists names,
// because whoever walks past can read it.
export default async function EventKioskPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ token?: string }> }) {
  const user = await requireAdmin();
  const { id } = await params;
  const { token } = await searchParams;
  const supabase = await createClient();
  // The count is read beside the event to save a wait, but nothing uses it until the checks below pass.
  const [{ data: event, error }, { count, error: countError }] = await Promise.all([
    supabase.from("events").select("id,name,cycle_id,location,starts_at,status").eq("id", id).maybeSingle(),
    supabase.from("checkins").select("pnm_id", { count: "exact", head: true }).eq("event_id", id),
  ]);
  if (error) throw error;
  if (!event) notFound();
  if (!event.cycle_id || (!hasPermission(user.memberships, event.cycle_id, "MANAGE_CYCLE") && !hasPermission(user.memberships, event.cycle_id, "RECRUITMENT_OPERATIONS"))) redirect("/access-denied");

  if (countError) console.error("kiosk checkin count failed", countError);

  const headerList = await headers();
  const host = headerList.get("host");
  const protocol = host?.startsWith("localhost") || host?.startsWith("127.0.0.1") ? "http" : "https";
  const baseUrl = process.env.BASE_URL ?? `${protocol}://${host}`;
  const checkinUrl = token ? `${baseUrl}/checkin/${encodeURIComponent(token)}` : null;
  const closed = event.status === "CLOSED" || event.status === "CANCELLED";
  // SVG, not PNG: this is rebuilt on every refresh, and the vector is quicker to make and smaller to send.
  const qrSvg = checkinUrl && !closed ? await QRCode.toString(checkinUrl, { type: "svg", width: 720, margin: 1, color: { dark: "#0b1339", light: "#ffffff" } }) : null;
  const qr = qrSvg ? `data:image/svg+xml;base64,${Buffer.from(qrSvg).toString("base64")}` : null;

  return (
    <main className="kiosk" data-closed={closed ? "true" : undefined}>
      {closed ? null : <KioskRefresh />}
      <header className="kiosk-head">
        <Image src="/logos/mecg-white.svg" alt="MECG" width={168} height={40} className="h-10 w-auto" style={{ width: "auto" }} />
        <Link href={`/admin/events/${event.id}${token ? `?token=${encodeURIComponent(token)}` : ""}`} className="kiosk-exit">Exit screen</Link>
      </header>
      <section className="kiosk-body">
        <div className="kiosk-copy">
          <p className="kiosk-eyebrow">Welcome to MECG</p>
          <h1>{event.name}</h1>
          <p className="kiosk-when">{formatEasternDateTime(event.starts_at)}{event.location ? ` · ${event.location}` : ""}</p>
          <p className="kiosk-step">{closed ? "Check-in for this event is closed." : "Scan with your phone camera and sign in to check in."}</p>
          <p className="kiosk-count" aria-live="polite">
            <strong>{countError ? "–" : count ?? 0}</strong>
            <span>{count === 1 ? "person checked in" : "people checked in"}</span>
          </p>
        </div>
        <div className="kiosk-code">
          {qr ? (
            <Image unoptimized src={qr} alt="Check-in QR code" width={720} height={720} preload />
          ) : (
            <p>{closed ? "Closed" : "Rotate the check-in code on the event page to show it here. The code is only shown right after it is made."}</p>
          )}
        </div>
      </section>
      {checkinUrl && !closed ? <p className="kiosk-url">{checkinUrl.replace(/^https?:\/\//, "").replace(/\/checkin\/.*/, "/checkin/…")}</p> : null}
    </main>
  );
}
