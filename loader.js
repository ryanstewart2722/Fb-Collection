// Loading screen (live since 2026-12-16). Loaded in <head> of every public page so it shows before anything else.
// Plays Ryan's frame-by-frame drawing (loader/frames.svg) as a flipbook: always at least two full loops (2s each), keeps looping until the
// page is ready (or 10s, so a broken picture can never trap anyone on it), then finishes the loop it is on and fades into the page.
// Shows on every page load, and again whenever a page loads new things in place (museum: List/Image, Newest/Brand/Shuffle,
// search; collections and Featured: List/Image), through momsLoader.begin(). Loads that finish within a moment show nothing,
// and loading more boards while scrolling never shows it. Add ?loader=0 to an address to turn it off for that page.
(function () {
  var LOOP_MS = 2000, MIN_LOOPS = 2, MAX_WAIT = 10000, QUICK_MS = 300;
  if (/[?&]loader=0\b/.test(location.search)) { window.momsLoader = { begin: function () {} }; return; }
  var root = document.documentElement;
  var framesTxt = null, framesP = fetch("/loader/frames.svg?v=nollie2").then(function (r) { return r.ok ? r.text() : null; })
    .then(function (t) { framesTxt = t; return t; }).catch(function () { return null; });
  var active = null;   // the loader now playing

  // "ready" = the content is drawn and the pictures in the first screenful have arrived
  function firstScreenReady() {
    var app = document.getElementById("app") || document.querySelector("main");
    if (!app) return document.readyState === "complete";
    if (app.classList.contains("loading")) return false;          // the museum is still fetching
    if (!app.children.length && !/\S/.test(app.textContent)) return false;
    var imgs = app.querySelectorAll("img"), h = innerHeight;
    for (var i = 0; i < imgs.length; i++) {
      var r = imgs[i].getBoundingClientRect();
      if (r.top < h && r.bottom > 0 && r.width && !imgs[i].complete) return false;
    }
    return true;
  }

  function play(pageLoad) {
    root.classList.remove("moms-loaded");
    root.classList.add("moms-loading");
    var box = document.createElement("div");
    box.className = "moms-loader";
    box.setAttribute("role", "status");
    box.innerHTML = '<div class="ld-art"><img src="/loader/first.svg?v=nollie2" alt="" width="664" height="664"></div>' +
      '<p class="ld-text">Loading Site<span class="ld-dot">.</span><span class="ld-dot">.</span><span class="ld-dot">.</span></p>';

    // put it right under the top bar as soon as the top bar exists
    function place() {
      if (box.isConnected) return true;
      var bar = document.querySelector("header.topbar");
      if (bar) { bar.parentNode.insertBefore(box, bar.nextSibling); return true; }
      if (!pageLoad && document.body) { document.body.appendChild(box); return true; }
      return false;
    }
    if (!place()) {
      var mo = new MutationObserver(function () { if (place()) mo.disconnect(); });
      mo.observe(root, { childList: true, subtree: true });
      document.addEventListener("DOMContentLoaded", function () { place(); mo.disconnect(); });
    }

    // the flipbook: swap in every frame once the full file arrives (frame 1 is already showing)
    var groups = [], frame = 0, loops = 0, ready = false, done = false, started = Date.now(), timer;
    function useFrames(txt) {
      if (!txt || done) return;
      var art = box.querySelector(".ld-art");
      art.innerHTML = txt;
      groups = Array.prototype.slice.call(art.querySelectorAll("svg > g"));
      loops = 0; frame = 0;
    }
    if (framesTxt) useFrames(framesTxt); else framesP.then(useFrames);

    function step() { return LOOP_MS / (groups.length || 31); }
    function tick() {
      if (groups.length) {
        groups[frame].style.display = "none";
        frame = (frame + 1) % groups.length;
        groups[frame].style.display = "inline";
        if (frame === 0) loops++;
      }
      // done = page ready and at least two full loops played (Ryan, 2026-12-16: "always have it play twice", 2s each), ending on the loop's last frame; or the file never came
      var noFrames = !groups.length && Date.now() - started > 3000;
      if (ready && (loops >= MIN_LOOPS && frame === 0 || noFrames)) return finish();
      timer = setTimeout(tick, step());
    }
    timer = setTimeout(tick, step());

    function finish() {
      if (done) return; done = true;
      clearTimeout(timer);
      box.classList.add("out");
      setTimeout(function () {
        // the rows and pictures start their slide-in from the beginning as the loader lifts (a view switch may have begun it
        // just before the loader appeared) (Ryan, 2026-12-16)
        var app = document.querySelector("main#app") || document.querySelector("main");
        var els = app ? Array.prototype.slice.call(app.querySelectorAll(".row:not(.head):not(.seen), .grid .item:not(.seen), img.in")) : [];
        els.forEach(function (el) { el.style.setProperty("animation", "none", "important"); });
        if (els.length) void app.offsetWidth;   // one restart for all of them
        els.forEach(function (el) { el.style.removeProperty("animation"); });
        root.classList.remove("moms-loading");
        root.classList.add("moms-loaded");
        box.remove();
        scrollTo(0, 0);
        active = null;
        setTimeout(function () { if (!active) root.classList.remove("moms-loaded"); }, 600);   // the fade-in is over
      }, 400);
    }

    var waitFrom = started;
    function watch() {
      if (done || ready) return;
      var loaded = !pageLoad || document.readyState === "complete";
      if (loaded && firstScreenReady() || Date.now() - waitFrom > MAX_WAIT) { ready = true; return; }
      setTimeout(watch, 150);
    }
    setTimeout(watch, 150);
    return { again: function () { if (!done) { ready = false; waitFrom = Date.now(); setTimeout(watch, 150); } } };
  }

  active = play(true);

  // a page loading new things in place: wait a moment, and if it isn't ready by then, play the loader over it
  window.momsLoader = {
    begin: function () {
      if (active) { active.again(); return; }   // already playing (e.g. the first load): just wait for the new content too
      var t0 = Date.now();
      setTimeout(function check() {
        if (active || firstScreenReady()) return;          // quick: nothing to show
        if (Date.now() - t0 < QUICK_MS) return setTimeout(check, 50);
        active = play(false);
      }, 50);
    }
  };
})();
