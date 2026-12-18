#!/usr/bin/env python3
"""Make the light copies of the notes that the Library (reader.html) shows.

    python3 tools/shrink-pdfs.py           make the copies that are missing or out of date
    python3 tools/shrink-pdfs.py --check   only list them (exit 1 if there are any)
    python3 tools/shrink-pdfs.py --force   make every copy again

For every PDF in notes/<semester>/ it writes notes-lite/<semester>/<same name>: the same pages, with the
scans saved again at 150 dpi (Ghostscript's "ebook" settings). That is about half the bytes. The
originals in notes/ are never changed, and Download in the reader gives the original.
Not "fast web view" (-dFastWebView): it spreads the pages' descriptions over the whole file, and the
reader (PDF.js) reads all of them before it shows page 1, so page 1 came about 4 times later. In
Ghostscript's plain output they sit together near the start of the file, next to page 1.

notes-lite/sources.json records, for each copy, the SHA-256 checksum of the original it was made from.
A copy is out of date when its original has changed since (a new version of a note); it is made again.
If Ghostscript cannot read a PDF, no copy is made, and an out-of-date copy of it is removed: the Library
then opens the original. A copy whose original is gone is named, not deleted.

Needs Ghostscript, the gs command (on Debian or Ubuntu: sudo apt install ghostscript).
Each note takes about 10 seconds. Commit the copies and sources.json with the PDFs."""
import hashlib, json, os, pathlib, re, shutil, subprocess, sys

root = pathlib.Path(__file__).resolve().parents[1]
notes = root / "notes"
lite = root / "notes-lite"
sources_path = lite / "sources.json"
DPI = 150
# after changing these, make every copy again: python3 tools/shrink-pdfs.py --force
GS_SETTINGS = ["-sDEVICE=pdfwrite", "-dPDFSETTINGS=/ebook", "-dAutoRotatePages=/None",
               "-dColorImageResolution=%d" % DPI, "-dGrayImageResolution=%d" % DPI]


def checksum(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def complete(path):
    """a whole PDF: it starts with %PDF- and ends with %%EOF"""
    with open(path, "rb") as f:
        head = f.read(5)
        f.seek(max(0, os.path.getsize(path) - 64))
        tail = f.read()
    return head == b"%PDF-" and tail.rstrip().endswith(b"%%EOF")


def page_count(gs, path):
    """the number of pages of a PDF, as Ghostscript counts them (None if it cannot)"""
    name = str(path).replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    r = subprocess.run([gs, "-q", "-dNODISPLAY", "--permit-file-read=" + str(path),
                        "-c", "(%s) (r) file runpdfbegin pdfpagecount = quit" % name],
                       capture_output=True, text=True, errors="replace")
    out = r.stdout.strip().splitlines()
    return int(out[-1]) if r.returncode == 0 and out and out[-1].isdigit() else None


def save_sources(made_from):
    """write sources.json (only entries whose copy exists), through a temporary file"""
    keep = {k: made_from[k] for k in sorted(made_from) if (lite / k).is_file()}
    tmp = sources_path.with_name(sources_path.name + ".part")
    tmp.write_text(json.dumps(keep, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, sources_path)


def mb(n):
    return "%.1f MB" % (n / 1e6)


def main():
    args = sys.argv[1:]
    check, force = "--check" in args, "--force" in args
    if any(a not in ("--check", "--force") for a in args) or (check and force):
        sys.exit(__doc__)
    made_from = json.loads(sources_path.read_text(encoding="utf-8")) if sources_path.exists() else {}
    pdfs = sorted(notes.glob("*/*.pdf"))
    todo = []
    for pdf in pdfs:
        rel = pdf.relative_to(notes).as_posix()
        digest = checksum(pdf)
        copy = lite / rel
        if not copy.is_file():
            todo.append((rel, pdf, copy, digest, "no light copy yet"))
        elif made_from.get(rel) != digest:
            todo.append((rel, pdf, copy, digest, "the original has changed since its light copy was made"))
        elif force:
            todo.append((rel, pdf, copy, digest, "--force"))
    for copy in sorted(lite.glob("*/*.pdf")):
        if not (notes / copy.relative_to(lite)).is_file():
            print("light copy without an original (delete it if that note is gone):", copy.relative_to(root).as_posix())

    if check:
        for rel, _, _, _, why in todo:
            print("notes/%s: %s" % (rel, why))
        print("all %d light copies are up to date" % len(pdfs) if not todo else
              "%d of %d to make: run python3 tools/shrink-pdfs.py" % (len(todo), len(pdfs)))
        sys.exit(1 if todo else 0)
    if not todo:
        print("all %d light copies are up to date" % len(pdfs))
        return
    gs = shutil.which("gs") or shutil.which("gswin64c") or shutil.which("gswin32c")
    if not gs:
        sys.exit("Ghostscript is not installed (the gs command): on Debian or Ubuntu, sudo apt install ghostscript")

    failed = 0
    for i, (rel, pdf, copy, digest, why) in enumerate(todo, 1):
        print("[%d/%d] notes/%s (%s) ..." % (i, len(todo), rel, why), flush=True)
        copy.parent.mkdir(parents=True, exist_ok=True)
        tmp = copy.with_name(copy.name + ".part")
        try:
            # Ghostscript reads % in an output name as a page number: %% is a plain %
            r = subprocess.run([gs, "-o", str(tmp).replace("%", "%%")] + GS_SETTINGS + [str(pdf)],
                               capture_output=True, text=True, errors="replace")
            out = r.stdout + "\n" + r.stderr
            # Ghostscript ends with 0 even when it cannot read a PDF (it writes an empty page): look at what it says
            pages_in = re.search(r"Processing pages 1 through (\d+)\.", out)
            errors = [line.strip() for line in out.splitlines() if line.strip().startswith("**** Error")]
            pages_out = None
            problem = None
            if r.returncode != 0 or not tmp.is_file():
                problem = "Ghostscript failed: " + " / ".join(out.strip().splitlines()[-3:])
            elif errors:
                problem = "Ghostscript found errors in the PDF: " + errors[0][len("**** Error"):].strip(" :")
            elif not pages_in:
                problem = "Ghostscript could not read the pages of the PDF"
            elif not complete(tmp):
                problem = "the copy is not a whole PDF"
            else:
                pages_out = page_count(gs, tmp)
                if pages_out != int(pages_in.group(1)):
                    problem = "the copy has %s pages, the original %s" % (pages_out, pages_in.group(1))
            if problem:
                failed += 1
                print("    NOT MADE: " + problem)
                if copy.is_file() and why != "--force":
                    # the old copy shows an earlier version of the note: without it the Library opens the original
                    copy.unlink()
                    save_sources(made_from)
                    print("    removed the out-of-date notes-lite/%s, so the Library opens the original" % rel)
                continue
            os.replace(tmp, copy)
        finally:
            if tmp.exists():
                tmp.unlink()
        made_from[rel] = digest
        save_sources(made_from)
        print("    %s -> %s, %d pages" % (mb(pdf.stat().st_size), mb(copy.stat().st_size), pages_out))
    print("made %d of %d" % (len(todo) - failed, len(todo)) + ("; %d failed" % failed if failed else ""))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
