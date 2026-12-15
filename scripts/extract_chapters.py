#!/usr/bin/env python3
"""Split one book's PDF into chapters for the in-app reader.

Usage:  python3 scripts/extract_chapters.py "The Empty Boat.pdf"
Needs pdftotext (poppler-utils). Writes data/chapters/<book-id>.json, then run
scripts/build_catalog.py so the app shows "Read by chapter" for that book.

It works for the usual layout of these PDFs: "CHAPTER n", the chapter title,
the date line, then the talk, with a running header and page numbers on each page.
"""
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from build_catalog import clean_title, slug  # noqa: E402

WRAP_WIDTH = 86  # lines shorter than this that end a sentence end a paragraph
END_PUNCT = tuple(".?!:;’”\"')–—")


def is_upper_line(s):
    letters = [c for c in s if c.isalpha()]
    return len(letters) >= 3 and all(not c.islower() for c in letters)


def to_blocks(lines):
    """Join hard-wrapped lines into paragraphs; keep all-caps sutra lines as verse."""
    blocks, para, verse = [], [], []

    def flush_para():
        if para:
            text = " ".join(para)
            text = re.sub(r"(\w)- (\w)", r"\1-\2", text)
            text = re.sub(r"(^|[\s(–—])”", r"\1“", text)  # PDFs use ” for opening quotes too
            blocks.append({"type": "p", "text": re.sub(r"\s{2,}", " ", text).strip()})
            para.clear()

    def flush_verse():
        if verse:
            blocks.append({"type": "sutra", "lines": verse.copy()})
            verse.clear()

    for ln in lines:
        if is_upper_line(ln) and not para:
            verse.append(ln)
            continue
        flush_verse()
        para.append(ln)
        if len(ln) < WRAP_WIDTH and ln.rstrip().endswith(END_PUNCT):
            flush_para()
    flush_para()
    flush_verse()
    return blocks


def main(pdf):
    stem = os.path.basename(pdf)[:-4]
    title = clean_title(stem)
    raw = subprocess.run(["pdftotext", "-enc", "UTF-8", os.path.join(ROOT, pdf), "-"],
                         capture_output=True, text=True, check=True).stdout
    lines = [l.replace("\f", "").rstrip() for l in raw.splitlines()]

    header_re = re.compile(r"^CHAPTER \d+\.\s")
    junk = {stem.strip(), title.strip(), "Osho"}
    starts = [i for i, l in enumerate(lines) if re.fullmatch(r"CHAPTER \d+", l.strip())]
    if not starts:
        # Second layout: "Chapter #n" then "Chapter title: ..." (Dhammapada, Yoga, Bodhidharma...)
        starts = [i for i, l in enumerate(lines) if re.fullmatch(r"Chapter #\d+", l.strip())]
        full_title = next((l.strip() for l in lines if l.strip()), "")
        if full_title:
            junk.add(full_title)
    if not starts:
        # Third layout (Ta Hui): only a running header "Chapter n - Title" on every page.
        # The first header of each n starts that chapter; the rest are page furniture.
        run_re = re.compile(r"^\s*Chapter (\d+) - (.+?)\s*$")
        seen, fixed = set(), []
        for l in lines:
            m = run_re.match(l)
            if m:
                if m.group(1) not in seen:
                    seen.add(m.group(1))
                    fixed.append("CHAPTER " + m.group(1))  # the page repeats the title below
                continue
            if re.fullmatch(r"\s*Osho - .*", l) or re.fullmatch(r"\s*\d+\s*", l):
                continue
            fixed.append(l)
        lines = fixed
        starts = [i for i, l in enumerate(lines) if re.fullmatch(r"CHAPTER \d+", l.strip())]
    if not starts:
        sys.exit("No 'CHAPTER n' or 'Chapter #n' headings found; this PDF needs a different splitter.")

    intro = [l for l in lines[:starts[0]] if l.strip()]
    chapters = []
    for idx, s in enumerate(starts):
        end = starts[idx + 1] if idx + 1 < len(starts) else len(lines)
        body = [l.strip() for l in lines[s + 1:end]]
        body = [l for l in body if l]
        if not body:
            print(f"  skipped chapter {idx + 1}: no text in the PDF")
            continue
        ch_title, date = re.sub(r"^Chapter title:\s*", "", body[0]), ""
        rest = body[1:]
        date_re = r"^\d{1,2} [A-Z][a-z]+ (19|20)\d\d\b"
        # Titles can wrap onto the next line(s) before the date line.
        # Only join when a date line follows soon, so body text never ends up in the title.
        dated = any(re.match(date_re, l) for l in rest[:4])
        while dated and rest and not re.match(date_re, rest[0]) and len(rest[0]) < 80 and (
                not ch_title.strip() or re.search(r"([,:;\-–]|\b(and|the|of))$", ch_title.rstrip())
                or rest[0][:1].islower()):
            ch_title = (ch_title.strip() + " " + rest[0]).strip()
            rest = rest[1:]
        if rest and re.match(date_re, rest[0]) and len(rest[0]) < 80:
            date, rest = rest[0], rest[1:]
        ch_title = ch_title.strip().rstrip(",;:–-").strip() or f"Talk {len(chapters) + 1}"
        clean = [l for l in rest
                 if not l.isdigit() and l not in junk and not header_re.match(l)]
        blocks = to_blocks(clean)
        if not blocks:
            print(f"  skipped chapter {idx + 1} ({ch_title}): no text in the PDF")
            continue
        words = sum(len(b.get("text", " ".join(b.get("lines", []))).split()) for b in blocks)
        chapters.append({
            "n": len(chapters) + 1,
            "title": ch_title.replace("’", "'"),
            "date": date,
            "minutes": max(1, round(words / 200)),
            "blocks": blocks,
        })

    out = {"book": slug(stem), "title": title, "about": " · ".join(intro[1:3]), "chapters": chapters}
    os.makedirs(os.path.join(ROOT, "data", "chapters"), exist_ok=True)
    path = os.path.join(ROOT, "data", "chapters", slug(stem) + ".json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{title}: {len(chapters)} chapters -> {os.path.relpath(path, ROOT)}")
    for c in chapters:
        print(f"  {c['n']:>2}. {c['title']}  ({c['minutes']} min, {len(c['blocks'])} blocks)")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
