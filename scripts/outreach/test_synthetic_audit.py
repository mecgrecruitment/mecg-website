"""Synthetic unit cases for local evidence rules. No outreach data or internet calls."""

import datetime as dt
import json
import sqlite3
import unittest
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

from assessments import apply_assessments
from audit import (
    add_example,
    apply_flag,
    apply_screen,
    check_order,
    name_key,
    overlap,
    prior_domains,
    profile,
    read_flags,
    read_screens,
    repair_advice,
    review_questions,
    usable_pages,
)
from bank import date_near_passage, review
from campus import campus_context, read_campus
from evidence import (
    apply_angle,
    apply_plan,
    apply_project,
    check_label,
    plan_anchor,
    read_angles,
    read_evidence,
    read_plans,
)
from listings import (
    YC,
    apply_gap,
    compare_listing,
    gap_checks,
    observation_id,
    observed_listings,
)
from prompts import find_prompt
from publications import (
    FIELDS,
    apply_publication,
    capture,
    read_publications,
    validate_applied,
)
from recheck import attach, from_captures, inspect
from reconcile import digest, match, project_evidence, public_url, reconcile
from record_checks import (
    historical_reasons,
    link_families,
    read_families,
    repeated_passages,
)
from restrictions import anchor, apply_restrictions, individual
from scope_checks import check_refresh, compare_scope, read_checks, refresh_leads
from staffing import read_staffing, validate_project_checks
from wikidata_listings import summarize

QUOTE = "Our synthetic warehouse team tracks inventory changes when deliveries arrive."
DOMAIN = "synthetic.invalid"
URL = "https://synthetic.invalid/news"
TODAY = dt.date(2026, 12, 21)


ARTICLE = [
    DOMAIN,
    URL,
    "2026-09-21",
    QUOTE,
    "Announcement",
    "A synthetic update.",
    "Confirm scope.",
    "Data",
    "Operations",
    "Build a sample report.",
    "Which record comes first?",
    "Count missing details.",
    "Stop if the work exists.",
]


def synthetic_page(text="Sept. 21, 2026 " + QUOTE):
    return dict(text=text, url=URL, checked=TODAY.isoformat(), digest=sha256(text.encode()).hexdigest())


def synthetic_row(**change):
    row = dict(
        id=1,
        state="Source found",
        reviewed=False,
        name="Synthetic",
        domain=DOMAIN,
        audit=[dict(url=URL, checked=TODAY.isoformat(), issue="")],
        short=True,
        total=1,
        live=1,
    )
    return {**row, **change}


class SyntheticAudit(unittest.TestCase):
    def test_repeat_requires_identity_digest_date_and_passage(self):
        def read(page):
            return inspect(page, URL, QUOTE, ARTICLE[2], TODAY.isoformat())["result"]

        self.assertEqual(read(synthetic_page()), "matched")
        self.assertEqual(read(synthetic_page("Missing headline")), "different")
        self.assertEqual(read(synthetic_page(QUOTE)), "date")
        for reason in ("999", "403", "401"):
            self.assertEqual(
                read(dict(url=URL, checked=TODAY.isoformat(), issue=f"Public page unavailable ({reason})")),
                "restricted",
            )
        for change in (
            {"url": URL + "/new"},
            {"checked": "2026-12-01"},
            {"text": QUOTE},
            {"digest": "0" * 64},
        ):
            with self.assertRaises(ValueError):
                read({**synthetic_page(), **change})

    def test_repeat_finds_the_article_and_preserves_prior_restrictions(self):
        row = synthetic_row(
            url=URL,
            quote=QUOTE,
            date=ARTICLE[2],
            state="Opportunity",
            validation={"project": {"url": URL}, "next": "idea", "version": "1" * 64},
        )
        hold = {**row, "id": 2, "state": "Hold", "validation": {**row["validation"], "next": "hold"}}
        data = {"auditDate": TODAY.isoformat(), "rows": [row, hold]}
        with TemporaryDirectory() as workspace:
            folder = Path(workspace)
            (folder / "1primary.json").write_text(json.dumps(synthetic_page("The listing changed.")))
            path = folder / "1article.json"
            for link in ("https://another.invalid/news", URL, "https://synthetic.invalid/contact"):
                path.write_text(json.dumps({**synthetic_page(), "url": link}))
                with self.assertRaises(ValueError):
                    from_captures(data, folder)
            path.write_text(json.dumps({**synthetic_page(), "url": URL + "/article"}))
            checks = from_captures(data, folder)
        self.assertEqual(list(checks), ["1"])
        with self.assertRaises(ValueError):
            attach(data, {})
        with self.assertRaises(ValueError):
            attach(data, {"1": {**checks["1"], "version": "3" * 64}})
        with self.assertRaises(ValueError):
            attach(data, {"1": {**checks["1"], "pages": {"primary": {"result": "matched"}}}})
        attach(data, checks)
        self.assertEqual(row["url"], URL)
        self.assertEqual(row["validation"]["repeatCheck"]["primary"]["result"], "article")
        self.assertNotIn("repeatCheck", hold["validation"])
        self.assertNotEqual(row["validation"]["version"], "1" * 64)

    def test_date_forms_and_boundaries(self):
        stamp = dt.date(2026, 10, 1)
        for text in ["October 01, 2026", "OCT 1, 2026", "2026-10-01", "10.1.26"]:
            self.assertTrue(date_near_passage(text + " " + QUOTE, QUOTE, stamp))
        for text in ["October 11, 2026", "October 1, 20260", "2026-10-010", "110.1.26"]:
            self.assertFalse(date_near_passage(text + " " + QUOTE, QUOTE, stamp))
        for text in ["October 1st, 2026", "01 Oct 2026", "1 October, 2026", "1st October 2026"]:
            self.assertTrue(date_near_passage(text + " " + QUOTE, QUOTE, stamp))
        for text in ["10/1/26", "10/01/2026", "October 1th, 2026"]:
            self.assertFalse(date_near_passage(text + " " + QUOTE, QUOTE, stamp))
        self.assertTrue(date_near_passage("Thu, 11/05/2026 " + QUOTE, QUOTE, dt.date(2026, 11, 5)))
        for d in (dt.date(2026, 5, 11), dt.date(2026, 11, 6)):
            self.assertFalse(date_near_passage("Thu, 11/05/2026 " + QUOTE, QUOTE, d))
        for text in ["11/19/26", "19 November 2026", "11.19.2026"]:
            self.assertTrue(date_near_passage(text + " " + QUOTE, QUOTE, dt.date(2026, 11, 19)))
        self.assertFalse(date_near_passage("2026-10-01 " + "x" * 220 + " " + QUOTE, QUOTE, stamp))

    def test_unverified_ideas_cannot_become_dated_findings(self):
        note = ["0", QUOTE, "2026-09-21", "Synthetic fact", "Check", "Synthetic proposal", "Ops"]

        def check(page, n=note):
            return review(dict(pages=[page], legacy=[], domain=DOMAIN, company="Synthetic"), n, TODAY)[
                "status"
            ]

        self.assertEqual(check(synthetic_page()), "Opportunity")
        for patch in [
            dict(digest="changed"),
            dict(checked="2026-11-19"),
            dict(checked="2027-01-01"),
            dict(url="https://other.invalid/"),
            dict(issue="Failed"),
        ]:
            self.assertEqual(check({**synthetic_page(), **patch}), "Hold")
        self.assertEqual(check(synthetic_page("2026-09-21 missing quotation")), "Hold")
        self.assertEqual(
            check(synthetic_page("2026-12-24 " + QUOTE), [*note[:2], "2026-12-24", *note[3:]]), "Hold"
        )

    def test_review_file_never_overrides_restrictions(self):
        with TemporaryDirectory() as d:
            folder = Path(d)
            (folder / "directory/pages").mkdir(parents=True)
            (folder / "directory/pages" / (DOMAIN + ".json")).write_text(json.dumps([synthetic_page()]))
            path = folder / "synthetic.psv"
            note = "|".join(
                [
                    DOMAIN,
                    "0",
                    QUOTE,
                    "2026-09-21",
                    "Synthetic fact",
                    "Check",
                    "Synthetic proposal",
                    "Ops",
                    "Operations",
                    "Announcement",
                ]
            )
            path.write_text(note)

            def load(row):
                apply_assessments(dict(date=TODAY.isoformat(), rows=[row]), folder, path)
                return row

            self.assertEqual(load(synthetic_row())["sourceKind"], "Announcement")
            for change in [
                dict(state="Hold"),
                dict(state="Excluded"),
                dict(short=False),
                dict(domain="other.invalid"),
            ]:
                with self.assertRaises(ValueError):
                    load(synthetic_row(**change))
            for bad in [
                note + "\n" + note,
                note.replace("Synthetic fact", "P0000001@synthetic.invalid"),
                note.replace("Operations", "Missing"),
                note.replace("0|Our", "4|Our"),
                note.replace("Check", ""),
            ]:
                path.write_text(bad)
                with self.assertRaises(ValueError):
                    load(synthetic_row())
            path.write_text(DOMAIN + "|-||||Insufficient evidence||||Hold")
            row = load(synthetic_row(question="Stale question", service="Operations"))
            self.assertEqual(row["state"], "Hold")
            self.assertNotIn("question", row)
            self.assertNotIn("service", row)

    def test_snapshot_check_rejects_rewritten_pages(self):
        with TemporaryDirectory() as d:
            bank = Path(d)
            dest = bank / "directory/pages"
            dest.mkdir(parents=True)
            page = synthetic_page()
            path = dest / (DOMAIN + ".json")
            path.write_text(json.dumps([page]))
            self.assertEqual(usable_pages(bank, synthetic_row()), [page])
            for patch in [
                dict(text="Tampered"),
                dict(url="https://other.invalid/"),
                dict(checked="2020-01-01"),
            ]:
                path.write_text(json.dumps([{**page, **patch}]))
                with self.assertRaises(ValueError):
                    usable_pages(bank, synthetic_row())

    def test_prompts_need_an_exact_passage(self):
        self.assertEqual(find_prompt([synthetic_page(QUOTE)])["topic"], "stock")
        for text in [
            "Product software platform",
            "Our cloud subscription is working fine for the whole team.",
            "Contact P0000001@synthetic.invalid and our inventory team can help you now.",
            "We check inventory management while you accept cookies for this website.",
        ]:
            self.assertIsNone(find_prompt([synthetic_page(text)]))

    def test_review_order_prioritizes_blocks_and_identity(self):
        self.assertEqual(name_key("Synthetic Company Inc."), name_key("Synthetic, LLC"))
        v = dict(readable=1, nameMatch=True, staff=2)
        self.assertEqual(check_order(synthetic_row(), v), "size")
        self.assertEqual(check_order(synthetic_row(), dict(v, similar=["second.invalid"])), "identity")
        self.assertEqual(check_order(synthetic_row(), dict(v, restricted=True)), "hold")
        self.assertEqual(check_order(synthetic_row(state="Excluded"), dict(v, restricted=True)), "excluded")
        self.assertEqual(check_order(synthetic_row(state="Hold"), dict(v, readable=0)), "hold")

    def test_directory_case_match_needs_the_selected_packet(self):
        row = synthetic_row(reviewed=True, service="Data", validation={"next": "idea"})
        book = dict(
            matches={DOMAIN: ["case", "Synthetic example"]},
            examples={"software": {"case": "Synthetic case"}},
        )
        self.assertTrue(add_example(row, book))
        self.assertEqual(row["packet"], "software")
        for copy in [dict(row, service="Strategy"), dict(row, service="Operations")]:
            with self.assertRaises(ValueError):
                add_example(copy, book)
        book["matches"][DOMAIN][1] = "U0001@synthetic.invalid"
        with self.assertRaises(ValueError):
            add_example(row, book)
        self.assertFalse(add_example(dict(row, validation={"next": "hold"}), book))

    def test_ledger_compares_domains_with_boundaries(self):
        with TemporaryDirectory() as d:
            ledger = Path(d) / "synthetic.csv"
            ledger.write_text("email,status\nP00001@synthetic.invalid,synthetic\n")
            previous = prior_domains(ledger)
            self.assertEqual(previous, {DOMAIN})
            for host in (DOMAIN, "team." + DOMAIN):
                self.assertTrue(overlap([host], previous))
            self.assertTrue(overlap(["other.invalid", DOMAIN], previous))
            self.assertFalse(overlap(["not" + DOMAIN, None], previous))
            ledger.write_text("name\nU00001\n")
            with self.assertRaises(ValueError):
                prior_domains(ledger)

    def test_queries_need_unique_company_questions(self):
        with TemporaryDirectory() as d:
            path = Path(d) / "synthetic.psv"
            for content in (
                "a.invalid|Which step?\nb.invalid|Which step?",
                "a.invalid|Email U00001@synthetic.invalid?",
                "a.invalid|Incomplete",
            ):
                path.write_text(content)
                with self.assertRaises(ValueError):
                    review_questions(path)

    def test_source_repairs_do_not_guess_a_company_closed(self):
        for issue, expected in [
            ("Redirect outside company domain", "redirect"),
            ("Public page unavailable (429)", "restricted"),
            ("No usable public text", "text"),
            ("Public page unavailable (503)", "failed"),
            ("Different host or unsafe URL", "host"),
        ]:
            self.assertEqual(repair_advice(synthetic_row(audit=[{"issue": issue}])), expected)
        self.assertEqual(repair_advice(synthetic_row(audit=[])), "archive")

    def test_extra_screens_cannot_replace_reviews_or_advance_restricted_companies(self):
        info = dict(readable=1, nameMatch=True)
        fields = ["0", QUOTE, "Data", "Synthetic", "Test a sample.", "Which sample?", ""]

        def screen(row, metadata=info, note=fields):
            apply_screen(row, metadata, [synthetic_page()], note, TODAY)
            return row

        base = synthetic_row(short=False)
        result = screen(dict(base))
        self.assertTrue(result["screened"])
        self.assertFalse(result["reviewed"])
        self.assertEqual(result["url"], URL)
        self.assertEqual(check_order(result, info), "topic")
        for patch in [dict(short=True), dict(state="Hold"), dict(state="Excluded"), dict(reviewed=True)]:
            with self.assertRaises(ValueError):
                screen(dict(base, **patch))
        for patch in [dict(staff=4), dict(restricted=True), dict(nameMatch=False), dict(readable=0)]:
            with self.assertRaises(ValueError):
                screen(dict(base), dict(info, **patch))
        for invalid in [
            ["0", "Wrong words", *fields[2:]],
            ["3", *fields[1:]],
            [*fields[:-2], "Example", ""],
        ]:
            with self.assertRaises(ValueError):
                screen(dict(base), note=invalid)
        for reason, target in [("!Synthetic restriction", "hold"), ("Insufficient evidence", "passage")]:
            r = screen(
                dict(base, question="Old?", idea="Wrong", team="Unknown"),
                note=["-", "", "", "", "", "", reason],
            )
            self.assertNotIn("question", r)
            self.assertFalse(r["idea"] or r["team"] or r["url"])
            self.assertEqual(check_order(r, info), target)

    def test_extra_screen_input_rejects_duplicate_or_identifying_rows(self):
        with TemporaryDirectory() as d:
            path = Path(d) / "synthetic.psv"
            valid = DOMAIN + "|-||||||Find evidence."
            path.write_text(valid)
            self.assertIn(DOMAIN, read_screens(path))
            for invalid in [
                valid + "\n" + valid,
                valid + "a@synthetic.invalid",
                valid + "|extra",
                "../" + valid,
            ]:
                path.write_text(invalid)
                with self.assertRaises(ValueError):
                    read_screens(path)

    def test_flag_must_use_the_matching_page_and_prior_decision(self):
        p = synthetic_page()
        base = synthetic_row(short=False, question="Old?", team="Synthetic", idea="Synthetic")
        info = dict(staff=5, readable=1, nameMatch=True)
        flag = ["size", "0", p["digest"], "staff", "Conflicting synthetic counts"]
        with TemporaryDirectory() as d:
            file = Path(d) / "synthetic.psv"
            line = "|".join([DOMAIN, *flag])
            file.write_text(line)
            self.assertEqual(read_flags(file)[DOMAIN], flag)
            for bad in [
                line + "\n" + line,
                line + "@synthetic.invalid",
                line.replace("staff", "approval"),
            ]:
                file.write_text(bad)
                with self.assertRaises(ValueError):
                    read_flags(file)
        for patch in [{0: "identity"}, {2: "b" * 64}, {1: "1"}, {3: "preserve"}]:
            fields = [patch.get(i, s) for i, s in enumerate(flag)]
            with self.assertRaises(ValueError):
                apply_flag(dict(base), dict(info), [p], fields)
        for kind, expected in [("stop", "hold"), ("staff", "size"), ("duplicate", "identity")]:
            row, validation = dict(base), dict(info)
            apply_flag(row, validation, [p], [*flag[:3], kind, flag[4]])
            self.assertEqual(check_order(row, validation), expected)
            self.assertFalse(row.get("question") or row.get("idea"))

    def test_directory_checks_cannot_clear_an_earlier_hold_or_weak_team(self):
        link = dict(name="YC", url=YC + "synthetic")
        observed = dict(
            url=link["url"], status="Active", batch="Fall 2024", staff=22, checked=TODAY.isoformat()
        )
        with TemporaryDirectory() as d:
            file = Path(d) / "synthetic.json"
            file.write_text(json.dumps([observed]))
            self.assertEqual(observed_listings([file], TODAY), {link["url"]: observed})
            for invalid in [
                dict(staff=True),
                dict(status="Verified"),
                dict(checked="2027-01-01"),
                dict(name="p@synthetic.invalid"),
                dict(redirect=URL),
                dict(address="x"),
            ]:
                file.write_text(json.dumps([{**observed, **invalid}]))
                with self.assertRaises(ValueError):
                    observed_listings([file], TODAY)
        for patch, shared, step in [
            ({}, False, "size"),
            ({"name": "New synthetic"}, False, "identity"),
            ({}, True, "identity"),
            ({"status": "Acquired"}, False, "hold"),
            ({"status": "Inactive"}, False, "hold"),
        ]:
            row = synthetic_row(
                state="Opportunity", question="Synthetic?", team="Synthetic", idea="Synthetic"
            )
            info = dict(readable=1, nameMatch=True, staff=5)
            compare_listing(row, info, link, {**observed, **patch}, shared, name_key)
            self.assertTrue(info["listing"]["observed"]["sizeDiffers"])
            self.assertEqual(check_order(row, info), step)
            if step == "hold":
                self.assertFalse(row.get("idea") or row.get("question"))
        blocked = synthetic_row(state="Hold")
        compare_listing(blocked, {}, link, observed, False, name_key)
        self.assertEqual(blocked["state"], "Hold")

    def test_public_claims_distinguish_history_ambiguity_and_unknowns(self):
        def claim(value, qualifiers=None, rank="normal"):
            return dict(mainsnak=dict(datavalue=dict(value=value)), rank=rank, qualifiers=qualifiers or {})

        def staff(number, year):
            return claim(
                dict(amount="+" + str(number)),
                {
                    "P585": [
                        dict(datavalue=dict(value={"time": f"+{year}-01-01T00:00:00Z", "precision": 9}))
                    ]
                },
            )

        claims = dict(
            P1128=[staff(3, 2020), staff(6, 2024), staff(2, 2028), claim(dict(amount="+4"))],
            P856=[
                claim(URL),
                claim("https://old.invalid", {"P582": []}),
                claim("https://old.invalid", rank="deprecated"),
            ],
            P749=[claim(dict(id="Q1")), claim(dict(id="Q2"), {"P582": []})],
        )

        def read():
            return summarize(dict(id="Q1", lastrevid=1, claims=claims), TODAY.isoformat())

        self.assertEqual(read()["websites"], [DOMAIN])
        self.assertEqual(read()["parentCount"], 1)
        self.assertEqual((read()["staff"], read()["staffYear"]), (6, 2024))
        claims["P1128"].append(staff(10, 2024))
        self.assertNotIn("staff", read())

    def test_alternate_sources_are_paired_and_cannot_promote_a_record(self):
        other = "related.invalid"
        src = dict(
            domain=DOMAIN,
            checked=TODAY.isoformat(),
            url=URL,
            step="identity",
            kind="company",
            note="A synthetic rebrand.",
            peer=other,
        )
        twin = dict(src, domain=other, peer=DOMAIN, step="hold")
        with TemporaryDirectory() as d:
            file = Path(d) / "synthetic.json"

            def read(entries):
                file.write_text(json.dumps(entries))
                return read_evidence(file, TODAY, "secondary")

            good = read([src, twin])
            for k, expected in [(DOMAIN, "identity"), (other, "hold")]:
                self.assertEqual(
                    check_order(synthetic_row(), dict(secondary=good[k], readable=0)), expected
                )
            for bad in [
                dict(url="javascript:a"),
                dict(url=URL + "?id=x"),
                dict(url="https://user@synthetic.invalid/"),
                dict(note="P0000001@synthetic.invalid"),
                dict(checked="2030-01-01"),
                dict(step="approved"),
                dict(kind="rumor"),
                dict(peer=DOMAIN),
                dict(peer="absent.invalid"),
            ]:
                with self.assertRaises(ValueError):
                    read([{**src, **bad}, twin])

    def test_staff_hints_and_unresolved_community_status(self):
        for count in ["Unknown", "9", "10", "About 10", "8–12", "10+"]:
            self.assertTrue(check_label(count))
        for count in ["About 11", "18–27", "1,234+"]:
            self.assertFalse(check_label(count))
        for count in ["0", "about 20", "40–11", "5–5", "1000", "11?"]:
            with self.assertRaises(ValueError):
                check_label(count)
        src = dict(domain=DOMAIN, checked=TODAY.isoformat(), url=URL, kind="company")
        with TemporaryDirectory() as d:
            f = Path(d) / "synthetic.json"
            staff = dict(src, range="About 20", scope="This is a synthetic global number.")
            f.write_text(json.dumps([staff]))
            self.assertEqual(read_evidence(f, TODAY, "staff")[DOMAIN]["range"], "About 20")
            for patch in [
                dict(range="~10"),
                dict(url="https://www.linkedin.com/company/test/"),
                dict(scope="Call 123-555-1234 for information."),
                dict(url=URL + "/../unknown"),
            ]:
                f.write_text(json.dumps([{**staff, **patch}]))
                with self.assertRaises(ValueError):
                    read_evidence(f, TODAY, "staff")
            local = dict(src, step="hold", lane="community", note="Check the cooperative status.")
            f.write_text(json.dumps([local]))
            self.assertEqual(read_evidence(f, TODAY, "secondary")[DOMAIN]["lane"], "community")
            for patch in [dict(step="source"), dict(lane="paid")]:
                f.write_text(json.dumps([{**local, **patch}]))
                with self.assertRaises(ValueError):
                    read_evidence(f, TODAY, "secondary")

    def test_project_evidence_cannot_be_replayed_after_a_change(self):
        row = synthetic_row(
            state="Opportunity",
            reviewed=True,
            date="2026-09-21",
            question="What changes?",
            url=URL,
            quote=QUOTE,
        )
        p = dict(
            domain=DOMAIN,
            checked=TODAY.isoformat(),
            url=URL + "-two",
            kind="company",
            anchor=QUOTE,
            stamp=row["date"],
            note="Synthetic public findings.",
            idea="A sample comparison.",
            question="Where does review happen?",
            measure="Count missing details.",
            stop="Drop if already solved.",
        )
        with TemporaryDirectory() as d:
            f = Path(d) / "synthetic.json"
            f.write_text(json.dumps([p]))
            item = read_evidence(f, TODAY, "projects")[DOMAIN]
            for delta in [
                dict(state="Hold"),
                dict(reviewed=False),
                dict(quote="Another passage"),
                dict(date="2026-11-12"),
            ]:
                with self.assertRaises(ValueError):
                    apply_project({**row, **delta}, {}, item)
            info = {}
            apply_project(row, info, item)
            self.assertEqual(info["project"]["url"], p["url"])
            self.assertEqual(row["url"], URL)
            self.assertEqual(row["question"], p["question"])
            for patch in [
                dict(stamp="2027-01-01"),
                dict(question="Already answered."),
                dict(warning="clear"),
            ]:
                f.write_text(json.dumps([{**p, **patch}]))
                with self.assertRaises(ValueError):
                    read_evidence(f, TODAY, "projects")

    def test_publication_requires_original_content_complete_date_and_valid_host(self):
        item = capture(synthetic_page(), ARTICLE, TODAY)
        self.assertEqual(item["url"], URL)
        with TemporaryDirectory() as d:
            f = Path(d) / "synthetic.json"
            f.write_text(json.dumps([item]))
            self.assertEqual(read_publications(f, TODAY)[DOMAIN], item)
            for entries in [
                [item, item],
                [dict(item, fact="Rewritten after the check.")],
                [dict(item, digest="0" * 64)],
                [dict(item, receipt="f" * 64)],
            ]:
                f.write_text(json.dumps(entries))
                with self.assertRaises(ValueError):
                    read_publications(f, TODAY)
        for key, value in [
            ("url", URL + "?id=1"),
            ("url", "https://synthetic.invalid.other.invalid/news"),
            ("url", "https://www.synthetic.invalid/people/example"),
            ("date", "2026-09-22"),
            ("date", "2026-12-22"),
            ("quote", "This was never in the source."),
            ("question", "Closed."),
            ("kind", "Background"),
            ("service", "Unknown"),
            ("measure", ""),
            ("stop", ""),
        ]:
            page = synthetic_page()
            fields = dict(zip(FIELDS, ARTICLE))
            fields[key] = value
            if key == "url":
                page["url"] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                capture(page, fields.values(), TODAY)
        for page in [
            synthetic_page("Sept 21, 2026 " + "x" * 245 + QUOTE),
            dict(synthetic_page(), issue="Unavailable"),
            dict(synthetic_page(), digest="0" * 64),
            dict(synthetic_page(), checked="2026-10-25"),
        ]:
            with self.assertRaises(ValueError):
                capture(page, ARTICLE, TODAY)

    def test_publication_keeps_old_reasons_and_cannot_lift_restrictions(self):
        row = synthetic_row(
            state="Unavailable",
            quote="",
            url="",
            date="",
            reason="Old source unavailable",
            fact="",
            issues=["Earlier domain"],
        )
        item = capture(synthetic_page(), ARTICLE, TODAY)
        for change in [
            dict(state="Hold"),
            dict(state="Excluded"),
            dict(short=False),
            dict(domain="other.invalid"),
        ]:
            with self.assertRaises(ValueError):
                apply_publication({**row, **change}, dict(readable=0), item)
        for info in [dict(restricted=True), dict(listingHold=True), dict(repair="restricted")]:
            with self.assertRaises(ValueError):
                apply_publication(row, info, item)
        info = dict(readable=0, repair="redirect", parent="parent.invalid")
        apply_publication(row, info, item)
        row["validation"] = info
        self.assertEqual(info["publication"]["previous"]["repair"], "redirect")
        self.assertEqual(info["publication"]["previous"]["issues"], ["Earlier domain"])
        self.assertNotIn("repair", info)
        self.assertEqual(check_order(row, info), "identity")
        validate_applied(row, TODAY)
        info["project"]["measure"] = "Changed"
        with self.assertRaises(ValueError):
            validate_applied(row, TODAY)

    def test_archived_restrictions_never_lift_or_replace_decisions(self):
        row = synthetic_row(state="Excluded", validation=dict(next="excluded", priorReasons=["scope"]))
        note = dict(
            id=row["id"],
            domain=DOMAIN,
            anchor=anchor(row),
            focus="scope",
            note="Keep the synthetic agency exclusion.",
        )
        with TemporaryDirectory() as d:
            f = Path(d) / "synthetic.json"
            for delta in [
                dict(id=2),
                dict(anchor="0" * 64),
                dict(domain="other.invalid"),
                dict(focus="clear"),
                dict(note="See a@synthetic.invalid"),
            ]:
                f.write_text(json.dumps([{**note, **delta}]))
                with self.assertRaises(ValueError):
                    apply_restrictions([row], f)
                self.assertFalse(individual(row))
            f.write_text(json.dumps([note]))
            apply_restrictions([row], f)
            self.assertTrue(individual(row))
            self.assertEqual(row["state"], "Excluded")
            with self.assertRaises(ValueError):
                apply_restrictions([row], f)

    def test_linked_companies_and_matching_openings_preserve_separate_records(self):
        src = dict(
            label="Synthetic comparison",
            note="Verify the shared business.",
            domains=[DOMAIN, "second.invalid"],
            sources=[dict(url=URL, checked=TODAY.isoformat(), title="Synthetic source")],
        )
        first = synthetic_row(quote=QUOTE, validation={})
        second = synthetic_row(
            id=2, state="Hold", domain="second.invalid", quote=QUOTE + " Other text.", validation={}
        )
        rows = [first, second]
        self.assertEqual(repeated_passages(rows)[DOMAIN]["peers"], ["second.invalid"])
        with TemporaryDirectory() as d:
            f = Path(d) / "synthetic.json"
            for items in [
                [src, src],
                [dict(src, domains=[DOMAIN, DOMAIN])],
                [dict(src, sources=[dict(src["sources"][0], url="https://apollo.io/a")])],
            ]:
                f.write_text(json.dumps(items))
                with self.assertRaises(ValueError):
                    read_families(f, TODAY)
            f.write_text(json.dumps([src]))
            families = read_families(f, TODAY)
            with self.assertRaises(ValueError):
                link_families(rows[:1], families)
            link_families(rows, families)
            self.assertEqual(check_order(first, first["validation"]), "identity")
            self.assertEqual(check_order(second, second["validation"]), "hold")
            self.assertTrue(first["validation"]["family"]["members"][1]["restricted"])
            self.assertNotEqual(first["id"], second["id"])

    def test_archived_gate_codes_do_not_expose_notes_or_allow_inconsistent_history(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.execute("CREATE TABLE scores(org_id,tier,entity_status,gates,notes)")
        db.executemany(
            "INSERT INTO scores VALUES (?,?,?,?,?)",
            [
                (1, "H", "identity_unclear", '{"legit":false}', "private note"),
                (2, "X", "out_of_scope", '{"projectable":false}', "research hold: no route found"),
                (3, "A", "", None, "ignored"),
            ],
        )
        self.assertEqual(
            historical_reasons(db), {1: ["identity", "evidence"], 2: ["scope", "route", "project"]}
        )
        db.execute("INSERT INTO scores VALUES (4,'X','out_of_scope',?,NULL)", ('{"entity":"different"}',))
        with self.assertRaises(ValueError):
            historical_reasons(db)

    def test_directory_gap_note_cannot_manufacture_company_evidence(self):
        url = YC + "synthetic"
        profile = dict(url=url, status="Active", checked=TODAY.isoformat(), staff=4)
        note = dict(
            url=url,
            anchor=observation_id(profile),
            domain=DOMAIN,
            focus="staff",
            note="Verify the small synthetic company.",
        )
        with TemporaryDirectory() as d:
            f = Path(d) / "synthetic.json"
            f.write_text(json.dumps([note]))
            gaps = gap_checks(f, {url: profile})
            with self.assertRaises(ValueError):
                gap_checks(f, {url: dict(profile, staff=20)})
            info = dict(readable=0, listing=dict(url=url, observed=profile))
            row = synthetic_row(state="Unavailable")
            for delta in [dict(url=URL), dict(domain="other.invalid"), dict(question="Proceed?")]:
                with self.assertRaises(ValueError):
                    apply_gap({**row, **delta}, info, gaps[DOMAIN])
            apply_gap(row, info, gaps[DOMAIN])
            self.assertEqual(check_order(row, info), "size")
            self.assertFalse(row["reviewed"])

    def test_test_plan_and_role_require_a_matching_project_and_case(self):
        info = dict(next="idea", nameMatch=True, readable=1)
        row = synthetic_row(
            state="Opportunity",
            reviewed=True,
            quote=QUOTE,
            url=URL,
            date=ARTICLE[2],
            idea=ARTICLE[9],
            team=ARTICLE[8],
            service="Data",
            fact=ARTICLE[5],
            question=ARTICLE[10],
            packet="software",
            validation=info,
        )
        note = dict(domain=DOMAIN, anchor=plan_anchor(row), measure=ARTICLE[11], stop=ARTICLE[12])
        angle = dict(
            domain=DOMAIN,
            anchor=note["anchor"],
            role="Operations lead",
            case=None,
            angle="Compare two fictional records before an order is accepted.",
        )
        with TemporaryDirectory() as d:
            f = Path(d) / "synthetic.json"
            f.write_text(json.dumps([note]))
            plan = read_plans(f)[DOMAIN]
            with self.assertRaises(ValueError):
                apply_plan(dict(row, question="Different question?"), info, plan)
            with self.assertRaises(ValueError):
                apply_plan(dict(row, audit=[]), info, plan)
            apply_plan(row, info, plan)
            self.assertEqual(info["project"]["basis"], "passage")
            f.write_text(json.dumps([angle]))
            item = read_angles(f)[DOMAIN]
            for wrong in [dict(item, case="wrong"), dict(item, anchor="0" * 64)]:
                with self.assertRaises(ValueError):
                    apply_angle(row, wrong)
            apply_angle(row, item)
            self.assertEqual(info["discussion"]["role"], angle["role"])
            f.write_text(json.dumps([dict(angle, role="team@synthetic.invalid")]))
            with self.assertRaises(ValueError):
                read_angles(f)

    def test_university_mentions_need_public_sources_and_cannot_change_priority(self):
        item = dict(
            id=1,
            domain=DOMAIN,
            kind="mention",
            url=URL,
            checked=TODAY.isoformat(),
            note="A university appears in a synthetic headline.",
            ask="Does an independent relationship exist?",
            digest=synthetic_page()["digest"],
        )
        with TemporaryDirectory() as d:
            f = Path(d) / "synthetic.json"

            def read(ref):
                f.write_text(json.dumps([ref]))
                return read_campus(f, TODAY)[DOMAIN]

            own = read(item)
            row = synthetic_row()
            self.assertEqual(campus_context(row, own, [synthetic_page()])["kind"], "mention")
            with self.assertRaises(ValueError):
                campus_context(row, own, [synthetic_page("Changed")])
            with self.assertRaises(ValueError):
                campus_context(dict(row, id=2), own, [synthetic_page()])
            university = dict(
                item, kind="project", url="https://michiganross.umich.edu/map-projects/synthetic"
            )
            del university["digest"]
            second = dict(title="Second test", url=university["url"] + "-two")
            paired = read(dict(university, related=[second]))
            self.assertEqual(len(paired["related"]), 1)
            for delta in [
                dict(url="https://umich.edu.synthetic.invalid/"),
                dict(url="https://test.umich.edu/people/test"),
                dict(kind="introduction"),
                dict(related=[second, second]),
                dict(checked="2027-01-01"),
                dict(related=[dict(second, url="https://test.invalid/")]),
                dict(ask="Who is contact@synthetic.invalid?"),
            ]:
                with self.assertRaises(ValueError):
                    read({**university, **delta})
            portfolio = dict(
                university,
                kind="portfolio",
                url="https://innovationpartnerships.umich.edu/company/synthetic/",
            )
            with self.assertRaises(ValueError):
                read(portfolio)
            self.assertEqual(read(dict(portfolio, launch=2023))["launch"], 2023)
            info = dict(next="size", campus=paired, staff=3, nameMatch=True, readable=1)
            self.assertEqual(check_order(dict(row, state="Opportunity"), info), "size")

    def test_cross_check_pauses_on_either_restriction_and_rejects_mismatches(self):
        original = synthetic_row(state="Opportunity", validation=dict(next="idea"))
        info = original["validation"]
        item = dict(
            id=original["id"],
            domain=DOMAIN,
            queue="Category hold",
            as_of=TODAY.isoformat(),
            retain_until="2099-01-01",
        )

        def screen(**overrides):
            return match(original, {**item, **overrides}, TODAY, item["retain_until"])

        self.assertEqual(screen()["next"], "hold")
        self.assertEqual(screen(queue="Contact hold")["next"], "hold")
        self.assertEqual(screen(queue="Below minimum")["next"], "hold")
        self.assertEqual(screen(queue="Title band needed")["next"], "size")
        self.assertEqual(screen(queue="Homepage needed")["next"], "source")
        for change in (
            dict(id=-5),
            dict(domain="other.invalid"),
            dict(queue="Approved"),
            dict(as_of="2026-12-12"),
            dict(retain_until="2098-04-01"),
        ):
            with self.assertRaises(ValueError):
                screen(**change)
        info["next"] = "excluded"
        self.assertEqual(screen(queue="Evidence review")["next"], "excluded")
        info["next"] = "idea"
        info["version"] = digest(original)
        src = dict(auditDate=TODAY.isoformat(), retainThrough=item["retain_until"], rows=[original])
        with TemporaryDirectory() as folder:
            path = Path(folder) / "file.jsonl"
            for records in ([], [item, item], [dict(item, id=-1)]):
                path.write_text("".join(json.dumps(t) + "\n" for t in records))
                with self.assertRaises(ValueError):
                    reconcile(src, path)
            path.write_text(json.dumps(item))
            result = reconcile(src, path)["rows"][0]
            self.assertEqual(result["state"], "Hold")
            self.assertEqual(result["validation"]["next"], "hold")
            self.assertNotEqual(result["validation"]["version"], info["version"])
            self.assertEqual(original["state"], "Opportunity")
            original["id"] = 999
            with self.assertRaises(ValueError):
                reconcile(src, path)

    def test_cross_check_projection_excludes_contact_and_unrelated_fields(self):
        stamp = TODAY.isoformat()
        raw = dict(
            domain=DOMAIN,
            workforce=dict(
                band="10–99",
                minimum="10+ indicated",
                primary=dict(
                    date="",
                    source=URL,
                    label="32",
                    observed=stamp,
                    publisher="Synthetic",
                    scope="Estimate",
                    retrieval="Opened",
                ),
            ),
            activity=dict(
                primary=dict(
                    date=stamp,
                    source=URL + "-page",
                    basis="Visible date",
                    kind="Product update",
                    retrieval="Opened",
                    observed=stamp,
                )
            ),
            project=dict(
                question="Synthetic question?",
                idea="Demonstrate a test.",
                team="Product",
                scope_test=dict(measure="Measure this", stop="Drop this"),
            ),
            site=dict(state="Home read"),
            role_to_check="Founder, CEO, COO or CTO",
            professional=dict(name="Synthetic U00612", date=stamp, mail="synthetic@synthetic.invalid"),
            channel=dict(source=URL + "-page", address="test@synthetic.invalid"),
        )
        projected = project_evidence(raw, TODAY)
        self.assertTrue(projected["roleSource"] and projected["channelSource"])
        self.assertIsNone(projected["activity"]["url"])
        self.assertNotIn("U00612", json.dumps(projected))
        self.assertNotIn("@", json.dumps(projected))
        for link in (
            URL + "?token=sample",
            "https://other.invalid/public",
            "https://synthetic.invalid/people/owner",
            URL + "/../me",
        ):
            self.assertIsNone(public_url(link, DOMAIN))
        raw["project"]["idea"] = "Ask Synthetic U00612 to complete the test."
        with self.assertRaises(ValueError):
            project_evidence(raw, TODAY)

    def test_refresh_lead_cannot_replace_a_source_or_clear_a_hold(self):
        row = synthetic_row(
            state="Opportunity",
            short=True,
            reviewed=True,
            url=URL,
            quote=QUOTE,
            fact=ARTICLE[5],
            idea=ARTICLE[9],
            team=ARTICLE[8],
            question=ARTICLE[10],
            service="Data",
            date="2026-11-01",
            validation=dict(next="idea", comparison=dict(url=URL + "-other")),
        )
        candidate = dict(
            checked=TODAY.isoformat(),
            date="2026-12-02",
            basis="updated",
            kind="preview",
            locate="synthetic preview for testing",
            url=URL + "-new",
            anchor=plan_anchor(row),
            ask="Which part of the example changed?",
            fact="This is a synthetic preview for testing.",
        )
        original = json.dumps(row)
        check_refresh(row, candidate, TODAY)
        self.assertEqual(original, json.dumps(row))
        for patch in (
            dict(state="Hold"),
            dict(short=False),
            dict(idea="changed"),
            dict(validation=dict(next="excluded")),
        ):
            with self.assertRaises(ValueError):
                check_refresh({**row, **patch}, candidate, TODAY)
        for patch in (
            dict(date="2026-10-25"),
            dict(date="2027-01-01"),
            dict(basis="confirmed"),
            dict(url=URL + "-other"),
            dict(url=URL),
            dict(url="https://elsewhere.invalid/news"),
            dict(ask=ARTICLE[10]),
            dict(locate="someone@synthetic.invalid"),
            dict(email=""),
        ):
            with self.assertRaises(ValueError):
                check_refresh(row, {**candidate, **patch}, TODAY)
        with TemporaryDirectory() as folder:
            path = Path(folder) / "leads.json"
            path.write_text(json.dumps([dict(candidate, domain=DOMAIN)] * 2))
            with self.assertRaises(ValueError):
                refresh_leads(path)

    def test_existing_features_require_distinct_evidence_and_set_aside_duplicates(self):
        info = dict(nameMatch=True, readable=1, project={"url": URL + "-project"})
        row = synthetic_row(
            state="Opportunity",
            reviewed=True,
            quote=QUOTE,
            url=URL,
            date=ARTICLE[2],
            idea=ARTICLE[9],
            team=ARTICLE[8],
            service="Data",
            fact=ARTICLE[5],
            question=ARTICLE[10],
            validation=info,
        )
        item = dict(
            domain=DOMAIN,
            url="https://docs.synthetic.invalid/workflow",
            checked=TODAY.isoformat(),
            result="overlap",
            anchor=plan_anchor(row),
            note="A synthetic guide covers this whole process.",
            locate="Synthetic step in the guide",
            ask="Can a user already complete this in the current view?",
        )
        with TemporaryDirectory() as d:
            f = Path(d) / "synthetic.json"
            f.write_text(json.dumps([item]))
            check = read_checks(f, TODAY)[DOMAIN]
            for patch in [
                dict(url="https://othersynthetic.invalid/public"),
                dict(checked="2026-12-22"),
                dict(url=URL + "?ref=1"),
                dict(result="approved"),
                dict(ask="Already done."),
                dict(locate=""),
                dict(locate="one two three four five six seven eight " * 2 + "nine"),
                dict(locate="synthetic@synthetic.invalid"),
            ]:
                f.write_text(json.dumps([{**item, **patch}]))
                with self.assertRaises(ValueError):
                    read_checks(f, TODAY)
            for patch in [
                dict(url=URL + "/"),
                dict(url=URL + "-project"),
                dict(ask=row["question"]),
                dict(anchor="0" * 64),
            ]:
                with self.assertRaises(ValueError):
                    compare_scope(row, {**check, **patch})
            info["comparison"] = compare_scope(row, check)
            self.assertEqual(check_order(row, info), "scope")
            self.assertEqual(check_order(row, dict(info, restricted=True)), "hold")
            self.assertEqual(check_order(row, dict(info, staff=3)), "size")
            self.assertEqual(check_order(row, dict(info, comparison=dict(check, result="narrow"))), "idea")

    def test_staffing_search_distinguishes_team_size_from_company_size(self):
        item = dict(
            domain=DOMAIN,
            scope="company",
            note="Review a synthetic company count.",
            range="70+",
            checked=TODAY.isoformat(),
            published="2026-11-30",
            url=URL,
            anchor="a" * 64,
        )
        with TemporaryDirectory() as folder:
            f = Path(folder) / "synthetic-staffing.json"

            def load(*rows):
                f.write_text(json.dumps(rows))
                return read_staffing(f, TODAY)

            self.assertEqual(load(item)[DOMAIN]["range"], "70+")
            for changes in (
                dict(scope="gap"),
                dict(scope="individual"),
                dict(range="9"),
                dict(range="Unknown"),
                dict(url=URL + "?q=1"),
                dict(url="https://notsynthetic.invalid/a"),
                dict(url="https://sub.synthetic.invalid/people/any"),
                dict(published="2026-12-22"),
                dict(checked="2026-12-22"),
                dict(note="Send to team@synthetic.invalid"),
            ):
                with self.assertRaises(ValueError):
                    load(dict(item, **changes))
            with self.assertRaises(ValueError):
                load(item, item)
            unit = load(dict(item, scope="unit", range="9"))[DOMAIN]
            self.assertEqual(unit["scope"], "unit")

    def test_recent_idea_requires_a_staffing_search_and_comparison(self):
        info = dict(next="idea")
        row = synthetic_row(
            validation=info,
            reviewed=True,
            state="Opportunity",
            sourceKind="Announcement",
            url=URL,
            quote=QUOTE,
            fact="Synthetic statement.",
            idea=ARTICLE[9],
            team=ARTICLE[8],
            service=ARTICLE[7],
            question=ARTICLE[10],
            date="2026-09-22",
        )
        with self.assertRaisesRegex(ValueError, "second company source"):
            validate_project_checks(row, TODAY)
        info["comparison"] = {"result": "context"}
        with self.assertRaisesRegex(ValueError, "staffing search"):
            validate_project_checks(row, TODAY)
        info["staffing"] = dict(
            scope="gap",
            note="Synthetic only. Check the scope.",
            checked="2026-11-21",
            anchor=plan_anchor(row),
        )
        validate_project_checks(row, TODAY)
        for changes in (dict(anchor="b" * 64), dict(checked="2026-11-20")):
            with self.assertRaises(ValueError):
                validate_project_checks(
                    dict(row, validation=dict(info, staffing=dict(info["staffing"], **changes))), TODAY
                )
        with self.assertRaises(ValueError):
            validate_project_checks(dict(row, idea="Another synthetic question."), TODAY)

    def test_legacy_missing_values_are_unknown(self):
        base = dict(
            recorded="2026-11-01",
            michigan=0,
            sources="yc",
            team_size=-1,
            parent_domain=None,
            jobs_date=None,
            total=None,
            restricted=0,
            campaign_conflict=None,
            industry=None,
        )
        self.assertNotIn("staff", profile(base))
        self.assertNotIn("jobCount", profile(base))
        self.assertEqual(profile(dict(base, jobs_date="2026-11-01", total=0))["jobCount"], 0)


if __name__ == "__main__":
    unittest.main()
