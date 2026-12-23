"""Fill an editable, trusted W27 PPTX and check every page of the exported PDF."""

import argparse
import hashlib
import hmac
import json
import os
import re
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

from defusedxml.ElementTree import fromstring
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pypdf import PdfReader

PACKETS = ("Software & Engineering", "Strategy & Supply Chain")
TOKENS = ("[CLIENT COMPANY]", "[NAME]", "[TITLE]", "[email]@umich.edu")


def ensure(ok, message):
    if not ok:
        raise ValueError(message)


def squash(value):
    return " ".join(value.split())


def validate_source(path):
    ensure(
        path.suffix.lower() == ".pptx" and path.stat().st_size <= 40_000_000,
        "Use the approved editable PPTX.",
    )
    with zipfile.ZipFile(path) as z:
        ensure(
            sum(part.file_size for part in z.infolist()) < 180_000_000,
            "The deck is too large.",
        )
        for part in z.namelist():
            ensure(
                not any(
                    tag in part.lower()
                    for tag in ("vbaproject", "embeddings/", "activex/")
                ),
                "Remove executable and embedded objects.",
            )
            if part.endswith(".rels"):
                for rel in fromstring(z.read(part)):
                    if rel.get("TargetMode") == "External":
                        ensure(
                            rel.get("Type", "").endswith("/hyperlink")
                            and rel.get("Target", "").startswith(
                                ("https://", "mailto:")
                            ),
                            "Remove external media before conversion.",
                        )


def paragraphs(container):
    for shape in container.shapes:
        if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
            yield from paragraphs(shape)
        elif shape.has_table:
            for row in shape.table.rows:
                for cell in row.cells:
                    yield from cell.text_frame.paragraphs
        elif shape.has_text_frame:
            yield from shape.text_frame.paragraphs


def fill_paragraph(p, mapping):
    runs = list(p.runs)
    original = "".join(r.text for r in runs)
    hits = {token: original.count(token) for token in mapping}
    if not any(hits.values()):
        return hits
    # Slide editors split a token into runs when applying formatting. Preserve
    # surrounding content and the style of the first character of each token.
    positions = [(j, k) for j, r in enumerate(runs) for k in range(len(r.text))]
    chunks = [""] * len(runs)
    index = 0
    while index < len(original):
        token = next((s for s in mapping if original.startswith(s, index)), None)
        j, _ = positions[index]
        chunks[j] += mapping[token] if token else original[index]
        index += len(token) if token else 1
    for run, value in zip(runs, chunks):
        run.text = value
    return hits


def personalize(template, dest, company, sender):
    validate_source(template)
    deck = Presentation(str(template))
    ensure(2 <= len(deck.slides) <= 20, "Check the cover and back page.")
    mapping = dict(
        zip(TOKENS, (company, sender["name"], sender["title"], sender["email"]))
    )
    for i, slide in enumerate(deck.slides):
        page = {s: 0 for s in mapping}
        for p in paragraphs(slide):
            for key, count in fill_paragraph(p, mapping).items():
                page[key] += count
        if i in (0, len(deck.slides) - 1):
            ensure(
                all(page[t] for t in (TOKENS if i == 0 else TOKENS[1:])),
                "Missing required editable tokens on the cover or back.",
            )
    deck.save(str(dest))
    with zipfile.ZipFile(dest) as z:
        for part in z.namelist():
            if part.endswith(".xml") and part.startswith("ppt/"):
                text = "".join(fromstring(z.read(part)).itertext())
                ensure(
                    not any(token in text for token in TOKENS),
                    "Unresolved placeholders remain in the deck.",
                )
    return len(deck.slides)


def check_text(pages, company, sender):
    ensure(
        len(pages) >= 2 and all(page.strip() for page in pages),
        "A page is empty or lacks accessible text.",
    )
    ensure(
        not re.search(r"[\[\]]", "".join(pages)),
        "The packet still contains placeholders.",
    )
    ensure(
        re.search(r"(?<!\w)" + re.escape(company) + r"(?!\w)", squash(pages[0])),
        "The exact company name is missing from the cover.",
    )
    for page in (pages[0], pages[-1]):
        for key in ("name", "title", "email"):
            ensure(
                re.search(
                    r"(?<![\w@])" + re.escape(sender[key]) + r"(?![\w@])", squash(page)
                ),
                "Check the exact sender details on the cover and back.",
            )


def validate_pdf(path, company, sender, packet):
    ensure(
        100 < path.stat().st_size <= 10 * 1024 * 1024, "Use a PDF of 10 MiB or less."
    )
    pdf = PdfReader(path, strict=True)
    ensure(
        not pdf.is_encrypted and 2 <= len(pdf.pages) <= 20,
        "Unexpected packet structure.",
    )
    readers = [
        [page.extract_text() for page in pdf.pages],
        subprocess.check_output(
            ["pdftotext", "-enc", "UTF-8", str(path), "-"], timeout=30
        )
        .decode("utf-8")
        .rstrip("\f\n")
        .split("\f"),
    ]
    for pages in readers:
        ensure(
            len(pages) == len(pdf.pages), "The text readers disagree about page count."
        )
        check_text(pages, company, sender)
        ensure(packet in squash(pages[0]), "Check the packet title on the cover.")
    return len(pdf.pages)


def render(template, out, company, sender, packet, synthetic=False):
    ensure(packet in PACKETS, "Unknown packet.")
    values = [
        company,
        sender.get("name"),
        sender.get("title"),
        sender.get("email"),
        sender.get("replyTo"),
    ]
    ensure(
        all(
            isinstance(s, str)
            and s.strip() == s
            and 1 <= len(s) <= 120
            and not re.search(r"[<>{}\[\]\r\n\x00/\\]", s)
            for s in values
        ),
        "Check names, addresses and formatting.",
    )
    ensure(
        sender.get("monitored")
        and all(re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", s) for s in values[-2:]),
        "Confirm a monitored inbox.",
    )
    source = hashlib.sha256(template.read_bytes()).hexdigest()
    if not synthetic:
        suffix = "SOFTWARE" if packet == PACKETS[0] else "STRATEGY"
        ensure(
            source == os.environ.get("MECG_OUTREACH_" + suffix + "_DECK_SHA256"),
            "The source differs from the approved packet.",
        )
        key = os.environ.get("MECG_OUTREACH_PACKET_KEY", "")
        ensure(len(key) >= 32, "A private signing key is required.")
    name = "MECG x " + company + " - " + packet + ".pdf"
    out.mkdir(mode=0o700, parents=True, exist_ok=True)
    ensure(
        not (out / name).exists() and not (out / (name + ".json")).exists(),
        "Choose a new output folder.",
    )
    with tempfile.TemporaryDirectory(prefix=".render-", dir=out) as temp:
        root = Path(temp)
        count = personalize(template, root / "packet.pptx", company, sender)
        subprocess.run(
            [
                "soffice",
                "-env:UserInstallation=" + (root / "office").resolve().as_uri(),
                "--headless",
                "--nologo",
                "--norestore",
                "--convert-to",
                # 150 dpi images. The full-size export is about 5 MB a company.
                "pdf:impress_pdf_Export:"
                + json.dumps(
                    {
                        "ReduceImageResolution": {"type": "boolean", "value": "true"},
                        "MaxImageResolution": {"type": "long", "value": "150"},
                        "Quality": {"type": "long", "value": "85"},
                    }
                ),
                "--outdir",
                str(root),
                str(root / "packet.pptx"),
            ],
            check=True,
            capture_output=True,
            timeout=90,
        )
        pdf = root / "packet.pdf"
        ensure(
            validate_pdf(pdf, company, sender, packet) == count,
            "One or more slides failed to render.",
        )
        sha = hashlib.sha256(pdf.read_bytes()).hexdigest()
        manifest = {
            "name": name,
            "company": company,
            "sender": sender,
            "packet": packet,
            "pages": count,
            "synthetic": synthetic,
            "sourceHash": source,
            "digest": sha,
        }
        if not synthetic:
            data = json.dumps(
                manifest, sort_keys=True, separators=(",", ":"), ensure_ascii=False
            ).encode()
            manifest["signature"] = hmac.new(
                key.encode(), data, hashlib.sha256
            ).hexdigest()
        with (out / name).open("xb") as f:
            shutil.copyfileobj(pdf.open("rb"), f)
        with (out / (name + ".json")).open("x") as f:
            json.dump(manifest, f, ensure_ascii=False, indent=2)
    return out / name


def check_private(path):
    ensure(
        path.is_absolute() and path.is_file() and not path.is_symlink(),
        "Use an absolute path to a private file.",
    )
    ensure(
        not (path.stat().st_mode & 0o077) and not (path.parent.stat().st_mode & 0o077),
        "Protect files with mode 0600 and their folder with 0700.",
    )
    ensure(
        not path.resolve().is_relative_to(Path(__file__).resolve().parents[3]),
        "Keep packet inputs outside the website.",
    )


def check_output(path):
    ensure(
        path.is_absolute()
        and not path.is_symlink()
        and not path.resolve().is_relative_to(Path(__file__).resolve().parents[3]),
        "Select a private output directory outside the website.",
    )
    parent = path if path.exists() else path.parent
    ensure(
        parent.is_dir() and not (parent.stat().st_mode & 0o077),
        "Select a private parent directory with mode 0700.",
    )


def batch(jobs, settings, synthetic=False):
    """Build into a private staging directory. Publish only complete sets."""
    ensure(
        set(jobs) == {"format", "companies"}
        and jobs["format"] == "mecg-w27-packets-v1",
        "Use a dashboard packet order.",
    )
    rows = jobs["companies"]
    ensure(
        isinstance(rows, list) and 1 <= len(rows) <= 75, "Choose one to 75 companies."
    )
    ensure(
        set(settings) == {"templates", "sender", "out"}
        and set(settings["templates"]) == set(PACKETS),
        "Supply the two reviewed source paths, sender and output folder.",
    )
    out = Path(settings["out"])
    check_output(out)
    ensure(not out.exists(), "Choose a new packet output folder.")
    names = set()
    identities = set()
    for row in rows:
        ensure(
            isinstance(row, dict)
            and set(row) - {"signer"} == {"id", "version", "company", "packet"}
            and (row.get("signer") is None or re.fullmatch(r"[^\s\[\]{}<>][^\[\]{}<>\r\n]{1,79}", row["signer"]))
            and row["packet"] in PACKETS,
            "Check the selected packet.",
        )
        ensure(
            re.fullmatch(r"[A-Za-z0-9_-]{1,120}", row["id"])
            and type(row["version"]) is int
            and row["version"] >= 1,
            "Check the company identity and revision.",
        )
        name = (row["company"].casefold(), row["packet"])
        ensure(
            row["id"] not in identities and name not in names,
            "Resolve duplicate companies before generating packets.",
        )
        identities.add(row["id"])
        names.add(name)
        if not synthetic:
            check_private(Path(settings["templates"][row["packet"]]))
    with tempfile.TemporaryDirectory(
        prefix=".mecg-packet-batch-", dir=out.parent
    ) as temp:
        target = Path(temp) / "completed"
        target.mkdir(mode=0o700)
        for row in rows:
            deck = Path(settings["templates"][row["packet"]])
            render(
                deck,
                target,
                row["company"],
                # The VP assigned to this company, on the shared mailbox.
                {
                    **settings["sender"],
                    "name": row.get("signer") or settings["sender"]["name"],
                },
                row["packet"],
                synthetic,
            )
        with (target / "packet-order.json").open("x") as order:
            json.dump(jobs, order, ensure_ascii=False, indent=2)
        ensure(not out.exists(), "Output folder already exists.")
        target.rename(out)
    return len(rows)


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    inputs = parser.add_mutually_exclusive_group(required=True)
    inputs.add_argument(
        "--job",
        type=Path,
        help="Private JSON with template, out, company, sender and packet.",
    )
    inputs.add_argument(
        "--batch",
        type=Path,
        help="Private packet order downloaded from the review queue.",
    )
    parser.add_argument(
        "--settings", type=Path, help="Private JSON with templates, out and sender."
    )
    args = parser.parse_args()
    try:
        if args.batch:
            ensure(args.settings, "Provide the private batch settings.")
            check_private(args.batch)
            check_private(args.settings)
            count = batch(
                json.loads(args.batch.read_text()),
                json.loads(args.settings.read_text()),
            )
        else:
            check_private(args.job)
            obj = json.loads(args.job.read_text())
            check_private(Path(obj["template"]))
            check_output(Path(obj["out"]))
            render(
                Path(obj["template"]),
                Path(obj["out"]),
                obj["company"],
                obj["sender"],
                obj["packet"],
            )
            count = 1
    except (
        ValueError,
        KeyError,
        TypeError,
        AttributeError,
        OSError,
        subprocess.SubprocessError,
        zipfile.BadZipFile,
    ) as error:
        raise SystemExit(
            "Packet validation stopped. "
            + (
                str(error)
                if type(error) is ValueError
                else "Check the private inputs and local conversion tools."
            )
        ) from None
    print(
        count,
        "packet(s) checked by both readers. Inspect every slide before approving any delivery.",
    )
