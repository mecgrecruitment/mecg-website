"""Read private company-level sources and project notes without following any links."""

import json
import re
from datetime import date
from urllib.parse import urlsplit

from assessments import CONTACT
from wikidata_listings import HOST

# Respect the research team's source exclusions for supplemental public notes.
# Name matching is exact or a subdomain. This is not a complete permissions check.
EXCLUDED_SOURCES = {
    "techstars.com",
    "techtowndetroit.org",
    "michigancentral.com",
    "arboretumvc.com",
    "michiganvca.org",
    "michiganelab.com",
    "ludlowventures.com",
    "hatchdetroit.com",
    "linkedin.com",
    "apollo.io",
}


def excluded_source(url):
    host = url.hostname or ""
    if host.removeprefix("www.") == "michiganbusiness.org" and "/success-stories" in url.path:
        return True
    return any(host == suffix or host.endswith("." + suffix) for suffix in EXCLUDED_SOURCES)


KINDS = {"company", "directory", "partner", "coverage", "filing", "announcement", "public"}
BASIC = {"domain", "url", "checked", "kind"}
FIELDS = {
    "secondary": ({"note", "step"}, {"peer", "lane"}),
    "staff": ({"range", "scope"}, set()),
    "projects": ({"anchor", "stamp", "note", "question", "idea", "measure", "stop"}, {"warning"}),
}
LABEL = re.compile(
    r"\A(?:About )?([1-9][0-9]{0,2}(?:,[0-9]{3})*)(?:\+|–([1-9][0-9]{0,2}(?:,[0-9]{3})*))?\Z"
)


def check_label(label):
    """Unknown, conflicting or borderline estimates need attention, never clearance."""
    if label == "Unknown":
        return True
    m = LABEL.fullmatch(label)
    if not m:
        raise ValueError("Unrecognized count")
    lower = int(m[1].replace(",", ""))
    if m[2] and int(m[2].replace(",", "")) <= lower:
        raise ValueError("Check the endpoints")
    return lower <= 10


def read_evidence(path, today, group):
    if path is None:
        return {}
    result = {}
    required, optional = FIELDS[group]
    rows = json.loads(path.read_text())
    if not isinstance(rows, list):
        raise ValueError("Supply a list of organization sources")
    for i, row in enumerate(rows, 1):
        try:
            if not (
                isinstance(row, dict) and BASIC | required <= row.keys() <= BASIC | required | optional
            ):
                raise ValueError
            domain = row["domain"]
            url = urlsplit(row["url"])
            day = date.fromisoformat(row["checked"])
            if (
                not HOST.fullmatch(domain)
                or domain in result
                or row["kind"] not in KINDS
                or day > today
                or day.isoformat() != row["checked"]
                or excluded_source(url)
                or url.scheme != "https"
                or not HOST.fullmatch(url.netloc)
                or len(row["url"]) > 480
                or not re.fullmatch(r"/[A-Za-z0-9._~/-]*", url.path)
                or {".", ".."}.intersection(url.path.split("/"))
                or row["url"] != f"https://{url.netloc}{url.path}"
            ):
                raise ValueError
            for field in (row.keys() - BASIC) & {
                "note",
                "anchor",
                "idea",
                "question",
                "measure",
                "stop",
                "scope",
            }:
                value = row[field]
                if (
                    not 12 <= len(value.strip()) <= 360
                    or CONTACT.search(value)
                    or re.search(r"[\x00-\x1f<>|]", value)
                ):
                    raise ValueError
            if group == "secondary":
                if (
                    row["step"] not in ("identity", "hold", "source")
                    or ("lane" in row and (row["lane"] != "community" or row["step"] != "hold"))
                    or (
                        "peer" in row
                        and (
                            not HOST.fullmatch(row["peer"])
                            or row["peer"] == domain
                            or row["step"] == "source"
                        )
                    )
                ):
                    raise ValueError
            elif group == "staff":
                check_label(row["range"])
            elif (
                not row["question"].endswith("?")
                or date.fromisoformat(row["stamp"]) > day
                or ("warning" in row and row["warning"] != "date")
            ):
                raise ValueError
        except (KeyError, ValueError, TypeError, AttributeError):
            raise ValueError(f"Check {group} source fields at row {i}") from None
        result[domain] = {k: v for k, v in row.items() if k != "domain"}
    for domain, item in result.items():
        if "peer" in item and result.get(item["peer"], {}).get("peer") != domain:
            raise ValueError("Check both sides of the paired company records")
    return result


def read_secondary(path, today):
    return read_evidence(path, today, "secondary")


def apply_project(row, info, project):
    # Preserve the cited company passage, date, and assessment. A second article
    # can refine the question and project, but cannot establish approval.
    if (
        row["state"] != "Opportunity"
        or not row["reviewed"]
        or not row.get("question")
        or not row["url"]
        or row["quote"] != project["anchor"]
        or row["date"] != project["stamp"]
    ):
        raise ValueError("Project requires its original dated passage and a reviewed company")
    info["project"] = {k: v for k, v in project.items() if k not in ("question", "idea", "anchor", "stamp")}
    row.update(idea=project["idea"], question=project["question"])


def plan_anchor(row):
    """Tie a proposed test to the exact claim, company and project question."""
    from hashlib import sha256

    key = [
        row[k]
        for k in ("id", "domain", "url", "quote", "date", "fact", "service", "idea", "team", "question")
    ]
    return sha256(json.dumps(key, ensure_ascii=False).encode()).hexdigest()


def read_plans(path):
    """Read project tests derived from the saved article, without claiming a second source."""
    if path is None:
        return {}
    items = json.loads(path.read_text())
    if not isinstance(items, list):
        raise ValueError("Expected project tests")
    result = {}
    for i, item in enumerate(items, 1):
        try:
            domain = item["domain"]
            if (
                item.keys() != {"domain", "anchor", "measure", "stop"}
                or domain in result
                or not HOST.fullmatch(domain)
                or not re.fullmatch("[0-9a-f]{64}", item["anchor"])
            ):
                raise ValueError
            for key in ("measure", "stop"):
                value = item[key]
                if (
                    value.strip() != value
                    or not 15 <= len(value) <= 320
                    or CONTACT.search(value)
                    or re.search(r"[\x00-\x1f<>|]", value)
                ):
                    raise ValueError
        except (ValueError, KeyError, TypeError, AttributeError):
            raise ValueError(f"Check project test fields at row {i}") from None
        result[domain] = {k: item[k] for k in ("measure", "stop", "anchor")}
    return result


def apply_plan(row, info, plan):
    if (
        info.get("project")
        or info.get("restricted")
        or row["state"] != "Opportunity"
        or not row["reviewed"]
        or not row.get("question")
        or not row.get("date")
        or not row.get("url")
        or not row.get("quote")
        or plan_anchor(row) != plan["anchor"]
    ):
        raise ValueError("The company, evidence or question for the proposed test has changed")
    checks = [p["checked"] for p in row["audit"] if p["url"] == row["url"] and not p["issue"]]
    if not checks or max(checks) < row["date"]:
        raise ValueError("The proposed project test needs a checked, dated article")
    info["project"] = {
        **plan,
        "kind": "company",
        "url": row["url"],
        "checked": max(checks),
        "basis": "passage",
    }


def read_angles(path):
    if path is None:
        return {}
    items = json.loads(path.read_text())
    result, seen = {}, set()
    if not isinstance(items, list):
        raise ValueError("Expected project discussion notes")
    for i, item in enumerate(items, 1):
        try:
            domain = item["domain"]
            role, angle = item["role"], item["angle"]
            if (
                item.keys() != {"domain", "anchor", "role", "angle", "case"}
                or domain in result
                or not HOST.fullmatch(domain)
                or not re.fullmatch("[0-9a-f]{64}", item["anchor"])
                or not re.fullmatch("[A-Za-z][A-Za-z &-]{4,66}", role)
                or angle.casefold() in seen
                or not 36 <= len(angle) <= 290
                or angle != angle.strip()
                or CONTACT.search(angle)
                or re.search(r"[\x00-\x1f<>|]", angle)
                or item["case"] is not None
                and not re.fullmatch("[a-z]{2,40}", item["case"])
            ):
                raise ValueError
        except (ValueError, KeyError, AttributeError, TypeError):
            raise ValueError(f"Check discussion note {i}") from None
        result[domain] = {k: item[k] for k in ("role", "angle", "anchor", "case")}
        seen.add(angle.casefold())
    return result


def apply_angle(row, angle):
    """Roles are proposed functions to verify. Never infer an actual employee."""
    info = row["validation"]
    if (
        info["next"] != "idea"
        or row["state"] != "Opportunity"
        or not row["reviewed"]
        or info.get("restricted")
        or not info.get("project")
        or not row.get("packet")
        or plan_anchor(row) != angle["anchor"]
        or row.get("example", {}).get("key") != angle["case"]
    ):
        raise ValueError("Recheck the company, project and packet match before using this note")
    info["discussion"] = {k: angle[k] for k in ("role", "angle", "anchor")}
