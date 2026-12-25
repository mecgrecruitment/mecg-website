// All companies here are synthetic. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  caseSuggestions,
  cases,
  emailCases,
  followUpExample,
  repeatsExamples,
} from "./cases.ts";
import { emailIdea, preview, screenText, templates } from "./mail.ts";
import { initialPolicy, packets, type Line, type Packet } from "./policy.ts";
import { rank } from "./targeting.ts";
import {
  synthetic,
  fixtureDay as day,
  sender,
  approver,
} from "../../../scripts/outreach/v2/synthetic.ts";

const [software, strategy] = packets;
const money = "Remove pricing or compensation language";

test("ordinary project language is not money talk", () => {
  for (const text of [
    "cut supplier costs",
    "a rate limiter for the API",
    "payment reconciliation",
    "open source and free for developers",
    "hands-free scanning",
    "pricing engine",
    "budget tracking tool",
    "exchange rates",
    "cost per part",
    "raised $40M",
  ])
    assert.ok(!screenText(text).includes(money), text);
});
test("talk of our own terms is blocked", () => {
  for (const text of [
    "our fee",
    "our rates",
    "no cost to you",
    "free of charge",
    "at no charge",
    "we work for free",
    "pro bono",
    "unpaid",
    "paid project",
    "paid engagement",
    "what is your budget",
    "within your budget",
    "discount",
    "we charge",
    "hourly rate",
    "$5,000 for the project",
    "complimentary",
    "affordable",
    "retainer",
    "this is cost-free",
    "it will not cost you",
    "our pricing",
  ])
    assert.ok(screenText(text).includes(money), text);
});

const second = (packet: Packet, sector: string, service: Line | null = null) =>
  caseSuggestions(packet, { sector, service })[1].id;
test("the second example matches sector, then service line, else Koops", () => {
  for (const [packet, sector, service, id] of [
    [software, "logistics software", "data", "events"],
    [software, "healthcare software", "product", "events"],
    [software, "Community banking", "data", "reports"],
    [software, "Community theatre", "data", "koops"],
    [software, "Softwood lumber", null, "koops"],
    [software, "Fintech", "product", "reports"],
    [software, "Industrial Automation", "automation", "koops"],
    [software, "", "automation", "reports"],
    [strategy, "Contract manufacturing", "diligence", "accuproducts"],
    [strategy, "Community banking", "product", "koops"],
    [strategy, "Radioisotope production", "operations", "filtration"],
  ] as const)
    assert.equal(second(packet, sector, service), id, sector + " " + service);
  assert.deepEqual(
    caseSuggestions(software).map((c) => c.id),
    ["gm", "koops"],
  );
});
test("email 2 differs, prefers a match, then an unseen service line", () => {
  const match = { sector: "education software", service: "product" as const };
  assert.equal(
    followUpExample(["gm", "scheduling"], software, match)!.id,
    "events",
  );
  assert.equal(followUpExample(["gm", "filtration"], strategy)!.id, "koops");
  assert.equal(followUpExample(["koops", "nda"], software, match)!.id, "gm");
});
test("a chosen pair stays, and a retired example is always matched again", () => {
  const match = { sector: "Robotics" };
  const chosen = { caseIds: ["gm", "events"], packet: null, personalAuthor: "" };
  assert.deepEqual(emailCases(chosen, software, match), ["gm", "events"]);
  assert.deepEqual(emailCases({ ...chosen, caseIds: [] }, software, match), ["gm", "koops"]);
  for (const caseIds of [["gm", "ctrm"], ["ctrm", "gm"], ["ctrm"]])
    for (const more of [{}, { packet: software }, { personalAuthor: "a" }])
      assert.deepEqual(emailCases({ ...chosen, caseIds, ...more }, software, match), ["gm", "koops"]);
  assert.doesNotMatch(JSON.stringify(cases), /Mount Meru/);
  // Some of the work is from 2024, so no example claims to be recent.
  assert.doesNotMatch(JSON.stringify(cases), /recent/i);
  assert.equal(repeatsExamples([0, 1, 2].map(() => ["gm", "events"])), false);
  assert.equal(repeatsExamples([0, 1, 2].map(() => ["gm", "nda"])), true);
});

const long =
  "prototype a crosswalk for fasteners across two branch catalogs, checking that a box of screws and a single screw stay distinct even when their diameter and length match";
test("the idea is shaped to sit mid-sentence", () => {
  assert.equal(
    emailIdea(long),
    "prototype a crosswalk for fasteners across two branch catalogs",
  );
  assert.equal(emailIdea("Map packaging handoffs."), "map packaging handoffs");
  assert.equal(
    emailIdea("AI triage for support tickets"),
    "AI triage for support tickets",
  );
  assert.equal(
    emailIdea("SKU matching across catalogs"),
    "SKU matching across catalogs",
  );
  assert.equal(emailIdea("Salesforce cleanup"), "Salesforce cleanup");
  assert.equal(
    emailIdea("build a tool that matches invoices, orders, and receipts"),
    "build a tool that matches invoices, orders, and receipts",
  );
});

const link = "https://mecg.test/p/" + "B".repeat(43);
function render(idea: string, packetLink = link, approved = ["0".repeat(64)]) {
  const c = synthetic();
  c.research.projectIdea = idea;
  const packet = initialPolicy.services[c.research.service!].packet;
  return preview(c, rank([c], day, initialPolicy)[0], {
    policy: initialPolicy,
    sender,
    approverId: approver.id,
    asOf: day,
    packet: {
      id: "synthetic",
      name: "MECG overview - " + packet + " - " + sender.name + ".pdf",
      digest: "0".repeat(64),
      packet,
      signer: { name: sender.name, title: sender.title, email: "vp@umich.edu" },
      pages: 4,
      sourceHash: "1".repeat(64),
      checked: true,
      synthetic: true,
    },
    approvedPdfs: new Set(approved),
    packetLink,
    postalAddress: "100 Example Street, Testville, MI 00000",
    test: true,
    duplicate: false,
  });
}
test("emails follow the spec and never suggest a project", () => {
  const mail = render(long);
  const all = mail.messages.map((m) => m.subject + "\n" + m.body).join("\n");
  assert.doesNotMatch(all, /crosswalk|One idea/);
  assert.equal(mail.variables.project_idea, "");
  assert.ok(!render("").problems.some((p) => /project idea/i.test(p)));
  assert.match(mail.messages[0].subject, /and a Michigan student team$/);
  assert.match(
    mail.messages[0].body,
    /A couple of things we've done:\n- /,
  );
});
test("one email: the packet is a link, nothing is attached", () => {
  const mail = render(long);
  assert.equal(mail.messages.length, 1);
  assert.deepEqual(
    mail.messages.map((m) => [m.wait, m.thread, m.attachments.length]),
    [[0, false, 0]],
  );
  assert.equal(mail.variables.packet_link, link);
  assert.ok(mail.messages[0].body.includes(link));
  // One email, so it never talks about following up.
  assert.doesNotMatch(mail.messages[0].body, /follow up/i);
  assert.doesNotMatch(mail.messages[0].body, /attached/i);
  // No PDF can go out until its exact file is approved.
  assert.ok(render(long, link, []).problems.some((p) => /approved list/.test(p)));
  assert.deepEqual(render(long).problems, []);
  // Without the link key or origin the email cannot be approved.
  assert.ok(render(long, "").problems.some((p) => /packet link/.test(p)));
});
test("no copy names a date, a semester or a season", () => {
  const all = render(long)
    .messages.map((m) => m.subject + "\n" + m.body)
    .join("\n");
  assert.doesNotMatch(
    all,
    /winter|spring|summer|fall semester|january|february|december|christmas|holiday|\b20\d\d\b/i,
  );
});

test("a saved idea loses the closing question that email 1 already asks", () => {
  assert.equal(
    emailIdea(
      "building a sequencing simulation on synthetic order data, or whatever else needs a team",
    ),
    "building a sequencing simulation on synthetic order data",
  );
  assert.equal(
    emailIdea("a report on repair times, or both plants"),
    "a report on repair times, or both plants",
  );
});

test("the three hand-sent emails keep the exact approved wording", () => {
  const v = {
    prospect_name: "Juniper Robotics",
    service_line_phrase: "[phrase]",
    service_line_area: "[area]",
    case_line_1: "Example one.",
    case_line_2: "Example two.",
  };
  const who = { ...sender, name: "Sample Sender", title: "VP of Consulting" };
  const emails = templates(v, who, "Test", "attached");
  assert.deepEqual(emails, [
    {
      subject: "Juniper Robotics and a Michigan student team",
      body: `Hi Test,

I'm Sample Sender, VP of Consulting at the Michigan Engineering Consulting Group (MECG). We're a student-run group of 80+ engineering and data students at the University of Michigan, and we take on technical projects for companies, anywhere from a few weeks to a full semester.

I think we could help Juniper Robotics with [phrase]. A couple of things we've done:
- Example one.
- Example two.

I've attached a short overview with more of our work and how a project usually runs.

Would you have 20 minutes in the next couple of weeks to talk it through? If it's not relevant, just tell me and I won't follow up.

Thanks,
Sample Sender
VP of Consulting, Michigan Engineering Consulting Group
mecgmichigan.com`,
    },
    {
      subject: "",
      body: `Hi Test,

Bumping this in case it got buried. We're putting project teams together for the winter semester now, so this is a good time to talk.

Happy to find a time if a quick call makes sense.

Sample Sender`,
    },
    {
      subject: "",
      body: `Hi Test,

Last note from me, I don't want to clutter your inbox. If this isn't a fit this winter, is there someone on your team who handles [area] I should talk to instead?

Thanks either way,
Sample Sender`,
    },
  ]);
});

// Rahil approved this wording on December 22, 2026. Changing it needs a new yes.
test("the automatic email keeps the exact approved wording", () => {
  const v = {
    prospect_name: "Juniper Robotics",
    service_line_phrase: "[phrase]",
    case_line_1: "Example one.",
    case_line_2: "Example two.",
    packet_link: "[link]",
  };
  const who = { ...sender, name: "Sample Sender", title: "VP of Consulting" };
  assert.deepEqual(templates(v, who, "Test", "link", "[address]"), [
    {
      subject: "Juniper Robotics and a Michigan student team",
      body: `Hi Test,

I'm Sample Sender, VP of Consulting at the Michigan Engineering Consulting Group (MECG). We're a student-run group of 80+ engineering and data students at the University of Michigan, and we take on technical projects for companies, anywhere from a few weeks to a full semester.

I think we could help Juniper Robotics with [phrase]. A couple of things we've done:
- Example one.
- Example two.

Here's a short overview with more of our work and how a project usually runs: [link]

Would you have 20 minutes in the next couple of weeks to talk it through?

Thanks,
Sample Sender
VP of Consulting, Michigan Engineering Consulting Group
mecgmichigan.com

Michigan Engineering Consulting Group, [address]
Reply "stop" and we won't email you again.`,
    },
  ]);
});
