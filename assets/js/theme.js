/* theme.js: the System / Light / Dark switch, and the Legacy / Modern look switch.

   The choice is kept in localStorage under "theme": "light" or "dark". No entry means
   System: the stylesheets then follow the device through prefers-color-scheme.
   Applying a choice is only html[data-theme="light" | "dark"]; System removes the attribute.

   Every page applies the stored choice itself, with the one-line script in its <head>,
   so a page never flashes the wrong colours first. This file only draws the buttons into
   <span data-theme-switch> (icons only; data-theme-switch="labels" adds the words) and
   keeps them in step, also between tabs. Without JavaScript the span stays empty and the
   page follows the device.

   Look: pages whose <html> carries data-look (the home page, the CSE 2103 pages, Book List and
   md-index) also get a Legacy | Modern switch, drawn into the same span, before the theme
   switch. The choice is kept under "look": "modern", or no entry for Legacy (the default).
   Those pages ship
   <html data-look="legacy"> and their head script switches to "modern" before first paint, so
   visitors without JavaScript or storage get Legacy. Pages without data-look get no look switch.

   A click on either switch fades the page over to the new colours or look in 0.3s, in browsers
   with view transitions (document.startViewTransition). Meanwhile <html> has the class
   "vt-swap", so the stylesheets can tell it from going to another page. Elsewhere, and under
   reduced motion, the change is at once.

   Top bar: the 4.1 course pages (html[data-layout]) start with a bar, div.top. On phones it is
   one row: Home, More and the theme switch (study-4.1.css, up to 720px wide). topBar() below
   adds the More button and html.bar-more, which turns that layout on, so without JavaScript the
   bar stays as it was. More shows the rest of the bar in the same row, which then scrolls
   sideways. The bar slides away while the page scrolls down and comes back when it scrolls up.

   Pages that build content later (the reader's Library sheet) call window.siteTheme.mount(element).

   sheet.js (next to this file: the parts of the site that use the Google Sheet, such as "Report a
   problem" on the course pages and in the reader) is loaded from here on every page that has this
   file, so no page needs a line of its own for it. The home page has its own <script> for it, so
   it is not loaded twice. */
(function () {
  "use strict";

  var SELF = document.currentScript; /* this file's <script>: sheet.js is loaded from next to it */
  var KEY = "theme";
  var LOOK_KEY = "look";
  var root = document.documentElement;
  var SVG = "http://www.w3.org/2000/svg";

  var CHOICES = [
    { value: "system", label: "System", title: "Match my device" },
    { value: "light", label: "Light", title: "Light" },
    { value: "dark", label: "Dark", title: "Dark" }
  ];

  var LOOKS = [
    { value: "legacy", label: "Legacy", title: "The original look of the site" },
    { value: "modern", label: "Modern", title: "The new look, with cards" }
  ];

  var ICONS = {
    system: [["rect", { x: 3, y: 4, width: 18, height: 12, rx: 2 }], ["path", { d: "M8 20h8M12 16v4" }]],
    light: [
      ["circle", { cx: 12, cy: 12, r: 4 }],
      ["path", { d: "M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" }]
    ],
    dark: [["path", { d: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" }]]
  };

  /* what is saved: "light", "dark" or "system" */
  function stored() {
    try {
      var v = localStorage.getItem(KEY);
      return v === "light" || v === "dark" ? v : "system";
    } catch (e) {
      return "system";
    }
  }

  function save(v) {
    try {
      if (v === "system") localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, v);
    } catch (e) {
      /* storage blocked: the choice still applies, but only until the page is left */
    }
  }

  function apply(v) {
    if (v === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", v);
  }

  /* what is applied right now: the attribute is the truth, so this also works without storage */
  function current() {
    var a = root.getAttribute("data-theme");
    return a === "light" || a === "dark" ? a : "system";
  }

  /* the look: only on pages that carry html[data-look] */
  function hasLook() {
    return root.hasAttribute("data-look");
  }

  function storedLook() {
    try {
      return localStorage.getItem(LOOK_KEY) === "modern" ? "modern" : "legacy";
    } catch (e) {
      return "legacy";
    }
  }

  function saveLook(v) {
    try {
      if (v === "modern") localStorage.setItem(LOOK_KEY, "modern");
      else localStorage.removeItem(LOOK_KEY);
    } catch (e) {
      /* storage blocked: the look still applies, but only until the page is left */
    }
  }

  function applyLook(v) {
    root.setAttribute("data-look", v === "modern" ? "modern" : "legacy");
  }

  /* make a change, faded where the browser can (see the top of this file) */
  var swapping = null;

  function swap(change) {
    var still = !document.startViewTransition ||
      (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (still) {
      change();
      return;
    }
    var t;
    root.classList.add("vt-swap");
    try {
      t = document.startViewTransition(change);
    } catch (e) {
      root.classList.remove("vt-swap");
      change();
      return;
    }
    swapping = t;
    var done = function () {
      if (swapping !== t) return; /* a newer change is running: it keeps the class */
      swapping = null;
      root.classList.remove("vt-swap");
    };
    if (t && t.finished) t.finished.then(done, done);
    else done();
  }

  function refresh() {
    var v = current();
    var buttons = document.querySelectorAll(".theme-switch:not(.look-switch) button");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute("aria-pressed", String(buttons[i].getAttribute("data-v") === v));
    }
    var look = root.getAttribute("data-look") === "modern" ? "modern" : "legacy";
    var lb = document.querySelectorAll(".look-switch button");
    for (var j = 0; j < lb.length; j++) {
      lb[j].setAttribute("aria-pressed", String(lb[j].getAttribute("data-l") === look));
    }
  }

  function icon(kind) {
    var svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    ICONS[kind].forEach(function (part) {
      var node = document.createElementNS(SVG, part[0]);
      for (var name in part[1]) node.setAttribute(name, part[1][name]);
      svg.appendChild(node);
    });
    return svg;
  }

  function drawLook(host) {
    var group = document.createElement("span");
    group.className = "theme-switch theme-switch--labels look-switch";
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", "Page look");
    LOOKS.forEach(function (c) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("data-l", c.value);
      b.title = c.title;
      b.textContent = c.label;
      b.addEventListener("click", function () {
        saveLook(c.value);
        swap(function () {
          applyLook(c.value);
          refresh();
        });
      });
      group.appendChild(b);
    });
    host.appendChild(group);
  }

  function draw(host) {
    if (host.firstChild) return; /* already drawn */
    if (hasLook()) drawLook(host);
    var labels = host.getAttribute("data-theme-switch") === "labels";
    var group = document.createElement("span");
    group.className = "theme-switch" + (labels ? " theme-switch--labels" : "");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", "Colour theme");
    CHOICES.forEach(function (c) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("data-v", c.value);
      b.title = c.title;
      b.appendChild(icon(c.value));
      if (labels) {
        var word = document.createElement("span"); /* hidden on phones beside the look switch */
        word.className = "ts-label";
        word.textContent = c.label;
        b.appendChild(word);
      }
      else b.setAttribute("aria-label", c.title);
      b.addEventListener("click", function () {
        save(c.value);
        swap(function () {
          apply(c.value);
          refresh();
        });
      });
      group.appendChild(b);
    });
    host.appendChild(group);
    refresh();
  }

  function mount(scope) {
    var hosts = (scope || document).querySelectorAll("[data-theme-switch]");
    for (var i = 0; i < hosts.length; i++) draw(hosts[i]);
  }

  /* another tab changed the choice */
  window.addEventListener("storage", function (e) {
    if (e.key === KEY || e.key === null) {
      apply(stored());
      refresh();
    }
    if (hasLook() && (e.key === LOOK_KEY || e.key === null)) {
      applyLook(storedLook());
      refresh();
    }
  });

  /* the 4.1 top bar on phones (see the top of this file) */
  function topBar() {
    var bar = root.hasAttribute("data-layout") ? document.querySelector(".top") : null;
    if (!bar || !bar.firstElementChild || bar.querySelector(".top-more")) return;
    var phone = window.matchMedia ? window.matchMedia("(max-width: 720px)") : null;
    var more = document.createElement("button");
    var word = document.createTextNode("");
    var arrow = document.createElement("span");
    more.type = "button";
    more.className = "top-more";
    arrow.setAttribute("aria-hidden", "true");
    more.appendChild(word);
    more.appendChild(arrow);
    bar.insertBefore(more, bar.firstElementChild.nextSibling); /* after Home */

    function isOpen() {
      return bar.classList.contains("is-open");
    }
    function setOpen(open) {
      bar.classList.toggle("is-open", open);
      more.setAttribute("aria-expanded", String(open));
      word.nodeValue = open ? "Less" : "More";
      arrow.textContent = open ? "\u25C2" : "\u25B8";
      if (!open) bar.scrollLeft = 0;
    }
    setOpen(false);
    more.addEventListener("click", function () {
      setOpen(!isOpen());
    });
    /* a section pill takes you there and closes the row */
    bar.addEventListener("click", function (e) {
      if (e.target.closest && e.target.closest(".nav a")) setOpen(false);
    });

    /* the bar stays while it is in use: typing in its search box, or keyboard focus (a tapped
       button keeps the focus in some phone browsers, but that does not count) */
    function inUse() {
      var a = document.activeElement;
      if (!a || !bar.contains(a)) return false;
      if (a.tagName === "INPUT") return true;
      try {
        return a.matches(":focus-visible");
      } catch (e) {
        return false;
      }
    }
    var last = window.pageYOffset;
    window.addEventListener("scroll", function () {
      var y = window.pageYOffset, d = y - last;
      if (Math.abs(d) < 6) return; /* small steps add up until they pass 6px */
      last = y;
      var away = !!(phone && phone.matches) && d > 0 && y > bar.offsetHeight && !inUse();
      bar.classList.toggle("is-away", away);
      if (away && isOpen()) setOpen(false);
    }, { passive: true });
    /* keyboard focus moving into a bar that has slid away brings it back */
    bar.addEventListener("focusin", function () {
      bar.classList.remove("is-away");
    });
    root.classList.add("bar-more");
  }

  /* sheet.js, from next to this file (see the top of this file) */
  function sheet() {
    if (!SELF || !SELF.src || document.querySelector('script[src*="sheet.js"]')) return;
    var s = document.createElement("script");
    s.src = SELF.src.replace(/theme\.js([?#].*)?$/, "sheet.js");
    document.head.appendChild(s);
  }

  window.siteTheme = { mount: mount };
  mount();
  topBar();
  sheet();
})();
