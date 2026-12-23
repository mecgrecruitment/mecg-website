import { test } from "node:test";
import assert from "node:assert/strict";
import {
  initialPolicy as p,
  packets,
  policySchema,
  sourcedRaise,
  withinMonths,
  type Contact,
  type Lead,
} from "./policy.ts";
import {
  assess,
  gate,
  rank,
  titleMatch,
  chooseContact,
  groupIdentities,
  lookupReady,
  sponsorPlan,
} from "./targeting.ts";
import { exampleFor, followUpExample, repeatsExamples, cases } from "./cases.ts";
import { generalPacketName, plainName, preview, screenText, type PacketSummary } from "./mail.ts";
import { responseWindow, rate } from "./response.ts";
import { digest } from "./database.ts";
import { transport, ApolloFailure } from "./apollo.ts";
import { due, allowedTime, deliveryPlan } from "./schedule.ts";
import { sendState } from "../../app/member/outreach/send-queue.ts";
import { dispatchMismatch, replyKind } from "./events.ts";
import { checkContract, sequenceDraft, tokenSchema } from "./sequence.ts";
import { synthetic, fixtureDay as day, sender, approver } from "../../../scripts/outreach/v2/synthetic.ts";
import { observationPlan, observe } from "../../../scripts/outreach/v2/observe.ts";
import { simulator } from "../../../scripts/outreach/v2/simulator.ts";

const link = "https://mecg.test/p/" + "A".repeat(43);
function render(c: Lead) {
  const packet = c.choices.packet ?? p.services[c.research.service!].packet;
  const file: PacketSummary = {
    id: "synthetic",
    name: generalPacketName(packet, sender.name),
    digest: digest(c.name),
    packet,
    signer: { name: sender.name, title: sender.title, email: "vp@umich.edu" },
    pages: 2,
    sourceHash: digest("synthetic"),
    checked: true,
    synthetic: true,
  };
  return preview(c, rank([c], day, p)[0], {
    policy: p,
    sender,
    approverId: approver.id,
    asOf: day,
    packet: file,
    approvedPdfs: new Set([file.digest]),
    packetLink: link,
    postalAddress: "100 Example Street, Testville, MI 00000",
    test: true,
    duplicate: false,
  });
}
test("T1 · transitive identity collisions keep an auditable group", () => {
  const rows = [synthetic(0), synthetic(1), synthetic(2)];
  const grouped = groupIdentities([
    { ...rows[0], address: rows[0].contact!.address },
    { ...rows[1], address: rows[0].contact!.address.toUpperCase() },
    { ...rows[2], parent: rows[1].domain },
  ]);
  assert.equal(grouped.groups.length, 1);
  assert.deepEqual(
    grouped.log.map((r) => r.by),
    ["email", "parent"],
  );
  const pairs = [
    ["censys.io", "censys.com"],
    ["atlasground.com", "atlasspace.com"],
    ["noxmetals.co", "noxmetals.com"],
    ["ilitchholdings.com", "ilitchnewshub.com"],
  ];
  for (const domains of pairs)
    assert.equal(
      groupIdentities(domains.map((domain, i) => ({ id: String(i), domain, parent: domain, aliases: [] })))
        .groups.length,
      1,
    );
});
test("T2 · three candidates, the right title, role-matched alumnus first and duplicate enrollment blocked", async () => {
  const row = synthetic(0),
    c = row.contact!;
  const people: Contact[] = ["CEO", "Director of Operations", "VP of Strategy"].map((title, i) => ({
    ...c,
    title,
    alumReference: i === 2 ? "Synthetic alumni proof" : "",
    apolloPersonId: "person" + i,
  }));
  assert.equal(chooseContact(people, row, day, p)?.title, people[2].title);
  for (const [size, title, ok] of [
    [99, "CEO", true],
    [100, "Founder", true],
    [100, "Director of Operations", true],
    [1000, "VP Product", true],
    [1001, "Chief Executive Officer", false],
    [1001, "Director of Innovation", true],
    [1001, "VP of Innovation", true],
    [1001, "Director of Product", true],
    [100, "VP, Engineering", true],
    [200, "Vice President, Product", true],
    [2500, "Director, Innovation", true],
    [3500, "Assistant to the Director, Innovation", false],
    [400, "VP, Sales / Engineering", false],
    [600, "Director, Finance", false],
    [70, "Assistant to the CEO", false],
    [75, "Co-founder", true],
    [300, "Associate Director of Product", false],
    [300, "Director of Sales", false],
  ] as const)
    assert.equal(titleMatch(title, size, p), ok, title);
  const mock = simulator();
  const first = mock.record(row, {}, false),
    second = mock.record(synthetic(1), {}, false);
  second.account_id = first.account_id;
  await mock.api.enroll(String(first.id));
  await assert.rejects(mock.api.enroll(String(second.id)), /skipped/);
  const q = mock.calls[0].params;
  for (const key of [
    "sequence_no_email",
    "sequence_unverified_email",
    "sequence_active_in_other_campaigns",
    "sequence_finished_in_other_campaigns",
    "sequence_same_company_in_same_campaign",
    "contact_verification_skipped",
    "add_if_in_queue",
  ])
    assert.equal(q[key], false);
});
test("T3 · consulting, law, agencies, investors, clients, aliases, conflicts and community track", () => {
  for (const [name, expected] of [
    ["Atomic Object", "Consulting firm"],
    ["Clark Hill", "Law firm"],
    ["Fraser Trebilcock", "Law firm"],
    ["Huron Capital", "Investor"],
    ["Test Staffing Agency", "Agency"],
  ]) {
    const c = synthetic();
    c.name = name;
    assert.equal(gate(c, day).reason, expected);
  }
  for (const field of ["client", "openConversation"] as const) {
    const c = synthetic();
    c.research[field] = true;
    assert.equal(gate(c, day).status, "cut");
  }
  const c = synthetic();
  c.aliases = ["clarkhill.com"];
  assert.equal(gate(c, day).status, "cut");
  c.aliases = [];
  c.research.conflict = "Synthetic conflict";
  assert.equal(gate(c, day).status, "hold");
  c.research.kind = "nonprofit";
  assert.equal(assess(c, day, p).tier, "Community");
});
test("T4 · unverified, generic, stale or wrong-employer addresses never qualify", () => {
  for (const change of [
    { status: "unverified" },
    { status: "catch-all" },
    { verifiedOn: "2026-01-01" },
    { first: "" },
    { last: "" },
    { employer: "else.example.test" },
    { title: "Account Manager" },
    { address: "sales@" + synthetic().domain },
  ]) {
    const c = synthetic();
    Object.assign(c.contact!, change);
    assert.equal(rank([c], day, p)[0].tier, "C");
    assert.ok(render(c).problems.some((p) => p.includes("Verify one")));
  }
});
test("T5 · seven employees, oversize scope, old activity, missing evidence and unresolved model reasons", () => {
  const c = synthetic();
  c.contact!.apolloStaff = 7;
  assert.equal(gate(c, day).status, "cut");
  c.contact = null;
  c.research.staff = 7;
  assert.equal(gate(c, day).status, "cut");
  c.research.staff = 12;
  c.research.weeks = 13;
  assert.equal(gate(c, day).status, "cut");
  c.research.weeks = 12;
  c.research.activity.date = "2025-12-21";
  assert.equal(gate(c, day).warnings.length, 1);
  c.research.activity.date = "2025-12-22";
  assert.equal(gate(c, day).status, "pass");
  c.research.evidence.quote = "";
  assert.equal(gate(c, day).status, "hold");
  c.research.judgment = "model";
  c.research.reason = "";
  assert.ok(gate(c, day).issues.some((r) => r.includes("reason")));
  assert.ok(withinMonths("2024-02-29", "2026-02-28", 24));
  assert.equal(withinMonths("2024-02-27", "2026-02-28", 24), false);
});
test("Funding dates need a current public passage before they count in scores or exports", () => {
  const lead = synthetic();
  const original = lead.research.funding;
  assert.deepEqual(sourcedRaise(original, day), original);
  assert.ok(sourcedRaise({ ...original, date: "2024-12-22" }, day));
  for (const change of [
    { quote: "" },
    { quote: "Round" },
    { url: "" },
    { date: "" },
    { date: "2024-12-21" },
    { date: "2026-12-23" },
    { url: "http://localhost:8080" },
  ]) {
    lead.research.funding = { ...original, ...change };
    assert.equal(sourcedRaise(lead.research.funding, day), undefined);
    assert.equal(assess(lead, day, p).factors[1]?.points, 10);
  }
});

test("T6 · alumni tie, five-point promotion, 50-place cap, transparent factors and no Michigan points", () => {
  const row = synthetic();
  assert.deepEqual(
    assess(row, day, p).factors.map((f) => f.points),
    [30, 25, 25, 20],
  );
  const companies = Array.from({ length: 52 }, (_, i) => {
    const c = structuredClone(row);
    c.id = "test-" + (100 + i);
    c.contact!.alumReference = "";
    c.research.michigan = i === 1;
    return c;
  });
  companies[51].contact!.alumReference = "Synthetic alumni record";
  let results = rank(companies, day, p);
  assert.equal(results[51].rank, 1);
  assert.equal(results[0].score, results[1].score);
  assert.equal(results.filter((r) => r.tier === "A").length, 50);
  const policy = policySchema.parse({ ...p, weights: { ...p.weights, some: 25 } });
  companies[51].research.depth = "some";
  results = rank(companies, day, policy);
  assert.equal(results[51].tier, "A");
  assert.equal(results[51].score, 95);
  results = rank(companies, day, p);
  assert.equal(results[51].tier, "B");
  companies[51].research.kind = "investor";
  assert.equal(rank(companies, day, p)[51].tier, "X");
});
test("T7 · prices, money, unsupported numbers and arbitrary case text are blocked", () => {
  for (const value of [
    "pro bono",
    "PRO-BONO",
    "free",
    "fee",
    "paid",
    "$500",
    "no cost",
    "budget",
    "Our rates are low",
    "pro\u200bbono",
    "a price",
    "no-cost",
  ]) {
    const c = synthetic();
    c.choices.personalLine = value;
    assert.ok(
      render(c).problems.some((s) => s.includes("pricing")),
      value,
    );
  }
  const c = synthetic();
  c.choices.caseIds = ["invented"];
  assert.ok(render(c).problems.some((s) => s.includes("case library")));
  assert.deepEqual(render(synthetic()).problems, []);
});
test("T8 · no email carries a company description opening", () => {
  const c = synthetic();
  const mail = render(c);
  assert.ok(mail.messages.every((m) => !m.body.includes(c.choices.personalLine)));
  c.choices.personalLine = "  ";
  assert.deepEqual(render(c).problems, []);
});
test("T10 / T11 · one automatic step, business mornings only, never a fixed date", () => {
  for (const dt of [
    "2027-01-09T14:00Z", // Saturday
    "2027-01-05T12:59Z", // 7:59 am
    "2027-01-05T16:00Z", // 11:00 am
  ])
    assert.equal(allowedTime(new Date(dt), "America/Detroit"), false, dt);
  assert.ok(allowedTime(new Date("2027-01-05T13:00Z"), "America/Detroit"));
  assert.equal(allowedTime(new Date("2027-01-18T14:00Z"), "America/Detroit", ["2027-01-18"]), false);
  const s = simulator().s;
  const tokens = tokenSchema.parse(
    Object.fromEntries(
      [
        "first_name",
        "prospect_name",
        "personal_line",
        "case_line_1",
        "case_line_2",
        "project_idea",
        "service_line_phrase",
        "packet_link",
        "signer_name",
      ].map((key) => [key, "{{" + key + "}}"]),
    ),
  );
  const spec = {
    tokens,
    zones: ["America/Detroit"],
    approvalDate: day,
    scheduledTraffic: 0,
  };
  delete process.env.MECG_OUTREACH_POSTAL_ADDRESS;
  assert.throws(() => sequenceDraft(s, sender, tokens), /mailing address/);
  process.env.MECG_OUTREACH_POSTAL_ADDRESS = "100 Example Street, Testville, MI 00000";
  const draft = sequenceDraft(s, sender, tokens);
  for (const step of draft.emailer_steps)
    assert.match(step.emailer_touches[0].emailer_template.body_html, /100 Example Street.*Reply &quot;stop&quot;/);
  s.templateHash = digest(draft);
  s.contractHash = digest(spec);
  assert.equal(draft.active, false);
  assert.equal(draft.sequence_by_exact_daytime, false);
  assert.equal(draft.max_emails_per_day, 50);
  assert.deepEqual(
    draft.emailer_steps.map((e) => [e.type, e.wait_time, e.emailer_touches[0].type]),
    [
      ["auto_email", 0, "new_thread"],
    ],
  );
  assert.ok(draft.emailer_steps.every((e) => e.emailer_touches[0].attachment_ids.length === 0));
  assert.match(draft.emailer_steps[0].emailer_touches[0].emailer_template.body_html, /\{\{packet_link\}\}/);
  // One sequence serves both VPs: the name is filled in per company.
  assert.match(draft.emailer_steps[0].emailer_touches[0].emailer_template.body_html, /I'm \{\{signer_name\}\}/);
  assert.ok(!JSON.stringify(draft).includes(sender.name));
  checkContract(s, spec, sender, "America/Detroit");
  assert.throws(() => checkContract(s, spec, sender, "America/Los_Angeles"));
});
test("T18 · packet follows each technical service independently", () => {
  const a = synthetic(2, "product"),
    b = synthetic(1, "operations");
  assert.deepEqual(
    [a, b].map((c) => render(c).packet),
    packets,
  );
  assert.ok(render(a).messages[0].body.includes("a student-run group"));
  // No email suggests the researched project.
  for (const c of [a, b])
    for (const [i, m] of render(c).messages.entries()) {
      assert.ok(!m.body.includes(c.research.projectIdea.replace(/\.$/, "")), String(i));
      assert.doesNotMatch(m.subject + m.body, /midterm|One idea|undefined/);
    }
});
test("Every sequence shows General Motors once and three different examples", () => {
  const gm = exampleFor("gm", packets[0])!.text;
  for (const line of ["product", "data", "automation", "operations", "diligence"] as const)
    for (const ids of [["koops", "nda"], ["gm", "koops"], ["koops", "gm"], ["gm"]]) {
      const c = synthetic(3, line);
      c.choices.caseIds = ids;
      const mail = render(c);
      const all = mail.messages.map((m) => m.body).join("\n");
      assert.ok(all.split(gm).length <= 2, line + ids);
      assert.deepEqual(mail.problems, []);
    }
  assert.equal(followUpExample(["gm", "filtration"], packets[1])!.id, "koops");
});
test("A batch may repeat the standard pair but no other", () => {
  const three = (ids: string[]) => [ids, ids, ids];
  assert.equal(repeatsExamples([0, 1, 2].map((i) => render(synthetic(i)).cases)), false);
  assert.equal(repeatsExamples(three(["events", "gm"])), false);
  assert.equal(repeatsExamples(three(["koops", "nda"])), true);
  assert.equal(
    repeatsExamples([
      ["koops", "nda"],
      ["nda", "koops"],
      ["koops", "nda"],
    ]),
    true,
  );
  assert.equal(repeatsExamples([...three(["koops", "nda"]), ["gm", "events"]]), false);
  assert.equal(
    repeatsExamples([
      ["koops", "nda"],
      ["koops", "nda"],
    ]),
    false,
  );
});
test("Emails drop legal suffixes from a company name", () => {
  assert.equal(plainName("Plastipak Holdings (United States)"), "Plastipak Holdings");
  assert.equal(plainName("Lively, Inc."), "Lively");
  assert.equal(plainName("Detroit Charter Company"), "Detroit Charter Company");
  assert.equal(plainName("Inc"), "Inc");
});
test("A missing headcount warns and still reaches the Apollo lookup", () => {
  const c = synthetic();
  c.contact = null;
  c.research.staff = null;
  c.research.sizeSignal = c.research.directoryStaff = null;
  assert.deepEqual(gate(c, day).issues, []);
  assert.match(gate(c, day).warnings.join(), /Headcount unconfirmed/);
  assert.ok(lookupReady(gate(c, day)));
  c.research.priorHold = "Confirm who owns the relationship.";
  assert.ok(!lookupReady(gate(c, day)));
  assert.ok(!lookupReady(undefined));
});
test("T20 · General Motors then a matched example, exact approved copy, both Koops names and NDA protection", () => {
  const c = synthetic(4, "diligence");
  const mail = render(c);
  const [first] = mail.messages.map((m) => m.body);
  const at = (id: string) => first.indexOf(exampleFor(id, packets[1])!.text);
  assert.ok(at("gm") > 0 && at("amstron") > at("gm"));
  assert.deepEqual(mail.problems, []);
  // The synthetic sector for each line decides the second example.
  for (const [line, second] of [
    ["data", "koops"],
    ["operations", "filtration"],
    ["product", "events"],
    ["automation", "koops"],
    ["diligence", "amstron"],
  ] as const)
    assert.deepEqual(render(synthetic(1, line)).cases, ["gm", second], line);
  assert.equal(cases.length, 11);
  assert.match(exampleFor("koops", packets[1])!.text, /Koops Automation Systems/);
  assert.doesNotMatch(exampleFor("koops", packets[0])!.text, /Koops/);
  assert.equal(exampleFor("nda", packets[0])!.client, "Fortune 500 fintech");
  assert.equal(exampleFor("filtration", packets[0]), null);
});
test("T21 · university misrepresentation, fake familiarity and false urgency", () => {
  for (const phrase of [
    "On behalf of the University of Michigan",
    "as we discussed",
    "as we agreed",
    "our last call",
    "I represent the University of Michigan",
    "last chance",
    "act now",
    "best-in-class",
    "[NAME]",
  ])
    assert.ok(screenText(phrase).length, phrase);
});
test("The 28-day comparison requires a full observation window and reliable provider timestamps", () => {
  const first = new Date("2026-12-23T14:00:00Z");
  const cutoff = new Date("2027-01-20T14:00:00Z");
  const early = new Date(cutoff.getTime() - 1);
  assert.equal(responseWindow(first, early, false, early, early), "pending");
  assert.equal(responseWindow(first, early, false, early, cutoff), "pending");
  assert.equal(responseWindow(first, early, false, null, cutoff), "pending");
  assert.equal(responseWindow(first, early, false, cutoff, cutoff), "reply");
  assert.equal(responseWindow(first, cutoff, false, cutoff, cutoff), "none");
  assert.equal(responseWindow(first, null, false, cutoff, cutoff), "none");
  assert.equal(responseWindow(null, null, false, cutoff, cutoff), "unconfirmed");
  assert.equal(responseWindow(first, early, true, cutoff, cutoff), "unconfirmed");
  assert.equal(responseWindow(first, new Date("2026-01-01"), false, cutoff, cutoff), "unconfirmed");
  assert.equal(rate(0, 0), null);
  assert.ok(rate(0, 1)!.high > 0.75);
  assert.ok(rate(20, 100)!.high < rate(1, 5)!.high);
});
test("Unsubscribe language and overnight check cadence", () => {
  for (const text of [
    "Stop",
    "Please stop.",
    "unsubscribe",
    "Please remove me from your list",
    "Do not email me",
    "Please take us off your list.",
    "Please stop reaching out to our team.",
    "No more emails, thanks",
    "Don't follow up with me.",
    "I would like to be removed from your distribution list.",
    "Do not send me any more messages.",
    "Please stop!\nThank you.",
  ])
    assert.equal(replyKind(null, text), "opt_out");
  assert.equal(replyKind("out_of_office", ""), "out_of_office");
  assert.equal(replyKind("not_interested", "No thank you"), "reply");
  assert.equal(replyKind(null, "Happy to connect.\n  > Please unsubscribe"), "reply");
  assert.equal(replyKind(null, "Would the team stop by on Thursday?"), "reply");
  const night = new Date("2027-01-05T08:05:00Z");
  assert.equal(due(night, "2027-01-05T08:00:00Z", "2027-01-05T08:00:00Z"), "events");
  assert.equal(due(night, "2027-01-05T07:05:00Z", "2027-01-05T08:04:00Z"), "full");
});
test("Transport respects 429, rejects redirects, and never blindly retries a mutation after network failure", async () => {
  let calls = 0;
  const waits: number[] = [];
  const api = transport(
    digest("test"),
    600,
    async (url, options) => {
      assert.equal(new URL(String(url)).origin, "https://api.apollo.io");
      assert.equal(options?.redirect, "error");
      return ++calls === 1
        ? new Response("", { status: 429, headers: { "retry-after": "7" } })
        : Response.json({ id: "ok" });
    },
    async (ms) => {
      waits.push(ms);
    },
  );
  assert.deepEqual(await api("GET", "/users/api_profile"), { id: "ok" });
  assert.equal(calls, 2);
  assert.ok(waits.includes(7000));
  calls = 0;
  const failed = transport(digest("test"), 600, async () => {
    calls++;
    throw Error("Synthetic fault");
  });
  await assert.rejects(
    failed("POST", "/contacts", { write: true }),
    (e) => e instanceof ApolloFailure && e.ambiguous,
  );
  assert.equal(calls, 1);
});

test("Mailbox limits include external reservations and ignore duplicate event receipts", () => {
  const day = "2027-01-05";
  const reserved = Array.from({ length: 47 }, (_, n) => ({ id: "approval-" + n, day }));
  const plan = deliveryPlan(day, [...reserved, reserved[0]], 2);
  assert.equal(plan.available, 1);
  assert.equal(plan.booked, 47);
  assert.equal(deliveryPlan(day, [...reserved, { id: "last", day }], 2).available, 0);
  assert.equal(deliveryPlan(day, [], 0, 99).limit, 50);
});
test("Service preferences choose among eligible people only, after an evidenced alumni tie", () => {
  const lead = synthetic(0);
  lead.research.service = "data";
  const contacts: Contact[] = ["CEO", "Director of Operations", "VP of Engineering"].map((title, i) => ({
    ...lead.contact!,
    title,
    apolloStaff: 130,
    apolloPersonId: "p" + i,
    alumReference: "",
  }));
  assert.equal(chooseContact(contacts, lead, day, p)?.title, "VP of Engineering");
  lead.research.service = "operations";
  assert.equal(chooseContact(contacts, lead, day, p)?.title, "Director of Operations");
  const policy = structuredClone(p);
  policy.services.operations.roleOrder = ["CEO", "engineering"];
  assert.equal(chooseContact(contacts, lead, day, policy)?.title, "CEO");
  contacts[2].alumReference = "Synthetic alumni record";
  assert.equal(chooseContact(contacts, lead, day, p)?.title, "VP of Engineering");
  contacts[2].status = "unverified";
  assert.equal(chooseContact(contacts, lead, day, p)?.title, "Director of Operations");
  lead.organization = {
    id: "test",
    domain: lead.domain,
    checked: day,
    outcome: "Fixture",
    staff: 1001,
  };
  assert.match(sponsorPlan(lead, day, p), /^Director of Operations/);
  lead.organization.staff = 99;
  assert.match(sponsorPlan(lead, day, p), /^COO/);
});
test("A cited staffing floor does not invent a point estimate or choose a contact", () => {
  const c = synthetic();
  c.contact = null;
  c.research.staff = null;
  c.research.sizeSignal = {
    domain: c.domain,
    checked: day,
    reported: "Profile",
    url: "https://directory.example.test/organization",
    publisher: "Synthetic directory",
    label: "11–50",
    kind: "range",
    floor: 11,
    excerpt: "11 - 50 employees",
    note: "Synthetic size range.",
  };
  const r = rank([c], day, p)[0];
  assert.equal(r.gate.status, "pass");
  assert.equal(r.tier, "C");
  assert.match(r.factors[1].reason, /11–50/);
  assert.equal(r.factors[1].points, p.weights.raised);
  assert.match(sponsorPlan(c, day, p), /if Apollo confirms/);
  c.research.sizeSignal = { ...c.research.sizeSignal, floor: 51, excerpt: "51-200 people", label: "51–200" };
  assert.match(sponsorPlan(c, day, p), /crosses title bands/);
  assert.equal(rank([c], day, p)[0].verified, false);
  c.research.sizeSignal = {
    ...c.research.sizeSignal,
    kind: "estimate",
    floor: null,
  };
  assert.equal(gate(c, day).warnings.length, 1);
  c.research.sizeSignal = {
    ...c.research.sizeSignal,
    kind: "range",
    floor: 11,
    domain: "other.example.test",
  };
  assert.equal(gate(c, day).warnings.length, 1);
});

test("The approved email binds the planned day, recipient, mailbox, subject and no attachment", () => {
  const prospect = synthetic();
  const signed = render(prospect);
  const mock = simulator();
  mock.record(prospect);
  const planned = "2027-01-05";
  for (const d of [planned, "2027-01-06", "2027-01-12"]) mock.deliver(d + "T14:00:00Z");
  const [a] = mock.messages;
  assert.equal(mock.messages.length, 1);
  const problem = (...messages: typeof mock.messages) => dispatchMismatch(messages, mock.s, signed, planned);
  assert.equal(problem(a), null);
  assert.match(problem({ ...a, to_email: sender.email })!, /recipient/);
  assert.match(problem({ ...a, email_account_id: "wrong" })!, /sender/);
  assert.match(problem({ ...a, attachment_ids: ["pdf"] })!, /attachment/);
  assert.match(problem(a, { ...a, id: "duplicate" })!, /Multiple/);
  assert.match(dispatchMismatch([a], mock.s, signed, "2027-01-06")!, /date/);
  // A second email was never approved.
  assert.match(problem(a, { ...a, id: "second", campaign_position: 2 })!, /step/);
  assert.match(problem({ ...a, subject: "Unapproved" })!, /subject/);
  assert.match(dispatchMismatch([a], mock.s, signed, null)!, /date/);
});
test("A manual lead cannot bypass the public client list with another domain or name", () => {
  for (const name of [
    "Koops Automation Systems, Inc.",
    "General Motors Company",
    "The StoreHouse",
    "Amstron Power Solutions",
    "Accuproducts",
    "Accelerated Filtration LLC",
  ]) {
    const c = synthetic();
    c.name = name;
    assert.equal(gate(c, day).reason, "Current or former MECG client");
  }
  const c = synthetic();
  c.aliases = ["operations.gm.com"];
  assert.equal(gate(c, day).status, "cut");
});

test("Controlled test observation exposes no recipient data, requests only reads and cannot certify itself", async () => {
  const m = simulator(),
    a = synthetic(),
    recipient = a.contact!.address;
  const signed = render(a);
  const contact = m.record(a);
  const target = {
    contact: contact.id,
    recipient,
    zone: signed.zone,
    subject: signed.messages[0].subject,
    plannedDay: "2027-01-05",
    scenario: "calendar",
  };
  const { team, user, mailbox, sequence, sequenceName, label, hourlyRequests } = m.s;
  const plan = observationPlan.parse({
    team,
    user,
    mailbox,
    sequence,
    sequenceName,
    label,
    hourlyRequests,
    sender: sender.email,
    test: true,
    controlledInboxes: true,
    targets: [target],
  });
  m.deliver("2027-01-05T14:00:00Z");
  for (const email of m.messages) Object.assign(email, { email_account_id: mailbox, to_email: recipient });
  const report = await observe(plan, m.handler, () => new Date("2027-01-15T16:00:00Z"));
  assert.equal(report.rows[0].sameThread, null); // one email, so there is no thread to compare
  assert.equal(report.rows[0].noAttachments, true);
  assert.equal(report.automaticallyCertified, false);
  assert.equal(report.conflicts, 0);
  assert.equal(JSON.stringify(report).includes(recipient), false);
  assert.equal(JSON.stringify(report).includes(String(contact.id)), false);
  assert.equal(
    m.calls.every((c) => c.method === "GET" || (c.method === "POST" && c.path.endsWith("/search"))),
    true,
  );
  m.messages[0].campaign_position = 2;
  assert.equal((await observe(plan, m.handler)).conflicts, 1);
  Object.assign(m.messages[0], { to_email: sender.email });
  await assert.rejects(observe(plan, m.handler), /unexpected/);
  await assert.rejects(observe({ ...plan, team: "wrong" }, m.handler), /identity/);
  await assert.rejects(observe({ ...plan, sequenceName: "MECG W27 Outreach" }, m.handler));
});

test("The send view shows delivery states, never accept, attach or send steps", () => {
  const approval = { id: "a1", actor: "Ayaan", at: "2027-01-04T10:00:00Z", digest: "x" };
  const enrollment = {
    id: "e1",
    status: "active",
    step: 1,
    nextAt: null,
    outOfOffice: false,
    sequenceId: "s1",
    plannedDay: "2027-01-05",
  };
  const base = { stage: "Approved" as const, respondedAt: null, approval, enrollment: null };
  assert.equal(sendState(base), "queued");
  assert.equal(sendState({ ...base, stage: "Enrolled", enrollment }), "enrolled");
  assert.equal(sendState({ ...base, stage: "Enrolled", enrollment, sent: true }), "sent");
  assert.equal(
    sendState({ ...base, stage: "Paused", enrollment: { ...enrollment, status: "paused", outOfOffice: true } }),
    "stopped",
  );
  assert.equal(
    sendState({ ...base, stage: "Replied", respondedAt: "2027-01-06T15:00:00Z", enrollment }),
    "stopped",
  );
  assert.equal(sendState({ ...base, approval: null }), null);
});
