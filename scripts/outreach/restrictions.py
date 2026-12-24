"""Review a prior block using only its original, company-level directory record."""

import json
import re
from hashlib import sha256

from listings import clean_public_text
from wikidata_listings import HOST

FOCUS = {
    "identity",
    "owner",
    "status",
    "scope",
    "sensitive",
    "evidence",
    "record",
    "program",
    "access",
    "duplicate",
    "conflict",
}


def anchor(row):
    info = row["validation"]
    fields = {
        key: row.get(key)
        for key in ("id", "name", "domain", "tier", "state", "reason", "quote", "segment", "track")
    }
    fields.update(
        {
            key: info.get(key)
            for key in (
                "asOf",
                "origin",
                "priorReasons",
                "restricted",
                "listingHold",
                "listing",
                "family",
                "similar",
            )
        }
    )
    return sha256(json.dumps(fields, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def individual(row):
    return bool(
        row["reviewed"]
        or row.get("screened")
        or any(row["validation"].get(k) for k in ("flag", "gap", "secondary", "archive"))
    )


def apply_restrictions(rows, path):
    """A note can explain an existing restriction. It must never create or clear one."""
    if path is None:
        return
    collection = json.loads(path.read_text())
    if not isinstance(collection, list):
        raise ValueError("Expected archived record checks")
    index = {r["id"]: r for r in rows}
    seen = set()
    pending = []
    for i, item in enumerate(collection, 1):
        try:
            row = index[item["id"]]
            info = row["validation"]
            required = {"Hold": "hold", "Excluded": "excluded"}[row["state"]]
            if (
                item.keys() != {"id", "domain", "anchor", "focus", "note"}
                or type(item["id"]) is not int
                or row["id"] in seen
                or not HOST.fullmatch(item["domain"])
                or item["domain"] != row["domain"]
                or item["focus"] not in FOCUS
                or item["anchor"] != anchor(row)
                or info["next"] != required
                or individual(row)
                or not clean_public_text(item["note"], 230)
                or len(item["note"]) < 12
                or re.search(r"[|]", item["note"])
            ):
                raise ValueError
        except (TypeError, AttributeError, KeyError, ValueError):
            raise ValueError(f"Check restricted record {i} and its archived evidence") from None
        seen.add(row["id"])
        pending.append((info, {key: item[key] for key in ("anchor", "focus", "note")}))
    for info, note in pending:
        info["archive"] = note
