#!/usr/bin/env python3
"""Write sitemap.xml: the pages a visitor can reach by following links from the home page.

    python3 tools/make-sitemap.py           write sitemap.xml at the root of the site
    python3 tools/make-sitemap.py --check   only say whether sitemap.xml is up to date (exit 1 if not)

It starts at index.html and follows the links (href) of every page it reaches: only links inside the
site, only files of the site (new pages count before they are added to git; gitignored files do not).
Redirect pages (meta refresh) and pages marked noindex are not listed. A page that nothing links to
is not reached, so it is not listed either; the script names those pages.
Run it again when pages are added, moved or removed, or linked for the first time.
The file holds no dates, so it changes only when the list of pages does."""
import os, re, subprocess, sys
from urllib.parse import quote, unquote, urlsplit
from xml.sax.saxutils import escape

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SITE = 'https://dumbsolns.github.io/'
REFRESH = re.compile(r'<meta\b[^>]*http-equiv\s*=\s*["\']?refresh', re.I)
NOINDEX = re.compile(r'<meta\b[^>]*name\s*=\s*["\']?robots["\']?[^>]*noindex', re.I)
HREF = re.compile(r'''\bhref\s*=\s*["']([^"']+)["']''', re.I)
OWN = re.compile(r'^https?://dumbsolns\.github\.io(?=[/?#]|$)', re.I)
ELSEWHERE = re.compile(r'^([a-z][a-z0-9+.-]*:|//)', re.I)      # other sites, mailto:, javascript:, data:


def tracked():
    """the site's files: those in git, and new ones not yet added (gitignored files stay out)"""
    out = subprocess.run(['git', '-C', ROOT, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'],
                         capture_output=True, text=True, check=True).stdout
    return set(p for p in out.split('\0') if p and os.path.isfile(os.path.join(ROOT, p)))


def read(page):
    with open(os.path.join(ROOT, page), encoding='utf-8', errors='replace') as f:
        return re.sub(r'<!--.*?-->', '', f.read(), flags=re.S)


def target(page, url, files):
    """the file in the repo that a link on `page` opens, or None"""
    url = url.strip()
    m = OWN.match(url)
    if m:
        url = url[m.end():] or '/'
    elif ELSEWHERE.match(url):
        return None
    path = unquote(urlsplit(url).path)
    if not path:
        return None                                              # "#part" or "?x": the same page
    rel = path.lstrip('/') if path.startswith('/') else os.path.join(os.path.dirname(page), path)
    rel = os.path.normpath(rel).replace(os.sep, '/') if rel else ''
    rel = '' if rel == '.' else rel
    if rel == '' or path.endswith('/') or os.path.isdir(os.path.join(ROOT, rel)):
        rel = (rel + '/index.html').lstrip('/')                  # a folder opens its index.html
    elif rel not in files and rel + '.html' in files:
        rel += '.html'                                           # GitHub Pages opens /page as page.html
    return rel if rel in files else None


def crawl():
    """(listed, not reached, redirect pages, noindex pages)"""
    files = tracked()
    kind = {}
    for p in files:
        if p.endswith(('.html', '.htm')):
            text = read(p)
            kind[p] = 'redirect' if REFRESH.search(text) else 'noindex' if NOINDEX.search(text) else 'page'
    seen, queue = set(), ['index.html']
    while queue:
        page = queue.pop(0)
        if page in seen:
            continue
        seen.add(page)
        if kind[page] == 'redirect':
            continue                                             # its link only leads to the new address
        for url in HREF.findall(read(page)):
            t = target(page, url, files)
            if t in kind and t not in seen:
                queue.append(t)
    of = lambda k: sorted(p for p in kind if kind[p] == k)
    listed = sorted((p for p in seen if kind[p] == 'page'), key=lambda p: (p != 'index.html', p))
    return listed, [p for p in of('page') if p not in seen], of('redirect'), of('noindex')


def address(page):
    if page == 'index.html' or page.endswith('/index.html'):
        page = page[:-len('index.html')]                         # a folder's page: its folder address
    return SITE + quote(page, safe='/')


def sitemap(listed):
    lines = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    lines += ['  <url><loc>%s</loc></url>' % escape(address(p)) for p in listed]
    lines.append('</urlset>')
    return '\n'.join(lines) + '\n'


def main():
    check = sys.argv[1:] == ['--check']
    if sys.argv[1:] and not check:
        sys.exit(__doc__)
    listed, not_reached, redirects, noindex = crawl()
    text = sitemap(listed)
    path = os.path.join(ROOT, 'sitemap.xml')
    old = open(path, encoding='utf-8').read() if os.path.exists(path) else None
    print('%d pages in the sitemap.' % len(listed))
    if not_reached:
        print('Not in it, because nothing links to them (%d):' % len(not_reached))
        for p in not_reached:
            print('   ' + p)
    print('Not in it either: %d redirect pages, and %d marked noindex (%s).'
          % (len(redirects), len(noindex), ', '.join(noindex) or 'none'))
    if check:
        if old == text:
            print('sitemap.xml is up to date.')
            return
        print('sitemap.xml is out of date: run  python3 tools/make-sitemap.py')
        sys.exit(1)
    if old == text:
        print('sitemap.xml was already up to date; nothing changed.')
        return
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    print('Wrote sitemap.xml.')


if __name__ == '__main__':
    main()
