/* sheet.js: the parts of the site that use the Google Sheet (issue #18): on the home page, the
   lists, the announcement bar, the message box and the counts; on the course pages and in the
   reader, "Report a problem"; on every page, the counter. theme.js loads this file on every page
   that has theme.js (the home page has its own <script> for it). The sheet's public tabs are read
   through their "Publish to web" CSV links (LINKS below), on the home page only. The only things
   sent are a visitor's message (the message box), a report (Report a problem), and, on the site
   itself, visits and downloads (the counter), all at the end of this file.

   Two lists follow a tab: Lab Resources (#labs-list, the LabTable tab) and Projects
   (#projects-list, the Projects tab). index.html ships each list, written there by
   tools/sheet-to-home.py from the same tab: it is what visitors see first, and all they see
   without JavaScript, offline, or when Google can't be reached. Then, for each list, this script:
   1. reads the list on the page, the same way it reads the sheet, so the two can be compared;
   2. shows the copy of the tab this browser kept on an earlier visit, if the page still ships
      the list it shipped then (so the kept copy is the newer one) and the two differ;
   3. reads the tab, and redraws the list only if it differs from what is on screen; then it
      keeps that copy (localStorage "sheet:labs", "sheet:projects").
   A list that is the same is never redrawn: no flash, no jump. If the tab can't be read, or has
   no usable row (a header renamed, say), what is on screen stays. The list's box gets
   data-sheet="done" once the tab has been read or given up, and data-source="kept" or "sheet"
   when it was redrawn from one of them.

   The tabs have one row per lab or project. Their columns are found by their header names (case,
   spaces and punctuation don't matter). A link is used only if it is https:// with a plain host
   name (letters, digits, dots and dashes), like https://github.com/... Both lists keep the tab's
   order, grouped under "Semester x.y" headings in the order the semesters first appear.
   Everything goes into the page with textContent, never as HTML. tools/sheet-to-home.py follows
   the same rules, character for character (the same spaces, the same link pattern, the same way
   of reading quotes), so the lists it writes are never redrawn.

   LabTable: Semester, Lab Code, Lab Name, Github Link, and the pairs Button 1 / Link 1,
   Button 2 / Link 2, ... (as many as you like). A row without a name is skipped, a lab with no
   link at all is hidden, and a button needs both its words and its link.

   Projects: Semester, Lab Code, Lab Name, Project Title, Github Link. A project shows once it has
   a title and a link. While none has, the Projects card and its section link stay hidden.

   Announcement Board: Date, Announcement. The bar under the title (#announcements) shows the
   last 5 rows that have words, the newest (the lowest row) first, each with its date as written
   in the sheet, or "No announcements right now". It follows its tab like the lists, but
   index.html ships the bar hidden and empty: this script shows it, at once from the copy this
   browser kept ("sheet:announcements"), or on a first visit with a placeholder until the tab
   answers (if the tab can't be read then, the bar goes). So there is no bar without JavaScript.

   The message box (#messages, the last card) sends a message to the sheet's script (LINKS.script,
   its web app's /exec link), which writes it into the Messages tab: JSON in a plain-text POST
   (a "simple" request: no preflight, no cookies), {"kind": "message", "name", "contact",
   "message", "trap": the hidden field bots fill in, "waited": ms on the page}. The script answers
   {"ok": true} or {"ok": false, "error": "..."} (empty, too-long, too-soon, limit, busy, ...).

   Report a problem: on a course page (its address under courses/), a line at the bottom of the
   page ("Found a mistake on this page? Report a problem"); in the reader, its Report buttons
   (reader.html has them: in the toolbar, and in the Library sheet on phones). They open the same
   small form, a dialog built here and styled by assets/css/report.css, which this file loads on
   those pages only: what's wrong (required, up to 1000 characters) and a contact (optional). It
   is sent like a message, as {"kind": "report", "page": the page's address on the site (in the
   reader, the open note and the page in view), "text", "contact", "trap", "waited"}; the script
   writes it into the Reports tab and emails it at once. Without JavaScript there is no line and
   no button: sending needs it.

   The counter: only on the site itself (HOST; not from the disk, a local server or a test server),
   visits and downloads go to the script, which writes one row each into the Events tab (its
   Counter tab adds them up). A visit: once per page per visit (sessionStorage "sheet:visit:" + the
   page: seen again in the same tab, a page is not counted again), once the page has loaded and is
   shown. The page is its address on the site without the query and the hash (folder/ is
   folder/index.html; the reader is reader.html whatever note it shows; the 404 page is 404.html
   whatever address it is at). A download: a click on any link that downloads a PDF from notes/ (a
   note's Download and "(download)" on the home page, Download in the reader). library.js hands
   over the notes of "Download x.y notes" and "Download all notes" as one "sheet:downloads" event
   (once the zip file is saved, or the downloads have started: those started before Stop), and
   marks its own hidden links data-no-count, so they are not counted twice. They go as {"kind":
   "events", "events": [{"kind": "visit", "item": "index.html"}, {"kind": "download", "item":
   "notes/2_1/ds.pdf", "semester": "2.1"}]} (the semester from the note's folder), at most
   EVENTS_MAX to a request, in the background: no cookies, no answer waited for or shown, and
   leaving the page does not stop it (keepalive). Nothing about the visitor is in them.
   The counts, on the home page: the Counter tab's "Visit" (row 2: the home page's visits) goes over
   the words under the title (#home-visits), and each note's downloads (the list
   under the cells "Note" and "Downloads") on its card: library.js draws those, from
   window.siteCounts and the "sheet:counts" event. The counts read last are kept (localStorage
   "sheet:counter") and shown at once on the next visit, then the tab's. A count of 0 shows
   nothing. */
(function () {
  "use strict";
  var LINKS = {
    labs: "https://docs.google.com/spreadsheets/d/e/2PACX-1vSkJVDhwGteIaU4FnQwbQabz1LDUjvGKgk9vFfA_XwfAvSS2PGVIqQFJx4U3nlWgKfiXrkaDPJg8PXe/pub?gid=0&single=true&output=csv",
    projects: "https://docs.google.com/spreadsheets/d/e/2PACX-1vSkJVDhwGteIaU4FnQwbQabz1LDUjvGKgk9vFfA_XwfAvSS2PGVIqQFJx4U3nlWgKfiXrkaDPJg8PXe/pub?gid=1763361364&single=true&output=csv",
    announcements: "https://docs.google.com/spreadsheets/d/e/2PACX-1vSkJVDhwGteIaU4FnQwbQabz1LDUjvGKgk9vFfA_XwfAvSS2PGVIqQFJx4U3nlWgKfiXrkaDPJg8PXe/pub?gid=1576096278&single=true&output=csv",
    counter: "https://docs.google.com/spreadsheets/d/e/2PACX-1vSkJVDhwGteIaU4FnQwbQabz1LDUjvGKgk9vFfA_XwfAvSS2PGVIqQFJx4U3nlWgKfiXrkaDPJg8PXe/pub?gid=691658138&single=true&output=csv",
    script: "https://script.google.com/macros/s/AKfycbwO6aEmixTBLI1A4vxq9tDSVj_lGUFcQWuOfNmdnbIc8U8L6TSBmlOUEVq218aHsj2l/exec"
  };
  var WAIT = 15000; /* ms before a slow sheet is given up */
  var BOM = String.fromCharCode(0xfeff);
  /* the characters taken as spaces (runs become one space), written out so the tool can use the
     same ones: control characters, and the spaces of \s */
  var SPACES = /[\x00-\x20\x7f\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+/g;
  var LINK = /^https:\/\/[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*(:[0-9]+)?([\/?#][^\x00-\x20\x7f"<>]*)?$/;
  var DOT = " \u00b7 "; /* between a project's lab and its code */
  var LAST = 5; /* the announcements in the bar: the last rows of the tab that have words */
  var NONE = "No announcements right now";
  var DATE_SHAPE = "\u2007\u2007\u2007\u2007\u2007\u2007\u2007\u2007\u2007\u2007"; /* the placeholder's date: a date's width */
  var SEND_WAIT = 30000; /* ms before a message that got no answer is given up */
  var SEND_AFTER = 3100; /* ms the page must have been open before a message goes (the script wants 3000) */
  /* what the message box says; the script's answers with words of their own are SAID */
  var SAY = {
    sending: "Sending\u2026",
    sent: "Sent, thank you!",
    empty: "Please write a message first.",
    "too-long": "That is too long: please make it shorter.",
    "too-soon": "Please wait a few seconds, then send it again.",
    limit: "Too many messages today: please try again tomorrow. Your message is still here.",
    busy: "Busy for a moment: please try again. Your message is still here.",
    failed: "It could not be sent: please try again later. Your message is still here."
  };
  var SAID = { empty: 1, "too-long": 1, "too-soon": 1, limit: 1, busy: 1 };
  /* what the report form says */
  var SAY_REPORT = {
    sending: "Sending\u2026",
    sent: "Sent, thank you!",
    empty: "Please say what is wrong first.",
    "too-long": "That is too long: please make it shorter.",
    "too-soon": "Please wait a few seconds, then send it again.",
    limit: "Too many reports today: please try again tomorrow. What you wrote is still here.",
    busy: "Busy for a moment: please try again. What you wrote is still here.",
    failed: "It could not be sent: please try again later. What you wrote is still here."
  };
  var PAGE_MAX = 300; /* the script's limit for a report's page */
  var HOST = "dumbsolns.github.io"; /* the counter counts only here */
  var ITEM = /^[A-Za-z0-9][A-Za-z0-9._~\/%-]*$/; /* a page or a note, as the script takes it */
  var ITEM_MAX = 300; /* the script's limit for a page or a note */
  var EVENTS_MAX = 50; /* the script's limit for the events of one request */
  /* this file's address is ROOT + "assets/js/sheet.js": ROOT is the site's root, on GitHub Pages,
     a local server or the disk */
  var SELF = document.currentScript;
  var ROOT = (function () {
    var m = SELF && SELF.src ? /^(.*\/)assets\/js\/sheet\.js([?#].*)?$/.exec(SELF.src) : null;
    return m ? m[1] : "";
  })();
  var START = Date.now();
  var LIVE = location.hostname === HOST;

  if (!window.fetch || !window.JSON) return;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function norm(s) {
    return String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  function clean(s) {
    return String(s == null ? "" : s).replace(SPACES, " ").replace(/^ | $/g, "");
  }

  /* an https:// link (LINK), or "" */
  function https(s) {
    s = clean(s);
    return LINK.test(s) ? s : "";
  }

  /* the items in the order the page shows them: grouped by semester, the semesters in the order
     they first appear, each semester's items in the tab's order */
  function grouped(items) {
    var groups = [], at = {};
    items.forEach(function (item) {
      var k = "s" + item.semester;
      if (!Object.prototype.hasOwnProperty.call(at, k)) {
        at[k] = groups.length;
        groups.push({ semester: item.semester, items: [] });
      }
      groups[at[k]].items.push(item);
    });
    return groups;
  }

  function flat(groups) {
    var out = [];
    groups.forEach(function (g) { out = out.concat(g.items); });
    return out;
  }

  /* CSV (RFC 4180, as Google writes it) -> rows of cells. A quote starts a quoted part only at the
     start of a cell; anywhere else it is just a character (as Python's csv module reads it). */
  function parseCSV(text) {
    var rows = [], row = [], cell = "", quoted = false, start = true, i, c;
    if (text.charAt(0) === BOM) text = text.slice(1);
    for (i = 0; i < text.length; i++) {
      c = text.charAt(i);
      if (quoted) {
        if (c !== '"') cell += c;
        else if (text.charAt(i + 1) === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else if (c === '"' && start) {
        quoted = true;
        start = false;
      } else if (c === ",") {
        row.push(cell);
        cell = "";
        start = true;
      } else if (c === "\n" || c === "\r") {
        if (c === "\r" && text.charAt(i + 1) === "\n") i++;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
        start = true;
      } else {
        cell += c;
        start = false;
      }
    }
    if (cell !== "" || row.length) {
      row.push(cell);
      rows.push(row);
    }
    return rows;
  }

  /* a tab's header row -> where a column is (-1 if it isn't there) */
  function columns(rows) {
    var head = rows[0].map(norm);
    return { head: head, at: function (name) { return head.indexOf(name); } };
  }

  /* LabTable rows -> [{semester, code, name, repo, buttons: [{label, link}]}] in the page's order,
     or null */
  function readLabs(rows) {
    if (!rows.length) return null;
    var cols = columns(rows), head = cols.head;
    var cName = cols.at("labname"), cSem = cols.at("semester"), cCode = cols.at("labcode"), cRepo = cols.at("githublink");
    if (cName < 0) return null;
    var pairs = [];
    head.forEach(function (h, i) {
      var m = /^button([0-9]+)$/.exec(h), j = m ? head.indexOf("link" + m[1]) : -1;
      if (j >= 0) pairs.push({ n: Number(m[1]), label: i, link: j });
    });
    pairs.sort(function (a, b) { return a.n - b.n; });
    var labs = [];
    rows.slice(1).forEach(function (r) {
      var get = function (i) { return i >= 0 ? clean(r[i]) : ""; };
      var lab = { semester: get(cSem), code: get(cCode), name: get(cName), repo: https(get(cRepo)), buttons: [] };
      if (!lab.name) return;
      pairs.forEach(function (p) {
        var label = get(p.label), link = https(get(p.link));
        if (label && link) lab.buttons.push({ label: label, link: link });
      });
      if (lab.repo || lab.buttons.length) labs.push(lab);
    });
    return labs.length ? flat(grouped(labs)) : null;
  }

  /* Projects rows -> [{semester, code, lab, title, link}] in the page's order (none yet: []), or
     null when there is no Project Title column */
  function readProjects(rows) {
    if (!rows.length) return null;
    var cols = columns(rows);
    var cTitle = cols.at("projecttitle"), cSem = cols.at("semester"), cCode = cols.at("labcode"),
        cLab = cols.at("labname"), cLink = cols.at("githublink");
    if (cTitle < 0) return null;
    var projects = [];
    rows.slice(1).forEach(function (r) {
      var get = function (i) { return i >= 0 ? clean(r[i]) : ""; };
      var p = { semester: get(cSem), code: get(cCode), lab: get(cLab), title: get(cTitle), link: https(get(cLink)) };
      if (p.title && p.link) projects.push(p);
    });
    return flat(grouped(projects));
  }

  /* Announcement Board rows -> the last LAST announcements with words, the newest (the lowest
     row) first: [{date, text}] (none yet: []), or null when there is no Announcement column */
  function readAnnouncements(rows) {
    if (!rows.length) return null;
    var cols = columns(rows), cText = cols.at("announcement"), cDate = cols.at("date");
    if (cText < 0) return null;
    var out = [];
    rows.slice(1).forEach(function (r) {
      var get = function (i) { return i >= 0 ? clean(r[i]) : ""; };
      var a = { date: get(cDate), text: get(cText) };
      if (a.text) out.push(a);
    });
    return out.slice(-LAST).reverse();
  }

  /* a list on the page -> its items: the semester headings and the cards under them */
  function fromPage(box, item) {
    var items = [], semester = "";
    Array.prototype.forEach.call(box.children, function (node) {
      if (node.matches("h3.home-semester")) {
        semester = clean(node.getAttribute("data-semester"));
        return;
      }
      if (!node.matches("ul.home-grid")) return;
      Array.prototype.forEach.call(node.children, function (li) {
        var one = item(li, semester);
        if (one) items.push(one);
      });
      semester = "";
    });
    return items;
  }

  function text(node, sel) {
    var n = node.querySelector(sel);
    return n ? clean(n.textContent) : "";
  }

  function labFromPage(li, semester) {
    var name = li.querySelector(".home-name");
    if (!name) return null;
    var a = name.querySelector("a");
    return {
      semester: semester,
      code: text(li, ".home-code"),
      name: clean(name.textContent),
      repo: a ? a.getAttribute("href") : "",
      buttons: Array.prototype.map.call(li.querySelectorAll(".home-links a"), function (b) {
        return { label: clean(b.textContent), link: b.getAttribute("href") };
      })
    };
  }

  function projectFromPage(li, semester) {
    var a = li.querySelector(".home-name a");
    if (!a) return null;
    return { semester: semester, code: text(li, ".project-code"), lab: text(li, ".project-lab"),
             title: clean(a.textContent), link: a.getAttribute("href") };
  }

  /* the bar as index.html ships it: hidden and empty, nothing shown yet (so whatever the tab or
     the kept copy has, even no announcement, is drawn) */
  function announcementsFromPage() {
    return null;
  }

  /* kept copies, checked again like the tab (they come from storage), or null */
  function checkedLabs(list) {
    if (!Array.isArray(list)) return null;
    var labs = [];
    list.forEach(function (lab) {
      if (!lab || typeof lab !== "object") return;
      var one = { semester: clean(lab.semester), code: clean(lab.code), name: clean(lab.name), repo: https(lab.repo), buttons: [] };
      (Array.isArray(lab.buttons) ? lab.buttons : []).forEach(function (b) {
        var label = b ? clean(b.label) : "", link = b ? https(b.link) : "";
        if (label && link) one.buttons.push({ label: label, link: link });
      });
      if (one.name && (one.repo || one.buttons.length)) labs.push(one);
    });
    return labs.length ? flat(grouped(labs)) : null;
  }

  function checkedProjects(list) {
    if (!Array.isArray(list)) return null;
    var projects = [];
    list.forEach(function (p) {
      if (!p || typeof p !== "object") return;
      var one = { semester: clean(p.semester), code: clean(p.code), lab: clean(p.lab), title: clean(p.title), link: https(p.link) };
      if (one.title && one.link) projects.push(one);
    });
    return flat(grouped(projects));
  }

  function checkedAnnouncements(list) {
    if (!Array.isArray(list)) return null;
    var out = [];
    list.forEach(function (a) {
      if (!a || typeof a !== "object") return;
      var one = { date: clean(a.date), text: clean(a.text) };
      if (one.text) out.push(one);
    });
    return out.slice(0, LAST);
  }

  /* the semester headings and a grid of cards for each, in place of what the box held */
  function draw(box, items, card) {
    var frag = document.createDocumentFragment();
    grouped(items).forEach(function (g) {
      if (g.semester) {
        var h = el("h3", "home-semester", "Semester " + g.semester);
        h.setAttribute("data-semester", g.semester);
        frag.appendChild(h);
      }
      var ul = el("ul", "home-grid");
      g.items.forEach(function (item) { ul.appendChild(card(item)); });
      frag.appendChild(ul);
    });
    box.textContent = "";
    box.appendChild(frag);
  }

  function labCard(lab) {
    var li = el("li", "home-item"), name = el("h4", "home-name");
    if (lab.repo) {
      var a = el("a", null, lab.name);
      a.setAttribute("href", lab.repo);
      name.appendChild(a);
    } else name.textContent = lab.name;
    li.appendChild(name);
    if (lab.code) li.appendChild(el("p", "home-code", lab.code));
    if (lab.buttons.length) {
      var p = el("p", "home-links");
      lab.buttons.forEach(function (b) {
        var btn = el("a", "home-btn", b.label);
        btn.setAttribute("href", b.link);
        p.appendChild(btn);
      });
      li.appendChild(p);
    }
    return li;
  }

  function projectCard(project) {
    var li = el("li", "home-item"), name = el("h4", "home-name"), a = el("a", null, project.title);
    a.setAttribute("href", project.link);
    name.appendChild(a);
    li.appendChild(name);
    if (project.lab || project.code) {
      var p = el("p", "home-code");
      if (project.lab) p.appendChild(el("span", "project-lab", project.lab));
      if (project.lab && project.code) p.appendChild(document.createTextNode(DOT));
      if (project.code) p.appendChild(el("span", "project-code", project.code));
      li.appendChild(p);
    }
    return li;
  }

  /* change() changes the bar. When the bar is above the part of the page in view (the visitor
     scrolled past it, or opened a section link), that part stays where it was: Chrome and
     Firefox keep it there themselves (scroll anchoring: then nothing is left to move), Safari
     doesn't. Measured on <main>, the first thing under the bar that is always in the page (on
     phones the section links are a drawer). Not while the page is still loading: then the
     browser is still taking the visitor to the section link itself. The home page doesn't
     scroll smoothly, so the correction is instant. */
  function steady(change) {
    var main = document.readyState === "complete" ? document.querySelector("main") : null;
    var before = main ? main.getBoundingClientRect().top : 0;
    change();
    var moved = main ? main.getBoundingClientRect().top - before : 0;
    if (before < 0 && moved) window.scrollBy(0, moved);
  }

  /* the bar's announcements, in place of what it held: the date (if any), then the words; or
     the line that says there is none. The list takes the keyboard (to scroll it) only while it
     has announcements */
  function drawAnnouncements(box, items) {
    var bar = document.getElementById("announcements");
    steady(function () {
      var frag = document.createDocumentFragment();
      items.forEach(function (a) {
        var li = el("li", "announce-item");
        if (a.date) li.appendChild(el("span", "announce-date", a.date));
        li.appendChild(el("span", "announce-text", a.text));
        frag.appendChild(li);
      });
      if (!items.length) frag.appendChild(el("li", "announce-item announce-none", NONE));
      box.textContent = "";
      box.appendChild(frag);
      box.removeAttribute("aria-busy");
      if (items.length) box.setAttribute("tabindex", "0");
      else box.removeAttribute("tabindex");
      if (bar) bar.hidden = false;
    });
  }

  /* a first visit (no kept copy): the bar with a placeholder until the tab answers, two
     announcements' shapes (hidden from screen readers; the list says it is busy) */
  function announcementsWaiting(box) {
    var bar = document.getElementById("announcements");
    var frag = document.createDocumentFragment();
    for (var i = 0; i < 2; i++) {
      var li = el("li", "announce-item announce-skeleton");
      li.setAttribute("aria-hidden", "true");
      li.appendChild(el("span", "announce-date", DATE_SHAPE));
      li.appendChild(el("span", "announce-text", "Loading"));
      frag.appendChild(li);
    }
    box.textContent = "";
    box.appendChild(frag);
    box.setAttribute("aria-busy", "true");
    if (bar) bar.hidden = false;
  }

  /* the tab couldn't be read and nothing but the placeholder was shown: no bar */
  function announcementsUnanswered(box) {
    var bar = document.getElementById("announcements");
    steady(function () {
      box.textContent = "";
      box.removeAttribute("aria-busy");
      if (bar) bar.hidden = true;
    });
  }

  /* the Projects card and its section link show only while there is a project */
  function projectsShown(any) {
    var card = document.getElementById("projects"), link = document.querySelector('#home-nav a[href="#projects"]');
    var was = card ? !card.hidden : false;
    if (card) card.hidden = !any;
    if (link) link.hidden = !any;
    if (any && !was && card && location.hash === "#projects") card.scrollIntoView();
  }

  /* ms since the page began to load */
  function onPage() {
    return window.performance && performance.now ? performance.now() : Date.now() - START;
  }

  /* one request to the sheet's script (LINKS.script, its web app's /exec link): data as JSON in a
     plain-text POST (a "simple" request: no preflight, no cookies). done(null) once the script has
     it; otherwise done(code): a code of SAID, or "failed" (no answer in SEND_WAIT, an HTTP error,
     or an answer other than {"ok": true}) */
  function toScript(data, done) {
    var stop = window.AbortController ? new AbortController() : null;
    var timer = stop ? setTimeout(function () { stop.abort(); }, SEND_WAIT) : 0;
    fetch(LINKS.script, { method: "POST", body: JSON.stringify(data), credentials: "omit",
                          headers: { "Content-Type": "text/plain;charset=utf-8" },
                          signal: stop ? stop.signal : undefined })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      })
      .then(function (answer) {
        var a = JSON.parse(answer);
        if (!a || a.ok !== true) throw new Error((a && typeof a.error === "string" && a.error) || "no answer");
        return null;
      })
      .catch(function (e) {
        var why = e && e.message;
        if (window.console) console.warn("sheet.js: the " + data.kind + " was not sent (" + why + ")");
        return SAID[why] === 1 ? why : "failed";
      })
      .then(function (code) {
        clearTimeout(timer);
        done(code);
      });
  }

  /* a form that sends to the script (the message box, the report form). f: form; text, its field
     (required: empty, or only spaces, sends nothing); send, its button; status; count, its counter
     up to max; words, what it says (SAY, SAY_REPORT); data(waited), what it sends. Nothing goes
     before the page has been open SEND_AFTER ms (the script takes nothing quicker than 3 s: the
     wait shows as "Sending"). While it goes, the form is busy and Send is off: a second click or
     Enter sends nothing. Once the script has it, the text is cleared; if not, it stays, and the
     form says why. */
  function sender(f) {
    var sending = false;
    function say(what, error) {
      f.status.textContent = f.words[what];
      f.status.classList.toggle("is-error", !!error);
      f.status.classList.toggle("is-sent", !error && what === "sent");
    }
    function counted() {
      f.count.textContent = f.text.value.length + " / " + f.max;
    }
    f.form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (sending) return;
      if (!f.text.value.trim()) {
        say("empty", true);
        f.text.setAttribute("aria-invalid", "true");
        f.text.focus();
        return;
      }
      sending = true;
      f.send.setAttribute("aria-disabled", "true");
      f.form.setAttribute("aria-busy", "true");
      say("sending");
      setTimeout(function () {
        toScript(f.data(Math.round(onPage())), function (code) {
          if (code) say(code, true);
          else {
            f.text.value = "";
            counted();
            say("sent");
          }
          sending = false;
          f.send.removeAttribute("aria-disabled");
          f.form.removeAttribute("aria-busy");
        });
      }, Math.max(0, SEND_AFTER - onPage()));
    });
    f.text.addEventListener("input", function () {
      counted();
      if (f.text.value.trim()) f.text.removeAttribute("aria-invalid");
    });
    counted();
    return { busy: function () { return sending; } };
  }

  /* the message box (#messages): index.html ships its form disabled; this turns it on, and sender()
     sends what the visitor wrote */
  function messageBox() {
    var form = document.getElementById("message-form"), fields = document.getElementById("message-fields");
    if (!form || !fields || !LINKS.script) return;
    var name = document.getElementById("message-name"), contact = document.getElementById("message-contact");
    var text = document.getElementById("message-text"), trap = document.getElementById("message-website");
    var send = form.querySelector(".message-send"), status = document.getElementById("message-status");
    var count = document.getElementById("message-count");
    if (!name || !contact || !text || !trap || !send || !status || !count) return;
    sender({ form: form, text: text, send: send, status: status, count: count, words: SAY,
             max: text.maxLength > 0 ? text.maxLength : 2000,
             data: function (waited) {
               return { kind: "message", name: name.value, contact: contact.value, message: text.value,
                        trap: trap.value, waited: waited };
             } });
    fields.disabled = false;
  }

  /* a part of an address with the characters outside `keep` %-encoded */
  function encoded(s, keep) {
    return s.replace(keep, function (c) {
      return encodeURIComponent(c).replace(/[!'()*]/g, function (x) {
        return "%" + x.charCodeAt(0).toString(16).toUpperCase();
      });
    });
  }

  /* the page's address on the site, as the script takes it: the path (the root is index.html), the
     query and the hash, in letters, digits and ._~/%- (=&+ too in the query), at most PAGE_MAX
     characters (a hash, then a query, that would not fit is left out) */
  function sitePath() {
    var href = location.href.split("#")[0];
    var rel = ROOT && href.indexOf(ROOT) === 0 ? href.slice(ROOT.length)
      : location.pathname.replace(/^\/+/, "") + location.search;
    var q = rel.indexOf("?"), path = q < 0 ? rel : rel.slice(0, q), query = q < 0 ? "" : rel.slice(q + 1);
    if (!path || path.charAt(path.length - 1) === "/") path += "index.html";
    path = encoded(path, /[^A-Za-z0-9._~\/%-]/g);
    query = query ? "?" + encoded(query, /[^A-Za-z0-9._~\/%=&+-]/g) : "";
    var hash = location.hash.length > 1 ? "#" + encoded(location.hash.slice(1), /[^A-Za-z0-9._~%-]/g) : "";
    if ((path + query + hash).length <= PAGE_MAX) return path + query + hash;
    if ((path + query).length <= PAGE_MAX) return path + query;
    return path.slice(0, PAGE_MAX);
  }

  /* in the reader: the open note (its dropdown, #pick: its file, encoded like the reader's own links)
     and the page in view (#info, "12 / 40"); the reader opens the note from the address (its page
     number is there to be read) */
  function inReader() {
    var pick = document.getElementById("pick"), info = document.getElementById("info");
    var opt = pick && !pick.disabled && pick.selectedIndex >= 0 ? pick.options[pick.selectedIndex] : null;
    var file = opt ? opt.value : "", n = info ? /^(\d+) \/ \d+$/.exec(info.textContent) : null;
    if (!file) return { page: "reader.html", about: ["In the ", "PDF Library"] };
    var page = "reader.html?file=" + encoded(file, /[^A-Za-z0-9._~\/-]/g) + (n ? "&page=" + n[1] : "");
    return { page: page.length <= PAGE_MAX ? page : "reader.html",
             about: ["In this note: ", opt.textContent + (n ? ", page " + n[1] : "")] };
  }

  /* a page with a look of its own (no --text: the two extra pages): "dark" or "light", from the
     colour behind it; on the site's own pages, null (the form takes their colours) */
  function ownTone() {
    if (getComputedStyle(document.documentElement).getPropertyValue("--text").trim()) return null;
    for (var e = document.body; e; e = e.parentElement) {
      var m = /^rgba?\(([\d.]+), *([\d.]+), *([\d.]+)(?:, *([\d.]+))?\)$/.exec(getComputedStyle(e).backgroundColor);
      if (m && (m[4] === undefined || +m[4] > 0)) return 0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3] < 128 ? "dark" : "light";
    }
    return "light";
  }

  /* the report form's fixed markup (nothing in it comes from the sheet or the visitor) */
  var REPORT_FORM =
    '<form class="report-form" novalidate>' +
    '<h2 id="report-h">Report a problem</h2>' +
    '<p class="report-about"></p>' +
    '<p class="report-intro">A mistake, a broken link, something missing? Say what it is, and where if you can.</p>' +
    '<p class="report-field"><label for="report-text">What\'s wrong?</label>' +
    '<textarea id="report-text" name="text" rows="5" maxlength="1000" required aria-describedby="report-count"></textarea>' +
    '<span class="report-count" id="report-count"></span></p>' +
    '<p class="report-field"><label for="report-contact">Contact <span class="report-opt">(optional)</span></label>' +
    '<input type="text" id="report-contact" name="contact" maxlength="200" autocomplete="email" aria-describedby="report-contact-hint">' +
    '<span class="report-hint" id="report-contact-hint">If you would like an answer: an email, a phone number, anything</span></p>' +
    '<p class="report-trap" aria-hidden="true"><label for="report-website">Leave this empty</label>' +
    '<input type="text" id="report-website" name="website" tabindex="-1" autocomplete="off"></p>' +
    '<p class="report-actions"><button type="submit" class="report-send">Send</button>' +
    '<button type="button" class="report-close">Close</button>' +
    '<span class="report-status" id="report-status" role="status"></span></p>' +
    '</form>';

  /* Report a problem (see the top of this file): only on the course pages and in the reader (not on the
     404 page, which GitHub Pages also shows at a missing address under courses/), and only where a
     modal dialog works; the line and the form come once report.css has loaded */
  function reportForm() {
    var where = sitePath(), reader = /^reader\.html([?#]|$)/.test(where), course = /^courses\//.test(where);
    if (!(reader || course) || document.body.classList.contains("not-found")) return;
    if (!LINKS.script || !ROOT || typeof HTMLDialogElement !== "function") return;
    var css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = ROOT + "assets/css/report.css";
    css.onload = function () { reportBuild(reader); };
    document.head.appendChild(css);
  }

  function reportBuild(reader) {
    if (document.getElementById("report")) return;
    var dialog = document.createElement("dialog");
    dialog.id = "report";
    dialog.setAttribute("aria-labelledby", "report-h");
    dialog.innerHTML = REPORT_FORM;
    document.body.appendChild(dialog);
    var form = dialog.querySelector("form"), text = dialog.querySelector("#report-text");
    var contact = dialog.querySelector("#report-contact"), trap = dialog.querySelector("#report-website");
    var about = dialog.querySelector(".report-about"), status = dialog.querySelector("#report-status");
    var page = "", opener = null;
    var form1 = sender({ form: form, text: text, send: dialog.querySelector(".report-send"), status: status,
                         count: dialog.querySelector("#report-count"), words: SAY_REPORT, max: 1000,
                         data: function (waited) {
                           return { kind: "report", page: page, text: text.value, contact: contact.value,
                                    trap: trap.value, waited: waited };
                         } });
    dialog.querySelector(".report-close").addEventListener("click", function () { dialog.close(); });
    dialog.addEventListener("close", function () {
      if (opener && opener.focus) opener.focus();
      /* the reader's button in its Library sheet: the sheet has closed, so back to the Library button */
      var lib = reader ? document.getElementById("toggle") : null;
      if (lib && document.activeElement !== opener) lib.focus();
    });
    /* any [data-report-open] opens it: the line below, the reader's buttons */
    document.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("[data-report-open]") : null;
      if (!b || dialog.open) return;
      var r = reader ? inReader() : { page: sitePath(), about: ["On this page: ", document.title || sitePath()] };
      page = r.page;
      about.textContent = r.about[0];
      about.appendChild(el("b", null, r.about[1]));
      var tone = ownTone();
      if (tone) dialog.setAttribute("data-own", tone);
      else dialog.removeAttribute("data-own");
      if (!form1.busy()) {
        status.textContent = "";
        status.classList.remove("is-sent", "is-error");
      }
      opener = b;
      dialog.showModal();
      text.focus();
    });
    if (!reader) {
      /* the line: at the end of the page's <main>; on a page without one (the 3.2 pages), above its
         last footer, wherever that is (some are inside the page's wrapper) */
      var line = el("div", null, "Found a mistake on this page? "), open = el("button", null, "Report a problem");
      line.id = "report-line";
      open.type = "button";
      open.setAttribute("data-report-open", "");
      open.setAttribute("aria-haspopup", "dialog");
      line.appendChild(open);
      if (ownTone()) line.setAttribute("data-own", ""); /* see report.css */
      var main = document.querySelector("main"), feet = document.getElementsByTagName("footer");
      var foot = feet.length ? feet[feet.length - 1] : null;
      if (main) main.appendChild(line);
      else if (foot) foot.parentNode.insertBefore(line, foot);
      else document.body.appendChild(line);
    }
    document.documentElement.classList.add("has-report");
  }

  /* ---- the counter, and the counts (see the top of this file) ---- */

  /* a page or a file of this site as the script takes it (an "item"): its path from the root (a
     folder is its index.html), without the query and the hash, in letters, digits and ._~/%-, at
     most ITEM_MAX characters; or "" (not this site, or too long) */
  function itemOf(href) {
    if (!ROOT || typeof href !== "string" || href.indexOf(ROOT) !== 0) return "";
    var path = href.slice(ROOT.length).split(/[?#]/)[0];
    if (!path || path.charAt(path.length - 1) === "/") path += "index.html";
    path = encoded(path, /[^A-Za-z0-9._~\/%-]/g);
    return path.length <= ITEM_MAX && ITEM.test(path) ? path : "";
  }

  /* the download of a note: a PDF under notes/ (its semester from its folder: notes/4_1/ is 4.1),
     or null */
  function noteEvent(href) {
    var item = itemOf(href), sem = /^notes\/([0-9])_([0-9])\//.exec(item);
    if (!/^notes\/.+\.pdf$/i.test(item)) return null;
    return sem ? { kind: "download", item: item, semester: sem[1] + "." + sem[2] } : { kind: "download", item: item };
  }

  /* events to the script: JSON in plain-text POSTs (no preflight, no cookies), EVENTS_MAX to a
     request, in the background: no answer is waited for or shown, and leaving the page does not
     stop it (keepalive). Only on the site itself. */
  function countEvents(events) {
    if (!LIVE || !LINKS.script) return;
    for (var i = 0; i < events.length; i += EVENTS_MAX) {
      try {
        fetch(LINKS.script, { method: "POST", credentials: "omit", keepalive: true,
                              headers: { "Content-Type": "text/plain;charset=utf-8" },
                              body: JSON.stringify({ kind: "events", events: events.slice(i, i + EVENTS_MAX) }) })
          .catch(function () { /* not counted: nothing to tell the visitor */ });
      } catch (e) { /* not counted */ }
    }
  }

  /* this page's visit: once per visit (the same tab), and only once the page is shown (a browser
     may load a page ahead, unseen: "prerendering") */
  function visit() {
    if (document.prerendering) {
      document.addEventListener("prerenderingchange", visit, { once: true });
      return;
    }
    var item = document.body.classList.contains("not-found") ? "404.html" : itemOf(location.href);
    if (!item) return;
    try {
      if (sessionStorage.getItem("sheet:visit:" + item)) return;
      sessionStorage.setItem("sheet:visit:" + item, "1");
    } catch (e) { /* no storage: each load counts */ }
    countEvents([{ kind: "visit", item: item }]);
  }

  /* the counter, on the site itself: the visit once the page has loaded; a click on a link that
     downloads a note (library.js's own links, marked data-no-count, come as one "sheet:downloads"
     event instead) */
  function counter() {
    if (!LIVE || !LINKS.script || !ROOT) return;
    document.addEventListener("click", function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a[download][href]") : null;
      if (!a || e.defaultPrevented || a.hasAttribute("data-no-count")) return;
      var ev = noteEvent(a.href);
      if (ev) countEvents([ev]);
    });
    document.addEventListener("sheet:downloads", function (e) {
      var list = Array.isArray(e.detail) ? e.detail : [];
      countEvents(list.map(noteEvent).filter(function (ev) { return ev; }));
    });
    function soon() { setTimeout(visit, 0); }
    if (document.readyState === "complete") soon();
    else window.addEventListener("load", soon);
  }

  /* a number in the Counter tab: a whole number (Google may write 1,234), or -1 */
  function whole(s) {
    s = clean(s).replace(/,/g, "");
    return /^[0-9]{1,12}$/.test(s) ? parseInt(s, 10) : -1;
  }

  /* the Counter tab -> { visits: the home page's visits (row 2, under "Visit"), notes: [[note,
     downloads], ...] (the list under the cells "Note" and "Downloads", each note as the counter
     sent it: notes/4_1/IM.pdf) }; or null when it has neither */
  function readCounter(rows) {
    if (!rows.length) return null;
    var head = rows[0].map(norm), at = head.indexOf("visit") >= 0 ? head.indexOf("visit") : head.indexOf("visits");
    var visits = at >= 0 && rows.length > 1 ? whole(rows[1][at]) : -1, notes = null;
    for (var r = 1; r < rows.length && !notes; r++) {
      for (var c = 0; c + 1 < rows[r].length && !notes; c++) {
        if (norm(rows[r][c]) !== "note" || norm(rows[r][c + 1]) !== "downloads") continue;
        notes = [];
        for (var i = r + 1; i < rows.length && clean(rows[i][c]); i++) {
          var item = clean(rows[i][c]), n = whole(rows[i][c + 1]);
          if (item.length <= ITEM_MAX && ITEM.test(item) && n > 0) notes.push([item, n]);
        }
      }
    }
    return visits < 0 && !notes ? null : { visits: Math.max(visits, 0), notes: notes || [] };
  }

  /* the copy of the counts kept on an earlier visit, if it is usable (whole numbers, as read) */
  function checkedCounts(c) {
    if (!c || typeof c.visits !== "number" || !(c.visits >= 0) || c.visits % 1 || !Array.isArray(c.notes)) return null;
    return { visits: c.visits, notes: c.notes.filter(function (p) {
      return Array.isArray(p) && typeof p[0] === "string" && p[0].length <= ITEM_MAX && ITEM.test(p[0]) &&
        typeof p[1] === "number" && p[1] >= 1 && p[1] % 1 === 0;
    }) };
  }

  /* the counts on the home page: the visits over the words under the title; each
     note's downloads through library.js (window.siteCounts, then "sheet:counts") */
  function showCounts(c) {
    var map = Object.create(null);
    c.notes.forEach(function (p) { map[p[0]] = p[1]; });
    window.siteCounts = {
      visits: c.visits,
      downloads: function (href) {
        var item = "";
        try {
          item = itemOf(new URL(href, document.baseURI).href);
        } catch (e) { /* not an address */ }
        return item && map[item] ? map[item] : 0;
      }
    };
    var n = document.getElementById("home-visits-n");
    if (n) n.textContent = c.visits > 0 ? c.visits.toLocaleString("en-US") + (c.visits === 1 ? " visit" : " visits") +
      " to this page so far. " : "";
    try {
      document.dispatchEvent(new CustomEvent("sheet:counts"));
    } catch (e) { /* library.js reads window.siteCounts whenever it draws the cards */ }
  }

  /* the home page's counts: at once the copy kept on an earlier visit, then the Counter tab; a
     tab that can't be read leaves what is shown */
  function counts() {
    var line = document.getElementById("home-visits");
    if (!LINKS.counter || (!line && !document.getElementById("notes-picker"))) return;
    var shown = "";
    function show(c) {
      var sig = JSON.stringify(c);
      if (sig === shown) return;
      shown = sig;
      showCounts(c);
    }
    try {
      var kept = checkedCounts(JSON.parse(localStorage.getItem("sheet:counter") || "null"));
      if (kept) show(kept);
    } catch (e) { /* no storage, or a broken copy */ }
    var stop = window.AbortController ? new AbortController() : null;
    var timer = stop ? setTimeout(function () { stop.abort(); }, WAIT) : 0;
    fetch(LINKS.counter, { credentials: "omit", signal: stop ? stop.signal : undefined })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      })
      .then(function (text) {
        var c = readCounter(parseCSV(text));
        if (!c) throw new Error("no counts in the sheet");
        show(c);
        try {
          localStorage.setItem("sheet:counter", JSON.stringify(c));
        } catch (e) { /* no storage: nothing is kept */ }
      })
      .catch(function (e) {
        if (window.console) console.warn("sheet.js: the counts stay as they are (" + (e && e.message) + ")");
      })
      .then(function () {
        clearTimeout(timer);
        if (line) line.setAttribute("data-sheet", "done");
      });
  }

  /* one list (or the announcement bar) that follows a tab */
  function follow(list) {
    var box = document.getElementById(list.box);
    if (!box) return;
    var shipped = JSON.stringify(list.onPage ? list.onPage(box) : fromPage(box, list.fromPage));
    var shown = shipped;

    function show(items, source) {
      var sig = JSON.stringify(items);
      if (sig === shown) return;
      if (list.draw) list.draw(box, items);
      else draw(box, items, list.card);
      if (list.drawn) list.drawn(items);
      shown = sig;
      box.setAttribute("data-source", source);
    }

    try {
      var kept = JSON.parse(localStorage.getItem(list.key) || "null");
      var keptItems = kept && kept.shipped === shipped ? list.checked(kept[list.name]) : null;
      if (keptItems) show(keptItems, "kept");
    } catch (e) { /* no storage, or a broken copy: the page's list stays */ }
    if (!keptItems && list.waiting) list.waiting(box);

    var stop = window.AbortController ? new AbortController() : null;
    var timer = stop ? setTimeout(function () { stop.abort(); }, WAIT) : 0;
    fetch(list.link, { credentials: "omit", signal: stop ? stop.signal : undefined })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      })
      .then(function (text) {
        var items = list.read(parseCSV(text));
        if (!items) throw new Error("no usable row in the sheet");
        show(items, "sheet");
        try {
          var copy = { shipped: shipped };
          copy[list.name] = items;
          localStorage.setItem(list.key, JSON.stringify(copy));
        } catch (e) { /* no storage: nothing is kept */ }
      })
      .catch(function (e) {
        if (window.console) console.warn("sheet.js: the " + list.what + " stays as it is (" + (e && e.message) + ")");
        if (shown === shipped && list.unanswered) list.unanswered(box);
      })
      .then(function () {
        clearTimeout(timer);
        box.setAttribute("data-sheet", "done");
      });
  }

  follow({ name: "labs", what: "lab list", box: "labs-list", key: "sheet:labs", link: LINKS.labs,
           read: readLabs, fromPage: labFromPage, checked: checkedLabs, card: labCard });
  follow({ name: "projects", what: "project list", box: "projects-list", key: "sheet:projects", link: LINKS.projects,
           read: readProjects, fromPage: projectFromPage, checked: checkedProjects, card: projectCard,
           drawn: function (items) { projectsShown(items.length > 0); } });
  follow({ name: "announcements", what: "announcement bar", box: "announcements-list", key: "sheet:announcements",
           link: LINKS.announcements, read: readAnnouncements, onPage: announcementsFromPage,
           checked: checkedAnnouncements, draw: drawAnnouncements, waiting: announcementsWaiting,
           unanswered: announcementsUnanswered });
  messageBox();
  reportForm();
  counts();
  counter();
})();
