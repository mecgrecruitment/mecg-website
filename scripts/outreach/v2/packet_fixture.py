"""Synthetic packet mechanics for T18 and T19. These are not MECG sales materials."""

import argparse
import os
from pathlib import Path

from packet import (
    PACKETS,
    TOKENS,
    check_text,
    convert,
    fill_paragraph,
    finish,
    paragraphs,
    render,
    validate_pdf,
)
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.util import Inches, Pt

# The registered address of the synthetic VP in synthetic.ts.
SIGNER = {
    "name": "Sample Sender",
    "title": "VP of Consulting",
    "email": "test-only-10000000-0000-4000-8000-000000000003@umich.edu",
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
                0.75, 2.82, 11.8, 1.92, "Engineers who build what your team needs", 40, "FFFFFF", True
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
                "This test file checks whether the signer survives the PDF export. It contains no client work or prospect information.",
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
            0.75,
            6.7,
            11.8,
            0.52,
            ["[email]", "@umich.edu"],
            16,
            "FFFFFF" if not i else navy,
        )
    deck.save(str(path))


def make_unfinished(template, folder):
    """A cover filled in, and a last page that still says [NAME], [TITLE]."""
    folder.mkdir()
    deck = Presentation(str(template))
    for p in paragraphs(deck.slides[0]):
        fill_paragraph(p, dict(zip(TOKENS, SIGNER.values())))
    deck.save(str(folder / "packet.pptx"))
    convert(folder / "packet.pptx", folder)
    try:
        validate_pdf(folder / "packet.pdf", SIGNER, PACKETS[0])
        raise AssertionError("Accepted a last page with blanks")
    except ValueError:
        pass


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    args = parser.parse_args()
    root = args.directory.resolve()
    root.mkdir(parents=True, exist_ok=True)
    for i, packet in enumerate(PACKETS):
        source = root / ("template-" + str(i) + ".pptx")
        make_deck(source, packet)
        file = render(source, root, SIGNER, packet, True)
        assert validate_pdf(file, SIGNER, packet) == 2
        for key in SIGNER:
            try:
                validate_pdf(file, {**SIGNER, key: "x" + SIGNER[key]}, packet)
                raise AssertionError("Accepted the wrong signer " + key)
            except ValueError:
                pass
        try:
            validate_pdf(file, SIGNER, PACKETS[1 - i])
            raise AssertionError("Accepted the other packet")
        except ValueError:
            pass
        # A finished PDF goes through the same checks and gets the same manifest.
        again = finish(file, source, root / ("finished-" + str(i)), SIGNER, packet, True)
        assert again.read_bytes() == file.read_bytes()
    make_unfinished(root / "template-0.pptx", root / "unfinished")
    signer = " ".join(SIGNER.values())
    good = ["Overview " + signer, "Work", "Contact " + signer]
    check_text(good, SIGNER)
    bad = [
        [good[0] + " " + token, *good[1:]]
        for token in ("[CLIENT COMPANY]", "[NAME]", "[TITLE]", "[NOT REPLACED]", "[]")
    ]
    # The last page of an unfinished copy, and a cover that lost its company.
    bad.append([*good[:2], "Contact [NAME], [TITLE]"])
    bad.append([*good[:2], good[2] + " [NAME], [TITLE]"])
    bad.append(["Prepared for " + good[0], *good[1:]])
    for pages in bad:
        try:
            check_text(pages, SIGNER)
            raise AssertionError("An unfinished packet passed: " + str(pages))
        except ValueError:
            pass
    print(
        "T19 synthetic checks passed. Two decks, two PDFs, two independent text readers, wrong signers, the wrong packet, a finished PDF and eight unfinished covers or last pages."
    )


if __name__ == "__main__":
    main()
