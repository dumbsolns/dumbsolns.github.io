#!/usr/bin/env python3
"""Build the CSE 2103 (Data Structures Codes) pages from archive/cse2103/questions.json.

    python3 tools/build-cse2103.py                    rewrite the pages from the data file
    python3 tools/build-cse2103.py --new "Fall 2023"  add an empty semester to the data file, then build
    python3 tools/build-cse2103.py --check            only report what would change (writes nothing)

It writes, from the repository root:
    archive/cse2103/index.html        the CSE 2103 page: one card per semester
    archive/cse2103/<page>.html       one page per semester (its question list)
    Templates/Semester.html           an example semester page with placeholder rows

To add questions, edit questions.json (copy an existing question block), then run the script.
A question:  {"no": "2 (a)", "summary": "What the question asks",
              "code": "https://github.com/.../F23_2a.cpp",
              "same": [{"label": "S22 - 2(a)", "href": "https://github.com/.../S22_2a.cpp"}]}
"same" may be an empty list ([]): the page then says "None".
Optional: "summary_href" when the summary should link somewhere else than "code".
Only the standard library is used. All text is HTML-escaped.
"""
import argparse, html, json, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SITE = 'https://dumbsolns.github.io/'
DATA = os.path.join(ROOT, 'archive', 'cse2103', 'questions.json')

HEAD_SNIPPET = ('<script>(function(){try{var r=document.documentElement,t=localStorage.getItem("theme"),'
                'l=localStorage.getItem("look");if(t==="light"||t==="dark")r.setAttribute("data-theme",t);'
                'if(l==="modern")r.setAttribute("data-look","modern")}catch(e){}})()</script>')


def e(s):
    return html.escape(str(s), quote=True)


def meta(title, desc, url):
    """the description, and the Open Graph tags a chat app reads to show a link card"""
    tags = ['<meta name="description" content="' + e(desc) + '" />'] if desc else []
    if url:
        tags += ['<meta property="og:type" content="website" />',
                 '<meta property="og:site_name" content="Dumb Solutions" />',
                 '<meta property="og:title" content="' + e(title) + '" />']
        tags += ['<meta property="og:description" content="' + e(desc) + '" />'] if desc else []
        tags += ['<meta property="og:url" content="' + e(url) + '" />']
    return ''.join(t + chr(10) + '    ' for t in tags)


def page(title, css, js, body, desc='', url=''):
    return f'''<!doctype html>
<html lang="en" data-look="legacy">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{e(title)}</title>
    {meta(title, desc, url)}{HEAD_SNIPPET}
    <link rel="stylesheet" href="{css}" />
    <script src="{js}" defer></script>
  </head>

  <!-- Built by tools/build-cse2103.py from archive/cse2103/questions.json: edit that file, not this page. -->
  <body class="home codes">
{body}
  </body>
</html>
'''


def bar(links):
    a = ''.join(f'<a class="home-btn bar-btn" href="{e(h)}">{t}</a>' for h, t in links)
    return f'    <div class="home-bar">{a}<span class="bar-gap"></span><span data-theme-switch="labels"></span></div>\n'


def count(n):
    return f'{n} question' + ('' if n == 1 else 's')


def semester_body(d, s, home, up):
    rows = []
    for q in s['questions']:
        same = q.get('same') or []
        same_html = (''.join(f'<li><a href="{e(x["href"])}">{e(x["label"])}</a></li>' for x in same)
                     if same else '<li class="q-none">None</li>')
        rows.append(f'''          <li class="q">
            <a class="q-no" href="{e(q["code"])}">{e(q["no"])}</a>
            <a class="q-sum" href="{e(q.get("summary_href") or q["code"])}">{e(q["summary"])}</a>
            <div class="q-same"><span class="q-label">Same as</span><ul>{same_html}</ul></div>
          </li>''')
    if not rows:
        rows.append('          <li class="q q-empty">No questions yet.</li>')
    return (bar([(home, '&larr; Home'), (up, '&larr; ' + e(d['course']))]) + f'''
    <header class="home-head">
      <p class="home-kicker">{e(d["course"])} &middot; {e(d["title"])}</p>
      <h1 class="headTitle">{e(s["title"])}</h1>
    </header>

    <main class="home-main">
      <section class="home-card" aria-labelledby="q-h">
        <h2 id="q-h">Questions</h2>
        <div class="home-intro">
          <p class="home-sub">{count(len(s["questions"]))}, each solved in C++. The number and the summary open the code on GitHub.</p>
        </div>
        <ol class="q-list">
          <li class="q q-head" aria-hidden="true"><span>Question No.</span><span>Question Summary</span><span>Same As</span></li>
{chr(10).join(rows)}
        </ol>
        <p class="home-actions"><a class="home-btn" href="{e(s["folder"])}">This semester&rsquo;s folder on GitHub</a></p>
      </section>
    </main>''')


def index_body(d, home):
    items = []
    for s in d['semesters']:
        items.append(f'''          <li class="home-item">
            <h3 class="home-name"><a href="{e(s["page"])}.html">{e(s["title"])}</a></h3>
            <p class="home-code">{count(len(s["questions"]))}</p>
            <p class="home-links">
              <a class="home-btn" href="{e(s["page"])}.html">Questions</a>
              <a class="home-btn" href="{e(s["folder"])}">Folder on GitHub</a>
            </p>
          </li>''')
    return (bar([(home, '&larr; Home')]) + f'''
    <header class="home-head">
      <p class="home-kicker">{e(d["course"])}</p>
      <h1 class="headTitle">{e(d["title"])}</h1>
    </header>

    <main class="home-main">
      <section class="home-card" id="semesters" aria-labelledby="sem-h">
        <h2 id="sem-h">Previous semester questions</h2>
        <div class="home-intro">
          <p class="home-sub">Questions from past {e(d["course"])} exams, solved in C++. Pick a semester.</p>
        </div>
        <ul class="home-grid">
{chr(10).join(items)}
        </ul>
        <p class="home-actions"><a class="home-btn" href="{e(d["repo"])}">{e(d["course"])} on GitHub</a></p>
      </section>
    </main>''')


TEMPLATE_SEMESTER = {
    'page': 'Semester', 'title': 'Semester Name', 'folder': '',
    'questions': [{'no': '1 (a)', 'summary': 'Question Summary', 'code': '',
                   'same': [{'label': 'Similar 1', 'href': ''}, {'label': 'Similar 2', 'href': ''}]}],
}


def build(d):
    out = {}
    sem = os.path.join('archive', 'cse2103')
    out[os.path.join(sem, 'index.html')] = page(d['course'] + ' · ' + d['title'], '../../assets/css/main.css',
                                                '../../assets/js/theme.js', index_body(d, '/'),
                                                'Previous semester questions of ' + d['course'] + ', solved in C++.',
                                                SITE + 'archive/cse2103/')
    for s in d['semesters']:
        if not re.fullmatch(r'[A-Za-z0-9_-]+', s['page']):
            sys.exit('page name may only hold letters, digits, - and _: %r' % s['page'])
        out[os.path.join(sem, s['page'] + '.html')] = page(s['title'] + ' · ' + d['course'], '../../assets/css/main.css',
                                                           '../../assets/js/theme.js', semester_body(d, s, "/", "index.html"),
                                                           count(len(s['questions'])) + ' from the ' + s['title'] + ' ' + d['course']
                                                           + ' exam, each solved in C++, with links to the code on GitHub.',
                                                           SITE + 'archive/cse2103/' + s['page'] + '.html')
    out[os.path.join('Templates', 'Semester.html')] = page('Semester Name · ' + d['course'], '../assets/css/main.css',
                                                           '../assets/js/theme.js',
                                                           semester_body(d, TEMPLATE_SEMESTER, "/", "../archive/cse2103/index.html"))
    return out


def new_semester(d, title):
    m = re.fullmatch(r'\s*(Spring|Summer|Fall)\s+(\d{4})\s*', title)
    if not m:
        sys.exit('write the semester like "Fall 2023"')
    season, year = m.group(1), m.group(2)
    name = season + year[2:]
    if any(s['page'] == name for s in d['semesters']):
        sys.exit(name + ' is already in the data file')
    d['semesters'].insert(0, {'page': name, 'title': season + ' ' + year,
                              'folder': d['repo'] + '/tree/main/' + season + '%20' + year[2:], 'questions': []})
    return name


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--new', metavar='SEMESTER', help='add an empty semester, e.g. "Fall 2023"')
    ap.add_argument('--check', action='store_true', help='only report what would change')
    ap.add_argument('--root', default=ROOT, help=argparse.SUPPRESS)
    a = ap.parse_args()
    data_path = os.path.join(a.root, 'archive', 'cse2103', 'questions.json')
    with open(data_path, encoding='utf-8') as f:
        d = json.load(f)
    if a.new:
        name = new_semester(d, a.new)
        if not a.check:
            with open(data_path, 'w', encoding='utf-8') as f:
                json.dump(d, f, indent=2, ensure_ascii=False); f.write('\n')
        print('would add' if a.check else 'added', name, '(no questions yet): fill it in', os.path.relpath(data_path, a.root))
    changed = 0
    for rel, text in build(d).items():
        path = os.path.join(a.root, rel)
        old = open(path, encoding='utf-8').read() if os.path.exists(path) else None
        if old == text:
            continue
        changed += 1
        print(('would write ' if a.check else 'wrote ') + rel)
        if not a.check:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, 'w', encoding='utf-8') as f:
                f.write(text)
    print('%d page(s) %s' % (changed, 'would change' if a.check else 'changed') if changed else 'all pages up to date')


if __name__ == '__main__':
    main()
