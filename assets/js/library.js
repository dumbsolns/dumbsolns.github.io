/* library.js: the notes selector on the home page, and its downloads.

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

   A course code ("code" in either file, such as "CSE 4113") goes on the card, and in the plain
   list after the link, as <span class="note-code">.

   Each card is built twice, and main.css shows one of the two: .note-box in the Modern look
   (the title, the code, and two buttons: Open in library, and Download with the PDF's size),
   .note-line in the Legacy look (the title as a link, the code, and "(download)"). Download is
   a plain link to the original PDF in notes/ (not the light copy the reader shows), saved as
   "Title (CODE).pdf". The size is "size" in pdfs.json (bytes; tools/make-manifest.py writes
   it), and in the plain list data-size on the "(download)" link.

   Two more buttons download several notes: "Download all notes" under the card's intro, and
   "Download x.y notes" under the semester chips. On a computer they make one zip file in the
   browser (assets/js/zip.js); on a phone or tablet they start the downloads one after another,
   because the zip would be made in the phone's memory. The guess is in isPhone(); the small
   print under each button offers the other way, for that click only.

   Each card shows how many times its note was downloaded ("12 downloads": in the Modern look after
   the course code, in the Legacy look after "(download)"), once sheet.js has read the counts from
   the sheet's Counter tab: window.siteCounts, then the "sheet:counts" event (nothing while a note
   has none). sheet.js also counts the downloads, on the site itself: a click on a note's Download
   or "(download)" it sees for itself; the notes of "Download x.y notes" and "Download all notes"
   this script hands it as one "sheet:downloads" event, once the zip file is saved or the downloads
   have started (those started before Stop), and its own hidden links are marked data-no-count.

   Everything is put in the page with textContent, never as HTML. */
(function () {
  "use strict";

  var host = document.getElementById("notes-picker");
  if (!host) return;

  var SRC = "assets/data/pdfs.json";
  var EXTRAS = "assets/data/extras.json";
  var GAP = 1200; /* ms between two downloads, one after another */
  var shown = ""; /* signature of the list on screen */
  var picked = null; /* the semester the visitor chose */
  var current = null; /* the notes on screen: { groups, names } */
  var job = null; /* the download of several notes that is under way, if any */
  var after = {}; /* row key -> what the last download in that row came to ("Done: ...") */
  var ids = 0;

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

  /* the original PDF, as Download gives it */
  function noteHref(file) {
    return "notes/" + encodeURIComponent(file).replace(/%2F/g, "/");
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

  /* the PDF's size in bytes, or 0 when it is not known */
  function sizeOf(e) {
    return typeof e.size === "number" && isFinite(e.size) && e.size > 0 ? Math.round(e.size) : 0;
  }

  /* "24 MB" (MB of 1024 x 1024 bytes, as browsers count them), "9.5 MB" under 10 MB */
  function mb(n) {
    var v = n / 1048576;
    return (v < 10 ? Math.max(0.1, Math.round(v * 10) / 10) : Math.round(v)) + " MB";
  }

  /* the name a downloaded note is saved under: "Industrial Management (IPE 4111).pdf"; the
     same as tools/make-manifest.py writes into the plain list */
  function saveName(e) {
    var code = codeOf(e);
    var name = (e.title + (code ? " (" + code + ")" : ""))
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
      .replace(/\s+/g, " ")
      .replace(/^[\s.]+|[\s.]+$/g, "");
    return (name || "note") + ".pdf";
  }

  function signature(list, extras) {
    return list.filter(usable).map(function (e) {
      return [e.semester, e.file, e.title, codeOf(e), sizeOf(e)].join("\u0001");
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
     <h3>Semester 4.1</h3><ul><li><a href="reader.html?file=4_1/x.pdf">Title</a> <span class="note-code">CSE 4113</span>
       <a class="note-dl-legacy" href="notes/4_1/x.pdf" download="Title (CSE 4113).pdf" data-size="123">(download)</a></li>...</ul>
     plus <li><a href="archive/cse2103/index.html" data-extra>Title</a> <span class="note-code">CSE 2103</span></li> for extras */
  function readPage() {
    var list = [];
    var extras = [];
    var semester = "";
    Array.prototype.forEach.call(host.children, function (node) {
      if (node.tagName === "H3") {
        semester = node.textContent.replace(/^\s*Semester\s+/i, "").trim();
      } else if (node.tagName === "UL" && semester) {
        Array.prototype.forEach.call(node.querySelectorAll("a[href]:not([download])"), function (a) {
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
          var dl = a.parentNode.querySelector("a[download]");
          var size = dl ? Number(dl.getAttribute("data-size")) : 0;
          if (file) list.push({ title: a.textContent.trim(), file: file, semester: semester, code: code, size: size });
        });
      }
    });
    return { list: list, extras: extras };
  }

  /* ---- the cards ---- */

  /* the download sign: an arrow down onto a line, drawn, so it looks the same everywhere */
  function icon() {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "dl-icon");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    var path = document.createElementNS(ns, "path");
    path.setAttribute("d", "M12 4v11M7 10l5 5 5-5M5 20h14");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
    return svg;
  }

  function downloadLink(e, className, label) {
    var a = el("a", className, label);
    a.href = noteHref(e.file);
    a.setAttribute("download", saveName(e));
    return a;
  }

  /* "12 downloads" for a note, from the counts sheet.js read (window.siteCounts), or "" (none yet,
     or no counts) */
  function countText(file) {
    var c = window.siteCounts, n = 0;
    try {
      n = c && typeof c.downloads === "function" ? c.downloads(noteHref(file)) : 0;
    } catch (err) {
      n = 0;
    }
    if (typeof n !== "number" || !isFinite(n) || n < 1) return "";
    n = Math.floor(n);
    return n.toLocaleString("en-US") + "\u00a0" + (n === 1 ? "download" : "downloads");
  }

  function countNode(file) {
    var node = el("span", "note-count", countText(file));
    node.setAttribute("data-file", file);
    return node;
  }

  function card(item) {
    var e = item.e;
    var code = codeOf(e);
    var href = item.kind === "extra" ? e.href : readerHref(e.file);
    var li = el("li");
    var id = "note-t" + (ids += 1);

    /* Modern: a box with the title, the code and two buttons; the buttons name the note
       for screen readers through aria-describedby */
    var box = el("div", "note-box");
    var title = el("strong", null, e.title);
    title.id = id;
    box.appendChild(title);
    if (item.kind === "pdf" && code) {
      var sub = el("span", null, code);
      sub.appendChild(countNode(e.file));
      box.appendChild(sub);
    } else if (item.kind === "pdf") {
      box.appendChild(countNode(e.file));
    } else if (code) {
      box.appendChild(el("span", null, code));
    }
    var actions = el("div", "note-actions");
    var open = el("a", "note-open", item.kind === "extra" ? "Open the code list" : "Open in library");
    open.href = href;
    open.setAttribute("aria-describedby", id);
    actions.appendChild(open);
    if (item.kind === "pdf") {
      var size = sizeOf(e);
      var dl = downloadLink(e, "note-dl", "Download" + (size ? " \u00b7 " + mb(size) : ""));
      dl.insertBefore(icon(), dl.firstChild);
      dl.setAttribute("aria-describedby", id);
      actions.appendChild(dl);
    }
    box.appendChild(actions);
    li.appendChild(box);

    /* Legacy: the title as a link, the code, "(download)" */
    var line = el("span", "note-line");
    var a = el("a", "note-card");
    a.href = href;
    a.appendChild(el("strong", null, e.title));
    if (item.kind === "extra") a.classList.add("note-card--extra");
    line.appendChild(a);
    if (code) {
      line.appendChild(document.createTextNode(" "));
      line.appendChild(el("span", "note-code", code));
    }
    if (item.kind === "pdf") {
      line.appendChild(document.createTextNode(" "));
      var dll = downloadLink(e, "note-dl-legacy", "(download)");
      dll.setAttribute("aria-label", "Download " + e.title + (sizeOf(e) ? ", " + mb(sizeOf(e)) : ""));
      line.appendChild(dll);
      line.appendChild(countNode(e.file));
    }
    li.appendChild(line);
    return li;
  }

  /* ---- downloading several notes ---- */

  /* a phone or tablet? Chrome and Edge say so; the others by their user-agent text; an iPad
     calls itself a Mac but has a touch screen. A laptop with a touch screen counts as a
     computer, and a phone browser asking for the desktop site may too: the small print
     offers the other way */
  function isPhone() {
    var uad = navigator.userAgentData;
    if (uad && uad.mobile === true) return true;
    var ua = navigator.userAgent || "";
    if (/Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(ua)) return true;
    return /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  }

  var phone = isPhone();

  function canZip() {
    return !!(window.SiteZip && window.SiteZip.works() && window.URL && URL.createObjectURL);
  }

  /* the notes a row downloads: "all", or "sem:4.1" for one semester; extras are not PDFs */
  function notesOf(key) {
    var out = [];
    if (!current) return out;
    current.names.forEach(function (name) {
      if (key !== "all" && key !== "sem:" + name) return;
      current.groups.get(name).forEach(function (item) {
        if (item.kind === "pdf") out.push({ e: item.e, semester: name });
      });
    });
    return out;
  }

  function total(list) {
    var sum = 0;
    for (var i = 0; i < list.length; i++) {
      var s = sizeOf(list[i].e);
      if (!s) return 0;
      sum += s;
    }
    return sum;
  }

  function zipName(key) {
    return key === "all" ? "Class Notes.zip" : "Class Notes " + key.slice(4) + ".zip";
  }

  function save(href, name) {
    var a = el("a");
    a.href = href;
    a.setAttribute("download", name);
    a.hidden = true;
    a.setAttribute("data-no-count", ""); /* counted with the rest of its download (end) */
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function live(message) {
    var node = document.getElementById("dl-live");
    if (node) node.textContent = message;
  }

  function row(key) {
    var r = el("div", "dl-row");
    r.setAttribute("data-key", key);
    var b = el("button", "dl-btn");
    b.type = "button";
    b.appendChild(icon());
    b.appendChild(el("span"));
    b.addEventListener("click", function () {
      if (!job) start(r.getAttribute("data-key"), phone || !canZip() ? "one" : "zip");
    });
    r.appendChild(b);
    r.appendChild(el("small", "dl-how"));
    return r;
  }

  function paint(r) {
    var key = r.getAttribute("data-key");
    var list = notesOf(key);
    var b = r.querySelector(".dl-btn");
    var how = r.querySelector(".dl-how");
    var mine = !!job && job.key === key;
    var label = key === "all" ? "Download all notes" : "Download " + key.slice(4) + " notes";
    var size = total(list);
    r.hidden = !list.length;
    /* while a download runs the buttons stay focusable (a disabled button would drop the focus)
       but do nothing; its own row shows how far it is, and Stop */
    b.setAttribute("aria-disabled", String(!!job));
    b.classList.toggle("is-busy", mine);
    how.textContent = "";
    if (mine && job.way === "zip") {
      var done = job.size ? Math.min(99, Math.floor(job.got / job.size * 100)) : 0;
      b.style.setProperty("--dl-done", done + "%");
      b.lastChild.textContent = "Getting the notes\u2026 " + (job.size ? done + " %" : mb(job.got));
    } else {
      b.style.removeProperty("--dl-done");
      b.lastChild.textContent = mine ? "Starting the downloads\u2026" : label + (size ? " \u00b7 " + mb(size) : "");
    }
    if (mine) {
      how.appendChild(document.createTextNode((job.at + 1) + " of " + job.list.length + ": " +
        job.list[job.at].e.title + " \u00b7 "));
      var stop = el("button", null, "Stop");
      stop.type = "button";
      stop.addEventListener("click", halt);
      how.appendChild(stop);
      return;
    }
    var zip = canZip();
    var way = phone || !zip ? "one" : "zip";
    how.appendChild(document.createTextNode((after[key] ? after[key] + " " : "") +
      (way === "zip" ? "Downloads one zip file. " : "Downloads them one after another. ")));
    if (zip) {
      var other = el("button", null, way === "zip" ? "One by one instead" : "Get one zip instead");
      other.type = "button";
      other.setAttribute("aria-disabled", String(!!job));
      other.addEventListener("click", function () {
        if (!job) start(key, way === "zip" ? "one" : "zip");
      });
      how.appendChild(other);
    }
  }

  function paintAll() {
    Array.prototype.forEach.call(document.querySelectorAll(".dl-row"), paint);
  }

  function start(key, way) {
    var list = notesOf(key);
    if (job || !list.length) return;
    after[key] = "";
    job = { key: key, way: way, list: list, size: total(list), got: 0, at: 0, stopped: false, ctl: null,
            saved: [] };
    live(way === "zip" ? "Getting " + list.length + " notes for one zip file" : "Starting " + list.length + " downloads");
    paintAll();
    var run = way === "zip" ? zip(job) : oneByOne(job);
    run.then(function (message) {
      end(key, message);
    }, function (err) {
      var j = job;
      end(key, j && j.stopped ? "Stopped." : err && err.zip ? "Could not make the zip file here." :
        "Stopped: could not get " + (j ? j.list[j.at].e.title : "a note") + ". Check the connection and try again.");
    });
  }

  /* the notes a download of several has saved or started, to sheet.js: it counts them (on the site
     itself) in one go */
  function counted(j) {
    if (!j || !j.saved.length) return;
    try {
      document.dispatchEvent(new CustomEvent("sheet:downloads", { detail: j.saved.map(function (href) {
        return new URL(href, document.baseURI).href;
      }) }));
    } catch (err) {
      /* an old browser: not counted */
    }
  }

  function end(key, message) {
    counted(job);
    job = null;
    after[key] = message;
    live(message);
    paintAll();
  }

  function halt() {
    if (!job) return;
    job.stopped = true;
    if (job.ctl) job.ctl.abort();
  }

  function zip(j) {
    j.ctl = typeof AbortController === "function" ? new AbortController() : null;
    var files = j.list.map(function (n) {
      return { url: noteHref(n.e.file), name: (j.key === "all" ? "Semester " + n.semester + "/" : "") + saveName(n.e) };
    });
    var last = 0;
    return window.SiteZip.build(files, function (bytes, at) {
      j.got = bytes;
      j.at = at;
      var now = Date.now();
      if (now - last > 150) {
        last = now;
        paintAll();
      }
    }, j.ctl ? j.ctl.signal : null).then(function (blob) {
      if (j.stopped) throw new Error("stopped");
      var href = URL.createObjectURL(blob);
      save(href, zipName(j.key));
      j.saved = files.map(function (f) { return f.url; });
      /* the browser reads the file from memory while it saves it: let it go a minute later */
      setTimeout(function () { URL.revokeObjectURL(href); }, 60000);
      return "Done: " + zipName(j.key) + ", " + mb(blob.size) + ".";
    }, function (err) {
      /* a note that did not arrive (or Stop) keeps its message; anything else is the zip itself
         (too big, or not enough memory) */
      if (j.stopped || err instanceof TypeError || /^HTTP /.test(err && err.message || "")) throw err;
      var failed = new Error("the zip file could not be made");
      failed.zip = true;
      throw failed;
    });
  }

  function oneByOne(j) {
    return new Promise(function (resolve, reject) {
      var i = 0;
      (function next() {
        if (j.stopped) return reject(new Error("stopped"));
        if (i === j.list.length) {
          return resolve("Started " + i + " downloads. Missing some? Each note has its own Download.");
        }
        j.at = i;
        paintAll();
        save(noteHref(j.list[i].e.file), saveName(j.list[i].e));
        j.saved.push(noteHref(j.list[i].e.file));
        i += 1;
        setTimeout(next, i === j.list.length ? 0 : GAP);
      })();
    });
  }

  /* ---- the chips and cards ---- */

  function render(list, extras) {
    var key = signature(list, extras);
    if (key === "" || key === shown) return; /* nothing usable, or nothing new */
    var groups = group(list, extras);
    var names = Array.from(groups.keys());
    current = { groups: groups, names: names };

    var chips = el("div", "chips");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "Semester");
    var semRow = row("sem:" + names[0]);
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
      semRow.setAttribute("data-key", "sem:" + name);
      paint(semRow);
      cards.textContent = "";
      cards.setAttribute("aria-label", "Notes, semester " + name);
      items.forEach(function (item) {
        cards.appendChild(card(item));
      });
      status.textContent = items.length + (items.length === 1 ? " entry" : " entries") + " in semester " + name;
    }

    show(picked !== null && groups.has(picked) ? picked : names[0]);

    /* "Download all notes", under the card's intro, and the line screen readers hear about downloads */
    var allRow = row("all");
    allRow.classList.add("dl-all");
    paint(allRow);
    var intro = document.querySelector("#notes .home-intro");
    if (!document.getElementById("dl-live")) {
      var liveNode = el("p", "visually-hidden");
      liveNode.id = "dl-live";
      liveNode.setAttribute("role", "status");
      host.parentNode.appendChild(liveNode);
    }

    /* swap in one step, only after everything above worked */
    var old = document.querySelector("#notes .dl-all");
    if (old) old.remove();
    if (intro) intro.appendChild(allRow);
    host.textContent = "";
    host.appendChild(chips);
    host.appendChild(semRow);
    host.appendChild(cards);
    host.appendChild(status);
    host.classList.add("is-ready");
    shown = key;
  }

  /* new counts from sheet.js: the cards on screen take them */
  document.addEventListener("sheet:counts", function () {
    Array.prototype.forEach.call(host.querySelectorAll(".note-count[data-file]"), function (node) {
      node.textContent = countText(node.getAttribute("data-file"));
    });
  });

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
