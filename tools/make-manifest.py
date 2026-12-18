#!/usr/bin/env python3
"""Keep assets/data/pdfs.json and the plain list of notes in index.html in step with notes/.

Run from the repo root:  python3 tools/make-manifest.py
A PDF that is not in the manifest yet gets a new entry with a title guessed from its file
name, the semester taken from its folder (4_1 -> 4.1), the course set to the same guessed
title, and an empty course code. Edit those by hand afterwards (the code, such as
"CSE 4113", shows on the note card), then run the tool again.
Every entry also gets "size": the bytes of its PDF, which the home page shows on its
Download buttons. Apart from new entries and sizes, the tool never changes the manifest.
Reports (and ignores) PDFs listed in the manifest that no longer exist, and lists the entries
that have no course code yet and those without an up-to-date light copy in notes-lite/
(tools/shrink-pdfs.py makes them).

Then it rewrites the plain list of notes inside index.html (between the notes-list markers)
from the manifest and from assets/data/extras.json (pages that are not PDFs, such as the
CSE 2103 "Data Structures Codes" page; they come after the notes of their semester, marked
data-extra). Each link is followed by its course code, if it has one (<span class="note-code">),
and each note by a "(download)" link to its PDF, with its size in data-size. That list is what
visitors see without JavaScript; assets/js/library.js builds the chips and cards from it.
Commit pdfs.json and index.html together.

  python3 tools/make-manifest.py --home

only rewrites the plain list (after editing extras.json, say).
"""
import hashlib, html, json, pathlib, re, sys
from urllib.parse import quote

root = pathlib.Path(__file__).resolve().parents[1]
manifest_path = root / "assets" / "data" / "pdfs.json"
extras_path = root / "assets" / "data" / "extras.json"
lite_sources_path = root / "notes-lite" / "sources.json"
manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
known = {e["file"] for e in manifest}


def checksum(path):
    """SHA-256 of a file, as tools/shrink-pdfs.py records it in notes-lite/sources.json"""
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def save_name(e):
    """the name a downloaded note is saved under, "Industrial Management (IPE 4111).pdf":
    the same as saveName() in assets/js/library.js"""
    code = str(e.get("code") or "").strip()
    name = e["title"] + (" (%s)" % code if code else "")
    name = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', "-", name)
    name = re.sub(r"\s+", " ", name)
    name = re.sub(r"^[\s.]+|[\s.]+$", "", name)
    return (name or "note") + ".pdf"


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
            code = str(e.get("code") or "").strip()
            code = ' <span class="note-code">%s</span>' % html.escape(code, quote=False) if code else ""
            if kind == "pdf":
                href = "reader.html?file=" + quote(e["file"], safe="/!~*'()")
                size = ' data-size="%d"' % e["size"] if isinstance(e.get("size"), int) else ""
                download = ' <a class="note-dl-legacy" href="%s" download="%s"%s>(download)</a>' % (
                    "notes/" + quote(e["file"], safe="/!~*'()"), html.escape(save_name(e)), size)
                out.append('            <li><a href="%s">%s</a>%s%s</li>'
                           % (href, html.escape(e["title"], quote=False), code, download))
            else:
                out.append('            <li><a href="%s" data-extra>%s</a>%s</li>'
                           % (html.escape(e["href"]), html.escape(e["title"], quote=False), code))
        out.append("          </ul>")
    return "\n".join(out)


def write_home():
    """rewrite the plain list in index.html; False when index.html has no place for it"""
    index = root / "index.html"
    page = index.read_text(encoding="utf-8")
    start, end = "<!-- notes-list:start -->", "<!-- notes-list:end -->"
    if page.count(start) != 1 or page.count(end) != 1:
        print("index.html does not have exactly one notes-list start and end marker: the plain list is not written")
        return False
    a = page.index(start) + len(start)
    b = page.index(end)
    extras = json.loads(extras_path.read_text(encoding="utf-8")) if extras_path.exists() else []
    fresh = page[:a] + "\n" + home_list(manifest, extras) + "\n          " + page[b:]
    if fresh == page:
        print("index.html: the plain list is up to date")
    else:
        index.write_text(fresh, encoding="utf-8")
        print("index.html: rewrote the plain list from the manifest")
    return True


if "--home" in sys.argv:
    sys.exit(0 if write_home() else 1)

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
        "code": "",
        "semester": pdf.parent.name.replace("_", "."),
    })
    added.append(rel)

resized = []
made_from = json.loads(lite_sources_path.read_text(encoding="utf-8")) if lite_sources_path.exists() else {}
for e in manifest:
    pdf = root / "notes" / e["file"]
    if not pdf.exists():
        print("MISSING file for entry:", e["file"])
    else:
        size = pdf.stat().st_size
        if e.get("size") != size:
            if e["file"] not in added:
                resized.append("%s (%s -> %d bytes)" % (e["file"], e.get("size", "no size"), size))
            e["size"] = size
        if not (root / "notes-lite" / e["file"]).is_file() or made_from.get(e["file"]) != checksum(pdf):
            print("no up-to-date light copy (run tools/shrink-pdfs.py):", e["file"])
    if not str(e.get("code") or "").strip():
        print("no course code yet:", e["file"])

if added or resized:
    # one entry per line, spaced like the rest of the file: { "title": ..., "semester": "4.1", "size": 123 }
    lines = ",\n".join("  { " + json.dumps(e, ensure_ascii=False)[1:-1] + " }" for e in manifest)
    manifest_path.write_text("[\n" + lines + "\n]\n", encoding="utf-8")
    if added:
        print("added:", *added, sep="\n  ")
    if resized:
        print("new sizes:", *resized, sep="\n  ")
else:
    print("manifest is up to date")
home = write_home()
if added:
    print("Now edit the title, course and code of the new entries in assets/data/pdfs.json,")
    print("then run this tool again: it rewrites the plain list on the home page with them.")
sys.exit(0 if home else 1)
