/* library.js: the notes selector on the home page.

   index.html ships a plain list of every note (links to reader.html?file=...) inside
   #notes-picker, so the page works without JavaScript and is never empty. This script turns
   that list into semester chips and one card per note:

   1. at once, from the plain list in the page (so there is no wait, no flash, and it also
      works when the page is opened from disk);
   2. then from assets/data/pdfs.json, the list the reader uses. If that file has a different
      list (a note was added), the chips and cards are rebuilt from it. If it cannot be loaded,
      or has nothing usable in it, what is on screen stays.

   Everything is put in the page with textContent, never as HTML. */
(function () {
  "use strict";

  var host = document.getElementById("notes-picker");
  if (!host) return;

  var SRC = "assets/data/pdfs.json";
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

  function usable(e) {
    return !!e && typeof e.title === "string" && e.title !== "" &&
      typeof e.file === "string" && e.file !== "" &&
      typeof e.semester === "string" && e.semester !== "";
  }

  function signature(list) {
    return list.filter(usable).map(function (e) {
      return [e.semester, e.file, e.title].join("\u0001");
    }).join("\u0002");
  }

  /* semester -> notes, semesters in the order they first appear in the list */
  function group(list) {
    var map = new Map();
    list.filter(usable).forEach(function (e) {
      if (!map.has(e.semester)) map.set(e.semester, []);
      map.get(e.semester).push(e);
    });
    return map;
  }

  /* the plain list that ships in the page, read back as data:
     <h3>Semester 4.1</h3><ul><li><a href="reader.html?file=4_1/x.pdf">Title</a></li>...</ul> */
  function readPage() {
    var list = [];
    var semester = "";
    Array.prototype.forEach.call(host.children, function (node) {
      if (node.tagName === "H3") {
        semester = node.textContent.replace(/^\s*Semester\s+/i, "").trim();
      } else if (node.tagName === "UL" && semester) {
        Array.prototype.forEach.call(node.querySelectorAll("a[href]"), function (a) {
          var file = null;
          try {
            file = new URL(a.href).searchParams.get("file");
          } catch (err) {
            /* not a usable link: skip it */
          }
          if (file) list.push({ title: a.textContent.trim(), file: file, semester: semester });
        });
      }
    });
    return list;
  }

  function render(list) {
    var key = signature(list);
    if (key === "" || key === shown) return; /* nothing usable, or nothing new */
    var groups = group(list);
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
      items.forEach(function (e) {
        var li = el("li");
        var a = el("a", "note-card");
        a.href = readerHref(e.file);
        a.appendChild(el("strong", null, e.title));
        a.appendChild(el("span", null, "Open in library"));
        li.appendChild(a);
        cards.appendChild(li);
      });
      status.textContent = items.length + (items.length === 1 ? " note" : " notes") + " in semester " + name;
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

  try {
    render(readPage());
  } catch (err) {
    /* the plain list stays; the list from pdfs.json is still tried below */
  }

  if (typeof fetch === "function") {
    fetch(SRC)
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (list) {
        if (Array.isArray(list)) render(list);
      })
      .catch(function () {
        /* offline, or opened from disk: what is on screen stays */
      });
  }
})();
