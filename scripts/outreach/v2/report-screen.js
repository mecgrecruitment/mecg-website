// This file is embedded verbatim, hashed and authorized by the offline report.
(() => {
  "use strict";
  const el = (id) => document.getElementById(id);
  const data = JSON.parse(el("research").textContent);
  const rows = data.rows;
  const node = (tag, text, className) => {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = String(text);
    if (className) item.className = className;
    return item;
  };
  const format = (n) => n.toLocaleString("en-US");
  const day = (s) =>
    s
      ? new Date(s + "T12:00:00Z").toLocaleDateString("en-US", {
          year: "numeric",
          month: "short",
          day: "numeric",
          timeZone: "UTC",
        })
      : "Date unconfirmed";
  const first = (r) => r.order > 0;
  const queues = {
    first: ["First reviews", first],
    size: ["Verify headcount", (r) => first(r) && r.needsSize],
    raises: ["Sourced raises", (r) => first(r) && !!r.funding],
    other: [
      "More evidence to review",
      (r) => !first(r) && !r.parked && !r.conflict && r.tier === "H" && r.status === "Evidence review",
    ],
    families: ["Merged companies", (r) => r.sources.length > 1],
    conflicts: ["Campaign conflicts", (r) => !!r.conflict],
    holds: ["Research holds", (r) => r.tier === "H"],
    parked: ["Parked startups", (r) => r.parked],
    cuts: ["Excluded", (r) => r.tier === "X"],
    community: ["Nonprofits", (r) => r.tier === "Community"],
    all: ["All companies", () => true],
  };
  const count = (fn) => format(rows.filter(fn).length);
  el("summary").textContent =
    day(data.date) +
    " · " +
    format(data.total) +
    " source records · " +
    format(rows.length) +
    " company groups · " +
    count(first) +
    " to review first";
  const option = (select, value, title) => {
    const o = node("option", title);
    o.value = value;
    el(select).append(o);
  };
  for (const [key, [name, filter]] of Object.entries(queues))
    option("queue", key, name + " (" + count(filter) + ")");
  option("line", "", "All services");
  for (const service of new Set(
    rows
      .map((r) => r.service)
      .filter(Boolean)
      .sort(),
  ))
    option("line", service, service);
  const detail = el("detail"),
    list = el("list");
  let selection = [],
    offset = 0,
    active = null;
  const page = 12;
  const compact = () => matchMedia("(max-width: 859px)").matches;
  const keyText = (value) =>
    value
      .normalize("NFKD")
      .toLowerCase()
      .replace(/\p{M}/gu, "")
      .replace(/[^\p{L}\p{N}]/gu, "");
  const text = new Map(
    rows.map((r) => [
      r.id,
      keyText(
        [
          r.name,
          r.rename?.old,
          r.domain,
          r.parent,
          ...r.aliases,
          r.sector,
          r.service,
          r.owner,
          r.contactSearch,
          r.proposal,
          r.reason,
          r.id,
        ]
          .filter(Boolean)
          .join(" "),
      ),
    ]),
  );
  function link(raw, label) {
    if (!raw) return null;
    try {
      const url = new URL(raw);
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
      const a = node("a", label || url.hostname.replace(/^www\./, ""));
      a.href = url.href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.setAttribute("referrerpolicy", "no-referrer");
      return a;
    } catch {
      return null;
    }
  }
  const badge = (r) =>
    r.tier === "X"
      ? "Excluded"
      : r.tier === "Community"
        ? "Nonprofit"
        : r.parked
          ? "Parked"
          : r.conflict
            ? "Conflict"
            : r.needsSize
              ? "Check size"
              : "Research hold";
  function source(parent, title, entry, note) {
    if (!entry?.url && !entry?.quote) return;
    const box = node("div", undefined, "source");
    const heading = node("h4", title);
    const anchor = link(entry.url);
    if (anchor) heading.append(" · ", anchor);
    box.append(heading);
    if (entry.date || note)
      box.append(node("p", [entry.date && day(entry.date), note].filter(Boolean).join(" · "), "muted"));
    if (entry.quote) box.append(node("blockquote", entry.quote));
    else box.append(node("p", "Verify the source before citing it.", "warning"));
    parent.append(box);
  }
  function pair(container, key, value) {
    if (!value) return;
    const line = node("div");
    line.append(node("dt", key));
    const answer = node("dd");
    answer.append(value);
    line.append(answer);
    container.append(line);
  }
  function renderDetail(r) {
    detail.replaceChildren();
    if (!r) {
      detail.append(node("h2", "No companies match"), node("p", "Clear the search or switch queues."));
      return;
    }
    const idx = selection.indexOf(r);
    const nav = node("nav");
    nav.setAttribute("aria-label", "Company navigation");
    const back = node("button", "↑ Results", "back");
    back.onclick = () => {
      list.querySelector('[aria-current="true"]')?.focus();
    };
    const position = node("span", format(idx + 1) + " of " + format(selection.length), "muted");
    const prev = node("button", "Previous"),
      next = node("button", "Next");
    prev.disabled = idx === 0;
    next.disabled = idx === selection.length - 1;
    prev.onclick = () => select(idx - 1, true);
    next.onclick = () => select(idx + 1, true);
    nav.append(back, position, prev, next);
    const header = node("div", undefined, "lead");
    const label = node("p", badge(r) + (r.order ? " · Research priority " + r.order : ""), "warning");
    const dom = node("p", undefined, "muted");
    dom.append(link(r.website, r.domain) || r.domain);
    if (r.checked) dom.append(" · Website checked " + day(r.checked));
    header.append(label, node("h2", r.name), dom);
    detail.append(nav, header);
    if (r.rename) {
      const renamed = node("p", undefined, "muted");
      renamed.append(
        "Previously " + r.rename.old + " · ",
        link(r.rename.url, "Company history") || "Check the company name",
        " · checked " + day(r.rename.checked),
      );
      header.append(renamed);
    }
    const unresolved = node("section", undefined, "gap");
    unresolved.append(
      node(
        "h3",
        r.tier === "X" ? "Why excluded" : r.tier === "Community" ? "Separate list" : "Before outreach",
      ),
    );
    const reasons = node("ul");
    for (const warning of new Set([r.reason, ...r.issues, r.conflict].filter(Boolean)))
      reasons.append(node("li", warning));
    unresolved.append(reasons);
    if (r.warnings?.length) {
      const notes = node("ul");
      for (const warning of r.warnings) notes.append(node("li", warning));
      unresolved.append(node("p", "Worth checking. These do not block the company.", "muted"), notes);
    }
    if (r.tier !== "H" || !r.order) detail.append(unresolved);
    if (r.order || r.proposal) {
      const proposal = node("section", undefined, "proposal");
      proposal.append(node("h3", "Proposed project"));
      proposal.append(
        node(
          "p",
          [
            r.service,
            r.weeks && r.weeks + " weeks assumed",
            r.sector && r.sector.toUpperCase() === "AI" ? "AI" : r.sector,
          ]
            .filter(Boolean)
            .join(" · "),
          "muted",
        ),
      );
      proposal.append(node("p", r.proposal || "Define a bounded deliverable before review.", "large"));
      const fields = node("dl");
      pair(fields, "How to test", r.test);
      pair(fields, "When to stop", r.stop);
      pair(fields, "Possible project owner", r.owner);
      if (r.contactSearch) pair(fields, "Contact search", r.contactSearch);
      proposal.append(
        fields,
        node("p", "AI-assisted proposal. Confirm the business need and owner on a call.", "muted"),
      );
      detail.append(proposal);
    }
    if (r.tier === "H" && r.order) detail.append(unresolved);
    const sources = node("section");
    sources.append(node("h3", "Public evidence"));
    const same =
      r.activity.url === r.evidence.url &&
      r.evidence.quote === r.activity.quote &&
      r.evidence.date === r.activity.date;
    source(
      sources,
      same ? "Activity and service fit" : "Service fit",
      r.evidence,
      r.verification ? "Matched " + day(r.verification) : "Needs review",
    );
    if (!same) source(sources, "Recent activity", r.activity);
    if (r.second) {
      source(
        sources,
        "Second source",
        r.second,
        [r.second.status, r.second.checked && day(r.second.checked)].filter(Boolean).join(" · ") ||
          "Needs review",
      );
      if (r.second.context) sources.append(node("p", r.second.context));
    }
    if (r.rationale) sources.append(node("p", "Sector hypothesis · " + r.rationale, "muted"));
    if (r.angle || r.second?.ask || r.ask) {
      const ask = node("div", undefined, "ask");
      ask.append(node("h4", "Question for a call"), node("p", r.second?.ask || r.ask || r.angle));
      if (r.angle && (r.ask || r.second?.ask)) ask.append(node("p", r.angle, "muted"));
      sources.append(ask);
    }
    if (sources.childElementCount === 1)
      sources.append(node("p", "No public passage to cite. Keep this record out of outreach."));
    detail.append(sources);
    const firm = node("section");
    firm.append(node("h3", "Staffing and funding"));
    if (r.yc) {
      const p = node("p");
      p.append(
        link(r.yc.url, "YC directory") || "YC directory",
        " lists " + format(r.yc.count) + " employees · checked " + day(r.yc.checked),
      );
      firm.append(p);
    } else if (r.size) {
      const p = node("p");
      p.append(
        link(r.size.url, r.size.publisher) || r.size.publisher,
        " · " + r.size.reported + " · " + r.size.label,
      );
      firm.append(
        p,
        node("blockquote", r.size.excerpt),
        node("p", r.size.note),
        node(
          "p",
          r.size.floor ? "Supports a preliminary size check." : "Needs stronger headcount evidence.",
          "muted",
        ),
      );
      if (r.size.comparison) {
        const cross = r.size.comparison,
          detail = node("details");
        detail.append(node("summary", "Compare staffing sources"));
        const where = node("p");
        where.append(
          link(cross.url, cross.publisher) || cross.publisher,
          " · " + cross.reported + " · checked " + day(cross.checked),
        );
        detail.append(where, node("blockquote", cross.excerpt));
        firm.append(detail);
      }
    } else {
      const p = node("p", "Current employer size unconfirmed.");
      if (r.priorSize) p.append(" Previous estimate · ", link(r.priorSizeSource, r.priorSize) || r.priorSize);
      firm.append(p);
    }
    if (r.order)
      firm.append(
        node("p", "Apollo headcount is required to choose a contact. No contact was looked up.", "muted"),
      );
    if (r.funding) source(firm, "Funding announcement", r.funding, r.fundingBasis);
    detail.append(firm);
    if (r.examples?.length) {
      const cases = node("section");
      cases.append(node("h3", "Packet and case suggestions"), node("p", r.packet, "large"));
      for (const e of r.examples)
        cases.append(node("h4", e.client), node("p", e.reason, "muted"), node("p", e.text));
      cases.append(
        node("p", "Check the final names and wording against the packet before approving.", "muted"),
      );
      detail.append(cases);
    }
    const record = node("section"),
      fields = node("dl");
    record.append(node("h3", "Record history"));
    pair(fields, "MECG ID", r.id);
    pair(fields, "Parent", r.parent);
    pair(fields, "Related domains", r.aliases.join(", "));
    pair(fields, "Source records", r.sources.join(", "));
    pair(fields, "Earlier queue", r.status);
    pair(fields, "Delete by", day(r.retain));
    if (r.manual?.length) pair(fields, "Earlier checks", r.manual.join(" "));
    record.append(fields);
    detail.append(record);
  }
  function renderList() {
    list.replaceChildren();
    const end = Math.min(offset + page, selection.length);
    el("count").textContent = selection.length
      ? format(offset + 1) + "–" + format(end) + " of " + format(selection.length)
      : "No results";
    el("prev").disabled = offset === 0;
    el("next").disabled = end >= selection.length;
    for (const [i, r] of selection.slice(offset, end).entries()) {
      const button = node("button");
      button.setAttribute("aria-current", String(r.id === active));
      button.append(
        node("strong", (r.order ? r.order + ". " : "") + r.name),
        node("span", r.service || r.domain),
      );
      button.append(
        node(
          "span",
          r.order
            ? r.needsSize
              ? "Verify headcount"
              : r.activity.date
                ? day(r.activity.date)
                : "Check evidence"
            : badge(r),
          "sub",
        ),
      );
      button.onclick = () => select(offset + i, true);
      list.append(button);
    }
    if (!selection.length) list.append(node("p", "Try All companies or clear a filter.", "empty"));
  }
  function select(index, focus) {
    const r = selection[index];
    active = r?.id;
    offset = page * Math.floor(index / page);
    renderList();
    renderDetail(r);
    if (focus && r) {
      detail.focus({ preventScroll: true });
      detail.scrollIntoView({ block: "start" });
    }
  }
  function filter() {
    const predicate = queues[el("queue").value][1],
      service = el("line").value,
      term = keyText(el("search").value);
    selection = rows.filter(
      (r) => predicate(r) && (!service || service === r.service) && (!term || text.get(r.id).includes(term)),
    );
    if (el("sort").value === "name") selection.sort((a, b) => a.name.localeCompare(b.name, "en"));
    if (el("sort").value === "activity")
      selection.sort((a, b) => (b.activity.date || "").localeCompare(a.activity.date || ""));
    el("toggle-filters").textContent =
      service || el("sort").value !== "priority" ? "Service and sort •" : "Service and sort";
    select(0, false);
  }
  for (const key of ["sort", "queue", "line"]) el(key).onchange = filter;
  el("toggle-filters").onclick = () => {
    const button = el("toggle-filters");
    button.setAttribute("aria-expanded", String(button.getAttribute("aria-expanded") !== "true"));
  };
  el("search").oninput = filter;
  el("reset").onclick = () => {
    for (const key of ["sort", "queue", "line"]) el(key).selectedIndex = 0;
    el("search").value = "";
    filter();
    el("search").focus();
  };
  const turn = (amount) => {
    select(offset + amount, false);
    list.scrollTop = 0;
    if (compact()) {
      list.querySelector("button")?.focus({ preventScroll: true });
      el("count").scrollIntoView({ block: "nearest" });
    }
  };
  el("prev").onclick = () => turn(-page);
  el("next").onclick = () => turn(page);
  filter();
})();
