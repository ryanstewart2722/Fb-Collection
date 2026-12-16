// Redraw part of a page without the page jumping: runs fn() (which rebuilds the content of box), then puts the
// scroll back where it was. If anchor (a selector) is given, that element stays at the same spot on screen instead,
// so a row you moved keeps its place under your cursor. The box holds its old height for a moment so the page
// can't shrink (and snap to the top) while photos are still loading.
window.momsKeepScroll = function (box, fn, anchor) {
  var y = window.scrollY, top = 0, a = null;
  if (anchor && box) { a = box.querySelector(anchor); if (a) top = a.getBoundingClientRect().top; }
  if (box && box.offsetHeight) box.style.minHeight = box.offsetHeight + "px";
  function put() {
    var n = a && box.querySelector(anchor);
    if (n) window.scrollBy({ top: n.getBoundingClientRect().top - top, behavior: "instant" });
    else window.scrollTo({ top: y, behavior: "instant" });
  }
  try { fn(); } finally {
    put(); requestAnimationFrame(put);
    if (box) setTimeout(function () { box.style.minHeight = ""; }, 800);
  }
};

// Desktop: text that is cut off with "…" in a list row or an image-view info bar slides across (then restarts) while you hover it.
(function () {
  if (!window.matchMedia || !matchMedia("(hover: hover) and (pointer: fine) and (min-width: 761px)").matches) return;
  var running = new Map();   // span -> {raf, timer}
  var GAP = "\u00A0\u00A0\u00A0\u2022\u00A0\u00A0\u00A0";   // between the end of the text and its repeat
  function stop(el) {
    var r = running.get(el); if (!r) return;
    cancelAnimationFrame(r.raf); clearTimeout(r.timer); running.delete(el);
    el.textContent = r.orig; el.scrollLeft = 0; el.style.textOverflow = "";
  }
  // The text slides slowly and keeps going: a second copy follows it, so when the first copy has left the
  // second sits exactly where the first began and the loop is seamless (no jump back).
  function go(el) {
    if (running.has(el) || el.scrollWidth <= el.clientWidth + 1) return;
    if (el.children.length || el.childNodes.length !== 1 || el.firstChild.nodeType !== 3) return;   // plain text only
    var orig = el.textContent, r = { raf: 0, timer: 0, orig: orig }; running.set(el, r);
    el.style.textOverflow = "clip";
    el.textContent = orig + GAP + orig;
    var rg = document.createRange(); rg.setStart(el.firstChild, 0); rg.setEnd(el.firstChild, orig.length + GAP.length);
    var period = rg.getBoundingClientRect().width, pos = 0, last = 0;
    if (!(period > 0)) { stop(el); return; }
    function step(t) {
      if (!last) last = t;
      pos += 0.04 * (t - last); last = t;
      if (pos >= period) pos -= period;
      el.scrollLeft = pos;
      r.raf = requestAnimationFrame(step);
    }
    r.timer = setTimeout(function () { r.raf = requestAnimationFrame(step); }, 350);
  }
  function each(box, fn) { box.querySelectorAll("span").forEach(fn); }
  document.addEventListener("mouseover", function (e) {
    var row = e.target.closest && e.target.closest(".row:not(.head)");
    if (row) each(row, go);
  });
  document.addEventListener("mouseout", function (e) {
    var row = e.target.closest && e.target.closest(".row:not(.head)");
    if (row && !row.contains(e.relatedTarget)) each(row, stop);
  });
  // image view: the info bar fades in over the photo you are hovering, so follow the bar instead of the mouse
  new MutationObserver(function (list) {
    list.forEach(function (m) {
      var bar = m.target; if (!bar.classList || !bar.classList.contains("bar")) return;
      if (m.type === "childList") { running.forEach(function (_, el) { if (!el.isConnected) stop(el); }); }
      if (bar.classList.contains("show")) setTimeout(function () { each(bar, go); }, 50); else each(bar, stop);
    });
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"], childList: true, subtree: true });
})();

// The top bar: "Menu", the title, and My Collection. Hovering or clicking Menu opens the big menu; the small title grows into the big one.
(function () {
  var bar = document.querySelector("header.topbar"); if (!bar) return;
  var view = bar.querySelector("nav.toggle"), back = bar.querySelector(".build"), insta = bar.querySelector(".insta");
  if (!insta) { insta = document.createElement("a"); insta.className = "insta"; insta.href = "/signin.html"; insta.textContent = "Sign in"; }
  // the Image / List switch moves onto the page (next to Search and Sort on the museum pages)
  if (view) {
    var controls = document.querySelector(".controls");
    if (controls) controls.appendChild(view);   // Image / List sits last (far right), so it lines up the same on pages that have no Newest / Brand
    else {   // collection pages get the same sticky row: Search on the left, Image / List on the right
      var row = document.createElement("div"); row.className = "controls";
      var withSearch = document.body.classList.contains("featured-page");   // collection pages have no Search (Ryan, 2026-12-12); Featured keeps it
      if (!withSearch) row.classList.add("no-find");
      if (withSearch) row.innerHTML = '<form class="m-find" autocomplete="off"><svg class="m-glass" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="6.5" cy="6.5" r="5" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M10.3 10.3 15 15" stroke="currentColor" stroke-width="1.2" fill="none"/></svg><input id="m-q" type="search" placeholder="Search" aria-label="Search this collection"></form>';
      row.appendChild(view); bar.insertAdjacentElement("afterend", row);
      var box = row.querySelector("#m-q"), main = document.getElementById("app"), busy = false;
      if (box) row.querySelector("form").addEventListener("submit", function (e) { e.preventDefault(); });
      var apply = function () {   // hide what doesn't match, and any section left with nothing
        if (!main) return; busy = true;
        var q = box.value.trim().toLowerCase();
        main.querySelectorAll(".row:not(.head), .item").forEach(function (el) {
          var img = el.querySelector("img"), t = (img ? img.alt + " " : "") + el.textContent;
          el.style.display = !q || t.toLowerCase().indexOf(q) > -1 ? "" : "none";
        });
        main.querySelectorAll("section").forEach(function (sec) {
          var items = sec.querySelectorAll(".row:not(.head), .item");
          if (items.length) sec.style.display = !q || Array.prototype.some.call(items, function (el) { return el.style.display !== "none"; }) ? "" : "none";
        });
        busy = false;
      };
      if (box) box.addEventListener("input", apply);
      if (box && main) new MutationObserver(function () { if (!busy && box.value.trim()) apply(); }).observe(main, { childList: true, subtree: true });
    }
  }
  bar.innerHTML = "";
  var left = document.createElement("div"); left.className = "mnav-left";
  var menu = document.createElement("button"); menu.type = "button"; menu.className = "mnav-menu"; menu.textContent = "Menu";
  menu.setAttribute("aria-expanded", "false"); menu.setAttribute("aria-controls", "mnav-panel");
  left.appendChild(menu); if (back) left.appendChild(back);
  var tl = document.createElement("a"); tl.className = "mnav-title"; tl.href = "/"; tl.setAttribute("aria-label", "The Museum of Mini Skateboards");
  tl.innerHTML = '<img src="/title-wm.svg" alt="" width="609" height="140">';
  var right = document.createElement("div"); right.className = "mnav-right"; right.appendChild(insta);
  bar.appendChild(left); bar.appendChild(tl); bar.appendChild(right);
  bar.classList.add("mnav");

  var n = 0, L = function (href, label, extra) { return '<a href="' + href + '" style="--i:' + (n++) + '"' + (extra || "") + '>' + label + '</a>'; };
  var S = function (label) { return '<span class="mn-soon" style="--i:' + (n++) + '">' + label + '</span>'; };
  var panel = document.createElement("div"); panel.className = "mnav-panel"; panel.id = "mnav-panel"; panel.setAttribute("aria-hidden", "true");
  panel.innerHTML =
    '<button type="button" class="mnav-x" aria-label="Close menu">×</button>' +
    '<nav class="mnav-links" aria-label="Site">' +
      '<div class="mn-col"><div class="mn-grp">' + L("/", "Museum") + L("/?order=added", "Recently Added") + L("/about.html", "About") + '</div>' +
        '<div class="mn-grp">' + L("/", "View All") + L("/decks/", "Decks") + L("/trucks/", "Trucks") + L("/obstacles/", "Obstacles") + L("/wheels/", "Wheels") + L("/misc/", "Misc.") + L("/brands.html", "Brands") + '</div></div>' +
      '<div class="mn-col"><div class="mn-grp">' + L("/signin.html", "My Collection", " data-me") + L("/users.html", "Users") + L("/featured.html", "Featured") + '</div>' +
        '<div class="mn-grp">' + L("/signin.html", "Likes", ' data-me data-hash="#likes"') + L("/signin.html", "Favorites", ' data-me data-hash="#favorites"') + L("/account.html", "My Account") + L("/", "Logout", ' data-logout class="off" aria-disabled="true" tabindex="-1"') + L("/submit.html", "Submit") + L("mailto:contact@museumofminiskateboards.org", "Contact") + L("/privacy.html", "Privacy Policy") + '</div></div>' +
    '</nav>' +
    '<img class="mnav-big" src="/title-wm.svg" alt="" width="609" height="140">' +
    '<p class="mnav-credit">Designed, curated and developed by <a href="https://ryanforprez.org" target="_blank" rel="noopener">Ryan Stewart</a> view collection <a href="/u/r" data-mine>here</a></p>' +
    '<img class="mnav-fingers" src="/nav-fingers.svg?v=72c95288" alt="" width="535" height="525">';
  document.body.appendChild(panel);

  var big = panel.querySelector(".mnav-big"), smallImg = tl.querySelector("img"), isOpen = false, timer;
  big.style.cursor = "pointer"; big.addEventListener("click", function () { location.href = "/"; });   // the big title in the menu goes home
  function aim() {   // where the big title has to start from so it looks like the small one growing
    big.style.transition = "none"; panel.style.setProperty("--tx", "0px"); panel.style.setProperty("--ty", "0px"); panel.style.setProperty("--ts", "1");
    panel.classList.add("measure");
    var s = smallImg.getBoundingClientRect(), b = big.getBoundingClientRect();
    panel.classList.remove("measure");
    if (!b.width || !s.width) return;
    panel.style.setProperty("--tx", Math.round((s.left + s.width / 2) - (b.left + b.width / 2)) + "px");
    panel.style.setProperty("--ty", Math.round((s.top + s.height / 2) - (b.top + b.height / 2)) + "px");
    panel.style.setProperty("--ts", (s.width / b.width).toFixed(4));
    void big.offsetWidth; big.style.transition = "";
  }
  function setOpen(v) {
    if (v === isOpen) return; isOpen = v; clearTimeout(timer);
    menu.setAttribute("aria-expanded", v ? "true" : "false"); panel.setAttribute("aria-hidden", v ? "false" : "true");
    if (v) {
      aim(); void panel.offsetWidth;
      document.body.classList.add("mnav-open", "mnav-push"); panel.classList.add("open"); bar.classList.remove("peek"); document.body.classList.remove("mnav-peek");
    } else {
      panel.classList.remove("open"); document.body.classList.remove("mnav-push");
      timer = setTimeout(function () { document.body.classList.remove("mnav-open"); }, 460);
    }
  }
  // hovering over Menu for a moment (about a second and a half) opens it too; just passing over it does not
  var canHover = matchMedia("(hover: hover) and (pointer: fine)"), hoverTimer;
  menu.addEventListener("mouseenter", function () { if (canHover.matches && !isOpen) hoverTimer = setTimeout(function () { setOpen(true); }, 1500); });
  menu.addEventListener("mouseleave", function () { clearTimeout(hoverTimer); });
  menu.addEventListener("click", function () { clearTimeout(hoverTimer); setOpen(!isOpen); });
  // clicking anywhere on the bar (not on a link) opens the menu; hovering the bar gives a small sneak peek that it will
  bar.addEventListener("click", function (e) { if (!isOpen && !e.target.closest("a, button, input, select")) { clearTimeout(hoverTimer); setOpen(true); } });
  bar.addEventListener("mouseenter", function () { if (canHover.matches && !isOpen) bar.classList.add("peek"); document.body.classList.add("mnav-peek"); });
  bar.addEventListener("mouseleave", function () { bar.classList.remove("peek"); document.body.classList.remove("mnav-peek"); });
  panel.querySelector(".mnav-x").addEventListener("click", function () { setOpen(false); menu.focus(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && isOpen) { setOpen(false); menu.focus(); } });
  document.addEventListener("click", function (e) {   // a click outside only closes the menu (it does not also open whatever was underneath)
    if (isOpen && !panel.contains(e.target) && !menu.contains(e.target)) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
  }, true);
  addEventListener("resize", function () { if (isOpen) { setOpen(false); } });
  // starting to scroll (wheel, touch or keys) closes the open menu, using the same smooth close as the X
  var openedAt = 0, y0 = 0;
  var _set = setOpen; setOpen = function (v) { if (v && !isOpen) { openedAt = Date.now(); y0 = pageYOffset; } _set(v); };
  function scrollIntent(e) {
    if (!isOpen || Date.now() - openedAt < 400) return;
    if (e && e.target && e.target.closest && e.target.closest(".mnav-panel") && panel.scrollHeight > panel.clientHeight + 2) return;   // a tall menu on a phone scrolls inside itself
    setOpen(false);
  }
  addEventListener("wheel", scrollIntent, { passive: true });
  addEventListener("touchmove", scrollIntent, { passive: true });
  addEventListener("scroll", function () { if (isOpen && Math.abs(pageYOffset - y0) > 6) scrollIntent(); }, { passive: true });
  // scrolling up hard at the very top of the page (trackpad / wheel flick, or the pull-down bounce on a phone) opens the menu, same animation as clicking Menu
  var pullAt = Date.now(), pullSum = 0, pullT = 0, lastShut = 0, startY = 0, t0 = Date.now();
  function pullOpen() {
    if (isOpen || Date.now() - t0 < 1200 || Date.now() - lastShut < 1500) return;
    setOpen(true); openedAt = Date.now() + 1100;   // let the bounce / wheel momentum finish before a scroll is allowed to close it again
  }
  var _set2 = setOpen; setOpen = function (v) { if (!v && isOpen) lastShut = Date.now(); _set2(v); };
  // Only a deliberate pull counts: the swipe has to start with the page already at the top (so the momentum
  // from scrolling back up never opens it), and then go a long way.
  var fromTop = false;
  addEventListener("wheel", function (e) {
    var now = Date.now();
    if (now - pullT > 250) { pullSum = 0; fromTop = pageYOffset <= 0; }
    pullT = now;
    if (isOpen) return;
    if (e.deltaY < 0 && fromTop && pageYOffset <= 0) {
      pullSum += -e.deltaY;
      if (pullSum > 900) { pullSum = 0; pullOpen(); }
    } else if (e.deltaY >= 0) pullSum = 0;
  }, { passive: true });
  addEventListener("touchstart", function (e) { startY = e.touches[0].clientY; fromTop = pageYOffset <= 0; }, { passive: true });
  addEventListener("touchmove", function (e) {
    if (isOpen || !fromTop || pageYOffset > 0) return;
    if (e.touches[0].clientY - startY > 240) pullOpen();   // dragged down 240px while already at the top
  }, { passive: true });
  addEventListener("scroll", function () { if (!isOpen && fromTop && pageYOffset < -110) pullOpen(); }, { passive: true });   // Safari's rubber-band past the top after a hard pull
})();

// Shared bits on every page: the footer, and the sign-in link that says "Sign in" until you are signed in.
(function () {
  // the row of boards at the bottom right: [x, y of the board's centre, turn] on the 1440-wide design; the last one is the MoMS board
  var ROW = [[696, 454, 8], [841, 429, -12], [987, 382, 6], [1196, 390, 12], [1352, 441, 20]];
  var footer = document.createElement("footer");
  footer.className = "site-footer";
  footer.innerHTML =
    '<img class="fb-logo" src="/footer-character.webp?v=577c2d58" alt="" width="900" height="944" loading="lazy" decoding="async">' +
    '<p class="fb-credit">Designed, curated and developed by <a href="https://ryanforprez.org" target="_blank" rel="noopener">Ryan Stewart</a> view his collection <a href="/u/r">here</a></p>' +
    '<nav class="fb-links" aria-label="Site">' +
      '<div><a href="/">Museum</a><a href="/?order=added">Recently Added</a><a href="/about.html">About</a></div>' +
      '<div><a href="/">View All</a><a href="/decks/">Decks</a><a href="/trucks/">Trucks</a><a href="/obstacles/">Obstacles</a><a href="/wheels/">Wheels</a><a href="/misc/">Misc.</a><a href="/brands.html">Brands</a></div>' +
      '<div><a href="/signin.html" data-me>My Collection</a><a href="/users.html">Users</a><a href="/featured.html">Featured</a></div>' +
      '<div><a href="/signin.html" data-me data-hash="#likes">Likes</a><a href="/signin.html" data-me data-hash="#favorites">Favorites</a><a href="/account.html">My Account</a><a href="/" data-logout class="off" aria-disabled="true" tabindex="-1">Logout</a><a href="/submit.html">Submit</a><a href="mailto:contact@museumofminiskateboards.org">Contact</a><a href="/privacy.html">Privacy Policy</a></div>' +
    '</nav>' +
    '<div class="fb-boards" aria-hidden="true">' + ROW.map(function (p) { return '<img src="/footer-board.svg" alt="" style="--x:' + p[0] + ';--y:' + p[1] + ';--r:' + p[2] + 'deg">'; }).join("") + '</div>' +
    '<img class="fb-title" src="/footer-title.svg" alt="The Museum of Mini Skateboards" width="331" height="259">';
  document.body.appendChild(footer);

  // Signed in? The saved sign-in tells us who without loading the whole sign-in library.
  var top = document.querySelector(".insta");
  var raw; try { raw = localStorage.getItem("sb-alfsnqpxmptvuvakyzcl-auth-token"); } catch (e) {}
  var s; try { s = raw && JSON.parse(raw); } catch (e) {}
  var id = s && s.user && s.user.id;
  if (top) { top.textContent = "Sign in"; top.href = "/signin.html"; }
  if (!id || typeof MOMS === "undefined") return;
  var heads = { apikey: MOMS.key }; if (s.access_token) heads.Authorization = "Bearer " + s.access_token;
  fetch(MOMS.url + "/rest/v1/profiles?select=username,role&id=eq." + id, { headers: heads })
    .then(function (r) { return r.json(); })
    .then(function (rows) {
      var u = rows[0] && rows[0].username; if (!u) return;
      editCorner(u, rows[0].role === "admin" || rows[0].role === "editor", id, heads);
      if (top) { top.href = "/u/" + u; if (top.dataset.prev !== undefined) top.dataset.prev = "My Collection"; else top.textContent = "My Collection"; }
      document.querySelectorAll("[data-me]").forEach(function (a) { a.href = "/u/" + u + (a.dataset.hash || ""); });
      document.querySelectorAll("[data-mine]").forEach(function (a) { a.href = "/u/" + u; });
      document.querySelectorAll("[data-logout]").forEach(function (out) { out.classList.remove("off"); out.removeAttribute("aria-disabled"); out.removeAttribute("tabindex"); out.addEventListener("click", function () { try { localStorage.removeItem("sb-alfsnqpxmptvuvakyzcl-auth-token"); } catch (e) {} }); });
    }).catch(function () {});
})();

// "Edit" in the bottom-right corner when you're signed in: opens the editor on what this page shows
// (your item, your collection; for admins the museum entry or list too). Pages with nothing for you to change show nothing.
// The corner button stays stuck to the bottom of the window, but never covers the footer: as the page's end comes up it stops
// level with Previous / Next (or just above the footer on pages without them) and scrolls up with the page (Ryan, 2026-12-16).
function keepAboveFooter(a) {
  var place = function () {
    var nav = document.querySelector(".board-navs"), foot = document.querySelector(".site-footer");
    var natural = window.innerHeight - parseFloat(getComputedStyle(a).bottom);   // where its bottom edge sits when stuck
    var stop = nav ? nav.getBoundingClientRect().bottom : foot ? foot.getBoundingClientRect().top - parseFloat(getComputedStyle(a).bottom) : Infinity;
    var up = Math.max(0, natural - stop);
    a.style.transform = up ? "translateY(" + (-up) + "px)" : "";
  };
  window.addEventListener("scroll", place, { passive: true });
  window.addEventListener("resize", place);
  new MutationObserver(place).observe(document.body, { childList: true, subtree: true });   // the page fills in after loading
  place();
}
function editCorner(me, admin, myId, heads) {
  var path = location.pathname, q = new URLSearchParams(location.search), href = "";
  if (window.self !== window.top) return;   // not inside the editor's preview
  if (/^\/(edit|organize|museum-admin|signin|account)\.html/.test(path)) return;
  var put = function (h, label) {
    if (!h) return;
    var a = document.createElement("a"); a.className = "edit-corner"; a.href = h; a.textContent = label || "Edit";
    document.body.appendChild(a);
    keepAboveFooter(a);
  };
  var m = path.match(/^\/u\/([^\/?#]+)/), who = m ? decodeURIComponent(m[1]) : path === "/collection.html" ? "r" : path === "/profile.html" ? (q.get("u") || "") : "";   // /u/<name> opens profile.html?u=<name>
  var short = path.match(/^\/(i|p)\/([^\/]+)(?:\/([^\/]+))?/);   // the short addresses item and board pages switch to: /i/<id>/, /p/<type>/<slug>/
  if (short && short[1] === "i") { path = "/item.html"; q.set("id", decodeURIComponent(short[2])); }
  if (short && short[1] === "p" && short[3]) { path = "/board.html"; q.set("type", short[2]); q.set("slug", decodeURIComponent(short[3])); }
  if (path === "/item.html" && q.get("id")) {
    fetch(MOMS.url + "/rest/v1/collection_items?select=user_id&id=eq." + encodeURIComponent(q.get("id")), { headers: heads })
      .then(function (r) { return r.json(); })
      .then(function (rows) { var o = rows[0] && rows[0].user_id; if (o && (o === myId || admin)) put("/edit.html?item=" + encodeURIComponent(q.get("id"))); })
      .catch(function () {});
    return;
  }
  if (path === "/board.html") {
    if (!q.get("type") || !q.get("slug")) return;
    if (admin) put("/edit.html?mode=museum&type=" + encodeURIComponent(q.get("type")) + "&slug=" + encodeURIComponent(q.get("slug")));
    else put("/edit.html?suggest=" + encodeURIComponent(q.get("type")) + "&slug=" + encodeURIComponent(q.get("slug")), "Suggest an edit");   // everyone else: a suggestion, waiting in Review
    return;
  }
  if (who && who === me) put("/edit.html");   // your own collection page
  else if (who && admin) put("/edit.html?u=" + encodeURIComponent(who));   // admins: anyone's collection
  // Nothing anywhere else: not on the museum list and picture pages or Featured (Ryan, 2026-12-16)
}

// Refresh (or Back) keeps you exactly where you were. The browser's own version restores the position before the page has
// finished loading its boards, so it lands somewhere else; this waits until the page is tall enough, then goes there.
(function () {
  var KEY = "moms-scroll:" + location.pathname + location.search;
  try { history.scrollRestoration = "manual"; } catch (e) {}
  var nav = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
  var again = nav && (nav.type === "reload" || nav.type === "back_forward");
  // "Back" / "Close" on a board page are ordinary links, so the browser treats the trip as a new visit. They leave a note
  // saying where they go, and the page they land on then returns to where you were.
  try { if (sessionStorage.getItem("moms-return") === KEY) { again = true; sessionStorage.removeItem("moms-return"); } } catch (e) {}
  addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a.board-close, #top-back");
    if (!a || !a.href) return;
    try { var u = new URL(a.href, location.href); if (u.origin === location.origin) sessionStorage.setItem("moms-return", "moms-scroll:" + u.pathname + u.search); } catch (x) {}
  }, true);
  var target = 0;
  try { target = again ? parseInt(sessionStorage.getItem(KEY) || "0", 10) || 0 : 0; } catch (e) {}
  var stop = false, saving = false;
  function save() {
    if (saving) return; saving = true;
    setTimeout(function () { saving = false; try { sessionStorage.setItem(KEY, String(Math.round(scrollY))); } catch (e) {} }, 150);
  }
  if (target > 0) {
    var t0 = Date.now();
    var halt = function () { stop = true; };
    addEventListener("wheel", halt, { passive: true, once: true });
    addEventListener("touchstart", halt, { passive: true, once: true });
    addEventListener("keydown", halt, { once: true });
    (function go() {
      if (stop) return;
      var max = document.documentElement.scrollHeight - innerHeight;
      if (max >= target - 2 || Date.now() - t0 > 6000) { scrollTo(0, Math.min(target, Math.max(0, max))); if (max >= target - 2) return; }
      requestAnimationFrame(function () { setTimeout(go, 60); });
    })();
  }
  addEventListener("scroll", save, { passive: true });
})();

// Board and collection item pages (one or two photos), on phones: the name and Add to Favorites are held at the bottom of the screen
// while the photos scroll by (see .board-info in style.css). This works out how much of the details to hide below
// the screen edge while held, so only the name and Add to Favorites show. Kept up to date as the
// details grow (In Use and More load a moment later) and when the phone turns.
(function () {
  var board = document.getElementById("board");
  if (!board || !window.ResizeObserver) return;
  var narrow = matchMedia("(max-width: 760px)"), info = null, ro = new ResizeObserver(fit);
  function fit() {
    if (!info || !info.isConnected) return;
    var img = board.querySelector(".board-img");
    if (!narrow.matches || !img || !info.querySelector(".board-specs")) { board.classList.remove("pin"); board.style.removeProperty("--pin-hide"); board.style.removeProperty("--pin-img-h"); return; }
    board.classList.add("pin");
    // held part ends at Add to Favorites (or the name, until that button appears); the specs come up after the photos
    var fav = info.querySelector(".board-fav:not([hidden])"), h1 = info.querySelector("h1");
    var end = fav || h1;
    var show = end ? end.getBoundingClientRect().bottom - info.getBoundingClientRect().top + 16 : 160;
    show = Math.min(show, innerHeight * 0.42);
    board.style.setProperty("--pin-hide", Math.max(0, info.offsetHeight - show) + "px");
    // one photo: the photo's area fills the screen down to the held part, so the name and Add to Favorites start at the bottom
    var imgTop = img.getBoundingClientRect().top + scrollY;
    board.style.setProperty("--pin-img-h", Math.max(0, Math.round(innerHeight - imgTop - show)) + "px");
    clip();
  }
  // iPhone Safari only draws the held card down to just above its toolbar, so the photos showed through below it.
  // Cut the photos off at the top of the card instead, so nothing ever shows underneath it.
  function clip() {
    var pics = board.querySelectorAll(".board-img img");
    var on = info && info.isConnected && board.classList.contains("pin");
    var top = on ? info.getBoundingClientRect().top : 0;
    for (var i = 0; i < pics.length; i++) {
      var p = pics[i];   // each photo is cut on its own: iPhone Safari skips a cut on the box around them
      var r = p.getBoundingClientRect(), cut = on ? r.bottom - top : 0;
      if (cut > 1 && p.offsetHeight) {
        var s = r.height / p.offsetHeight || 1;   // allow for a photo shown bigger or smaller (photo_scale)
        p.style.clipPath = p.style.webkitClipPath = "inset(0 0 " + Math.min(p.offsetHeight, Math.ceil(cut / s)) + "px 0)";
      } else if (p.style.clipPath) p.style.clipPath = p.style.webkitClipPath = "";
    }
  }
  addEventListener("scroll", clip, { passive: true });
  board.addEventListener("animationend", clip);   // the photos rise in, so measure again once they have settled
  board.addEventListener("load", clip, true);   // and once each photo has its real size
  function watch() {
    var n = board.querySelector(".board-info");
    if (n === info) return fit();
    if (info) ro.unobserve(info);
    info = n;
    if (info) { ro.observe(info); fit(); }
  }
  new MutationObserver(watch).observe(board, { childList: true });
  if (narrow.addEventListener) narrow.addEventListener("change", fit);
  addEventListener("resize", fit);
  watch();
})();

// Image view: the board you hover in the grid shows its second photo (a deck's top ply) while the big photo shows the first. Back to normal when you move off.
// The second photo is laid exactly over the board (same box), and only once it has loaded, so nothing in the grid moves or flickers.
(function () {
  let cur = null;   // { tile, over }
  const restore = () => {
    if (!cur) return;
    cur.over.remove();
    cur.tile.style.visibility = "";
    cur = null;
  };
  // Get each second photo ahead of time: once a board is near the screen and its own photo has loaded, its second photo loads quietly, so hovering never waits.
  const warmed = new Map();
  const warm = (src) => { if (src && !warmed.has(src)) { const im = new Image(); im.decoding = "async"; im.src = src; warmed.set(src, im); } };
  const io = "IntersectionObserver" in window ? new IntersectionObserver((list) => list.forEach((e) => {
    if (!e.isIntersecting) return;
    const im = e.target; io.unobserve(im);
    if (im.complete) warm(im.dataset.src2); else im.addEventListener("load", () => warm(im.dataset.src2), { once: true });
  }), { rootMargin: "300px 0px" }) : null;
  const seen = new WeakSet();
  const scan = () => { if (!io || !matchMedia("(hover: hover)").matches) return; document.querySelectorAll("img[data-src2]").forEach((im) => { if (!seen.has(im)) { seen.add(im); io.observe(im); } }); };
  new MutationObserver(() => { clearTimeout(scan.t); scan.t = setTimeout(scan, 150); }).observe(document.documentElement, { childList: true, subtree: true });
  window.momsPreview2 = function (src, tile) {
    if (tile && cur && cur.tile === tile && cur.src === src) return;
    restore();
    if (!src || !tile || !matchMedia("(hover: hover)").matches) return;
    const over = new Image(), me = { tile, over, src };
    cur = me;
    over.alt = ""; over.setAttribute("aria-hidden", "true"); over.decoding = "async";
    over.style.cssText = "position:absolute;object-fit:contain;pointer-events:none;";
    over.onload = () => {
      if (cur !== me) return;   // moved on before it loaded
      const box = tile.offsetParent;
      if (!box) return;
      const cs = getComputedStyle(tile);   // same box, fit and scaling as the board itself, so it shows at exactly the same size
      over.style.left = tile.offsetLeft + "px"; over.style.top = tile.offsetTop + "px";
      over.style.width = tile.offsetWidth + "px"; over.style.height = tile.offsetHeight + "px";
      over.style.objectFit = cs.objectFit === "fill" ? "contain" : cs.objectFit; over.style.objectPosition = cs.objectPosition;
      over.style.transform = cs.transform === "none" ? "" : cs.transform; over.style.transformOrigin = cs.transformOrigin;
      over.style.padding = cs.padding; over.style.boxSizing = cs.boxSizing;
      if (getComputedStyle(box).position === "static") box.style.position = "relative";
      box.appendChild(over);
      tile.style.visibility = "hidden";
    };
    const ready = warmed.get(src);
    over.src = src;
    if (ready && ready.complete && ready.naturalWidth) over.onload();   // already loaded: show it straight away
  };
})();

// Image view on desktop: a board only counts as hovered while the pointer is on the board itself (its actual shape, not the empty
// space around it in its cell), so the hover ends as soon as you move off it or scroll it away. The black bar is kept on screen.
(function () {
  const masks = new Map();   // photo -> { w, h, a } small alpha map, or "rect" when the photo can't be read
  const MW = 64;
  function mask(src) {
    if (masks.has(src)) return masks.get(src);
    masks.set(src, null);
    const im = new Image(); im.crossOrigin = "anonymous";
    im.onload = () => {
      try {
        const w = MW, h = Math.max(1, Math.round(MW * im.naturalHeight / im.naturalWidth));
        const c = document.createElement("canvas"); c.width = w; c.height = h;
        const x = c.getContext("2d"); x.drawImage(im, 0, 0, w, h);
        const d = x.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h);
        for (let i = 0; i < w * h; i++) a[i] = d[i * 4 + 3] > 40 ? 1 : 0;
        masks.set(src, { w, h, a });
      } catch (e) { masks.set(src, "rect"); }
    };
    im.onerror = () => masks.set(src, "rect");
    im.src = src;
    return null;
  }
  // is the screen point (x, y) on the photo in this tile? (a 2-cell margin so the edge isn't fiddly)
  window.momsOnBoard = function (img, x, y) {
    if (!img || !img.naturalWidth) return false;
    const r = img.getBoundingClientRect();
    const k = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight);
    const cw = img.naturalWidth * k, ch = img.naturalHeight * k;
    const cx = r.left + (r.width - cw) / 2, cy = r.top + (r.height - ch) / 2;
    if (x < cx || x > cx + cw || y < cy || y > cy + ch) return false;
    const src = img.dataset.src1 || img.currentSrc || img.src;
    const m = mask(src);
    if (!m || m === "rect") return true;
    const mx = Math.floor((x - cx) / cw * m.w), my = Math.floor((y - cy) / ch * m.h);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const X = mx + dx, Y = my + dy;
      if (X >= 0 && Y >= 0 && X < m.w && Y < m.h && m.a[Y * m.w + X]) return true;
    }
    return false;
  };
  window.momsWarmMask = (img) => { const s = img && (img.currentSrc || img.src); if (s) mask(s); };
  // put the bar under the hovered row, but never lower than 45px above the bottom of the window (or under the top bar)
  window.momsPlaceBar = function (bar, grid, el) {
    const img = el.querySelector("img");
    const gap = parseFloat(getComputedStyle(grid).rowGap) || 0;
    let top = el.offsetTop + img.offsetHeight + gap / 2 - 16;
    const g = grid.getBoundingClientRect(), bh = bar.offsetHeight || 32;
    const head = document.querySelector(".topbar")?.getBoundingClientRect().bottom || 0;
    const maxTop = innerHeight - 45 - bh - g.top, minTop = head + 8 - g.top;
    top = Math.max(Math.min(top, maxTop), Math.min(minTop, maxTop));
    bar.style.top = top + "px";
  };
  // desktop hover for an image grid: activate(el) when the pointer is on a board, clear() when it isn't
  const grids = [];
  let px = -1, py = -1, raf = 0;
  function check() {
    raf = 0;
    if (px < 0) return;
    for (const g of grids) {
      if (!g.grid.isConnected) continue;
      const on = g.grid.querySelector(".item.on");
      const hit = document.elementFromPoint(px, py)?.closest(".item");
      const el = hit && g.grid.contains(hit) && momsOnBoard(hit.querySelector("img"), px, py) ? hit : null;
      if (el && el !== on) g.activate(el);
      else if (!el && on) g.clear();
      else if (el && g.bar) momsPlaceBar(g.bar, g.grid, el);   // keep the bar on screen while scrolling
    }
  }
  const soon = () => { if (!raf) raf = requestAnimationFrame(check); };
  addEventListener("mousemove", (e) => { px = e.clientX; py = e.clientY; soon(); }, { passive: true });
  addEventListener("wheel", (e) => { px = e.clientX; py = e.clientY; }, { passive: true });
  addEventListener("scroll", soon, { passive: true });
  document.addEventListener("mouseleave", () => { px = -1; grids.forEach((g) => g.grid.querySelector(".item.on") && g.clear()); });
  window.momsGridHover = function (grid, els, activate, clear, open) {
    for (let i = grids.length - 1; i >= 0; i--) if (!grids[i].grid.isConnected || grids[i].grid === grid) grids.splice(i, 1);
    grids.push({ grid, activate, clear, bar: grid.querySelector(".bar") });
    els.forEach((el) => {
      const img = el.querySelector("img");
      if (img) { if (img.complete) momsWarmMask(img); else img.addEventListener("load", () => momsWarmMask(img), { once: true }); }
      el.addEventListener("click", () => { if (el.classList.contains("on")) open(el); });
    });
    soon();
  };
})();
