// Loading screen (test, staging first). Loaded in <head> so it shows before anything else.
// Plays Ryan's frame-by-frame drawing (loader/frames.svg) as a flipbook: at least one full loop, keeps looping until the
// page is ready, then finishes the loop it is on and fades into the page.
// Shows on the first page of a visit only (once per browser tab). Add ?loader=1 to any page to see it again.
(function () {
  var LOOP_MS = 4000, KEY = "moms-loader-seen", MAX_WAIT = 10000;
  var force = /[?&]loader=1\b/.test(location.search);
  try { if (!force && sessionStorage.getItem(KEY)) return; } catch (e) {}
  var root = document.documentElement;
  root.classList.add("moms-loading");

  var box = document.createElement("div");
  box.className = "moms-loader";
  box.setAttribute("role", "status");
  box.innerHTML = '<div class="ld-art"><img src="/loader/first.svg" alt="" width="664" height="664"></div>' +
    '<p class="ld-text">Loading Site<span class="ld-dot">.</span><span class="ld-dot">.</span><span class="ld-dot">.</span></p>';

  // put it right under the top bar as soon as the top bar exists
  function place() {
    var bar = document.querySelector("header.topbar");
    if (!bar || box.isConnected) return !!bar;
    bar.parentNode.insertBefore(box, bar.nextSibling);
    return true;
  }
  if (!place()) {
    var mo = new MutationObserver(function () { if (place()) mo.disconnect(); });
    mo.observe(root, { childList: true, subtree: true });
    document.addEventListener("DOMContentLoaded", function () { place(); mo.disconnect(); });
  }

  // the flipbook: swap in every frame once the full file arrives (frame 1 is already showing)
  var groups = [], frame = 0, loops = 0, ready = false, done = false, started = Date.now(), timer;
  fetch("/loader/frames.svg").then(function (r) { return r.text(); }).then(function (txt) {
    var art = box.querySelector(".ld-art");
    art.innerHTML = txt;
    groups = Array.prototype.slice.call(art.querySelectorAll("svg > g"));
    loops = 0; frame = 0;
  }).catch(function () { groups = []; });

  function tick() {
    if (groups.length) {
      groups[frame].style.display = "none";
      frame = (frame + 1) % groups.length;
      groups[frame].style.display = "inline";
      if (frame === 0) loops++;
    }
    // done = page ready and at least one full loop played, ending on the loop's last frame; or the file never came
    var noFrames = !groups.length && Date.now() - started > 3000;
    if (ready && (loops >= 1 && frame === 0 || noFrames)) return finish();
    timer = setTimeout(tick, step());
  }
  function step() { return LOOP_MS / (groups.length || 31); }
  timer = setTimeout(tick, step());

  function finish() {
    if (done) return; done = true;
    clearTimeout(timer);
    try { sessionStorage.setItem(KEY, "1"); } catch (e) {}
    box.classList.add("out");
    setTimeout(function () {
      root.classList.remove("moms-loading");
      root.classList.add("moms-loaded");
      box.remove();
      scrollTo(0, 0);
    }, 400);
  }

  // "ready" = the page has loaded, its content is drawn, and the pictures in the first screenful have arrived
  function firstScreenReady() {
    var app = document.getElementById("app");
    if (!app) return true;                       // pages without a #app: the load event is enough
    if (!app.children.length) return false;
    var imgs = app.querySelectorAll("img"), h = innerHeight;
    for (var i = 0; i < imgs.length; i++) {
      var r = imgs[i].getBoundingClientRect();
      if (r.top < h && r.bottom > 0 && r.width && !imgs[i].complete) return false;
    }
    return true;
  }
  function watch() {
    if (firstScreenReady() || Date.now() - started > MAX_WAIT) { ready = true; return; }
    setTimeout(watch, 150);
  }
  if (document.readyState === "complete") watch();
  else addEventListener("load", watch);
  setTimeout(function () { ready = true; }, MAX_WAIT);   // never keep anyone waiting more than 10 seconds
})();
