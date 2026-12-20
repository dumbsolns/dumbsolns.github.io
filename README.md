# Dumb Solutions

Class notes, course overviews and lab resources for CSE courses, published as a static website:
**https://dumbsolns.github.io/**

The home page has five parts, with links to them in a row under its title (on phones, in a side menu that opens from the button at the top left):

- **Class Notes**: the class notes as PDFs, by semester. They open in the site's own PDF reader, the Library (`reader.html`). Each one can also be downloaded (the original PDF), and so can a semester's notes or all of them: as one zip file on a computer, one file after another on a phone or tablet. Each note's card shows how many times it has been downloaded.
- **Claude Overviews**: course pages written with Claude: summaries, solve sheets and topic pages for semester 4.1, full guides and short notes for semester 3.2.
- **Lab Resources**: links to the lab repositories on GitHub.
- **Lab Projects**: the projects made in the labs, with links to them.
- **Messages**: a box for sending a message to the site's owner.

Under the title, above those links, are the home page's visit count and a bar with the latest announcements. Every course page has a "Report a problem" button at the bottom, and the Library has a Report button. The labs, the projects and the announcements come from a Google Sheet, and the messages, the reports and the counts go into it (see The Google Sheet below).

The site is plain HTML, CSS and JavaScript. GitHub Pages serves the files as they are, with no build step.

## Folders

| Path | What it holds |
|---|---|
| `index.html` | the home page |
| `reader.html` | the Library: reads the PDFs in the browser (with PDF.js) |
| `404.html` | the page GitHub Pages shows at any address that has no page |
| `notes/<semester>/` | the PDFs, one folder per semester (`2_1`, `4_1`) |
| `notes-lite/<semester>/` | the light copies of the PDFs, which the Library shows (`tools/shrink-pdfs.py` makes them); Download gives the originals |
| `courses/<semester>/<course>/` | the Claude overview pages |
| `archive/cse2103/` | the CSE 2103 (Data Structures Codes) pages, and their data in `questions.json` |
| `assets/css/` | `main.css` (home page, Book List, markdown index, CSE 2103 and 404 pages), `reader.css`, `study-4.1.css`, `study-3.2.css`, `report.css` (the "Report a problem" line and form, on the course pages and in the Library: `sheet.js` loads it) |
| `assets/js/` | `theme.js` (the theme and look switches, and the one-row top bar of the 4.1 pages on phones; it also loads `sheet.js`), `library.js` (the notes picker on the home page, with its Download buttons and download counts), `zip.js` (makes the zip file of "Download all notes" and "Download x.y notes" in the browser), `home-nav.js` (the home page's section links: a side drawer on phones), `sheet.js` (everything that uses the Google Sheet: the lab and project lists, the announcement bar, the message box, Report a problem, the counter and the counts) |
| `assets/data/` | `pdfs.json` (the notes, with their sizes), `extras.json` (other pages listed with the notes) |
| `assets/img/` | the drawings, once they exist: the Library's loading picture and the 404 page's picture (see Drawings below) |
| `tools/` | the scripts described below |
| `extra/`, `thesis/` | pages not linked from the home page: Book List, the markdown index, thesis notes and older pages |
| `pages/`, `CSE2103/` | redirect pages: old addresses that send visitors on to the new ones |
| `Templates/` | an example CSE 2103 semester page |
| `robots.txt`, `sitemap.xml` | for search engines |
| `.nojekyll` | tells GitHub Pages to serve the files as they are (no Jekyll) |

## Adding notes

1. Put the PDF in its semester folder, for example `notes/4_1/`.
2. Run `python3 tools/shrink-pdfs.py`. It makes the light copy that the Library shows, in `notes-lite/4_1/`: the same pages with the scans at 150 dpi, about half the size, so the note opens sooner. It needs Ghostscript (`sudo apt install ghostscript`) and takes about 10 seconds a note.
3. Run `python3 tools/make-manifest.py`. It adds the new PDF to `assets/data/pdfs.json`, with a title guessed from the file name, and writes every note's size there (the home page shows it on the Download buttons). Then it rewrites the plain list of notes in `index.html` (between the `notes-list` markers): visitors without JavaScript see that list, and `library.js` turns it into the semester buttons and note cards. It also names any note whose light copy is missing or out of date.
4. Fix the new entry's `title` and `course` in `pdfs.json` by hand, and fill in its `code`: the course code, such as `CSE 4113`, shown on the note card.
5. Run `python3 tools/make-manifest.py` again, so the plain list gets the title and code.
6. Commit the PDF, its light copy, `notes-lite/sources.json`, `pdfs.json` and `index.html`.

To replace a note with a new version, put the new PDF in place of the old one, run steps 2 and 3 again (the light copy, and the new size), and commit the PDF, its light copy, `notes-lite/sources.json`, `pdfs.json` and `index.html`. `notes-lite/sources.json` records which version of each PDF its light copy was made from; `python3 tools/shrink-pdfs.py --check` only lists the copies that are missing or out of date. The originals in `notes/` are never changed.

Pages that are not PDFs but belong with a semester's notes (such as Data Structures Codes) go in `assets/data/extras.json`, with a `code` like the notes. Run `python3 tools/make-manifest.py` after editing it (`--home` only rewrites the plain list).

**Room on GitHub.** GitHub Pages serves sites up to 1 GB. This one is about 350 MB with the light copies, and each new note adds its own size plus about half of that for its light copy. A PDF that is replaced stays in the repo's history for good, so the repo grows with every new version of a note even when the site does not. If it ever gets tight, the originals can move to a repo of their own, with Download pointing there.

## The Google Sheet

The labs, the projects and the announcements come from a Google Sheet, and the messages, the problem reports and the visit and download counts go into it. The site reads four of its tabs, which are published as CSV files (File > Share > Publish to web), and sends to a small script that belongs to the sheet (Extensions > Apps Script), published as a web app. The tabs' links and the script's link (it ends in `/exec`) are at the top of `assets/js/sheet.js`. The site needs nothing else, so the sheet itself stays private (not shared by link).

| Tab | What it holds | Written by | Published |
|---|---|---|---|
| `LabTable` | the labs in Lab Resources | you | yes |
| `Projects` | the projects in Lab Projects | you | yes |
| `Announcement Board` | the announcements | you | yes |
| `Counter` | the counts the site shows: formulas that add up `Events` | you (the headers) and the script's setup (the formulas) | yes |
| `Messages` | the messages from the home page | the script | never |
| `Reports` | the problems reported from the course pages and the Library | the script (you tick Fixed) | never |
| `Events` | one row per page visit or note download | the script | never |

**Publish only those four tabs.** In Publish to web, under "Published content and settings", untick "Entire document" and pick `LabTable`, `Projects`, `Announcement Board` and `Counter`. With the entire document published, anyone could read every tab, `Messages` and `Reports` included, by changing the tab's number in a link. Google republishes a tab a few minutes after it changes, so an edit shows on the site a few minutes later.

The site and the script find columns by their header names (case, spaces and punctuation don't matter), so the columns can be in any order, but a renamed header is no longer found.

### Labs and projects

`LabTable` has one row per lab: Semester, Lab Code, Lab Name, Github Link, then as many pairs Button 1 / Link 1, Button 2 / Link 2, ... as the lab needs. A row without a Lab Name is skipped, a lab with no link at all is hidden, and a button needs both its words and its link. `Projects` has one row per project: Semester, Lab Code, Lab Name, Project Title, Github Link. A project shows once it has a title and a link; while none has, the Lab Projects card and its link are hidden. Links must start with `https://`. Both lists are grouped by semester, the semesters in the order they first appear in the tab, and keep the tab's order within a semester.

The home page reads both tabs and redraws a list that has changed, but `index.html` keeps its own copy of both lists: visitors without JavaScript see only that copy, and the others see it until the tab has been read. So after editing either tab, wait a few minutes for Google to republish it, then run `python3 tools/sheet-to-home.py`, which copies both tabs into `index.html`, and commit `index.html`. With `--check` it only says whether `index.html` matches the sheet.

### Announcements

Add a row to `Announcement Board`: the Date (it can be left empty, and shows as the sheet shows it) and the Announcement. The bar under the home page's title shows the last 5 announcements, the newest (the lowest row) first, or "No announcements right now" when there are none. Announcements are plain text: a link in one shows as words, not as a link. There is nothing to run: `index.html` keeps no copy of them, so visitors without JavaScript see no bar.

### Messages and reports

A message from the home page's message box arrives in `Messages`, and a report from "Report a problem" arrives in `Reports`, with the page's address (in the Library, the note and the page of it in view). The script emails you:

- the messages 5 at a time: one email once 5 are waiting, and every day at about 9:00 (the sheet's time zone), one email with all the waiting messages if one of them has waited more than 7 days;
- each report as it arrives, up to about 20 emails a day (past that, reports are only in the sheet).

The emails go to the address in the script's Project Settings (the gear), under Script properties, as `mail-to`; setup puts your own address there if it is empty. The script stops taking messages, or reports, after about 50 in a day.

A message counts as emailed once its Emailed cell holds anything (the script writes the time there): type an `x` there to leave a message out of the emails. Each report gets a checkbox in Fixed, to tick once it is fixed. The script adds each row under the last filled one, so don't fill whole columns of `Messages`, `Reports` or `Events` with checkboxes or formulas.

### The counter

On dumbsolns.github.io only (not on a copy opened from disk or a local server), each page sends one visit per browser tab (reloading it doesn't count again), and each download of a note is sent: a note card's Download, a "(download)" link, the Library's Download, and each note of "Download x.y notes" and "Download all notes". The script writes one row into `Events` for each: the time, visit or download, the page or note, and the note's semester. No cookies are sent, and nothing about the visitor is kept. The script stops taking them after about 5000 in a day.

`Counter` adds them up. Its first row holds the headers `Visit` and `Download 1.1` to `Download 4.2`, and setup writes the formulas: in row 2, under `Visit`, the home page's visits (the number under its title) and under each `Download x.y`, that semester's downloads; from cell A4 down, the visits of every page, and from D4 down, the downloads of every note, most first (the note cards show those). The counts are approximate: a visit whose request is blocked or fails isn't counted, and your own visits count too.

### The script

The script lives in the sheet: Extensions > Apps Script. The comments at its top explain it. To run one of its functions, pick it in the bar above the code and click Run.

- **`setup`** checks the tabs' headers first: if something is wrong, it changes nothing and says in the log what to fix. Then it makes `Messages`, `Reports` or `Events` if one is missing, writes the formulas of `Counter` (a cell that already holds something else is left alone, and named in the log), puts your address in `mail-to` if it is empty, and starts the daily check. Running it again is safe: do it if `Counter` loses its formulas, or after moving the columns of `Events`.
- **`sendWaitingMessages`** emails all the waiting messages at once.
- **After changing the script,** saving is not enough: Deploy > Manage deployments > the pencil icon > Version: New version > Deploy. The link stays the same.
- **If the link is ever abused** (a flood of messages, say), make a new deployment instead: Deploy > New deployment > Web app, with "Execute as: Me" and "Who has access: Anyone". Put its `/exec` link in `LINKS.script` at the top of `assets/js/sheet.js` and commit it; once that is live (see Publishing), archive the old deployment (Deploy > Manage deployments), which stops the old link.

## Adding a CSE 2103 semester

The CSE 2103 pages are built from `archive/cse2103/questions.json`, so edit that file, not the pages:

- `python3 tools/build-cse2103.py --new "Fall 2023"` adds an empty semester to the data file and builds the pages.
- Fill in its questions in `questions.json` (copy an existing question), then run `python3 tools/build-cse2103.py`.
- `python3 tools/build-cse2103.py --check` only reports what would change.

## Adding a page

Copy a page like the new one, one that visitors can reach from the home page (the others lack some of the lines below), and put the copy in a folder just as deep, so its paths to `assets/` still work. In its `<head>`, rewrite these for the new page and leave the rest as it is:

- `<title>` and `og:title`: its title;
- `<meta name="description">` and `og:description`: a sentence or two about it, shown in search results and on the card a chat shows for a link to it;
- `og:url`: its full address, starting with `https://dumbsolns.github.io/`.

Then link it from a page visitors can reach, and run `python3 tools/make-sitemap.py` (see Search engines). A new part of the home page also needs its link in the row under the title (the `<nav class="home-nav">` in `index.html`), which phones show as the side menu.

## Theme and look

Every page except four has a System / Light / Dark switch: the two in `thesis/`, and the IPE working papers and the Pattern RL guide (in `courses/4_1/ipe/extra/` and `courses/4_1/pattern/extra/`), which keep their own look. The home page, the CSE 2103 pages, Book List, the markdown index and the 404 page also have a Legacy / Modern switch: Legacy is the site's original look, Modern the newer one with cards. Visitors' choices are kept in their browser.

A new page gets the switches from three things, all to copy from an existing page:

- the one-line script in `<head>` that applies the stored choice before the page shows;
- `<script src="…/assets/js/theme.js" defer></script>`, which draws the buttons into `<span data-theme-switch></span>` (`data-theme-switch="labels"` adds the words);
- for a page with both looks, `data-look="legacy"` on `<html>` (`main.css` holds the two looks).

The top of `assets/js/theme.js` explains the details.

Changing the theme or the look fades the new look in over the old one (0.3 s), and going from one page to another fades the old page out and then the new one in. Both come from the block headed "Page transitions" in `main.css`, `study-3.2.css` and `study-4.1.css`. It has to stay the same in all three: a page loads only its own stylesheet, and the fade between two pages only runs when both ask for it. Browsers without support, and devices set to reduce motion, skip the fades; the four pages named above, which keep their own look, have neither.

## Drawings

Two pictures are meant to be drawn by hand: the Library's loading picture, shown while a note loads (only when that takes longer than about 0.3 seconds), and the 404 page's picture. Until a drawing exists, the Library shows three turning pages instead and the 404 page shows none. Both pages already ask for the file, so a drawing needs no change to them; while it is missing, that costs one small request.

To add one, draw its frames as PNG files of one size, named in order (`01.png`, `02.png`, ...), or make one GIF, then run:

- the loading picture, shown at 128 x 128 px (square frames): `python3 tools/make-anim.py FRAMES assets/img/loading`
- the 404 picture, shown at 240 x 180 px (frames 4 wide by 3 high): `python3 tools/make-anim.py FRAMES assets/img/404 --width 480`

`FRAMES` is the folder of PNG files, or the GIF. The tool writes the animation (`.webp`, one file that loops) at twice the size it is shown, and its first frame as a still picture (`-still.png`), which visitors whose device asks for less motion see instead. `--fps` sets the speed of PNG frames (10 a second if not given); a GIF keeps its own timing. Keep each animation under about 200 KB (the tool warns): it loads while the visitor waits, so a heavy one slows the very wait it is meant to fill. Commit both files. The tool needs Pillow (`python3 -m pip install pillow`).

## Search engines

`robots.txt` lets every page be crawled, except the light copies in `notes-lite/` (searches should find the originals), and points at `sitemap.xml`. Run `python3 tools/make-sitemap.py` after adding, moving or first linking a page: it lists the pages a visitor can reach from the home page. With `--check` it only says whether the sitemap is up to date.

## Old addresses

The pages in `pages/` and `CSE2103/` are the site's old addresses. Each one only sends visitors on to its new page, so old links keep working. `python3 tools/remove-redirects.py` lists them and anything that still links to them. With `--apply` it deletes them (with `git rm`) once nothing links to them any more.

## Trying changes locally

From the top folder of the repo, run `python3 -m http.server 8000` and open <http://localhost:8000/>. Most pages also work straight from disk, but use the server for the Library: some browsers will not let it load `pdfs.json` and the PDFs from disk. The 404 page only appears on GitHub; locally, open <http://localhost:8000/404.html>.

Locally the pages read the Google Sheet as the site does. A message or a report sent from a local copy goes to the real sheet (a report emails you at once), so delete test ones afterwards; visits and downloads are only counted on dumbsolns.github.io.

## Publishing

GitHub Pages publishes the `main` branch, from its top folder. A change is live a few minutes after it reaches `main`.
