// Password gate for the staging site (Cloudflare Pages runs this before every page).
// The password is NOT in the code: it is the STAGING_PASSWORD setting you type into Cloudflare yourself.
// Visitors get a small password page (the loading drawing, then the password box and "Remember this device for 30 days").
// Getting in leaves a signed pass in the browser: for 30 days if the box was ticked, otherwise until the browser closes.
// Changing STAGING_PASSWORD in Cloudflare cancels every pass at once. The old browser password box still works too.
const COOKIE = "moms_stg";
const DAY = 86400;
const OPEN = /^\/(loader\/|Fonts\/|favicon)/;   // the drawing, the font and the icon may load before the password (nothing private)

const enc = new TextEncoder();
async function same(a, b) {
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const A = new Uint8Array(x), B = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < A.length; i++) diff |= A[i] ^ B[i];   // compares every byte, so the time taken never hints at the password
  return diff === 0;
}
async function sign(text, secret) {
  const key = await crypto.subtle.importKey("raw", enc.encode("moms-staging-pass:" + secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}
async function makePass(secret, seconds) {
  const until = Math.floor(Date.now() / 1000) + seconds;
  return until + "." + (await sign(String(until), secret));
}
async function passOk(request, secret) {
  const m = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)moms_stg=(\d+)\.([0-9a-f]{64})/);
  if (!m || Number(m[1]) < Date.now() / 1000) return false;
  return same(m[2], await sign(m[1], secret));
}
function safeNext(v) { return typeof v === "string" && v.startsWith("/") && !v.startsWith("//") ? v : "/"; }

export async function onRequest({ request, env, next }) {
  const secret = env.STAGING_PASSWORD;
  if (!secret) {
    return new Response("The staging site is locked until a password is set (Cloudflare > this project > Settings > Variables and secrets > STAGING_PASSWORD).", { status: 503 });
  }
  const url = new URL(request.url);

  // the password page's form sends here
  if (url.pathname === "/__staging-login" && request.method === "POST") {
    const form = await request.formData();
    const to = safeNext(form.get("next"));
    if (await same(String(form.get("password") || ""), secret)) {
      const remember = form.get("remember") === "1";
      const pass = await makePass(secret, remember ? 30 * DAY : DAY);
      const cookie = `${COOKIE}=${pass}; Path=/; HttpOnly; Secure; SameSite=Lax` + (remember ? `; Max-Age=${30 * DAY}` : "");
      return new Response(null, { status: 303, headers: { Location: to, "Set-Cookie": cookie, "Cache-Control": "no-store" } });
    }
    await new Promise((r) => setTimeout(r, 600));   // slows down guessing
    return page(to, true);
  }

  if (OPEN.test(url.pathname)) return next();
  if (await passOk(request, secret)) return next();

  const header = request.headers.get("Authorization") || "";   // the old browser password box, still accepted
  if (header.startsWith("Basic ")) {
    try {
      const decoded = atob(header.slice(6));
      if (await same(decoded.slice(decoded.indexOf(":") + 1), secret)) return next();
    } catch (e) { /* fall through to the password page */ }
  }
  return page(url.pathname + url.search, false);
}

function esc(s) { return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }

function page(nextPath, wrong) {
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Staging · The Museum of Mini Skateboards</title>
<link rel="icon" type="image/png" href="/favicon.png">
<style>
@font-face { font-family: "Areal"; src: url("/Fonts/ABCAreal-Regular.ttf") format("truetype"); font-weight: 400; font-display: swap; }
* { box-sizing: border-box; }
body { margin: 0; background: #fff; color: #000; font: 16px/1.1 "Areal", "Helvetica Neue", Arial, sans-serif; }
.bar { height: 46px; background: #000; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 12px; }
main { display: flex; flex-direction: column; align-items: center; padding: 36px 20px 60px; }
.art { width: min(480px, 100%); aspect-ratio: 1; position: relative; }
.art > img, .art > svg { position: absolute; inset: 0; width: 100%; height: 100%; }
form { margin-top: 24px; display: flex; flex-direction: column; align-items: center; gap: 14px; width: min(320px, 100%); }
input[type=password] { width: 100%; font: inherit; padding: 10px 12px; border: 1px solid #000; border-radius: 0; background: #fff; }
label { display: flex; align-items: center; gap: 8px; font-size: 12px; cursor: pointer; }
input[type=checkbox] { width: 14px; height: 14px; margin: 0; accent-color: #000; }
button { font: inherit; font-size: 12px; padding: 9px 22px; background: #000; color: #fff; border: 0; cursor: pointer; }
.wrong { color: #ff3b30; font-size: 12px; margin: 0; }
</style></head>
<body>
<div class="bar">The Museum of Mini Skateboards · Staging</div>
<main>
  <div class="art"><img src="/loader/first.svg" alt="" width="664" height="664"></div>
  <form method="post" action="/__staging-login">
    <input type="hidden" name="next" value="${esc(nextPath)}">
    <input type="password" name="password" placeholder="Password" aria-label="Password" autocomplete="current-password" required autofocus>
    <label><input type="checkbox" name="remember" value="1" checked> Remember this device for 30 days</label>
    <button type="submit">Enter</button>
    ${wrong ? '<p class="wrong">Wrong password, try again.</p>' : ""}
  </form>
</main>
<script>
fetch("/loader/frames.svg").then(function (r) { return r.text(); }).then(function (t) {
  var art = document.querySelector(".art"); art.innerHTML = t;
  var g = art.querySelectorAll("svg > g"), i = 0;
  setInterval(function () { g[i].style.display = "none"; i = (i + 1) % g.length; g[i].style.display = "inline"; }, 4000 / g.length);   // one full loop = 4 seconds
}).catch(function () {});
</script>
</body></html>`;
  return new Response(html, { status: 401, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
