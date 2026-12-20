/* home-nav.js: the home page's section links (Class Notes, Claude Overviews, Lab Resources,
   and Lab Projects while the sheet has a project), the <nav id="home-nav"> under the title in
   index.html.

   On computers and tablets (wider than 720px) main.css shows them as a row under the title,
   and nothing here changes that. On phones this script makes them a side drawer:

   - a menu button (three lines, named "Sections" for screen readers) goes at the left of the
     top row, before the look and theme switches;
   - it slides the drawer in from the left, over a dark backdrop, with "Sections" and a close
     button at its top; the page behind it stays still;
   - a section link, the backdrop, the close button or Esc closes it, and so do tabbing out of
     it, the window growing wider than 720px (a phone turned sideways) and leaving the page;
   - opening it moves the keyboard focus to the first link; closing it with the close button,
     the backdrop or Esc brings the focus back to the menu button (a section link takes the
     focus on to its section instead).

   html.has-drawer switches the drawer styles on. A one-line script in the head of index.html
   sets it before the page shows, so phones never see the row for a moment; this script sets it
   too. Without JavaScript neither runs, and phones get the row under the title as well. */
(function () {
  "use strict";

  var nav = document.getElementById("home-nav");
  var bar = document.querySelector("body.home .home-bar");
  if (!nav || !bar || nav.querySelector(".home-nav-head")) return;
  var root = document.documentElement;
  root.classList.add("has-drawer");

  var menu = document.createElement("button");
  menu.type = "button";
  menu.className = "home-menu";
  menu.textContent = "\u2630"; /* the menu sign: three lines */
  menu.title = "Sections";
  menu.setAttribute("aria-label", "Sections");
  menu.setAttribute("aria-controls", "home-nav");
  menu.setAttribute("aria-expanded", "false");
  bar.insertBefore(menu, bar.firstChild);

  var head = document.createElement("div");
  var name = document.createElement("span");
  var close = document.createElement("button");
  head.className = "home-nav-head";
  name.textContent = "Sections";
  close.type = "button";
  close.className = "home-nav-close";
  close.textContent = "\u00D7";
  close.setAttribute("aria-label", "Close");
  head.appendChild(name);
  head.appendChild(close);
  nav.insertBefore(head, nav.firstChild);

  var back = document.createElement("div");
  back.className = "home-nav-back";
  document.body.appendChild(back);

  function isOpen() {
    return nav.classList.contains("is-open");
  }

  /* keep: leave the focus where it is (a section link passes it on to its section) */
  function setOpen(open, keep) {
    if (open === isOpen()) return;
    nav.classList.toggle("is-open", open);
    back.classList.toggle("is-open", open);
    root.classList.toggle("drawer-open", open);
    menu.setAttribute("aria-expanded", String(open));
    if (open) {
      var first = nav.querySelector("a");
      if (first) first.focus({ preventScroll: true });
    } else if (!keep && nav.contains(document.activeElement)) {
      menu.focus({ preventScroll: true });
    }
  }

  menu.addEventListener("click", function () {
    setOpen(!isOpen());
  });
  close.addEventListener("click", function () {
    setOpen(false);
  });
  back.addEventListener("click", function () {
    setOpen(false);
  });
  nav.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest("a")) setOpen(false, true);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && isOpen()) setOpen(false);
  });
  /* the focus moving to something outside the drawer (Tab after the last link) closes it */
  nav.addEventListener("focusout", function (e) {
    if (isOpen() && e.relatedTarget && !nav.contains(e.relatedTarget)) setOpen(false, true);
  });
  window.addEventListener("pagehide", function () {
    setOpen(false, true);
  });
  var phone = window.matchMedia ? window.matchMedia("(max-width: 720px)") : null;
  function wider() {
    if (!phone.matches) setOpen(false, true);
  }
  if (phone && phone.addEventListener) phone.addEventListener("change", wider);
  else if (phone && phone.addListener) phone.addListener(wider);
})();
