"""Make, check and sign the general overview PDFs.

There is one per packet type and signer, with no company on it. Either fill an
editable deck (--job) or take a finished PDF (--finished). Both get the same
checks on every page before the manifest is signed.
"""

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
# A general deck has no [CLIENT COMPANY]. One left in is an unfilled placeholder.
TOKENS = ("[NAME]", "[TITLE]", "[email]@umich.edu")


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


def personalize(template, dest, signer):
    validate_source(template)
    deck = Presentation(str(template))
    ensure(2 <= len(deck.slides) <= 20, "Check the cover and back page.")
    mapping = dict(
        zip(TOKENS, (signer["name"], signer["title"], signer["email"]))
    )
    for i, slide in enumerate(deck.slides):
        page = {s: 0 for s in mapping}
        for p in paragraphs(slide):
            for key, count in fill_paragraph(p, mapping).items():
                page[key] += count
        if i in (0, len(deck.slides) - 1):
            ensure(
                all(page[t] for t in TOKENS),
                "Missing required editable tokens on the cover or back.",
            )
    deck.save(str(dest))
    with zipfile.ZipFile(dest) as z:
        for part in z.namelist():
            if part.endswith(".xml") and part.startswith("ppt/"):
                text = "".join(fromstring(z.read(part)).itertext())
                ensure(
                    not any(token in text for token in (*TOKENS, "[CLIENT COMPANY]")),
                    "Unresolved placeholders remain in the deck.",
                )
    return len(deck.slides)


def check_text(pages, signer):
    ensure(
        len(pages) >= 2 and all(page.strip() for page in pages),
        "A page is empty or lacks accessible text.",
    )
    ensure(
        not re.search(r"[\[\]]", "".join(pages)),
        "The packet still contains placeholders.",
    )
    ensure(
        not re.search(r"prepared\s+for", squash(pages[0]), re.I),
        "Remove \"Prepared for\" from the cover. A general packet names no company.",
    )
    for page in (pages[0], pages[-1]):
        for key in ("name", "title", "email"):
            ensure(
                re.search(
                    r"(?<![\w@])" + re.escape(signer[key]) + r"(?![\w@])", squash(page)
                ),
                "Check the exact signer details on the cover and back.",
            )


def validate_pdf(path, signer, packet):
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
        check_text(pages, signer)
        ensure(packet in squash(pages[0]), "Check the packet title on the cover.")
    return len(pdf.pages)


def packet_name(signer, packet):
    return "MECG overview - " + packet + " - " + signer["name"] + ".pdf"


def check_inputs(signer, packet, source, synthetic):
    """The approved source and signing key, or a refusal."""
    ensure(packet in PACKETS, "Unknown packet.")
    ensure(set(signer) == {"name", "title", "email"}, "Name one signer.")
    ensure(
        all(
            isinstance(s, str)
            and s.strip() == s
            and 1 <= len(s) <= 120
            and not re.search(r"[<>{}\[\]\r\n\x00/\\]", s)
            for s in signer.values()
        )
        and re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", signer["email"]),
        "Check the signer's name, title and address.",
    )
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    if synthetic:
        return digest, None
    suffix = "SOFTWARE" if packet == PACKETS[0] else "STRATEGY"
    ensure(
        digest == os.environ.get("MECG_OUTREACH_" + suffix + "_DECK_SHA256"),
        "The source differs from the approved packet.",
    )
    key = os.environ.get("MECG_OUTREACH_PACKET_KEY", "")
    ensure(len(key) >= 32, "A private signing key is required.")
    return digest, key


def seal(pdf, out, signer, packet, source_hash, key, synthetic=False, pages=None):
    """Check a finished PDF, then save it with its signed manifest."""
    count = validate_pdf(pdf, signer, packet)
    ensure(pages in (None, count), "One or more slides failed to render.")
    name = packet_name(signer, packet)
    ensure(
        not (out / name).exists() and not (out / (name + ".json")).exists(),
        "Choose a new output folder.",
    )
    manifest = {
        "name": name,
        "signer": signer,
        "packet": packet,
        "pages": count,
        "synthetic": synthetic,
        "sourceHash": source_hash,
        "digest": hashlib.sha256(pdf.read_bytes()).hexdigest(),
    }
    if not synthetic:
        data = json.dumps(
            manifest, sort_keys=True, separators=(",", ":"), ensure_ascii=False
        ).encode()
        manifest["signature"] = hmac.new(key.encode(), data, hashlib.sha256).hexdigest()
    with (out / name).open("xb") as f, pdf.open("rb") as source:
        shutil.copyfileobj(source, f)
    with (out / (name + ".json")).open("x") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    return out / name


def finish(pdf, source, out, signer, packet, synthetic=False):
    """Sign a PDF that was made with another tool from the approved source."""
    digest, key = check_inputs(signer, packet, source, synthetic)
    out.mkdir(mode=0o700, parents=True, exist_ok=True)
    return seal(pdf, out, signer, packet, digest, key, synthetic)


def convert(deck, root):
    """Export root/packet.pdf with a throwaway LibreOffice profile."""
    subprocess.run(
        [
            "soffice",
            "-env:UserInstallation=" + (root / "office").resolve().as_uri(),
            "--headless",
            "--nologo",
            "--norestore",
            "--convert-to",
            # 150 dpi images, so the link opens quickly on a phone.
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
            str(deck),
        ],
        check=True,
        capture_output=True,
        timeout=90,
    )


def render(template, out, signer, packet, synthetic=False):
    digest, key = check_inputs(signer, packet, template, synthetic)
    out.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".render-", dir=out) as temp:
        root = Path(temp)
        count = personalize(template, root / "packet.pptx", signer)
        convert(root / "packet.pptx", root)
        return seal(root / "packet.pdf", out, signer, packet, digest, key, synthetic, count)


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


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    inputs = parser.add_mutually_exclusive_group(required=True)
    inputs.add_argument(
        "--job",
        type=Path,
        help="Private JSON with template, out, signer and packet.",
    )
    inputs.add_argument(
        "--finished",
        type=Path,
        help="Private JSON with pdf, source, out, signer and packet.",
    )
    args = parser.parse_args()
    try:
        check_private(args.job or args.finished)
        obj = json.loads((args.job or args.finished).read_text())
        out = Path(obj["out"])
        check_output(out)
        if args.job:
            check_private(Path(obj["template"]))
            made = render(Path(obj["template"]), out, obj["signer"], obj["packet"])
        else:
            check_private(Path(obj["pdf"]))
            check_private(Path(obj["source"]))
            made = finish(
                Path(obj["pdf"]),
                Path(obj["source"]),
                out,
                obj["signer"],
                obj["packet"],
            )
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
        made.name,
        "checked by both readers. Inspect every page before anyone approves it.",
        "SHA-256:",
        hashlib.sha256(made.read_bytes()).hexdigest(),
    )
