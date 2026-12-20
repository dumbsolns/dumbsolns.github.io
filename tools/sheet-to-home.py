#!/usr/bin/env python3
"""Copy the Google Sheet's lab list (the LabTable tab) and projects (the Projects tab) into index.html.

index.html ships both lists as plain HTML, between the labs-list and projects-list markers. They are
what visitors see first, and all they see without JavaScript or when Google can't be reached.
assets/js/sheet.js then reads the tabs and redraws a list when its tab differs. So after editing
the sheet, give Google a few minutes to republish it, run this, and commit index.html.

    python3 tools/sheet-to-home.py                     read both published tabs and rewrite both lists
    python3 tools/sheet-to-home.py --check             only say whether index.html matches the sheet (exit 1 if not)
    python3 tools/sheet-to-home.py --csv F             the LabTable tab from a CSV file (only the lab list is rewritten)
    python3 tools/sheet-to-home.py --projects-csv F    the Projects tab from a CSV file (only the projects are rewritten)
(a CSV file: in the sheet, File > Download > Comma-separated values, with that tab open)

The tabs' links are read from assets/js/sheet.js (LINKS.labs, LINKS.projects). The rules are
sheet.js's: one row per lab or project, columns found by their header names; the tab's order,
grouped by semester; only https:// links with a plain host name (LINK). The spaces, the link
pattern and the way quotes are read are sheet.js's, character for character, so the lists written
here are never redrawn there.
LabTable: Semester, Lab Code, Lab Name, Github Link, and pairs Button 1 / Link 1, Button 2 / Link 2,
...; a row without a name is skipped, a lab with no link at all is hidden, a button needs its words
and its link.
Projects: Semester, Lab Code, Lab Name, Project Title, Github Link; a project shows once it has a
title and a link. While none has, the Projects card and its section link get the hidden attribute.
Exit codes: 0 done (or up to date), 1 --check found a difference, 2 an error (nothing is written)."""
import csv
import html
import io
import re
import sys
import urllib.request
from pathlib import Path

sys.dont_write_bytecode = True
root = Path(__file__).resolve().parents[1]
INDENT = " " * 10  # the lists sit inside their <div>, inside their card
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


def grouped(items):
    """the items in the page's order: by semester, the semesters in the order they first appear"""
    groups = {}
    for item in items:
        groups.setdefault(item["semester"], []).append(item)
    return groups


def flat(items):
    return [item for group in grouped(items).values() for item in group]


def column(head, name):
    return head.index(name) if name in head else -1


def read_labs(text):
    """the LabTable CSV -> [{semester, code, name, repo, buttons: [{label, link}]}] in the page's order,
    or None"""
    rows = rows_of(text)
    if not rows:
        return None
    head = [norm(h) for h in rows[0]]
    c_name, c_sem, c_code, c_repo = (column(head, n) for n in ("labname", "semester", "labcode", "githublink"))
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
    return flat(labs) or None


def read_projects(text):
    """the Projects CSV -> [{semester, code, lab, title, link}] in the page's order (none yet: []), or None
    when there is no Project Title column"""
    rows = rows_of(text)
    if not rows:
        return None
    head = [norm(h) for h in rows[0]]
    c_title, c_sem, c_code, c_lab, c_link = (column(head, n) for n in ("projecttitle", "semester", "labcode", "labname", "githublink"))
    if c_title < 0:
        return None
    projects = []
    for r in rows[1:]:
        get = lambda i: clean(r[i]) if 0 <= i < len(r) else ""
        p = {"semester": get(c_sem), "code": get(c_code), "lab": get(c_lab), "title": get(c_title), "link": https(get(c_link))}
        if p["title"] and p["link"]:
            projects.append(p)
    return flat(projects)


def hidden_labs(text):
    """the names of the rows that have a name but no link at all"""
    rows = rows_of(text)
    shown = {lab["name"] for lab in (read_labs(text) or [])}
    head = [norm(h) for h in rows[0]] if rows else []
    if "labname" not in head:
        return []
    i = head.index("labname")
    return [clean(r[i]) for r in rows[1:] if i < len(r) and clean(r[i]) and clean(r[i]) not in shown]


def waiting_projects(text):
    """the titles of the rows that have a title but no link yet"""
    rows = rows_of(text)
    head = [norm(h) for h in rows[0]] if rows else []
    if "projecttitle" not in head:
        return []
    t, k = head.index("projecttitle"), column(head, "githublink")
    return [clean(r[t]) for r in rows[1:]
            if t < len(r) and clean(r[t]) and not (0 <= k < len(r) and https(r[k]))]


E = lambda s: html.escape(s, quote=False)
A = lambda s: html.escape(s, quote=True)


def lab_card(lab):
    name = '<a href="%s">%s</a>' % (A(lab["repo"]), E(lab["name"])) if lab["repo"] else E(lab["name"])
    out = ['  <li class="home-item">', '    <h4 class="home-name">%s</h4>' % name]
    if lab["code"]:
        out.append('    <p class="home-code">%s</p>' % E(lab["code"]))
    if lab["buttons"]:
        out.append('    <p class="home-links">')
        for b in lab["buttons"]:
            out.append('      <a class="home-btn" href="%s">%s</a>' % (A(b["link"]), E(b["label"])))
        out.append("    </p>")
    out.append("  </li>")
    return out


def project_card(p):
    out = ['  <li class="home-item">', '    <h4 class="home-name"><a href="%s">%s</a></h4>' % (A(p["link"]), E(p["title"]))]
    parts = []
    if p["lab"]:
        parts.append('<span class="project-lab">%s</span>' % E(p["lab"]))
    if p["code"]:
        parts.append('<span class="project-code">%s</span>' % E(p["code"]))
    if parts:
        out.append('    <p class="home-code">%s</p>' % " &middot; ".join(parts))
    out.append("  </li>")
    return out


def render(items, card=lab_card):
    """a list as index.html holds it (sheet.js draws the same elements)"""
    out = []
    for sem, group in grouped(items).items():
        if sem:
            out.append('<h3 class="home-semester" data-semester="%s">Semester %s</h3>' % (A(sem), E(sem)))
        out.append('<ul class="home-grid">')
        for item in group:
            out.extend(card(item))
        out.append("</ul>")
    return "\n".join(INDENT + line for line in out)


def put_list(page, name, body):
    """the page with `body` between the <name>:start and <name>:end markers, or None if they aren't right"""
    start, end = "<!-- %s:start -->" % name, "<!-- %s:end -->" % name
    if page.count(start) != 1 or page.count(end) != 1 or page.index(start) > page.index(end):
        return None
    a, b = page.index(start) + len(start), page.index(end)
    return page[:a] + ("\n" + body if body else "") + "\n" + INDENT + page[b:]


def set_hidden(page, pattern, hidden):
    """the one tag matching `pattern` with or without the hidden attribute, or None if there isn't exactly one"""
    tags = re.findall(pattern, page)
    if len(tags) != 1:
        return None
    tag = tags[0]
    bare = re.sub(r"\s+hidden(?=[\s>])", "", tag)
    return page.replace(tag, bare[:-1] + " hidden>" if hidden else bare)


def links_from_sheet_js():
    js = (root / "assets" / "js" / "sheet.js").read_text(encoding="utf-8")
    links = {}
    for name in ("labs", "projects"):
        m = re.search(r'\b%s:\s*"(https?://[^"]+)"' % name, js)
        if not m:
            sys.exit("assets/js/sheet.js has no LINKS.%s link" % name)
        links[name] = m.group(1)
    return links


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "sheet-to-home"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8")


def option(argv, name):
    if name not in argv:
        return None
    i = argv.index(name)
    if i + 1 >= len(argv):
        sys.exit(__doc__)
    return argv[i + 1]


def main(argv):
    check = "--check" in argv
    files = {"labs": option(argv, "--csv"), "projects": option(argv, "--projects-csv")}
    if any(files.values()):
        wanted = [k for k, f in files.items() if f]  # from files: only the lists given
    else:
        wanted = ["labs", "projects"]
        links = links_from_sheet_js()
    texts, where = {}, {}
    for k in wanted:
        if files[k]:
            try:
                texts[k] = Path(files[k]).read_text(encoding="utf-8")
            except (OSError, UnicodeDecodeError) as err:
                print("could not read %s: %s" % (files[k], err))
                return 2
            where[k] = files[k]
        else:
            tab = "LabTable" if k == "labs" else "Projects"
            try:
                texts[k] = fetch(links[k])
            except Exception as err:
                print("could not read the sheet's %s tab: %s" % (tab, err))
                return 2
            where[k] = "the published %s tab" % tab

    index = root / "index.html"
    page = index.read_text(encoding="utf-8")
    fresh = page
    for k in wanted:
        try:
            items = read_labs(texts[k]) if k == "labs" else read_projects(texts[k])
        except csv.Error as err:
            print("%s could not be read as CSV: %s" % (where[k], err))
            return 2
        if items is None:
            column_name = "Lab Name" if k == "labs" else "Project Title"
            print('%s has no usable row (is there a "%s" column?): index.html is left as it is' % (where[k], column_name))
            return 2
        sems = {}
        for item in items:
            sems[item["semester"] or "(none)"] = sems.get(item["semester"] or "(none)", 0) + 1
        per = ", ".join("%s: %d" % kv for kv in sems.items())
        if k == "labs":
            fresh = put_list(fresh, "labs-list", render(items, lab_card))
            print("%d labs from %s: %s" % (len(items), where[k], per))
            hid = hidden_labs(texts[k])
            if hid:
                print("hidden (no link yet): %s" % ", ".join(hid))
        else:
            fresh = put_list(fresh, "projects-list", render(items, project_card))
            for pattern in (r'<section\b[^>]*\bid="projects"[^>]*>', r'<a href="#projects"[^>]*>'):
                if fresh is not None:
                    fresh = set_hidden(fresh, pattern, not items)
            if items:
                print("%d projects from %s: %s" % (len(items), where[k], per))
            else:
                print("no project in %s has a title and a link yet: the Projects card and its link stay hidden" % where[k])
            wait = waiting_projects(texts[k])
            if wait:
                print("no link yet: %s" % ", ".join(wait))
        if fresh is None:
            print("index.html does not have exactly one %s: nothing is written"
                  % ("labs-list start and end marker" if k == "labs" else
                     "projects-list start and end marker, Projects card and Projects section link"))
            return 2

    if fresh == page:
        print("index.html matches the sheet")
        return 0
    if check:
        print("index.html differs from the sheet: run  python3 tools/sheet-to-home.py  to update it")
        return 1
    with open(index, "w", encoding="utf-8", newline="\n") as f:
        f.write(fresh)
    print("index.html: rewrote %s from the sheet" % " and ".join("the lab list" if k == "labs" else "the projects" for k in wanted))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
