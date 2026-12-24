"""Synthetic packet mechanics for T18 and T19. These are not MECG sales materials."""

import argparse
import os
from pathlib import Path

from packet import PACKETS, batch, check_text, render, validate_pdf
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.util import Inches, Pt

TEST_DOMAIN = "example.test"
TEST_ADDRESS = f"sender@{TEST_DOMAIN}"
SENDER = {
    "name": "Sample Sender",
    "title": "VP of Consulting",
    "email": TEST_ADDRESS,
    "replyTo": TEST_ADDRESS,
    "monitored": True,
}


def make_deck(path, packet):
    deck = Presentation()
    deck.slide_width = Inches(13.3333)
    deck.slide_height = Inches(7.5)
    navy, ink, orange, pale = "122B47", "203D5D", "F3A532", "E5EDF5"
    for i in range(2):
        slide = deck.slides.add_slide(deck.slide_layouts[6])
        bg = slide.background.fill
        bg.solid()
        bg.fore_color.rgb = RGBColor.from_string(navy if not i else "FFFFFF")

        def box(x, y, w, h, color, slide=slide):
            shape = slide.shapes.add_shape(
                MSO_SHAPE.RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h)
            )
            shape.fill.solid()
            shape.fill.fore_color.rgb = RGBColor.from_string(color)
            shape.line.fill.background()

        def text(x, y, w, h, values, size, color, bold=False, slide=slide):
            frame = slide.shapes.add_textbox(
                Inches(x), Inches(y), Inches(w), Inches(h)
            ).text_frame
            frame.margin_left = frame.margin_right = frame.margin_top = (
                frame.margin_bottom
            ) = 0
            frame.word_wrap = True
            p = frame.paragraphs[0]
            for value in values if isinstance(values, list) else [values]:
                run = p.add_run()
                run.text = value
                run.font.name = "Liberation Sans"
                run.font.size = Pt(size)
                run.font.bold = bold
                run.font.color.rgb = RGBColor.from_string(color)

        text(
            0.75, 0.61, 4, 0.42, "MECG   /   W27", 18, "FFFFFF" if not i else navy, True
        )
        text(
            8.23,
            0.63,
            4.6,
            0.52,
            "SYNTHETIC EXAMPLE   •   DO NOT SEND",
            14,
            orange if not i else ink,
            True,
        )
        box(0.75, 1.25, 11.84, 0.025, "42617D" if not i else pale)
        if not i:
            text(0.75, 2.04, 11.8, 0.54, packet, 26, orange, True)
            text(
                0.75, 2.82, 11.8, 1.92, ["[CLIENT ", "COM", "PANY]"], 48, "FFFFFF", True
            )
            text(
                0.75,
                4.64,
                11.8,
                0.57,
                "Student-run consulting at the University of Michigan",
                21,
                pale,
            )
        else:
            text(0.75, 2.04, 11.8, 0.71, "Packet verification", 34, navy, True)
            text(
                0.75,
                3.04,
                11.5,
                1.6,
                "This test file checks whether the sender and company name survive the PDF export. It contains no client work or prospect information.",
                25,
                ink,
            )
        box(0.75, 5.8, 11.84, 0.025, "42617D" if not i else pale)
        text(
            0.75,
            6.17,
            6,
            0.5,
            ["[NA", "ME]", "   /   ", "[TI", "TLE]"],
            18,
            "FFFFFF" if not i else navy,
            True,
        )
        text(
            8.23,
            6.17,
            4.9,
            0.52,
            ["[email]", "@umich.edu"],
            18,
            "FFFFFF" if not i else navy,
        )
    deck.save(str(path))


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    args = parser.parse_args()
    root = args.directory.resolve()
    root.mkdir(parents=True, exist_ok=True)
    for i, company in enumerate(["Juniper Robotics", "Lakeview Components"]):
        source = root / ("template-" + str(i) + ".pptx")
        make_deck(source, PACKETS[i])
        file = render(source, root, company, SENDER, PACKETS[i], True)
        assert validate_pdf(file, company, SENDER, PACKETS[i]) == 2
        for wrong in [company + "s", company[:-1], company.lower()]:
            try:
                validate_pdf(file, wrong, SENDER, PACKETS[i])
                raise AssertionError("Accepted misspelled company")
            except ValueError:
                pass
    settings = {
        "out": str(root / "batch"),
        "templates": {
            p: str(root / ("template-" + str(i) + ".pptx"))
            for i, p in enumerate(PACKETS)
        },
        "sender": SENDER,
    }
    entries = [
        {
            "id": "sample-00" + str(i + 1),
            "version": 1,
            "company": name,
            "packet": PACKETS[i],
        }
        for i, name in enumerate(["Juniper Robotics", "Lakeview Components"])
    ]
    jobs = {"format": "mecg-w27-packets-v1", "companies": entries}
    for malformed in [
        [entries[0], entries[0]],
        [entries[0], {**entries[1], "company": "[MISSING]"}],
        [{**entries[0], "address": "rejected"}],
    ]:
        try:
            batch({**jobs, "companies": malformed}, settings, synthetic=True)
            raise AssertionError("Accepted invalid order")
        except ValueError:
            assert not (root / "batch").exists()
    assert batch(jobs, settings, synthetic=True) == 2
    assert len(list((root / "batch").glob("*.pdf"))) == 2
    assert len(list((root / "batch").glob("*.pdf.json"))) == 2
    assert (root / "batch" / "packet-order.json").is_file()
    print("Batch verified. Invalid orders leave no partial packet set.")
    sender = " ".join([SENDER[k] for k in ("name", "title", "email")])
    for text in ["[CLIENT COMPANY]", "[NAME]", "[TITLE]", "[NOT REPLACED]", "[]"]:
        try:
            check_text(["Test Company " + sender, text, sender], "Test Company", SENDER)
            raise AssertionError("An unresolved token passed the packet check.")
        except ValueError:
            pass
    print(
        "T19 synthetic checks passed. Two editable decks, two PDFs, two independent text readers, three spelling mismatches per packet and five unresolved token variants."
    )


if __name__ == "__main__":
    main()
