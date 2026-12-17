#!/usr/bin/env python3
"""Add new PDFs from notes/ to assets/data/pdfs.json.

Run from the repo root:  python3 tools/make-manifest.py
Existing entries are never changed. A PDF that is not in the manifest yet gets a
new entry with a title guessed from its file name, the semester taken from its
folder (4_1 -> 4.1), and the course set to the same guessed title. Edit those
by hand afterwards, then commit assets/data/pdfs.json.
Reports (and ignores) PDFs listed in the manifest that no longer exist.

  python3 tools/make-manifest.py --home

rewrites the plain list of notes inside index.html (between the notes-list markers) from the
manifest and from assets/data/extras.json (pages that are not PDFs, such as the CSE 2103
"Data Structures Codes" page; they come after the notes of their semester, marked data-extra).
That list is what visitors see without JavaScript; assets/js/library.js builds the chips and
cards from it. Run it after editing either file, then commit index.html too.
"""
import html, json, pathlib, re, sys
from urllib.parse import quote

root = pathlib.Path(__file__).resolve().parents[1]
manifest_path = root / "assets" / "data" / "pdfs.json"
extras_path = root / "assets" / "data" / "extras.json"
manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
known = {e["file"] for e in manifest}


def home_list(entries, extras):
    """the plain list for index.html: one heading and one <ul> per semester, in manifest order;
    in each semester the notes, then the extras (the same order library.js uses)"""
    groups = {}
    for e in entries:
        groups.setdefault(e["semester"], []).append(("pdf", e))
    for e in extras:
        groups.setdefault(e["semester"], []).append(("extra", e))
    out = []
    for sem, items in groups.items():
        out.append('          <h3 class="home-semester">Semester %s</h3>' % html.escape(sem))
        out.append("          <ul>")
        for kind, e in items:
            if kind == "pdf":
                href = "reader.html?file=" + quote(e["file"], safe="/!~*'()")
                out.append('            <li><a href="%s">%s</a></li>' % (href, html.escape(e["title"], quote=False)))
            else:
                code = ' data-code="%s"' % html.escape(e["code"]) if e.get("code") else ""
                out.append('            <li><a href="%s" data-extra%s>%s</a></li>'
                           % (html.escape(e["href"]), code, html.escape(e["title"], quote=False)))
        out.append("          </ul>")
    return "\n".join(out)


if "--home" in sys.argv:
    index = root / "index.html"
    page = index.read_text(encoding="utf-8")
    start, end = "<!-- notes-list:start -->", "<!-- notes-list:end -->"
    if page.count(start) != 1 or page.count(end) != 1:
        sys.exit("index.html does not have exactly one notes-list start and end marker")
    a = page.index(start) + len(start)
    b = page.index(end)
    extras = json.loads(extras_path.read_text(encoding="utf-8")) if extras_path.exists() else []
    fresh = page[:a] + "\n" + home_list(manifest, extras) + "\n          " + page[b:]
    if fresh == page:
        print("index.html: the plain list is up to date")
    else:
        index.write_text(fresh, encoding="utf-8")
        print("index.html: rewrote the plain list from the manifest")
    sys.exit(0)

added = []
for pdf in sorted((root / "notes").glob("*/*.pdf")):
    rel = pdf.relative_to(root / "notes").as_posix()
    if rel in known:
        continue
    title = re.sub(r"[_-]+", " ", pdf.stem).strip().title()
    manifest.append({
        "title": title,
        "file": rel,
        "course": title,
        "semester": pdf.parent.name.replace("_", "."),
    })
    added.append(rel)

for e in manifest:
    if not (root / "notes" / e["file"]).exists():
        print("MISSING file for entry:", e["file"])

if added:
    lines = ",\n".join("  " + json.dumps(e, ensure_ascii=False) for e in manifest)
    manifest_path.write_text("[\n" + lines + "\n]\n", encoding="utf-8")
    print("added:", *added, sep="\n  ")
    print("Now edit the title/course of the new entries in assets/data/pdfs.json,")
    print("then run this tool again with --home to refresh the plain list on the home page.")
else:
    print("manifest is up to date")
