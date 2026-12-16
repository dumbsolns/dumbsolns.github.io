/* theme.js: the System / Light / Dark switch.

   The choice is kept in localStorage under "theme": "light" or "dark". No entry means
   System: the stylesheets then follow the device through prefers-color-scheme.
   Applying a choice is only html[data-theme="light" | "dark"]; System removes the attribute.

   Every page applies the stored choice itself, with the one-line script in its <head>,
   so a page never flashes the wrong colours first. This file only draws the buttons into
   <span data-theme-switch> (icons only; data-theme-switch="labels" adds the words) and
   keeps them in step, also between tabs. Without JavaScript the span stays empty and the
   page follows the device.

   Pages that build content later (the reader's Library sheet) call window.siteTheme.mount(element). */
(function () {
  "use strict";

  var KEY = "theme";
  var root = document.documentElement;
  var SVG = "http://www.w3.org/2000/svg";

  var CHOICES = [
    { value: "system", label: "System", title: "Match my device" },
    { value: "light", label: "Light", title: "Light" },
    { value: "dark", label: "Dark", title: "Dark" }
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

  function refresh() {
    var v = current();
    var buttons = document.querySelectorAll(".theme-switch button");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute("aria-pressed", String(buttons[i].getAttribute("data-v") === v));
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

  function draw(host) {
    if (host.firstChild) return; /* already drawn */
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
      if (labels) b.appendChild(document.createTextNode(c.label));
      else b.setAttribute("aria-label", c.title);
      b.addEventListener("click", function () {
        save(c.value);
        apply(c.value);
        refresh();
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
  });

  window.siteTheme = { mount: mount };
  mount();
})();
