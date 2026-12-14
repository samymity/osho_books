#!/usr/bin/env python3
"""Build data/books.json from the PDF files in the repository root.

Run it after adding or removing PDFs:  python3 scripts/build_catalog.py
The groups and keywords below are only defaults:
in the app you can move any book to another group or make your own groups.
"""
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

GROUPS = [
    {"id": "zen", "name": "Zen Masters", "color": "#3f6e5a"},
    {"id": "tao", "name": "Tao & Chuang Tzu", "color": "#4a6b8a"},
    {"id": "buddha", "name": "Buddha & Dhammapada", "color": "#b07a24"},
    {"id": "tantra", "name": "Tantra", "color": "#a33b3b"},
    {"id": "indian", "name": "Yoga, Upanishads & Gita", "color": "#c2622d"},
    {"id": "sufi", "name": "Sufis, Kabir & Nanak", "color": "#6b4a8a"},
    {"id": "west", "name": "Jesus & Western Mystics", "color": "#2f5d7c"},
    {"id": "talks", "name": "Talks & Answers", "color": "#7a5c3e"},
    {"id": "early", "name": "Early Talks & Letters", "color": "#8a7a3a"},
    {"id": "life", "name": "Life, Society & Rebellion", "color": "#8a3a5c"},
    {"id": "other", "name": "Other Books", "color": "#5a5a5a"},
]

# Clean titles for file names that are abbreviated or squashed together.
TITLE_OVERRIDES = {
    "A 20Cup of Tea": "A Cup of Tea",
    "The 99Names of Nothingness": "The 99 Names of Nothingness",
    "Osho-TheGreatZenMasterTaHui": "The Great Zen Master Ta Hui",
    "For Madmen Only(Price of Admission. Your Mind": "For Madmen Only (Price of Admission: Your Mind)",
    "God Is  Not For Sale": "God Is Not for Sale",
    "Ecstasy-The Forgotten Language": "Ecstasy: The Forgotten Language",
    "Krishna The Man and His Philosophy": "Krishna: The Man and His Philosophy",
    "From Unconciousness to Consciousness": "From Unconsciousness to Consciousness",
    "Scrawny to Brawny_ The Complete Guide to Building Muscle the Natural Way ( PDFDrive.com )":
        "Scrawny to Brawny: The Complete Guide to Building Muscle the Natural Way",
}

# (pattern, group) checked in order; the first match wins. Default: talks.
GROUP_RULES = [
    (r"scrawny", "other"),
    (r"^yoga\d", "indian"),
    (r"dhammapad|discipline of transcendence", "buddha"),
    (r"tantra|from sex to", "tantra"),
    (r"zen|bodhidharma|dogen|hyakujo|kyozan|nansen|yakusan|ta ?hui|hsin hsin|"
     r"no water, no moon|returning to the source|walk without feet|this, this|"
     r"sun rises in the evening|buddha disease|no mind|nirvana|snap your fingers|"
     r"upset the sutra|this very body|the search|white lotus|take it easy|"
     r"don't bite my finger", "zen"),
    (r"tao|empty boat|when the shoe fits|secret of secrets", "tao"),
    (r"mahageeta|krishna|vedanta|i am that|that art thou|ultimate alchemy|"
     r"finger pointing|supreme doctrine|heartbeat of the absolute", "indian"),
    (r"sufi|unio mystica|wisdom of the sands|just like that|until you die|"
     r"^the secret$|perfect master|the guest|great secret|^the revolution$|"
     r"ecstasy|true name", "sufi"),
    (r"come follow|i say unto you|mustard seed|theologia|messiah|zarathustra|"
     r"guida spirituale", "west"),
    (r"cup of tea|seeds of wisdom|early talks|dimensions beyond|long the short|"
     r"perfect way|inner journey|eternal quest", "early"),
    (r"glimpses|books i have loved|jokes|socrates|education|gandhians|rebel", "life"),
]

KEYWORDS = [
    {"id": "meditation", "name": "Meditation",
     "about": "Not concentration or effort, but a relaxed state of no-doing in which you simply watch."},
    {"id": "awareness", "name": "Awareness",
     "about": "Being a witness to the body, the mind and the emotions, without judging or identifying."},
    {"id": "love", "name": "Love",
     "about": "Love as sharing and freedom rather than possession, need or jealousy."},
    {"id": "death", "name": "Death",
     "about": "Seeing death as the climax of life, and learning to die to each moment to live fully."},
    {"id": "ego", "name": "Ego",
     "about": "The false self built from comparison and others' opinions, which dissolves in awareness."},
    {"id": "no-mind", "name": "No-Mind",
     "about": "The state between and beyond thoughts: Zen's direct pointing to your own nature."},
    {"id": "enlightenment", "name": "Enlightenment",
     "about": "Not an achievement but a recognition of what you already are."},
    {"id": "freedom", "name": "Freedom",
     "about": "Freedom from conditioning, belief and borrowed knowledge, not only freedom of action."},
    {"id": "rebellion", "name": "Rebellion",
     "about": "The individual rebel who transforms himself, as opposed to the political revolutionary."},
    {"id": "celebration", "name": "Celebration",
     "about": "Laughter, dance and playfulness as doors to the divine, not obstacles to it."},
    {"id": "let-go", "name": "Let-go",
     "about": "Relaxing with life, floating with the river instead of pushing it: the Tao of effortlessness."},
    {"id": "emptiness", "name": "Emptiness",
     "about": "Nothingness as spaciousness and freshness, the empty boat that nobody can be angry at."},
    {"id": "silence", "name": "Silence",
     "about": "Inner silence as the ground from which truth, love and creativity arise."},
    {"id": "energy", "name": "Sex & Energy",
     "about": "Transforming sexual energy into love and consciousness rather than repressing it."},
    {"id": "devotion", "name": "Devotion & Prayer",
     "about": "The path of the heart: surrender, prayer and longing for the beloved."},
    {"id": "esoteric", "name": "Esoteric",
     "about": "Kundalini, chakras, subtle bodies and the hidden science of inner growth."},
    {"id": "here-now", "name": "Here & Now",
     "about": "Living this moment totally, without past or future."},
    {"id": "zorba-buddha", "name": "Zorba the Buddha",
     "about": "The new human who enjoys the earth like Zorba and has the inner peace of the Buddha."},
    {"id": "questions", "name": "Questions & Answers",
     "about": "Talks in which Osho answers the questions of his listeners."},
    {"id": "education", "name": "Education & Society",
     "about": "Osho's views on schools, politics, religion as institution, and social conditioning."},
]

GROUP_KEYWORDS = {
    "zen": ["no-mind", "enlightenment", "emptiness"],
    "tao": ["let-go", "emptiness"],
    "buddha": ["awareness", "meditation"],
    "tantra": ["energy", "love", "meditation"],
    "indian": ["meditation", "awareness"],
    "sufi": ["love", "devotion"],
    "west": ["love", "devotion"],
    "talks": ["questions"],
    "early": ["meditation"],
    "life": ["education"],
    "other": [],
}

KEYWORD_RULES = [
    (r"death|dying|until you die|poisoned", "death"),
    (r"rebel|revolution", "rebellion"),
    (r"dance|hallelujah|jokes|zest|ecstasy|laugh|madm[ae]n|folly", "celebration"),
    (r"nothing|empty|no mind|zero|no book|nirvana", "emptiness"),
    (r"no mind|no-mind|without mind", "no-mind"),
    (r"esoteric|miraculous|hidden myster|secret|rainbow bridge", "esoteric"),
    (r"education|gandhians", "education"),
    (r"\bnow\b|this is it|\bhere\b|just like that|what is, is", "here-now"),
    (r"let go|take it easy|sit there|don't wobble|own way|drop the lot", "let-go"),
    (r"zarathustra|zorba", "zorba-buddha"),
    (r"sex|turn you on", "energy"),
    (r"silent|silence|sit there", "silence"),
    (r"love|beloved|heart", "love"),
    (r"freedom|bondage|free", "freedom"),
    (r"enlighten|buddha|light|lamp|transmission|awaken|wake up", "enlightenment"),
    (r"conscious|awareness|turning in|inner journey|search", "awareness"),
    (r"meditat|vigyan|samadhi|yoga|silent|sit", "meditation"),
    (r"ego|yourself|your own", "ego"),
    (r"god|prayer|devotion|mystica|sacred|hari om|om shantih", "devotion"),
]


def clean_title(stem):
    if stem in TITLE_OVERRIDES:
        return TITLE_OVERRIDES[stem]
    m = re.match(r"^DhammapadVol(\d+)$", stem)
    if m:
        return f"The Dhammapada: The Way of the Buddha, Vol {int(m.group(1))}"
    m = re.match(r"^Yoga(\d+)$", stem)
    if m:
        return f"Yoga: The Alpha and the Omega, Vol {int(m.group(1))}"
    t = stem
    t = re.sub(r"(?i)\s*,?\s*vol(?:ume)?\.?\s*0*(\d+)$", r", Vol \1", t)  # "vol1", ",Vol 02"
    t = re.sub(r"(?i)(\w)vol, Vol", r"\1, Vol", t)
    t = re.sub(r"(?<=[a-z])(?=, Vol)", "", t)
    t = re.sub(r"\.\s*(?=\S)", ": ", t, count=1) if re.search(r"\w\.\s?[A-Z]", t) else t
    t = re.sub(r",(?=\S)", ", ", t)
    t = re.sub(r"\bTo You\b", "to You", t)
    t = re.sub(r"\s{2,}", " ", t).strip()
    return t


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def main():
    files = sorted(f for f in os.listdir(ROOT) if f.lower().endswith(".pdf"))
    books = []
    for f in files:
        stem = f[:-4]
        title = clean_title(stem)
        low = title.lower()
        group = "talks"
        for pat, g in GROUP_RULES:
            if re.search(pat, low) or re.search(pat, stem.lower()):
                group = g
                break
        kws = list(GROUP_KEYWORDS.get(group, []))
        if group != "other":
            for pat, k in KEYWORD_RULES:
                if re.search(pat, low) and k not in kws:
                    kws.append(k)
        vol = re.search(r"Vol (\d+)$", title)
        has_chapters = os.path.exists(os.path.join(ROOT, "data", "chapters", slug(stem) + ".json"))
        map_kind = None
        map_path = os.path.join(ROOT, "data", "chapters", slug(stem) + ".map.json")
        if os.path.exists(map_path):
            try:
                with open(map_path, encoding="utf-8") as mf:
                    m = json.load(mf)
                map_kind = "auto" if isinstance(m, dict) and m.get("auto") else "hand"
            except (OSError, ValueError) as e:
                print(f"  skipped bad map {map_path}: {e}")
        books.append({
            "id": slug(stem),
            "chapters": has_chapters,
            "map": map_kind,
            "title": title,
            "file": f,
            "group": group,
            "keywords": kws,
            "size": os.path.getsize(os.path.join(ROOT, f)),
            "series": re.sub(r",? Vol \d+$", "", title) if vol else None,
            "vol": int(vol.group(1)) if vol else None,
        })

    def sort_key(b):
        t = re.sub(r"^(The|A|An) ", "", b["series"] or b["title"])
        return (t.lower(), b["vol"] or 0)

    books.sort(key=sort_key)
    out = {"groups": GROUPS, "keywords": KEYWORDS, "books": books}
    os.makedirs(os.path.join(ROOT, "data"), exist_ok=True)
    with open(os.path.join(ROOT, "data", "books.json"), "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)
    counts = {}
    for b in books:
        counts[b["group"]] = counts.get(b["group"], 0) + 1
    print(f"{len(books)} books written to data/books.json")
    for g in GROUPS:
        print(f"  {g['name']}: {counts.get(g['id'], 0)}")


if __name__ == "__main__":
    main()
