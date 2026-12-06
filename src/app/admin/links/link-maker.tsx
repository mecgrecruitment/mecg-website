"use client";
// design-owner: client:MECG because this is the MECG club website under the club's own identity

import { useEffect, useId, useState } from "react";
import QRCode from "qrcode";
import { slugifyLinkSource } from "@/lib/link-source";

const PAGES = [
  ["/join", "Join MECG"],
  ["/home", "Home"],
  ["/work", "Client Services"],
] as const;

// The board names a flyer or post; this makes its tagged link and a print-ready QR code.
// Nothing is saved: a tag starts counting the first time someone opens its link.
export default function LinkMaker({ siteUrl }: { siteUrl: string }) {
  const labelId = useId();
  const pageId = useId();
  const [label, setLabel] = useState("");
  const [page, setPage] = useState<string>(PAGES[0][0]);
  // Both are keyed by the link they belong to, so changing the label clears them without an extra render.
  const [made, setMade] = useState<{ url: string; qr: string } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const tag = slugifyLinkSource(label);
  const url = tag ? `${siteUrl}${page}?from=${tag}` : null;
  const qr = made && made.url === url ? made.qr : null;
  const copied = url !== null && copiedUrl === url;

  useEffect(() => {
    if (!url) return;
    let current = true;
    QRCode.toDataURL(url, { width: 1024, margin: 2, errorCorrectionLevel: "M", color: { dark: "#0b1428", light: "#ffffff" } })
      .then(data => { if (current) setMade({ url, qr: data }); })
      .catch(() => { if (current) setMade(null); });
    return () => { current = false; };
  }, [url]);

  async function copy() {
    if (!url) return;
    try { await navigator.clipboard.writeText(url); setCopiedUrl(url); } catch { setCopiedUrl(null); }
  }

  return (
    <section aria-labelledby="link-maker-title" className="rounded-xl bg-white p-5 inset-ring inset-ring-line sm:p-6">
      <h2 id="link-maker-title" className="text-xl font-semibold text-mecg-navy">Make a link</h2>
      <p className="mt-1 text-sm leading-6 text-muted">Name where it will appear. Each flyer, post, or announcement gets its own link so you can see which ones bring people in.</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <div>
          <label htmlFor={labelId} className="text-sm font-semibold text-mecg-navy">Where will it appear?</label>
          <input id={labelId} value={label} onChange={event => setLabel(event.target.value)} maxLength={80} placeholder="Diag flyer, week 1" className="mt-1 block min-h-11 w-full rounded-md bg-white px-3 inset-ring inset-ring-line-strong" />
          <p className="mt-1 text-xs text-muted" aria-live="polite">{label && !tag ? "Use letters or numbers." : tag ? `Tag: ${tag}` : "Example: Instagram story, EECS 183 announcement."}</p>
        </div>
        <div>
          <label htmlFor={pageId} className="text-sm font-semibold text-mecg-navy">Page it opens</label>
          <select id={pageId} value={page} onChange={event => setPage(event.target.value)} className="mt-1 block min-h-11 w-full rounded-md bg-white px-3 inset-ring inset-ring-line-strong">
            {PAGES.map(([href, name]) => <option key={href} value={href}>{name}</option>)}
          </select>
        </div>
      </div>
      {url ? (
        <div className="mt-6 grid gap-5 border-t border-line pt-6 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-start">
          {qr ? (
            // A data URL QR code; next/image adds nothing for an inline generated PNG.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt={`QR code for ${url}`} width={192} height={192} className="rounded-md inset-ring inset-ring-line" />
          ) : <div className="size-48 rounded-md bg-wash" aria-hidden="true" />}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-mecg-navy">Link</p>
            <p className="mt-1 break-all font-mono text-sm text-mecg-navy">{url}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={copy} className="button-primary">{copied ? "Copied" : "Copy link"}</button>
              {qr ? <a href={qr} download={`mecg-${tag}-qr.png`} className="button-secondary">Download QR code</a> : null}
            </div>
            <p className="mt-3 text-xs leading-5 text-muted">The QR code prints cleanly up to poster size. Test it with your phone camera before printing.</p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
