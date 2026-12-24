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
import { emailIdea, preview, screenText } from "./mail.ts";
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

function render(idea: string, start = "2027-01-04") {
  const c = synthetic();
  c.research.projectIdea = idea;
  return preview(c, rank([c], day, initialPolicy)[0], {
    policy: initialPolicy,
    sender,
    approverId: approver.id,
    asOf: day,
    start,
    packet: null,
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
  assert.match(
    mail.messages[1].body,
    /^Hi Test,\n\nBumping this in case it got buried/,
  );
  assert.match(mail.messages[2].body, /Last note from me/);
});
test("any weekday of the winter window can start a sequence", () => {
  const winter = "Replace the date-specific winter copy before a later wave";
  for (const start of ["2027-01-04", "2027-01-12", "2027-01-22"])
    assert.ok(!render(long, start).problems.includes(winter), start);
  assert.ok(render(long, "2027-01-25").problems.includes(winter));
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
