# osho_books

## Osho Books app

This repository is also a small phone app (a PWA) for browsing and reading the PDFs.
It has three tabs at the bottom:

- **Books**: all books in groups (Zen, Tao, Tantra, Sufis…). Open a book to read it, mark it Reading/Finished, star it, save it for offline reading, or move it to another group. "Manage groups" lets you add, rename and remove groups.
- **Keywords**: themes such as Meditation, Love, Death or No-Mind, each with the books tagged with it. You can add your own keywords and tag books from the book screen.
- **Teachings**: short plain-language summaries of core teachings with a practice to try and books to read next, plus your own notes.

Your groups, tags, notes and reading status are saved on your phone. Use the ⋯ menu to back them up.

### Publish it (one time)

1. On GitHub open **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Merge to `master`. The workflow in `.github/workflows/pages.yml` publishes the app to
   `https://samymity.github.io/osho_books/`.

### Install it on your phone

- **Android (Chrome)**: open the link, tap **Install** at the top (or ⋮ menu → *Install app*).
- **iPhone (Safari)**: open the link, tap **Share** → **Add to Home Screen** → **Add**.

### Adding books

Just add the PDF to the repository root and push. The deploy runs `scripts/build_catalog.py`,
which adds it to the catalog. Edit the rules at the top of that script to change its default group or keywords.
After changing the app's code, bump `VERSION` in `sw.js` so phones pick up the new version.

### Reading a book by chapter

*The Empty Boat* can be read chapter by chapter inside the app (contents page, chapter titles,
adjustable text size, remembers where you stopped). To do the same for another book:

    python3 scripts/extract_chapters.py "Book Name.pdf"
    python3 scripts/build_catalog.py

This needs `pdftotext` (poppler-utils) and works for PDFs laid out as "CHAPTER n" + title + date.
