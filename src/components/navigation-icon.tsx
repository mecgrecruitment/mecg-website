export default function NavigationIcon({ href }: { href: string }) {
  const path = href.split("?", 1)[0];
  const d = path === "/member" ? "M4 5h16v14H4z M4 10h16 M9 10v9"
    : path === "/admin" ? "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z"
    : path.includes("alumni") ? "m2 8 10-5 10 5-10 5z M6 11v6q6 5 12 0v-6 M22 8v9"
    : path.includes("placements") ? "M4 5l5-2 6 2 5-2v16l-5 2-6-2-5 2z M9 3v16 M15 5v16"
    : path.includes("coffee") ? "M3 8h14v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6z M17 9h2a3 3 0 0 1 0 6h-2 M6 3v2 M10 3v2 M14 3v2"
    : path.includes("insights") || path.includes("standing") ? "M4 4v16h17 M9 15V9 M14 15V3 M19 15v-4"
    : path.includes("provisioning") ? "M4 6h16v14H4z M8 6V4h8v2 M8 13h8 M12 9v8"
    : path.includes("records") ? "M3 4h18v5H3z M5 9v11h14V9 M10 13h4"
    : path.includes("handoffs") ? "M3 7h17l-4-4 M21 17H4l4 4"
    : path.includes("consulting") ? "M3 5h7l3 3h8v12H3z M3 11h18"
    : path.includes("screening") ? "M6 3h9l4 4v14H6z M10 11h5 M10 15h5 M14 3v5h5"
    : path.includes("rounds") || path.includes("event") ? "M4 6h16v15H4z M8 3v6 M16 3v6 M4 11h16"
    : path.includes("hash") ? "M5 4h14v17H5z M8 9l2 2 5-5 M9 16h6"
    : path.includes("messages") ? "M3 5h18v14H3z M3 6l9 7 9-7"
    : path.includes("people") || path.includes("refer") ? "M16 21v-3a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v3 M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7 M17 8h5 M19.5 5.5v5"
    : path.includes("settings") || path.includes("operations") ? "M4 7h16 M4 17h16 M8 4v6 M16 14v6"
    : path.includes("/links") ? "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"
    : path.includes("speed-dating") ? "M3 5h11v8H7l-4 3z M10 16h7l4 3V10h-4"
    : path.includes("group-case") ? "M12 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M5 13a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5 M19 13a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5 M3 21v-2a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v2"
    : path.includes("projects") ? "M3 8h18v12H3z M8 8V5h8v3 M3 13h18"
    : path.includes("audit") ? "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18 M12 7v5l3 2"
    : path.includes("benefits") ? "M4 11h16v10H4z M3 7h18v4H3z M12 7v14 M12 7c-2-4-6-3-6 0 M12 7c2-4 6-3 6 0"
    : path.includes("/budget") ? "M6 3h12v16l-2-1-2 1-2-1-2 1-2-1-2 1V3z M9 7h6 M9 11h6 M9 15h3"
    : path.includes("resources") ? "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z M4 21V5 M8 7h7"
    : "M5 4h14v17H5z M9 8h6 M9 12h6 M9 16h4";
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
}
