#!/usr/bin/env python3
"""Copy the Google Sheet's lab list (the LabTable tab) into index.html.

index.html ships the list of labs (Lab Resources) as plain HTML, between the labs-list markers. It is
what visitors see first, and all they see without JavaScript or when Google can't be reached.
assets/js/sheet.js then reads the sheet and redraws the list when the sheet differs. So after
editing the LabTable tab, give Google a few minutes to republish it, run this, and commit index.html.

    python3 tools/sheet-to-home.py            read the published LabTable tab and rewrite the list
    python3 tools/sheet-to-home.py --check    only say whether index.html matches the sheet (exit 1 if not)
    python3 tools/sheet-to-home.py --csv F    use a CSV file instead (in the sheet: File > Download > CSV)

The tab's link is read from assets/js/sheet.js (LINKS.labs). The rules are sheet.js's: one row per
lab, columns found by their header names (Semester, Lab Code, Lab Name, Github Link, and pairs
Button 1 / Link 1, Button 2 / Link 2, ...); the sheet's order, grouped by semester; a row without a
name is skipped, a lab with no link at all is hidden, a button needs its words and its link; only
https:// links with a plain host name (LINK). The spaces, the link pattern and the way quotes are
read are sheet.js's, character for character, so the list written here is never redrawn there.
Exit codes: 0 done (or up to date), 1 --check found a difference, 2 an error."""
import csv
import html
import io
import re
import sys
import urllib.request
from pathlib import Path

sys.dont_write_bytecode = True
root = Path(__file__).resolve().parents[1]
START, END = "<!-- labs-list:start -->", "<!-- labs-list:end -->"
INDENT = " " * 10  # the list sits inside <div id="labs-list">, inside the Lab Resources card
# as in sheet.js: the characters taken as spaces, and the links that are used
SPACES = re.compile(r"[\x00-\x20\x7f\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+")
LINK = re.compile(r"https://[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*(?::[0-9]+)?(?:[/?#][^\x00-\x20\x7f\"<>]*)?")


def norm(s):
    return re.sub(r"[^a-z0-9]", "", str(s).lower())


def clean(s):
    return SPACES.sub(" ", str(s or "")).strip(" ")


def https(s):
    """an https:// link (LINK), or "" """
    s = clean(s)
    return s if LINK.fullmatch(s) else ""


def rows_of(text):
    """the CSV's rows (one byte order mark dropped, as sheet.js does)"""
    if text.startswith("\ufeff"):
        text = text[1:]
    return list(csv.reader(io.StringIO(text, newline="")))


def grouped(labs):
    """the labs in the page's order: by semester, the semesters in the order they first appear"""
    groups = {}
    for lab in labs:
        groups.setdefault(lab["semester"], []).append(lab)
    return groups


def read_labs(text):
    """the LabTable CSV -> [{semester, code, name, repo, buttons: [{label, link}]}] in the page's order,
    or None"""
    rows = rows_of(text)
    if not rows:
        return None
    head = [norm(h) for h in rows[0]]
    at = lambda name: head.index(name) if name in head else -1
    c_name, c_sem, c_code, c_repo = at("labname"), at("semester"), at("labcode"), at("githublink")
    if c_name < 0:
        return None
    pairs = []
    for i, h in enumerate(head):
        m = re.fullmatch(r"button([0-9]+)", h)
        if m and "link" + m.group(1) in head:
            pairs.append((int(m.group(1)), i, head.index("link" + m.group(1))))
    pairs.sort(key=lambda p: p[0])
    labs = []
    for r in rows[1:]:
        get = lambda i: clean(r[i]) if 0 <= i < len(r) else ""
        lab = {"semester": get(c_sem), "code": get(c_code), "name": get(c_name), "repo": https(get(c_repo)),
               "buttons": []}
        if not lab["name"]:
            continue
        for _, li, ki in pairs:
            label, link = get(li), https(get(ki))
            if label and link:
                lab["buttons"].append({"label": label, "link": link})
        if lab["repo"] or lab["buttons"]:
            labs.append(lab)
    return [lab for group in grouped(labs).values() for lab in group] or None


def hidden_labs(text):
    """the names of the rows that have a name but no link at all"""
    rows = rows_of(text)
    shown = {lab["name"] for lab in (read_labs(text) or [])}
    head = [norm(h) for h in rows[0]] if rows else []
    if "labname" not in head:
        return []
    i = head.index("labname")
    return [clean(r[i]) for r in rows[1:] if i < len(r) and clean(r[i]) and clean(r[i]) not in shown]


def render(labs):
    """the list as index.html holds it (sheet.js draws the same elements)"""
    groups = grouped(labs)
    e = lambda s: html.escape(s, quote=False)
    a = lambda s: html.escape(s, quote=True)
    out = []
    for sem, items in groups.items():
        if sem:
            out.append('<h3 class="home-semester" data-semester="%s">Semester %s</h3>' % (a(sem), e(sem)))
        out.append('<ul class="home-grid">')
        for lab in items:
            name = '<a href="%s">%s</a>' % (a(lab["repo"]), e(lab["name"])) if lab["repo"] else e(lab["name"])
            out.append('  <li class="home-item">')
            out.append('    <h4 class="home-name">%s</h4>' % name)
            if lab["code"]:
                out.append('    <p class="home-code">%s</p>' % e(lab["code"]))
            if lab["buttons"]:
                out.append('    <p class="home-links">')
                for b in lab["buttons"]:
                    out.append('      <a class="home-btn" href="%s">%s</a>' % (a(b["link"]), e(b["label"])))
                out.append("    </p>")
            out.append("  </li>")
        out.append("</ul>")
    return "\n".join(INDENT + line for line in out)


def link_from_sheet_js():
    js = (root / "assets" / "js" / "sheet.js").read_text(encoding="utf-8")
    m = re.search(r'\blabs:\s*"(https?://[^"]+)"', js)
    if not m:
        sys.exit("assets/js/sheet.js has no LINKS.labs link")
    return m.group(1)


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "sheet-to-home"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8")


def main(argv):
    check = "--check" in argv
    if "--csv" in argv:
        i = argv.index("--csv")
        if i + 1 >= len(argv):
            sys.exit(__doc__)
        try:
            text = Path(argv[i + 1]).read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as err:
            print("could not read %s: %s" % (argv[i + 1], err))
            return 2
        where = argv[i + 1]
    else:
        url = link_from_sheet_js()
        try:
            text = fetch(url)
        except Exception as err:
            print("could not read the sheet: %s" % err)
            return 2
        where = "the published LabTable tab"
    try:
        labs = read_labs(text)
    except csv.Error as err:
        print("%s could not be read as CSV: %s" % (where, err))
        return 2
    if not labs:
        print("%s has no usable row (is there a \"Lab Name\" column?): index.html is left as it is" % where)
        return 2

    index = root / "index.html"
    page = index.read_text(encoding="utf-8")
    if page.count(START) != 1 or page.count(END) != 1 or page.index(START) > page.index(END):
        print("index.html does not have exactly one labs-list start and end marker: nothing is written")
        return 2
    a = page.index(START) + len(START)
    b = page.index(END)
    fresh = page[:a] + "\n" + render(labs) + "\n" + INDENT + page[b:]

    sems = {}
    for lab in labs:
        sems[lab["semester"] or "(none)"] = sems.get(lab["semester"] or "(none)", 0) + 1
    print("%d labs from %s: %s" % (len(labs), where, ", ".join("%s: %d" % kv for kv in sems.items())))
    hid = hidden_labs(text)
    if hid:
        print("hidden (no link yet): %s" % ", ".join(hid))
    if fresh == page:
        print("index.html matches the sheet")
        return 0
    if check:
        print("index.html differs from the sheet: run  python3 tools/sheet-to-home.py  to update it")
        return 1
    with open(index, "w", encoding="utf-8", newline="\n") as f:
        f.write(fresh)
    print("index.html: rewrote the lab list from the sheet")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
