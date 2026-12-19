/* sheet.js: the parts of the home page that come from the Google Sheet (issue #18).
   The sheet's public tabs are read through their "Publish to web" CSV links (LINKS below). The
   only thing sent is a visitor's message, from the message box (at the end).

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
   {"ok": true} or {"ok": false, "error": "..."} (empty, too-long, too-soon, limit, busy, ...). */
(function () {
  "use strict";
  var LINKS = {
    labs: "https://docs.google.com/spreadsheets/d/e/2PACX-1vSkJVDhwGteIaU4FnQwbQabz1LDUjvGKgk9vFfA_XwfAvSS2PGVIqQFJx4U3nlWgKfiXrkaDPJg8PXe/pub?gid=0&single=true&output=csv",
    projects: "https://docs.google.com/spreadsheets/d/e/2PACX-1vSkJVDhwGteIaU4FnQwbQabz1LDUjvGKgk9vFfA_XwfAvSS2PGVIqQFJx4U3nlWgKfiXrkaDPJg8PXe/pub?gid=1763361364&single=true&output=csv",
    announcements: "https://docs.google.com/spreadsheets/d/e/2PACX-1vSkJVDhwGteIaU4FnQwbQabz1LDUjvGKgk9vFfA_XwfAvSS2PGVIqQFJx4U3nlWgKfiXrkaDPJg8PXe/pub?gid=1576096278&single=true&output=csv",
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

  /* the message box (#messages): index.html ships its form disabled; on, it sends what the
     visitor wrote to the sheet's script and says how that went. Nothing is sent before the page
     has been open SEND_AFTER ms (the script takes no message quicker than 3 s: the wait shows as
     "Sending"). The words stay in the box until the script says it has them */
  function messageBox() {
    var form = document.getElementById("message-form"), fields = document.getElementById("message-fields");
    if (!form || !fields || !LINKS.script) return;
    var name = document.getElementById("message-name"), contact = document.getElementById("message-contact");
    var text = document.getElementById("message-text"), trap = document.getElementById("message-website");
    var send = form.querySelector(".message-send"), status = document.getElementById("message-status");
    var count = document.getElementById("message-count");
    if (!name || !contact || !text || !trap || !send || !status || !count) return;
    var max = text.maxLength > 0 ? text.maxLength : 2000, sending = false, start = Date.now();

    function onPage() { /* ms since the page began to load */
      return window.performance && performance.now ? performance.now() : Date.now() - start;
    }
    function say(what, error) {
      status.textContent = SAY[what];
      status.className = "message-status" + (error ? " is-error" : what === "sent" ? " is-sent" : "");
    }
    function counted() {
      count.textContent = text.value.length + " / " + max;
    }
    function post() {
      var stop = window.AbortController ? new AbortController() : null;
      var timer = stop ? setTimeout(function () { stop.abort(); }, SEND_WAIT) : 0;
      var body = JSON.stringify({ kind: "message", name: name.value, contact: contact.value, message: text.value,
                                  trap: trap.value, waited: Math.round(onPage()) });
      fetch(LINKS.script, { method: "POST", body: body, credentials: "omit",
                            headers: { "Content-Type": "text/plain;charset=utf-8" },
                            signal: stop ? stop.signal : undefined })
        .then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.text();
        })
        .then(function (answer) {
          var a = JSON.parse(answer);
          if (!a || a.ok !== true) throw new Error((a && typeof a.error === "string" && a.error) || "no answer");
          text.value = "";
          counted();
          say("sent");
        })
        .catch(function (e) {
          var why = e && e.message;
          if (window.console) console.warn("sheet.js: the message was not sent (" + why + ")");
          say(SAID[why] === 1 ? why : "failed", true);
        })
        .then(function () {
          clearTimeout(timer);
          sending = false;
          send.removeAttribute("aria-disabled");
          form.removeAttribute("aria-busy");
        });
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (sending) return;
      if (!text.value.trim()) {
        say("empty", true);
        text.setAttribute("aria-invalid", "true");
        text.focus();
        return;
      }
      sending = true;
      send.setAttribute("aria-disabled", "true");
      form.setAttribute("aria-busy", "true");
      say("sending");
      setTimeout(post, Math.max(0, SEND_AFTER - onPage()));
    });
    text.addEventListener("input", function () {
      counted();
      if (text.value.trim()) text.removeAttribute("aria-invalid");
    });
    counted();
    fields.disabled = false;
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
})();
