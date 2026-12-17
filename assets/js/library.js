/* library.js: the notes selector on the home page.

   index.html ships a plain list of every note (links to reader.html?file=...) inside
   #notes-picker, so the page works without JavaScript and is never empty. This script turns
   that list into semester chips and one card per note:

   1. at once, from the plain list in the page (so there is no wait, no flash, and it also
      works when the page is opened from disk);
   2. then from assets/data/pdfs.json, the list the reader uses. If that file has a different
      list (a note was added), the chips and cards are rebuilt from it. If it cannot be loaded,
      or has nothing usable in it, what is on screen stays.

   Entries that are not PDFs (the CSE 2103 "Data Structures Codes" page) come from
   assets/data/extras.json ({title, href, semester, code}) and, in the plain list, from links
   marked data-extra. They are kept out of pdfs.json, because the reader lists every entry
   of that file. Their cards come after the notes of their semester.

   A course code ("code" in either file, such as "CSE 4113") goes on the card, before "Open in
   library", and in the plain list after the link, as <span class="note-code">. The cards carry
   that span too: main.css shows the code inside the card in the Modern look, and after the
   link, as in the plain list, in the Legacy look.

   Everything is put in the page with textContent, never as HTML. */
(function () {
  "use strict";

  var host = document.getElementById("notes-picker");
  if (!host) return;

  var SRC = "assets/data/pdfs.json";
  var EXTRAS = "assets/data/extras.json";
  var shown = ""; /* signature of the list on screen */
  var picked = null; /* the semester the visitor chose */

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  /* the same link the reader builds for its own list (buildList in reader.html) */
  function readerHref(file) {
    return "reader.html?file=" + encodeURIComponent(file).replace(/%2F/g, "/");
  }

  function text(v) {
    return typeof v === "string" && v !== "";
  }

  function usable(e) {
    return !!e && text(e.title) && text(e.file) && text(e.semester);
  }

  /* an extra entry links to a page of this site (or to http/https), never to javascript: and the like */
  function usableExtra(e) {
    if (!e || !text(e.title) || !text(e.href) || !text(e.semester)) return false;
    try {
      var p = new URL(e.href, document.baseURI).protocol;
      return p === "http:" || p === "https:" || p === "file:";
    } catch (err) {
      return false;
    }
  }

  /* a course code such as "CSE 4113", or "" */
  function codeOf(e) {
    return text(e.code) ? e.code.trim() : "";
  }

  function signature(list, extras) {
    return list.filter(usable).map(function (e) {
      return [e.semester, e.file, e.title, codeOf(e)].join("\u0001");
    }).concat(extras.filter(usableExtra).map(function (e) {
      return ["x", e.semester, e.href, e.title, codeOf(e)].join("\u0001");
    })).join("\u0002");
  }

  /* semester -> notes then extras, semesters in the order they first appear (notes first) */
  function group(list, extras) {
    var map = new Map();
    function add(e, kind) {
      if (!map.has(e.semester)) map.set(e.semester, []);
      map.get(e.semester).push({ kind: kind, e: e });
    }
    list.filter(usable).forEach(function (e) { add(e, "pdf"); });
    extras.filter(usableExtra).forEach(function (e) { add(e, "extra"); });
    return map;
  }

  /* the plain list that ships in the page, read back as data:
     <h3>Semester 4.1</h3><ul><li><a href="reader.html?file=4_1/x.pdf">Title</a> <span class="note-code">CSE 4113</span></li>...</ul>
     plus <li><a href="archive/cse2103/index.html" data-extra>Title</a> <span class="note-code">CSE 2103</span></li> for extras */
  function readPage() {
    var list = [];
    var extras = [];
    var semester = "";
    Array.prototype.forEach.call(host.children, function (node) {
      if (node.tagName === "H3") {
        semester = node.textContent.replace(/^\s*Semester\s+/i, "").trim();
      } else if (node.tagName === "UL" && semester) {
        Array.prototype.forEach.call(node.querySelectorAll("a[href]"), function (a) {
          var c = a.parentNode.querySelector(".note-code");
          var code = c ? c.textContent.trim() : "";
          if (a.hasAttribute("data-extra")) {
            extras.push({ title: a.textContent.trim(), href: a.getAttribute("href"), semester: semester, code: code });
            return;
          }
          var file = null;
          try {
            file = new URL(a.href).searchParams.get("file");
          } catch (err) {
            /* not a usable link: skip it */
          }
          if (file) list.push({ title: a.textContent.trim(), file: file, semester: semester, code: code });
        });
      }
    });
    return { list: list, extras: extras };
  }

  function render(list, extras) {
    var key = signature(list, extras);
    if (key === "" || key === shown) return; /* nothing usable, or nothing new */
    var groups = group(list, extras);
    var names = Array.from(groups.keys());

    var chips = el("div", "chips");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "Semester");
    var cards = el("ul", "cards");
    var status = el("p", "visually-hidden");
    status.setAttribute("role", "status");

    var buttons = names.map(function (name) {
      var b = el("button", "chip", "Semester " + name);
      b.type = "button";
      b.addEventListener("click", function () {
        show(name);
      });
      chips.appendChild(b);
      return b;
    });

    function show(name) {
      var items = groups.get(name);
      picked = name;
      buttons.forEach(function (b, i) {
        b.setAttribute("aria-pressed", String(names[i] === name));
      });
      cards.textContent = "";
      cards.setAttribute("aria-label", "Notes, semester " + name);
      items.forEach(function (item) {
        var e = item.e;
        var li = el("li");
        var a = el("a", "note-card");
        var code = codeOf(e);
        a.appendChild(el("strong", null, e.title));
        if (item.kind === "extra") {
          a.href = e.href;
          a.classList.add("note-card--extra");
        } else {
          a.href = readerHref(e.file);
        }
        a.appendChild(el("span", null, (code ? code + " \u00b7 " : "") +
          (item.kind === "extra" ? "Open the code list" : "Open in library")));
        li.appendChild(a);
        if (code) {
          li.appendChild(document.createTextNode(" "));
          li.appendChild(el("span", "note-code", code));
        }
        cards.appendChild(li);
      });
      status.textContent = items.length + (items.length === 1 ? " entry" : " entries") + " in semester " + name;
    }

    show(picked !== null && groups.has(picked) ? picked : names[0]);
    /* swap in one step, only after everything above worked */
    host.textContent = "";
    host.appendChild(chips);
    host.appendChild(cards);
    host.appendChild(status);
    host.classList.add("is-ready");
    shown = key;
  }

  var page = { list: [], extras: [] };
  try {
    page = readPage();
    render(page.list, page.extras);
  } catch (err) {
    /* the plain list stays; the lists from the data files are still tried below */
  }

  /* a data file, or null when it cannot be loaded (offline, opened from disk) or is not a list */
  function load(src) {
    return fetch(src)
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (v) { return Array.isArray(v) ? v : null; })
      .catch(function () { return null; });
  }

  if (typeof fetch === "function") {
    Promise.all([load(SRC), load(EXTRAS)]).then(function (got) {
      if (!got[0] && !got[1]) return; /* nothing loaded: what is on screen stays */
      /* a file that did not load is replaced by what the page itself lists */
      render(got[0] || page.list, got[1] || page.extras);
    });
  }
})();
