// Synthetic parser fixtures only. No measurements from a live campaign.
import assert from "node:assert/strict";
import test from "node:test";
import {
  comparable,
  csvHeader,
  projectHistory,
  rate,
  readOutcomes,
  summarize,
} from "./outcomes";
const asOf = "2026-12-21";
function synthetic(patch: Partial<Record<string, string>> = {}) {
  const row = {
    parent_id: "P0000001",
    attempted_on: "2026-11-28",
    delivery: "delivered",
    delivered_on: "2026-11-30",
    observed_through: "2026-12-20",
    reply_21d: "positive",
    meeting_21d: "yes",
    opt_out_21d: "no",
    route: "direct",
    opening: "milestone",
    case_used: "yes",
    service: "Product",
    packet: "software",
    tier: "A",
    evidence: "announcement",
    ...patch,
  };
  return Object.values(row).join(",");
}
const load = (...rows: string[]) =>
  readOutcomes([csvHeader, ...rows].join("\r\n"), asOf);
function undelivered(delivery: string, id: string) {
  return synthetic({
    parent_id: id,
    delivery,
    delivered_on: "",
    reply_21d: "unknown",
    meeting_21d: "unknown",
    opt_out_21d: "unknown",
  });
}

test("synthetic · never gives missing data a response rate", () => {
  assert.equal(summarize([]).human, null);
  const d = summarize(load(undelivered("unknown", "P0000002")));
  assert.equal(d.bounce, null);
  assert.equal(d.positive, null);
  assert.equal(d.unconfirmed, 1);
});
test("synthetic · window starts at delivery and needs 21 closed UTC days", () => {
  const report = summarize(
    load(
      synthetic(),
      synthetic({
        parent_id: "P0000002",
        delivered_on: "2026-12-01",
        observed_through: asOf,
      }),
      synthetic({ parent_id: "P0000003", observed_through: "2026-12-19" }),
      synthetic({ parent_id: "P0000004", reply_21d: "unknown" }),
      synthetic({ parent_id: "P0000005", meeting_21d: "unknown" }),
    ),
  );
  assert.equal(report.complete, 1);
  assert.equal(report.human?.count, 1);
  assert.equal(report.waiting, 1);
  assert.equal(report.missing, 3);
  assert.deepEqual(report.sensitivity, { low: 0.25, high: 1 });
});
test("synthetic · separates automatic, negative, referral, positive and no reply", () => {
  const rows = [
    "positive",
    "referral",
    "declined",
    "other",
    "none",
    "automatic",
  ].map((reply, i) =>
    synthetic({
      parent_id: "P000000" + i,
      reply_21d: reply,
      meeting_21d: i === 0 ? "yes" : "no",
      opt_out_21d: i === 2 ? "yes" : "no",
    }),
  );
  const r = summarize(
    load(
      ...rows,
      undelivered("hard_bounce", "P0000006"),
      undelivered("failed", "P0000007"),
      undelivered("unknown", "P0000008"),
    ),
  );
  assert.equal(r.human?.total, 6);
  assert.equal(r.human?.count, 4);
  assert.equal(r.positive?.count, 1);
  assert.equal(r.booked?.count, 1);
  assert.equal(r.referrals, 1);
  assert.equal(r.optOuts, 1);
  assert.equal(r.bounce?.fraction, 1 / 8);
});
test("synthetic · an entirely unsuccessful cohort still reports zero observed replies", () => {
  const r = summarize(
    load(synthetic({ reply_21d: "none", meeting_21d: "no" })),
  );
  assert.equal(r.human?.fraction, 0);
  assert.equal(r.positive?.fraction, 0);
  assert.equal(r.booked?.fraction, 0);
  assert.ok(r.human!.high > 0.75);
});
test("synthetic · Wilson range is bounded and shrinks as the denominator grows", () => {
  assert.equal(rate(0, 0), null);
  const small = rate(5, 10)!,
    large = rate(50, 100)!;
  assert.ok(Math.abs(small.low - 0.23659309) < 0.000001);
  assert.ok(Math.abs(small.high - 0.76340691) < 0.000001);
  assert.ok(large.low > small.low && large.high < small.high);
  assert.equal(rate(0, 9)?.low, 0);
  assert.equal(rate(1, 1)?.high, 1);
});
test("synthetic · rejects duplicate parents, ambiguous outcomes, invalid codes and contradictory dates", () => {
  assert.throws(() => load(synthetic(), synthetic({ tier: "B" })), /Duplicate/);
  for (const patch of [
    { delivery: "hard_bounce" },
    { delivery: "sent" },
    { observed_through: "2026-12-22" },
    { attempted_on: "2026-11-31" },
    { delivered_on: "2026-11-24" },
    { delivered_on: "" },
    { route: "constructor" },
    { packet: "toString" },
    { parent_id: "U00001@synthetic.invalid" },
    { service: "Unknown job" },
    { opt_out_21d: "" },
    { meeting_21d: "" },
    { tier: "D" },
    { opening: "Unlisted" },
    { case_used: "thinking" },
    { reply_21d: "free text" },
  ]) {
    assert.throws(() => load(synthetic(patch)), /Row 2/);
  }
});
test("synthetic · importing a contact list or extra columns is rejected without echoing data", () => {
  const message = "U00001@synthetic.invalid";
  assert.throws(
    () =>
      readOutcomes(
        csvHeader + ",address\n" + synthetic() + "," + message,
        asOf,
      ),
    /template/,
  );
  assert.throws(
    () => load(synthetic({ route: message })),
    (err: Error) => !err.message.includes(message),
  );
  assert.throws(() => load(), /template/);
  assert.equal(
    readOutcomes(
      "\uFEFF" +
        csvHeader +
        "\n" +
        synthetic()
          .split(",")
          .map((x) => '"' + x + '"')
          .join(","),
      asOf,
    ).length,
    1,
  );
});

test("synthetic · group history requires both service and evidence and never fills gaps with a broader group", () => {
  const rows = load(
    synthetic(),
    synthetic({ parent_id: "P0000002", service: "Data" }),
    synthetic({ parent_id: "P0000003", evidence: "publication" }),
    synthetic({
      parent_id: "P0000004",
      route: "intro",
      reply_21d: "declined",
      meeting_21d: "no",
    }),
    synthetic({ parent_id: "P0000005", route: "intro", reply_21d: "unknown" }),
  );
  assert.equal(comparable(rows, {}).length, 5);
  assert.equal(comparable(rows, { service: "Data", route: "intro" }).length, 0);
  assert.equal(projectHistory(rows, "Product", "Announcement")?.attempts, 3);
  assert.equal(
    projectHistory(rows, "Product", "Announcement")?.positive?.fraction,
    0.5,
  );
  assert.equal(
    projectHistory(rows, "Product", "Announcement", "intro")?.positive
      ?.fraction,
    0,
  );
  assert.equal(
    projectHistory(rows, "Product", "Announcement", "intro")?.missing,
    1,
  );
  assert.equal(projectHistory(rows, "Product", "Publication")?.complete, 1);
  assert.equal(projectHistory(rows, "Data", "Publication")?.positive, null);
  assert.equal(projectHistory(rows, "Data", "Background"), null);
  assert.equal(projectHistory(rows, "other", "Announcement"), null);
  assert.equal(projectHistory(rows, undefined, "Announcement"), null);
  assert.ok(rows.every((r) => !("parent_id" in r)));
});
