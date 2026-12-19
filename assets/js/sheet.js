/* sheet.js: the parts of the home page that come from the Google Sheet (issue #18).
   The sheet's public tabs are read through their "Publish to web" CSV links (LINKS below). Nothing
   is sent to the sheet from here.

   Lab Resources, from the LabTable tab. index.html ships the list inside #labs-list, written there
   by tools/sheet-to-home.py from the same tab: it is what visitors see first, and all they see
   without JavaScript, offline, or when Google can't be reached. Then this script:
   1. reads the list on the page, the same way it reads the sheet, so the two can be compared;
   2. shows the copy of the sheet this browser kept on an earlier visit, if the page still ships
      the list it shipped then (so the kept copy is the newer one) and the two differ;
   3. reads the sheet, and redraws the list only if it differs from what is on screen; then it
      keeps that copy (localStorage "sheet:labs").
   A list that is the same is never redrawn: no flash, no jump. If the sheet can't be read, or has
   no usable row (a header renamed, say), what is on screen stays. #labs-list gets
   data-sheet="done" once the sheet has been read or given up, and data-source="kept" or "sheet"
   when it was redrawn from one of them.

   The LabTable tab has one row per lab. Its columns are found by their header names (case, spaces
   and punctuation don't matter): Semester, Lab Code, Lab Name, Github Link, and the pairs
   Button 1 / Link 1, Button 2 / Link 2, ... (as many as you like). The labs keep the sheet's order,
   grouped under "Semester x.y" headings in the order the semesters first appear. A row without a
   name is skipped, a lab with no link at all is hidden, and a button needs both its words and its
   link. A link is used only if it is https:// with a plain host name (letters, digits, dots and
   dashes), like https://github.com/... Everything goes into the page with textContent, never as
   HTML. tools/sheet-to-home.py follows the same rules, character for character (the same spaces,
   the same link pattern, the same way of reading quotes), so the list it writes is never redrawn. */
(function () {
  "use strict";
  var LINKS = {
    labs: "https://docs.google.com/spreadsheets/d/e/2PACX-1vSkJVDhwGteIaU4FnQwbQabz1LDUjvGKgk9vFfA_XwfAvSS2PGVIqQFJx4U3nlWgKfiXrkaDPJg8PXe/pub?gid=0&single=true&output=csv"
  };
  var WAIT = 15000; /* ms before a slow sheet is given up */
  var BOM = String.fromCharCode(0xfeff);
  /* the characters taken as spaces (runs become one space), written out so the tool can use the
     same ones: control characters, and the spaces of \s */
  var SPACES = /[\x00-\x20\x7f\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+/g;
  var LINK = /^https:\/\/[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*(:[0-9]+)?([\/?#][^\x00-\x20\x7f"<>]*)?$/;

  var box = document.getElementById("labs-list");
  if (!box || !window.fetch || !window.JSON) return;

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

  /* the labs in the order the page shows them: grouped by semester, the semesters in the order they
     first appear, each semester's labs in the sheet's order */
  function grouped(labs) {
    var groups = [], at = {};
    labs.forEach(function (lab) {
      var k = "s" + lab.semester;
      if (!Object.prototype.hasOwnProperty.call(at, k)) {
        at[k] = groups.length;
        groups.push({ semester: lab.semester, labs: [] });
      }
      groups[at[k]].labs.push(lab);
    });
    return groups;
  }

  function flat(groups) {
    var out = [];
    groups.forEach(function (g) { out = out.concat(g.labs); });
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

  /* the LabTable rows -> [{semester, code, name, repo, buttons: [{label, link}]}] in the page's order,
     or null */
  function readLabs(rows) {
    if (!rows.length) return null;
    var head = rows[0].map(norm);
    var at = function (name) { return head.indexOf(name); };
    var cName = at("labname"), cSem = at("semester"), cCode = at("labcode"), cRepo = at("githublink");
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

  /* the list on the page -> the same shape as readLabs */
  function labsFromPage() {
    var labs = [], semester = "";
    Array.prototype.forEach.call(box.children, function (node) {
      if (node.matches("h3.home-semester")) {
        semester = clean(node.getAttribute("data-semester"));
        return;
      }
      if (!node.matches("ul.home-grid")) return;
      Array.prototype.forEach.call(node.children, function (li) {
        var name = li.querySelector(".home-name"), code = li.querySelector(".home-code");
        if (!name) return;
        var a = name.querySelector("a");
        labs.push({
          semester: semester,
          code: code ? clean(code.textContent) : "",
          name: clean(name.textContent),
          repo: a ? a.getAttribute("href") : "",
          buttons: Array.prototype.map.call(li.querySelectorAll(".home-links a"), function (b) {
            return { label: clean(b.textContent), link: b.getAttribute("href") };
          })
        });
      });
      semester = "";
    });
    return labs;
  }

  /* a kept copy, checked again like the sheet (it comes from storage), or null */
  function checked(list) {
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

  function draw(labs) {
    var frag = document.createDocumentFragment();
    grouped(labs).forEach(function (g) {
      if (g.semester) {
        var h = el("h3", "home-semester", "Semester " + g.semester);
        h.setAttribute("data-semester", g.semester);
        frag.appendChild(h);
      }
      var ul = el("ul", "home-grid");
      g.labs.forEach(function (lab) {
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
        ul.appendChild(li);
      });
      frag.appendChild(ul);
    });
    box.textContent = "";
    box.appendChild(frag);
  }

  var KEY = "sheet:labs";
  var shipped = JSON.stringify(labsFromPage());
  var shown = shipped;

  function show(labs, source) {
    var sig = JSON.stringify(labs);
    if (sig === shown) return;
    draw(labs);
    shown = sig;
    box.setAttribute("data-source", source);
  }

  try {
    var kept = JSON.parse(localStorage.getItem(KEY) || "null");
    var keptLabs = kept && kept.shipped === shipped ? checked(kept.labs) : null;
    if (keptLabs) show(keptLabs, "kept");
  } catch (e) { /* no storage, or a broken copy: the page's list stays */ }

  var stop = window.AbortController ? new AbortController() : null;
  var timer = stop ? setTimeout(function () { stop.abort(); }, WAIT) : 0;
  fetch(LINKS.labs, { credentials: "omit", signal: stop ? stop.signal : undefined })
    .then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.text();
    })
    .then(function (text) {
      var labs = readLabs(parseCSV(text));
      if (!labs) throw new Error("no usable row in the sheet");
      show(labs, "sheet");
      try {
        localStorage.setItem(KEY, JSON.stringify({ shipped: shipped, labs: labs }));
      } catch (e) { /* no storage: nothing is kept */ }
    })
    .catch(function (e) {
      if (window.console) console.warn("sheet.js: the lab list stays as it is (" + (e && e.message) + ")");
    })
    .then(function () {
      clearTimeout(timer);
      box.setAttribute("data-sheet", "done");
    });
})();
