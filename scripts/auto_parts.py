#!/usr/bin/env python3
"""Write a simple book map (data/chapters/<id>.map.json) for every book that
has chapters but no hand-written map.

Each chapter is cut into parts at the places Osho's talks naturally turn:
  - a question from a listener ("Question 3 ..." / "The third question:")
  - a sutra (verse) block that opens a new commentary
Talks with neither are cut every few paragraphs.

A part's title is the question (or the sutra's first line, or the opening
sentence); its gist is the first sentence of what follows. Hand maps are
marked by not having "auto": true and are never touched.

It also writes data/parts.json: every part title and gist of every book, so
the app can search parts across the whole library without downloading the
full text of each book.

Usage: python3 scripts/auto_parts.py
"""
import glob
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CH = os.path.join(ROOT, "data", "chapters")

Q_RE = re.compile(r"^Question\s+\d+\s*[:.\-]?\s*", re.I)
NTH_RE = re.compile(r"^The\s+(\w+|last)\s+question\s*[:.]?\s*", re.I)
SALUTE_RE = re.compile(
    r"^((MY\s+)?BELOVED\s+(OSHO|MASTER|BHAGWAN)|DEAR\s+(OSHO|MASTER|BHAGWAN)|OSHO|BHAGWAN|MASTER)\s*[,.:!\-]*\s*", re.I)

PROPER = ["Osho", "Buddha", "Buddhas", "Jesus", "Christ", "God", "Zen", "Tao", "Krishna", "Mahavira",
          "Lao Tzu", "Chuang Tzu", "Patanjali", "Kabir", "Nanak", "Meera", "Sufi", "Sufis", "Hindu",
          "Hindus", "Jain", "Jains", "Christian", "Christians", "Christianity", "India", "Indian",
          "America", "American", "Bhagwan", "Mulla Nasrudin", "Nasrudin", "Gurdjieff", "Socrates",
          "Tantra", "Yoga", "Sannyas", "Bodhidharma", "Rinzai", "Bankei", "Hui Neng", "Ramana",
          "Ramakrishna", "Vivekananda", "Gandhi", "Freud", "Jung", "Marx", "Nietzsche", "Moses",
          "Mohammed", "Gita", "Bible", "Upanishads", "Vedas", "Dhammapada", "Ananda", "Sariputta",
          "Shiva", "Devi", "Atisha", "Tilopa", "Naropa", "Saraha", "Heraclitus", "Pythagoras",
          "Zarathustra", "Rajneesh", "Pune", "Poona", "Bombay", "Europe", "German", "Germany",
          "English", "Sanskrit", "Hindi", "Japan", "Japanese", "China", "Chinese", "Tibet", "Tibetan",
          "Sunday", "Monday", "Friday", "OK", "I'm", "I've", "I'll", "I'd", "Mahakashyap",
          "Kashyap", "Lin Chi", "Ikkyu", "Basho", "Rumi", "Mansoor", "Ma", "Swami"]
PROPER_RE = re.compile(r"\b(" + "|".join(re.escape(p.lower()) for p in sorted(PROPER, key=len, reverse=True)) + r")\b")
PROPER_MAP = {p.lower(): p for p in PROPER}

ORD = {"first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5, "sixth": 6, "seventh": 7,
       "eighth": 8, "ninth": 9, "tenth": 10}


def upper_ratio(s):
    letters = [c for c in s if c.isalpha()]
    return sum(c.isupper() for c in letters) / len(letters) if letters else 0


def sentence_case(s):
    s = s.lower()
    s = re.sub(r"(^|[.!?]\s+|[\"“]\s*)([a-z])", lambda m: m.group(1) + m.group(2).upper(), s)
    s = re.sub(r"\bi\b", "I", s)
    s = PROPER_RE.sub(lambda m: PROPER_MAP[m.group(1)], s)
    return s


def fix_case(s):
    """Talks often shout the first words of a reply. Calm whole-caps text and
    leading caps runs down to sentence case."""
    s = s.strip()
    if upper_ratio(s) > 0.6:
        return sentence_case(s)
    m = re.match(r"^((?:[A-Z][A-Z'’\-]*[\s,;:]+){2,})(?=[a-z])", s)
    if m:
        head = sentence_case(m.group(1))
        s = head + s[len(m.group(1)):]
    return s


def first_sentence(s, limit):
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"^(my\s+)?(beloved|dear)\s[^.!?]{0,40}[.!?]+\s*", "", s, flags=re.I) or s
    m = re.match(r"^(.+?[.!?])(\s|$)", s)
    out = m.group(1) if m and len(m.group(1)) >= 25 else s
    return clip(out, limit)


def clip(s, limit):
    s = s.strip().strip('"“”').strip()
    if len(s) <= limit:
        return s
    cut = s[:limit].rsplit(" ", 1)[0].rstrip(",;:-–— ")
    return cut + "…"


def block_text(b):
    return b["text"] if b["type"] == "p" else " ".join(b["lines"])


def is_question(b):
    if b["type"] != "p":
        return None
    t = b["text"].strip()
    if Q_RE.match(t):
        return Q_RE.sub("", t)
    if NTH_RE.match(t):
        rest = NTH_RE.sub("", t)
        return rest  # may be empty: "The first question:" with the question in the next block
    return None


CH_MARK_RE = re.compile(r"^chapter\s+\d+\.?$", re.I)


def opening_line(blocks, start):
    for b in blocks[start:start + 6]:
        if b["type"] == "p" and len(b["text"].strip()) >= 25:
            return first_sentence(fix_case(b["text"]), 90)
    return ""


GREET_RE = re.compile(r"^(my\s+)?(beloved|dear)\b|^(friends|my friends)\b|bodhisattvas\W*$", re.I)


def is_greeting(t):
    return len(t) < 70 and bool(GREET_RE.search(t.strip()))


def answer_gist(blocks, start):
    for b in blocks[start:start + 6]:
        if b["type"] != "p":
            continue
        if is_question(b) is not None:
            continue
        t = b["text"].strip()
        if len(t) < 30 or upper_ratio(t) > 0.6 or is_greeting(t):
            continue
        return first_sentence(fix_case(t), 170)
    return ""


def split_chapter(blocks):
    """Return list of (at, title, gist)."""
    n = len(blocks)
    starts = []  # (at, kind, title_source_index)
    i = 0
    while i < n:
        b = blocks[i]
        q = is_question(b)
        if q is not None:
            at = i
            text = q
            j = i + 1
            # "The first question:" followed by "Question 1 ..." -> one part
            if not text.strip() and j < n and is_question(blocks[j]) is not None:
                text = is_question(blocks[j])
                j += 1
            # the question can run over several shouted blocks
            while not text.strip() and j < n and blocks[j]["type"] == "p":
                text = blocks[j]["text"]
                j += 1
            starts.append((at, "q", text, j))
            i = j
            continue
        if b["type"] == "sutra":
            j = i
            while j < n and blocks[j]["type"] == "sutra":
                j += 1
            text = " ".join(b["lines"]).strip()
            if CH_MARK_RE.match(text):
                # a stray "CHAPTER 1." page mark: in letter books it divides letters
                starts.append((i, "l", opening_line(blocks, j), j))
            else:
                starts.append((i, "s", text, j))
            i = j
            continue
        if re.match(r"^\[(A|An)\s", b["text"]) and len(b["text"]) > 30:
            # darshan diaries: each visitor is introduced in [brackets]
            starts.append((i, "b", b["text"].split("]")[0].lstrip("["), i))
            i += 1
            continue
        i += 1

    # Sutras inside a running commentary are quotations, not turns: keep a
    # sutra as a cut only at the start or when the part before it is long.
    kept = []
    seen = set()
    for s in starts:
        if s[1] == "s":
            k = re.sub(r"\W+", " ", s[2].lower()).strip()[:40]
            if k in seen:
                continue  # the verse quoted again while commenting on it
            seen.add(k)
        if s[1] in "slb" and kept:
            prev = kept[-1][0]
            if s[0] - prev < 6:
                continue
        if s[1] in "slb" and not kept and s[0] > 0 and s[0] < 6:
            s = (0,) + s[1:]
        kept.append(s)

    parts = []
    if not kept or kept[0][0] > 3:
        # an opening talk before the first question/sutra, or a talk with neither
        first_end = kept[0][0] if kept else n
        parts.extend(chunk(blocks, 0, first_end))
    elif kept[0][0] > 0:
        kept[0] = (0,) + kept[0][1:]
    for s in kept:
        at, kind, src, after = s
        src = re.sub(r"^chapter\s+\d+\.?\s*", "", src, flags=re.I)
        src = SALUTE_RE.sub("", fix_case(src)).strip()
        src = SALUTE_RE.sub("", src).strip()
        title = clip(src[:1].upper() + src[1:], 90) if src else ("A question" if kind == "q" else "The sutra")
        gist_from = after
        if kind == "l":
            gist_from = after + 1 + next((k for k, b in enumerate(blocks[after:after + 6]) if b["type"] == "p" and len(b["text"]) >= 25), 0)
        if kind == "b":
            gist_from = at + 1
        parts.append((at, title, answer_gist(blocks, gist_from)))
    parts.sort(key=lambda p: p[0])
    # drop empty duplicates at the same block
    out = []
    for p in parts:
        if out and p[0] == out[-1][0]:
            continue
        out.append(p)
    return out


def chunk(blocks, a, z):
    """Cut a plain stretch of talk into parts of about 9 paragraphs."""
    paras = [i for i in range(a, z) if blocks[i]["type"] == "p" and len(blocks[i]["text"]) > 40]
    if not paras:
        return [(a, "Opening", "")] if z > a else []
    size = max(1, len(paras))
    groups = max(1, round(size / 9))
    per = size / groups
    out = []
    for g in range(groups):
        idx = paras[int(g * per)]
        at = a if g == 0 else idx
        t = fix_case(blocks[idx]["text"])
        title = first_sentence(t, 90)
        rest = t[len(re.match(r"^(.+?[.!?])(\s|$)", t).group(1)) if re.match(r"^(.+?[.!?])(\s|$)", t) else len(t):]
        gist = first_sentence(rest, 170) if len(rest.strip()) > 30 else ""
        if not gist:
            nxt = [p for p in paras if p > idx][:1]
            gist = first_sentence(fix_case(blocks[nxt[0]]["text"]), 170) if nxt else ""
        out.append((at, title, gist))
    return out


def chapter_key(blocks, parts):
    for b in blocks[:8]:
        if b["type"] == "p" and is_question(b) is None and len(b["text"]) > 60 and upper_ratio(b["text"]) < 0.6 and not is_greeting(b["text"]):
            return first_sentence(fix_case(b["text"]), 150)
    return parts[0][2] if parts else ""


def main():
    index = []
    made = 0
    for path in sorted(glob.glob(os.path.join(CH, "*.json"))):
        if path.endswith(".map.json"):
            continue
        bid = os.path.basename(path)[:-5]
        mpath = os.path.join(CH, bid + ".map.json")
        hand = False
        if os.path.exists(mpath):
            with open(mpath) as f:
                old = json.load(f)
            hand = not old.get("auto")
        with open(path) as f:
            d = json.load(f)
        if hand:
            m = old
        else:
            chs = []
            for c in d["chapters"]:
                parts = split_chapter(c["blocks"])
                chs.append({"n": c["n"], "key": chapter_key(c["blocks"], parts),
                            "sections": [{"at": at, "title": t, "gist": g} for at, t, g in parts]})
            m = {"book": bid, "auto": True, "chapters": chs}
            with open(mpath, "w") as f:
                json.dump(m, f, ensure_ascii=False, separators=(",", ":"))
            made += 1
        index.append([bid, 0 if hand else 1, [[c["n"], [[s["title"], s["gist"]] for s in c.get("sections", [])]] for c in m["chapters"]]])
    with open(os.path.join(ROOT, "data", "parts.json"), "w") as f:
        json.dump(index, f, ensure_ascii=False, separators=(",", ":"))
    print("auto maps written:", made, "books indexed:", len(index))


if __name__ == "__main__":
    main()
