# osho_books

## Osho Books app

This repository is also a small phone app (a PWA) for browsing and reading the PDFs.
It has four tabs at the bottom:

- **Books**: all books in groups (Zen, Tao, Tantra, Sufis…). Open a book to read it, mark it Reading/Finished, star it, save it for offline reading, or move it to another group. "Manage groups" lets you add, rename and remove groups.
- **Audio**: your own audio files, in the same groups as the books. Add files to a group, or add a whole folder and each folder becomes a group. Files are copied into the app on your phone (IndexedDB), are never uploaded to this repository, and play offline with speed, skip, resume and lock-screen controls.
- **Keywords**: themes such as Meditation, Love, Death or No-Mind, each with the books tagged with it. You can add your own keywords and tag books from the book screen.
- **Teachings**: short plain-language summaries of core teachings with a practice to try and books to read next, plus your own notes.

Your groups, tags, notes and reading status are saved on your phone. Use the ⋯ menu to back them up. The backup does not include audio files.

### Where it lives

GitHub Pages serves the `master` branch, so every push to `master` updates the app at
`https://samymity.github.io/osho_books/`.

### Install it on your phone

- **Android (Chrome)**: open the link, tap **Install** at the top (or ⋮ menu → *Install app*).
- **iPhone (Safari)**: open the link, tap **Share** → **Add to Home Screen** → **Add**.

### Adding books

Add the PDF to the repository root, run `python3 scripts/build_catalog.py`, and push both the PDF
and the updated `data/books.json`. Edit the rules at the top of that script to change its default group or keywords.
After changing the app's code, bump `VERSION` in `sw.js` so phones pick up the new version.

### Reading a book by chapter

Every Osho book in the repository (206 of them) can be read chapter by chapter inside the app
(contents page, chapter titles, adjustable text size, remembers where you stopped). To add a new book:

    python3 scripts/extract_chapters.py "Book Name.pdf"
    python3 scripts/auto_parts.py
    python3 scripts/build_catalog.py

This needs `pdftotext` (poppler-utils) and works for PDFs laid out as "CHAPTER n" + title + date, or
"Chapter #n" + title. *Ta Hui* does not split yet, and a few letter and joke collections come out as one
long chapter.

`scripts/auto_parts.py` writes a simple map for every book without a hand-written one: it cuts each talk
at its questions and sutras (or every few paragraphs), uses the question as the part title and the first
line of the answer as its gist, and marks the file `"auto": true`. It also writes `data/parts.json`, the
titles and gists of every part of every book, which Search uses.

### Book map

`data/chapters/<book>.map.json` (optional) splits each chapter into named parts: `at` is the index of the
block where a part starts, with a title and a one-line gist, plus a key idea per chapter and one line for
the whole book. The contents page then shows a collapsible tree, and the reader shows part headings
and a jump menu. *The Empty Boat* has one (168 parts across 10 chapters).

### Seeing the whole book

The contents page of The Empty Boat offers three ways to view it:

- **Tree**: chapters and their parts.
- **River map**: the whole book drawn as one river journey, with a stop for each talk and the key idea of each one.
- **Themes**: a grid showing which of ten ideas each chapter takes up. Tap a theme to read only the parts about it.

It also has four reading modes:

- **Quick cards**: swipe through all 168 parts, one idea per card.
- **Stories**: only the parables and jokes.
- **Sutras**: Chuang Tzu's verses on their own, each with a link to Osho's commentary.
- **Daily**: one part a day, with a reflection question and a place to write an answer.

Themes, stories and questions are stored in `data/chapters/<id>.map.json`.

### Mapped books and connections

Four books have a hand-written map: The Empty Boat, No Water No Moon, Hsin Hsin Ming and Tantra: The Supreme Understanding. Each one has a `data/chapters/<id>.json` (made by `scripts/extract_chapters.py`) and a hand-written `<id>.map.json`, which holds parts, gists, themes, stories and questions.

The themes use one shared set of ids, listed in `data/themes.json`. The **Connections map** (`#/connections`) uses those ids to link the books.

The app also has **Search** (`#/search/<word>`), which matches the parts of every book and the full text of hand-mapped books, a **Today's idea** card, and **Listen** mode in the reader, which uses the phone's own text-to-speech. Listen reads in English or Hindi, with a choice of voice, speed (0.6× to 2×) and paragraph skipping. Hindi is translated paragraph by paragraph as it reads (Google's free web translator, with Chrome's built-in translator as fallback), so it needs internet. The reader also has an **English / हिंदी / Both** switch that shows the chapter text itself in Hindi; translations are saved on the phone (Cache Storage), so a chapter read once opens in Hindi instantly and offline.
