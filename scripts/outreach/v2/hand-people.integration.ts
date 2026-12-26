// Several people at one company, against a disposable PostgreSQL. Synthetic data only.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { approver, owner, fixture, synthetic, testConnection } from "./synthetic.ts";
import { loadHandBatch } from "./hand-batch.ts";
import { loadPeople, type Large } from "./people-batch.ts";

const web = testConnection("mecg_outreach_web");
mock.module("server-only", { namedExports: {} });
mock.module("postgres", { defaultExport: () => web });
process.env.MECG_OUTREACH_WEB_DATABASE_URL = "postgres://unused:unused@localhost/unused";
const { getOutreachCompany, listOutreachCompanies, updateHandSend, updateOutreachCompany } =
  await import("../../../src/lib/outreach/fast.ts");
const { shownText } = await import("../../../src/lib/outreach/hand.ts");

test("several people at one company", async (t) => {
  const f = await fixture();
  process.env.MECG_OUTREACH_FINGERPRINT_KEY = f.env.key;
  const root = testConnection("postgres");
  const worker = { ...f.env, sql: testConnection("mecg_outreach_worker") };
  t.after(async () => {
    await Promise.all([worker.sql.end(), web.end(), root.end()]);
    await f.close();
  });
  await f.reset();
  await root.unsafe(readFileSync(new URL("./migrations/20261223_hand_people.sql", import.meta.url), "utf8"));
  await loadHandBatch(worker, [], true); // Stores the key check.
  const person = (n: string, more: object = {}) => ({
    first: n,
    name: n + " Sample",
    title: "Director",
    address: n.toLowerCase() + "@big.example.test",
    bounce: false,
    confirm: false,
    service: "data" as const,
    cases: ["gm", "reports"],
    packet: "MECG x Big Co - Software & Engineering.pdf",
    ...more,
  });
  const ops = {
    service: "operations" as const,
    cases: ["gm", "filtration"],
    packet: "MECG x Big Co - Strategy & Supply Chain.pdf",
  };
  const big = (people: Large[0]["people"], more: object = {}): Large => [
    {
      name: "Big Co",
      domain: "big.example.test",
      sector: "aerospace",
      sender: approver.name,
      people,
      ...more,
    },
  ];
  const list = big([
    person("Ann"),
    person("Bo", { ...ops, bounce: true }),
    person("Cy", { confirm: true }),
    person("Di"),
  ]);
  const id = "large-big-co";
  const detail = async (slot: number, who = approver.id) => (await getOutreachCompany(who, id, slot))!;
  const act = async (slot: number, op: object, who = approver.id) =>
    (await updateHandSend(who, "Test", { id, slot, version: (await detail(slot)).hand!.version, ...op }))
      .company;
  const approve = async (slot: number) =>
    act(slot, { op: "approve", shown: shownText((await detail(slot)).emails) });
  const daysAgo = (slot: number, days: number) =>
    root`update mecg_outreach.hand_sends set sent_1_at=now()-make_interval(days=>${days}) where mecg_id=${id} and slot=${slot}`;

  await t.test("the loader previews, adds three people and never a fourth", async () => {
    assert.equal((await loadPeople(worker, list)).committed, false);
    assert.equal((await root`select 1 from mecg_outreach.hand_sends`).length, 0);
    const report = await loadPeople(worker, list, [], true);
    assert.deepEqual(
      [report.companiesAdded, report.peopleAdded, report.mayBounce],
      [["Big Co"], { [approver.name]: 3 }, 1],
    );
    assert.deepEqual(
      [report.held, report.skipped],
      [["Cy Sample, Big Co"], ["Big Co: Di Sample is a fourth person"]],
    );
    const again = await loadPeople(worker, list, [], true);
    assert.deepEqual([again.alreadyLoaded, again.peopleAdded], [3, {}]);
  });
  await t.test("a company whose people are all refused is not added", async () => {
    const report = await loadPeople(
      worker,
      [{ ...big([person("Zed", { packet: "wrong.pdf" })])[0], name: "Empty Co", domain: "empty.example.test" }],
      [],
      true,
    );
    assert.deepEqual([report.companiesAdded, report.skipped.length], [[], 1]);
    assert.equal((await root`select 1 from mecg_outreach.companies where name='Empty Co'`).length, 0);
  });
  await t.test("each person has their own entry, email, packet and label", async () => {
    const { items } = await listOutreachCompanies(approver.id, { view: "send" });
    assert.deepEqual(
      items.map((i) => [i.contactName, i.hand?.slot, i.hand?.state, i.hand?.mayBounce]),
      [
        ["Ann Sample", 1, "approve", false],
        ["Bo Sample", 2, "approve", true],
        ["Cy Sample", 3, "hold", false],
      ],
    );
    const [a, b] = [await detail(1), await detail(2)];
    assert.match(a.emails[0].body, /^Hi Ann,/);
    assert.match(b.emails[0].body, /^Hi Bo,/);
    assert.notEqual(a.emails[0].body.replace("Ann", ""), b.emails[0].body.replace("Bo", ""));
    assert.deepEqual([a.packetFile, b.packetFile], [list[0].people[0].packet, list[0].people[1].packet]);
    assert.deepEqual(
      a.hand!.others.map((o) => o.fullName),
      ["Bo Sample", "Cy Sample"],
    );
    // Other views still show the company once.
    assert.equal((await listOutreachCompanies(approver.id, { view: "review" })).totalMatching, 1);
  });
  await t.test("approvals are separate, and people are three business days apart", async () => {
    await assert.rejects(act(1, { op: "approve", shown: "x" }, owner.id), /Only Test approver/);
    await approve(1);
    assert.equal((await detail(2)).hand!.approvedAt, null);
    await approve(2);
    await act(1, { op: "sent", step: 1 });
    const b = (await detail(2)).hand!;
    assert.deepEqual([b.state, typeof b.waitUntil], ["spaced", "string"]);
    await assert.rejects(act(2, { op: "sent", step: 1 }), /emailed recently/);
    // The database refuses too, without the app.
    await assert.rejects(
      web.begin(async (db) => {
        await db`set local search_path=pg_catalog,mecg_outreach`;
        await db`select set_config('mecg.actor',${approver.id},true)`;
        await db`update hand_sends set sent_1_at=now(),version=version+1 where mecg_id=${id} and slot=2`;
      }),
      /three business days/,
    );
    await daysAgo(1, 10);
    assert.equal((await detail(2)).hand!.state, "send");
    assert.equal((await act(2, { op: "sent", step: 1 })).hand!.sent.filter(Boolean).length, 1);
    assert.equal((await detail(1)).hand!.sent.filter(Boolean).length, 1);
  });
  await t.test("a bounce affects one person only and frees the wait", async () => {
    const b = await act(2, { op: "outcome", outcome: "bounced" });
    assert.deepEqual([b.hand!.state, b.hand!.past.length], ["address", 1]);
    const a = (await detail(1)).hand!;
    assert.deepEqual([a.past.length, a.sent.filter(Boolean).length], [0, 1]);
    assert.match(
      (await loadPeople(worker, list, [], true)).skipped.join(),
      /Bo Sample is blocked, already used or bounced/,
    );
    await act(2, {
      op: "recipient",
      firstName: "Eve",
      fullName: "Eve Sample",
      personTitle: "",
      address: "eve@big.example.test",
      hold: false,
    });
    await assert.rejects(
      act(2, {
        op: "recipient",
        firstName: "Ann",
        fullName: "",
        personTitle: "",
        address: "ann@big.example.test",
        hold: false,
      }),
      /already used/,
    );
    await approve(2);
  });
  await t.test("one reply stops everyone, and one no blocks everyone for good", async () => {
    await act(1, { op: "outcome", outcome: "replied" });
    const b = (await detail(2)).hand!;
    assert.deepEqual([b.state, b.closed], ["done", "Company is marked Replied"]);
    await assert.rejects(act(2, { op: "sent", step: 1 }), /Don't email this company/);
    await act(1, { op: "outcome", outcome: "declined" });
    await updateOutreachCompany(approver.id, "Test", { id, stage: "Review" });
    for (const slot of [1, 2, 3])
      assert.equal((await detail(slot)).hand!.closed, "On the do-not-contact list");
    assert.match((await loadPeople(worker, list, [], true)).skipped.join(), /do not contact/);
    // A colleague's address is blocked even under an unrelated company.
    const other = synthetic(61);
    await f.seed({ ...other, contact: null });
    await loadHandBatch(
      worker,
      [{ id: other.id, company: other.name, sender: approver.name, first: false, hold: false }],
      true,
    );
    await assert.rejects(
      updateHandSend(approver.id, "Test", {
        op: "recipient",
        id: other.id,
        version: 1,
        firstName: "Eve",
        fullName: "",
        personTitle: "",
        address: "eve@big.example.test",
        hold: false,
      }),
      /asked not to be contacted/,
    );
  });
  await t.test("an existing company keeps its first contact, sender and marks", async () => {
    const [kept, blank, marked] = [62, 63, 64].map((n) => synthetic(n));
    for (const c of [kept, blank]) await f.seed({ ...c, contact: null });
    await f.seed({ ...marked, contact: null, research: { ...marked.research, excluded: "Do not contact." } });
    const row = (c: typeof kept, address: string) => ({
      id: c.id,
      company: c.name,
      sender: approver.name,
      first: false,
      hold: false,
      person: { firstName: "Old", fullName: "Old Contact", title: "", note: "", address },
    });
    await loadHandBatch(worker, [row(kept, "old@kept.example.test"), row(blank, "")], true);
    const at = (c: typeof kept, names: string[], sender = approver.name): Large[0] => ({
      name: c.name,
      domain: c.domain,
      sector: "x",
      sender,
      people: names.map((n) =>
        person(n, {
          address: `${n}@${c.domain}`.toLowerCase(),
          packet: `MECG x ${c.name} - Software & Engineering.pdf`,
        }),
      ),
    });
    const wrong = await loadPeople(worker, [at(kept, ["Flo"], owner.name)], [], true);
    assert.match(wrong.skipped.join(), /assigned to someone else/);
    // The list says who should already be first, and a mismatch stops that company.
    const first = async (keepFirst: string | null) =>
      (await loadPeople(worker, [{ ...at(kept, ["Flo"]), keepFirst }])).skipped.join();
    assert.match(await first("Someone Else"), /Someone Else should be first, but the page has Old Contact/);
    assert.match(await first(null), /Flo Sample should be first, but the page has Old Contact/);
    assert.equal(await first("Old Contact"), "");
    const report = await loadPeople(
      worker,
      [at(kept, ["Flo", "Gus"]), at(blank, ["Hal", "Ida"]), at(marked, ["Jo"])],
      [],
      true,
    );
    assert.deepEqual(report.skipped, [`${marked.name}: Do not contact.`]);
    const settled = await loadPeople(worker, [at(marked, ["Jo"])], [], false, new Set([marked.id]));
    assert.deepEqual([settled.skipped, settled.peopleAdded], [[], { [approver.name]: 1 }]);
    const names = async (c: typeof kept) =>
      (await root`select full_name from mecg_outreach.hand_sends where mecg_id=${c.id} order by slot`).map(
        (r) => r.full_name,
      );
    assert.deepEqual(await names(kept), ["Old Contact", "Flo Sample", "Gus Sample"]);
    assert.deepEqual(await names(blank), ["Hal Sample", "Ida Sample"]);
    // The older loader leaves all of them alone.
    const later = await loadHandBatch(worker, [row(kept, "old@kept.example.test"), row(blank, "")], true);
    assert.deepEqual([later.recipientsFilled, later.holdsAdded], [[], []]);
    await assert.rejects(
      worker.sql`insert into mecg_outreach.hand_sends(mecg_id,slot,sender_id,sender_title) values(${blank.id},3,${owner.id},'x')`,
      /same sender/,
    );
  });

  await t.test("a held person 1 is replaced on the page, and the loader finishes the entry", async () => {
    const c = synthetic(65);
    await f.seed({ ...c, contact: null });
    const old = {
      firstName: "Old",
      fullName: "Old Contact",
      title: "",
      note: "Old role not confirmed.",
      address: "",
    };
    const entry = { id: c.id, company: c.name, sender: approver.name, first: true, hold: true, person: old };
    await loadHandBatch(worker, [entry], true);
    const p = (n: string, more: object = {}) =>
      person(n, {
        address: `${n}@${c.domain}`.toLowerCase(),
        packet: `MECG x ${c.name} - Strategy & Supply Chain.pdf`,
        service: "operations",
        cases: ["gm", "filtration"],
        ...more,
      });
    const three = [
      {
        name: c.name,
        domain: c.domain,
        sector: "x",
        sender: approver.name,
        people: [p("Kim", { bounce: true }), p("Lou"), p("Max")],
      },
    ];
    // Without the page, the held contact keeps the first place and the third person is left out.
    const before = await loadPeople(worker, three);
    assert.deepEqual(
      [before.firstOnHold, before.peopleAdded],
      [[`Old Contact, ${c.name}`], { [approver.name]: 2 }],
    );
    // A list that wants Kim first refuses the company until someone makes room.
    const strict = await loadPeople(worker, [{ ...three[0], keepFirst: null }]);
    assert.deepEqual(
      [strict.skipped, strict.peopleAdded],
      [[`${c.name}: save Kim Sample over the held first contact on the page first`], {}],
    );
    const get = async (slot: number) => (await getOutreachCompany(approver.id, c.id, slot))!;
    const save = {
      op: "recipient",
      id: c.id,
      version: (await get(1)).hand!.version,
      firstName: "Kim",
      fullName: "Kim Sample",
      personTitle: "Director",
      address: `kim@${c.domain}`,
      hold: false,
    };
    await updateHandSend(approver.id, "Test", save);
    const report = await loadPeople(worker, [{ ...three[0], keepFirst: null }], [], true);
    assert.deepEqual(
      [report.finished, report.peopleAdded, report.skipped],
      [[`Kim Sample, ${c.name}`], { [approver.name]: 2 }, []],
    );
    const kim = await get(1);
    assert.deepEqual(
      [kim.hand!.state, kim.hand!.mayBounce, kim.packetFile],
      ["approve", true, three[0].people[0].packet],
    );
    assert.equal(kim.hand!.others.length, 2);
    assert.equal(kim.hand!.note, ""); // The old contact's note doesn't follow the new person.
    // Nothing more to do on a second run, and the older loader doesn't hold them again.
    assert.deepEqual((await loadPeople(worker, three, [], true)).finished, []);
    assert.deepEqual((await loadHandBatch(worker, [entry], true)).holdsAdded, []);
    assert.equal((await get(1)).hand!.hold, false);
  });
  await t.test("colleagues replace a backup, and an approved or emailed person 1 is left alone", async () => {
    const c = synthetic(66);
    await f.seed({ ...c, contact: null });
    const one = { firstName: "One", fullName: "Person One", title: "", note: "", address: `one@${c.domain}` };
    const backup = {
      firstName: "Spare",
      fullName: "Spare Person",
      title: "",
      address: `spare@${c.domain}`,
      status: "verified",
    };
    const entry = {
      id: c.id,
      company: c.name,
      sender: approver.name,
      first: false,
      hold: false,
      person: one,
      backup,
    };
    assert.equal((await loadHandBatch(worker, [entry], true)).backupsAdded.length, 1);
    const get = async (slot: number) => (await getOutreachCompany(approver.id, c.id, slot))!;
    const go = async (slot: number, op: object) =>
      (
        await updateHandSend(approver.id, "Test", {
          id: c.id,
          slot,
          version: (await get(slot)).hand!.version,
          ...op,
        })
      ).company;
    assert.equal((await get(1)).hand!.backup!.fullName, "Spare Person");
    await go(1, { op: "approve", shown: shownText((await get(1)).emails) });
    const text = (await go(1, { op: "sent", step: 1 })).emails[0].body;
    const at = (sender: string): Large => [
      {
        name: c.name,
        domain: c.domain,
        sector: "x",
        sender,
        people: ["Ned", "Oz"].map((n) =>
          person(n, {
            address: `${n}@${c.domain}`.toLowerCase(),
            packet: `MECG x ${c.name} - Software & Engineering.pdf`,
          }),
        ),
      },
    ];
    assert.match(
      (await loadPeople(worker, at(owner.name), [], true)).skipped.join(),
      /assigned to someone else/,
    );
    assert.deepEqual((await loadPeople(worker, at(approver.name), [], true)).peopleAdded, {
      [approver.name]: 2,
    });
    const first = await get(1);
    assert.deepEqual([first.hand!.backup, first.hand!.state, first.emails[0].body], [null, "waiting", text]);
    // The three-day wait counts from person 1's earlier email.
    await go(2, { op: "approve", shown: shownText((await get(2)).emails) });
    assert.equal((await get(2)).hand!.state, "spaced");
    // After a bounce there is still no switch, and a reload adds no backup.
    assert.deepEqual(
      [(await go(1, { op: "outcome", outcome: "bounced" })).hand!.state, (await get(1)).hand!.backup],
      ["address", null],
    );
    await assert.rejects(go(1, { op: "switch" }), /can't be used yet/);
    const again = await loadHandBatch(
      worker,
      [{ ...entry, backup: { ...backup, title: "New title" } }],
      true,
    );
    assert.deepEqual([again.backupsAdded, again.firstFromBackups, again.recipientsFilled], [[], [], []]);
  });

  await t.test("a colleague can share the company's PDF, if their examples are in it", async () => {
    const c = synthetic(68);
    await f.seed({ ...c, contact: null });
    const software = `MECG x ${c.name} - Software & Engineering.pdf`;
    const p = (n: string, cases: string[], packet = software) =>
      person(n, { address: `${n}@${c.domain}`.toLowerCase(), service: "operations", cases, packet });
    const at = (name: string, people: Large[0]["people"]): Large => [
      { name, domain: c.domain, sector: "x", sender: approver.name, people },
    ];
    const list = [
      p("Quin", ["gm", "koops"]),
      p("Ray", ["gm", "filtration"]),
      p("Sam", ["gm", "nda"]),
      p("Tia", ["gm"], "Other.pdf"),
    ];
    const report = await loadPeople(worker, at(c.name, list), [], true);
    assert.deepEqual([report.peopleAdded, report.skipped.length], [{ [approver.name]: 1 }, 3]);
    const quin = (await getOutreachCompany(approver.id, c.id, 1))!;
    assert.equal(quin.packetFile, software);
    assert.match(quin.emails[0].body, /General Motors[\s\S]*automation integrator/);
    assert.match((await loadPeople(worker, at("Other Name", list))).skipped.join(), /the page calls it/);
    // The same company under another domain is refused, not added a second time.
    const twin = await loadPeople(worker, [{ ...at(c.name, list)[0], domain: "other.example.test" }]);
    assert.deepEqual(
      [twin.companiesAdded, twin.skipped],
      [[], [`${c.name}: already on the page with the domain ${c.domain}`]],
    );
    // A held person carries the list's own reason.
    const held = p("Uma", ["gm", "koops"]);
    await loadPeople(
      worker,
      at(c.name, [{ ...held, confirm: true, holdReason: "May have left in 2025." }]),
      [],
      true,
    );
    const uma = (await getOutreachCompany(approver.id, c.id, 2))!.hand!;
    assert.deepEqual([uma.hold, uma.note], [true, "May have left in 2025."]);
  });
  await t.test("a person's old note goes, and the company's hold reason stays", async () => {
    const c = synthetic(67);
    await f.seed({ ...c, contact: null });
    const old = {
      firstName: "Old",
      fullName: "Old Contact",
      title: "",
      note: "Route is the supplier portal.",
      address: "",
    };
    await loadHandBatch(
      worker,
      [{ id: c.id, company: c.name, sender: approver.name, first: true, hold: false, person: old }],
      true,
    );
    await root`update mecg_outreach.companies set reason='Another campaign covers this company.' where mecg_id=${c.id}`;
    const people = [
      person("Pat", { address: `pat@${c.domain}`, packet: `MECG x ${c.name} - Software & Engineering.pdf` }),
    ];
    await loadPeople(
      worker,
      [{ name: c.name, domain: c.domain, sector: "x", sender: approver.name, people }],
      [],
      true,
    );
    const get = async () => (await getOutreachCompany(approver.id, c.id, 1))!;
    const save = async (more: object) => {
      const { hand } = await get();
      const { firstName, fullName, personTitle, address, hold, version } = hand!;
      return updateHandSend(approver.id, "Test", {
        op: "recipient",
        id: c.id,
        version,
        firstName,
        fullName,
        personTitle,
        address,
        hold,
        ...more,
      });
    };
    // The loader can put a new person here but can't clear the old one's note.
    assert.deepEqual(
      [(await get()).hand!.fullName, (await get()).hand!.note],
      ["Pat Sample", "Route is the supplier portal."],
    );
    // Saving the same person keeps it. Holding and then clearing them settles it.
    await save({ personTitle: "VP" });
    assert.equal((await get()).hand!.note, "Route is the supplier portal.");
    await save({ hold: true });
    await save({ hold: false });
    assert.deepEqual(
      [(await get()).hand!.note, (await get()).reason],
      ["", "Another campaign covers this company."],
    );
    // A bounce is never cleared this way.
    await root`update mecg_outreach.hand_sends set note='x@example.test bounced on 2027-01-05.' where mecg_id=${c.id}`;
    await save({ firstName: "New", fullName: "New Person" });
    assert.match((await get()).hand!.note, /bounced on/);
  });
});
