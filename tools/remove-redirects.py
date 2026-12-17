#!/usr/bin/env python3
"""List, and when you ask for it delete, the redirect pages at the site's old addresses.

When the pages moved to courses/ (phase 1), every old address kept a small page that sends visitors on to the new
one, so old links and bookmarks kept working. This script finds those pages (tracked .html files with a
<meta http-equiv="refresh"> tag) and anything in the repo that still links to them.

    python3 tools/remove-redirects.py            list them; nothing is changed
    python3 tools/remove-redirects.py --apply    delete them with "git rm" (staged: check, then commit)

--apply stops if a page in the repo still links to a redirect page; fix that link first (or add --force).
After the redirect pages are gone, old links from outside (bookmarks, chats, search results) land on 404.html."""
import os, re, subprocess, sys
from urllib.parse import unquote, urlsplit

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
REFRESH = re.compile(r'<meta\b[^>]*http-equiv\s*=\s*["\']?refresh["\']?[^>]*>', re.I)
TARGET = re.compile(r'content\s*=\s*["\'][^"\']*?url\s*=\s*([^"\'>\s]+)', re.I)
LINK = re.compile(r'''(?:\b(?:href|src)\s*=\s*["']([^"']+)["']|"(?:href|file|url)"\s*:\s*"([^"]+)"|\]\(([^)\s]+)\))''', re.I)
TEXT = ('.html', '.htm', '.md', '.js', '.json', '.css', '.xml', '.txt')


def tracked():
    out = subprocess.run(['git', '-C', ROOT, 'ls-files', '-z'], capture_output=True, check=True).stdout
    return [p for p in out.decode('utf-8').split('\0') if p]


def read(path):
    with open(os.path.join(ROOT, path), encoding='utf-8', errors='replace') as f:
        return f.read()


def resolve(src, ref):
    """the repo path a link points to, or None for outside links and in-page anchors"""
    parts = urlsplit(ref)
    if parts.scheme or parts.netloc or not parts.path:
        return None
    path = unquote(parts.path)
    # data files (pdfs.json, extras.json) and scripts hold paths as the pages at the site root use them
    base = '' if src.lower().endswith(('.json', '.js')) else os.path.dirname(src)
    path = path.lstrip('/') if path.startswith('/') else os.path.join(base, path)
    path = os.path.normpath(path).replace(os.sep, '/')
    if path.endswith('/') or os.path.isdir(os.path.join(ROOT, path)):
        path = path.rstrip('/') + '/index.html'
    return path


def main():
    apply = '--apply' in sys.argv[1:]
    force = '--force' in sys.argv[1:]
    unknown = [a for a in sys.argv[1:] if a not in ('--apply', '--force')]
    if unknown:
        sys.exit(__doc__)
    files = tracked()
    stubs = {}
    for p in files:
        if p.lower().endswith(('.html', '.htm')):
            text = read(p)
            m = REFRESH.search(text)
            if m:
                t = TARGET.search(m.group(0))
                stubs[p] = t.group(1) if t else '?'
    if not stubs:
        print('No redirect pages found.')
        return
    refs = []
    for p in files:
        if p in stubs or not p.lower().endswith(TEXT):
            continue
        for m in LINK.finditer(read(p)):
            ref = next(g for g in m.groups() if g)
            target = resolve(p, ref)
            if target in stubs:
                refs.append((p, ref))
    folders = {}
    for p in sorted(stubs):
        folders.setdefault(os.path.dirname(p) or '.', []).append(p)
    print('%d redirect pages:' % len(stubs))
    for d, ps in folders.items():
        print('  %s/ (%d)' % (d, len(ps)))
        for p in ps:
            print('    %-48s -> %s' % (os.path.basename(p), stubs[p]))
    if refs:
        print('\n%d link(s) in the repo still point at a redirect page:' % len(refs))
        for p, ref in refs:
            print('  %s -> %s' % (p, ref))
    else:
        print('\nNothing in the repo links to them.')
    if not apply:
        print('\nNothing was changed. Run with --apply to delete them.')
        return
    if refs and not force:
        sys.exit('\nNot deleted: fix the links above first (or run with --apply --force).')
    subprocess.run(['git', '-C', ROOT, 'rm', '-q', '--'] + sorted(stubs), check=True)
    print('\nDeleted %d redirect pages with git rm. Check "git status", then commit.' % len(stubs))


if __name__ == '__main__':
    main()
