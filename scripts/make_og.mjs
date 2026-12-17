// Link-preview pictures: a screenshot of each page, so a shared link shows what the page looks like (collections are shown in the image view).
//   node scripts/make_og.mjs        (run by .github/workflows/og.yml; needs `npm i playwright-core` and Chrome)
// - the museum, users and submit pages get one picture each (og/<page>.jpg)
// - every public collection gets its own picture (og/<username>.jpg) and a small page at u/<username>/ that holds
//   the preview tags and then sends the visitor on to the real collection page. (A static site can't make the
//   preview depend on the address any other way: link previews don't run the site's code.)
// - every museum product (deck, wheels, truck, obstacle, misc.) gets a screenshot of its own page (og/p/<type>-<id>.jpg) and a
//   small page at p/<type>/<slug>/ with the preview tags, which then sends the visitor on to board.html. Products are
//   taken PRODUCT_LIMIT at a time (new and changed ones first), so the first runs fill in the backlog.
// Pictures are re-taken when someone's number of entries changes, or after a week (products: when they change).
// - every collection item that anyone can see (approved, not hidden, in a public collection) gets a screenshot of its own page
//   (og/i/<id>.jpg) and a small page at i/<id>/ with the preview tags, which then sends the visitor on to item.html?id=<id>.
//   item.js shows /i/<id>/ in the address bar, so that is the link people copy. Items that are removed, hidden or made private
//   lose their picture and little page on the next run.
//   OG_ONLY=products node scripts/make_og.mjs   (just the products)      OG_ONLY=items node scripts/make_og.mjs   (just the collection items)
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const SITE = "https://museumofminiskateboards.org";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OG = path.join(ROOT, "og");
const INDEX = path.join(OG, "index.json");
const WEEK = 7 * 24 * 3600 * 1000;
const cfg = fs.readFileSync(path.join(ROOT, "moms-config.js"), "utf8");
const URL_ = cfg.match(/url:\s*"([^"]+)"/)[1], KEY = cfg.match(/key:\s*"([^"]+)"/)[1];
const index = fs.existsSync(INDEX) ? JSON.parse(fs.readFileSync(INDEX, "utf8")) : {};
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
fs.mkdirSync(OG, { recursive: true });

const ONLY = process.env.OG_ONLY || "";
const ONLY_PRODUCTS = ONLY === "products", ONLY_ITEMS = ONLY === "items";
const res = ONLY ? { json: async () => [] } : await fetch(`${URL_}/rest/v1/rpc/list_public_profiles`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: "{}" });
const people = (await res.json()).filter((p) => /^[a-z0-9_]+$/.test(p.username) && Number(p.items) > 0);

const browser = await chromium.launch(process.env.OG_CHROME ? { executablePath: process.env.OG_CHROME } : { channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });

async function shoot(url, file, waitFor, openMenu) {
  try {
    await page.goto("about:blank");   // always a fresh load (two pictures of the same page differ only by #list / #image)
    await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
    if (waitFor) await page.waitForSelector(waitFor, { timeout: 25000 });
    await page.waitForTimeout(2000);   // let the photos finish loading
    if (openMenu) { await page.click(".mnav-menu"); await page.waitForTimeout(1800); }   // the home picture is taken with the menu open
    await page.screenshot({ path: path.join(OG, file), type: "jpeg", quality: 82 });
    return true;
  } catch (e) { console.log(`skipped ${file}: ${e.message.split("\n")[0]}`); return false; }
}
const stale = (key, sig) => !index[key] || index[key].sig !== sig || Date.now() - index[key].at > WEEK;

// the pages that are the same for everyone (the home picture is re-taken whenever a product is added)
let homeSig = "static3", aboutSig = "static3";
const newestOf = {};   // the newest id of each kind: a type page's picture is re-taken when one is added
if (!ONLY) {
  try {
    const newest = [];
    for (const t of ["decks", "wheels", "trucks", "obstacles", "misc"]) {
      const r = await fetch(`${URL_}/rest/v1/${t}?select=id&order=id.desc&limit=1`, { headers: { apikey: KEY } });
      newest.push(r.ok ? ((await r.json())[0]?.id ?? 0) : 0);
      newestOf[t] = newest[newest.length - 1];
    }
    homeSig = "home4-" + newest.join("-");
    const st = await fetch(`${URL_}/rest/v1/site_text?select=updated_at&order=updated_at.desc&limit=1`, { headers: { apikey: KEY } });
    if (st.ok) aboutSig = "about1-" + ((await st.json())[0]?.updated_at || "");
  } catch (e) { /* keep the plain signature */ }
}
const TYPE_PAGES = ["decks", "trucks", "wheels", "obstacles", "misc"];
const PAGES = [   // [picture name, page to photograph, wait for, open the menu first, the page file that carries the preview tag]
  ["home", `${SITE}/?view=image`, "#app .item img", true, "index.html"],
  ["home-list", `${SITE}/?view=list`, "#app .row.link", true],
  ["featured", `${SITE}/featured.html#image`, "#app .item img", true, "featured.html"],
  ["featured-list", `${SITE}/featured.html#list`, "#app .row:not(.head)", true],
  ["users", `${SITE}/users.html`, "#users .row:not(.head)", false, "users.html"],
  ["submit", `${SITE}/submit.html`, null, false, "submit.html"],
  ["about", `${SITE}/about.html`, ".ab-about", false, "about.html"],
  ["brands", `${SITE}/brands.html`, "a.row", false, "brands.html"],
  ["privacy", `${SITE}/privacy.html`, null, false, "privacy.html"],
  ["signin", `${SITE}/signin.html`, null, false, "signin.html"],
  ...TYPE_PAGES.map((t) => [t, `${SITE}/${t}/?view=image`, "#app .item img", false, `${t}/index.html`]),
];
const pageSig = (key) => key === "home" || key === "home-list" ? homeSig : key === "about" ? aboutSig : TYPE_PAGES.includes(key) ? `type1-${newestOf[key] ?? ""}` : "static3";
for (const [key, url, wait, openMenu] of ONLY ? [] : PAGES) {
  const sig = pageSig(key);
  if (stale(key, sig) && await shoot(url, `${key}.jpg`, wait, openMenu)) index[key] = { sig, at: Date.now() };
}
// every page's preview tag points at its own picture, with the picture's date on the end (?v=...): apps that keep an old copy of a
// preview fetch the new one when the date changes. Pages that use the home picture (sign-in pages, the not-found page...) follow it.
const setTag = (file, key) => {
  const f = path.join(ROOT, file);
  if (!index[key] || !fs.existsSync(f) || !fs.existsSync(path.join(OG, `${key}.jpg`))) return;
  const cur = fs.readFileSync(f, "utf8");
  const next = cur.replace(/(<meta property="og:image" content=")[^"]*(">)/, `$1${SITE}/og/${key}.jpg?v=${index[key].at}$2`);
  if (next !== cur) fs.writeFileSync(f, next);
};
if (!ONLY) {
  for (const [key, , , , file] of PAGES) if (file) setTag(file, key);
  if (index.home) for (const f of fs.readdirSync(ROOT).filter((n) => n.endsWith(".html"))) {
    const p = path.join(ROOT, f), cur = fs.readFileSync(p, "utf8"), next = cur.replace(/og\/home\.jpg(\?v=\d+)?"/g, `og/home.jpg?v=${index.home.at}"`);
    if (next !== cur) fs.writeFileSync(p, next);
  }
}

// the Featured page's own tag is set by setTag above; a little page (/featured-list/) carries the list-view picture
if (!ONLY && index["featured-list"] && fs.existsSync(path.join(OG, "featured-list.jpg"))) {
  fs.mkdirSync(path.join(ROOT, "featured-list"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "featured-list", "index.html"), `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Featured · The Museum of Mini Skateboards</title>
  <meta property="og:site_name" content="The Museum of Mini Skateboards">
  <meta property="og:type" content="website">
  <meta property="og:title" content="Featured · The Museum of Mini Skateboards">
  <meta property="og:url" content="${SITE}/featured-list/">
  <meta property="og:image" content="${SITE}/og/featured-list.jpg?v=${index["featured-list"].at}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <script>location.replace("/featured.html#list");</script>
</head>
<body></body>
</html>
`);
}

// the list view of the museum has its own little page (/list/) so a shared link to it shows the list picture
if (!ONLY && index["home-list"] && fs.existsSync(path.join(OG, "home-list.jpg"))) {
  fs.mkdirSync(path.join(ROOT, "list"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "list", "index.html"), `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>The Museum of Mini Skateboards</title>
  <meta property="og:site_name" content="The Museum of Mini Skateboards">
  <meta property="og:type" content="website">
  <meta property="og:title" content="The Museum of Mini Skateboards">
  <meta property="og:url" content="${SITE}/list/">
  <meta property="og:image" content="${SITE}/og/home-list.jpg?v=${index["home-list"].at}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <script>location.replace("/?view=list" + location.hash);</script>
</head>
<body></body>
</html>
`);
}

// every collection item anyone can see (the site's own visitor key only ever sees approved items in public collections)
const items = [];
let itemsOk = !ONLY_PRODUCTS;
if (!ONLY_PRODUCTS) for (let from = 0; ; from += 1000) {
  const r = await fetch(`${URL_}/rest/v1/collection_items?select=id,name,section,image_path,image_path_2,details,updated_at,profiles(username,display_name)&status=eq.approved&order=created_at.asc&limit=1000&offset=${from}`, { headers: { apikey: KEY } });
  if (!r.ok) { itemsOk = false; break; }
  const rows = await r.json();
  items.push(...rows.filter((x) => /^[0-9a-f-]{36}$/.test(x.id) && !x.details?.hidden && (x.image_path || x.image_path_2)));
  if (rows.length < 1000) break;
}
const lastChange = {};   // username -> the newest change to any of their items
for (const x of items) { const u = x.profiles?.username; if (u && (!lastChange[u] || x.updated_at > lastChange[u])) lastChange[u] = x.updated_at; }

// each person's Favorites and Likes: how many, and the newest (their pictures are re-taken when these change)
const listSig = {};   // username -> { favorites: "count-newest", likes: "count-newest" }
if (!ONLY) try {
  const ids = {};
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${URL_}/rest/v1/profiles?select=id,username&order=id.asc&limit=1000&offset=${from}`, { headers: { apikey: KEY } });
    if (!r.ok) break;
    const rows = await r.json(); rows.forEach((x) => { ids[x.id] = x.username; });
    if (rows.length < 1000) break;
  }
  for (const [kind, table] of [["favorites", "favorites"], ["likes", "item_likes"]]) {
    for (let from = 0; ; from += 1000) {
      const r = await fetch(`${URL_}/rest/v1/${table}?select=user_id,created_at&order=created_at.asc&limit=1000&offset=${from}`, { headers: { apikey: KEY } });
      if (!r.ok) break;
      const rows = await r.json();
      for (const x of rows) {
        const u = ids[x.user_id]; if (!u) continue;
        const e = ((listSig[u] ||= {})[kind] ||= { n: 0, last: "" }); e.n++; if (x.created_at > e.last) e.last = x.created_at;
      }
      if (rows.length < 1000) break;
    }
  }
} catch (e) { console.log("favorites/likes counts skipped: " + e.message); }

// a person's Favorites or Likes: its own little page at u/<username>/favorites/ (or likes/) with its own preview picture
// (og/<username>-favorites.jpg, a screenshot of that list); with nothing in the list yet, the collection's picture is used
async function listPage(p, kind, name) {
  const e = listSig[p.username]?.[kind], key = `u:${p.username}:${kind}`, file = `${p.username}-${kind}.jpg`;
  if (e && e.n > 0) {
    const sig = `${e.n}-${e.last}-v1`;
    if (stale(key, sig) && await shoot(`${SITE}/profile.html?u=${p.username}#${kind}`, file, "#items .item img")) index[key] = { sig, at: Date.now() };
  } else { delete index[key]; fs.rmSync(path.join(OG, file), { force: true }); }
  const own = index[key] && fs.existsSync(path.join(OG, file));
  const img = own ? `${SITE}/og/${file}?v=${index[key].at}` : `${SITE}/og/${p.username}.jpg?v=${index["u:" + p.username]?.at || 0}`;
  const Title = kind === "likes" ? "Likes" : "Favorites", n = e?.n || 0;
  const dir = path.join(ROOT, "u", p.username, kind); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(name)}'s ${Title} · MoMS</title>
  <meta name="description" content="${esc(name)}'s ${n} ${kind === "likes" ? "liked collection item" + (n === 1 ? "" : "s") : "favorite" + (n === 1 ? "" : "s")} in the Museum of Mini Skateboards.">
  <meta property="og:site_name" content="The Museum of Mini Skateboards">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${esc(name)}'s ${Title} · MoMS">
  <meta property="og:description" content="${esc(name)}'s ${Title.toLowerCase()} in the Museum of Mini Skateboards">
  <meta property="og:url" content="${SITE}/u/${p.username}/${kind}">
  <meta property="og:image" content="${img}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <script>location.replace("/profile.html?u=${p.username}" + (location.hash || "#${kind}"));</script>
</head>
<body></body>
</html>
`);
}

// one per public collection
const now = new Set();
for (const p of people) {
  now.add(p.username);
  const sig = p.items + "-" + (lastChange[p.username] || "") + "-image-v4", key = "u:" + p.username;   // re-taken when any item changes
  if (stale(key, sig) && await shoot(`${SITE}/profile.html?u=${p.username}#image`, `${p.username}.jpg`, "#items .item img")) {
    index[key] = { sig, at: Date.now() };
  }
  if (!index[key] || index[key].sig !== sig) {   // no photos to show (so no image-view picture): fall back to the museum's picture
    fs.rmSync(path.join(OG, `${p.username}.jpg`), { force: true });
    fs.rmSync(path.join(ROOT, "u", p.username), { recursive: true, force: true });
    delete index[key];
    continue;
  }
  const name = p.display_name || p.username, at = index[key]?.at || 0;
  const dir = path.join(ROOT, "u", p.username); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(name)} · MoMS</title>
  <meta name="description" content="${esc(name)}'s collection of ${p.items} fingerboard${Number(p.items) === 1 ? "" : "s"}, parts and obstacles in the Museum of Mini Skateboards.">
  <meta property="og:site_name" content="The Museum of Mini Skateboards">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${esc(name)} · MoMS">
  <meta property="og:description" content="${esc(name)}'s collection in the Museum of Mini Skateboards">
  <meta property="og:url" content="${SITE}/u/${p.username}">
  <meta property="og:image" content="${SITE}/og/${p.username}.jpg?v=${at}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <script>location.replace("/profile.html?u=${p.username}" + location.hash);</script>
</head>
<body></body>
</html>
`);
  for (const kind of ["favorites", "likes"]) await listPage(p, kind, name);
}
// ---------- museum products ----------
const TYPES = ["decks", "wheels", "trucks", "obstacles", "misc"];
const LIMIT = Number(process.env.PRODUCT_LIMIT || 3000), CONC = 5;
const NICE = { decks: "deck", wheels: "wheels", trucks: "trucks", obstacles: "obstacle", misc: "item" };
const products = [];
for (const t of ONLY_ITEMS ? [] : TYPES) {
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${URL_}/rest/v1/${t}?select=id,slug,name,brand_id,image_path,image_path_2,release_date,brands(name)&order=id.asc&limit=1000&offset=${from}`, { headers: { apikey: KEY } });
    if (!r.ok) break;
    const rows = await r.json();
    products.push(...rows.filter((x) => x.slug && /^[A-Za-z0-9._-]+$/.test(x.slug)).map((x) => ({ ...x, t })));
    if (rows.length < 1000) break;
  }
}
const hash = (x) => [...(`${x.name}|${x.image_path}|${x.image_path_2 || ""}|${x.release_date || ""}|${x.brands?.name || ""}|v3`)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
const pkey = (x) => `p:${x.t}:${x.id}`;
const todo = products.filter((x) => !index[pkey(x)] || index[pkey(x)].sig !== hash(x)).sort((a, b) => b.id - a.id).slice(0, LIMIT);
fs.mkdirSync(path.join(OG, "p"), { recursive: true });
function stub(x, at) {
  const brand = x.brands?.name, title = [x.name, brand && !String(x.name).includes(brand) ? brand : ""].filter(Boolean).join(" · ");
  const dir = path.join(ROOT, "p", x.t, x.slug); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)} · MoMS</title>
  <meta name="description" content="${esc(x.name)}${brand ? ` by ${esc(brand)}` : ""}, a fingerboard ${NICE[x.t]} in the Museum of Mini Skateboards.">
  <meta property="og:site_name" content="The Museum of Mini Skateboards">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${esc(title)} · MoMS">
  <meta property="og:description" content="An archive of fingerboard decks, trucks and wheels.">
  <meta property="og:url" content="${SITE}/p/${x.t}/${x.slug}/">
  <meta property="og:image" content="${SITE}/og/p/${x.t}-${x.id}.jpg?v=${at}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <script>location.replace("/board.html?type=${x.t}&slug=${encodeURIComponent(x.slug)}" + location.hash);</script>
</head>
<body></body>
</html>
`);
}
async function worker() {
  const pg = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  while (todo.length) {
    const x = todo.shift();
    try {
      await pg.goto(`${SITE}/board.html?type=${x.t}&slug=${encodeURIComponent(x.slug)}`, { waitUntil: "networkidle", timeout: 45000 });
      await pg.waitForSelector(".board-info h1", { timeout: 20000 });
      await pg.waitForFunction(() => [...document.querySelectorAll(".board-img img")].every((i) => i.complete), null, { timeout: 20000 }).catch(() => {});
      await pg.waitForTimeout(1300);   // the page fades in
      const file = path.join(OG, "p", `${x.t}-${x.id}.jpg`);
      await pg.screenshot({ path: file, type: "jpeg", quality: 62 });
      const at = Date.now();
      stub(x, at);
      index[pkey(x)] = { sig: hash(x), at };
    } catch (e) { console.log(`skipped ${x.t}/${x.slug}: ${e.message.split("\n")[0]}`); }
  }
  await pg.close();
}
const total = todo.length;
await Promise.all(Array.from({ length: CONC }, worker));
console.log(`products: ${total} taken, ${products.filter((x) => !index[pkey(x)]).length} still waiting`);
// products that are gone (not when this run only did the collection items: it didn't load the products)
const live = new Set(products.map(pkey));
if (!ONLY_ITEMS) for (const k of Object.keys(index)) {
  if (k.startsWith("p:") && !live.has(k)) {
    const [, t, id] = k.split(":");
    fs.rmSync(path.join(OG, "p", `${t}-${id}.jpg`), { force: true });
    delete index[k];   // (the little page is left; it still redirects)
  }
}
// sweep: product pictures that nothing points at any more
if (!ONLY_ITEMS) for (const f of fs.readdirSync(path.join(OG, "p"))) {
  const m = f.match(/^(decks|wheels|trucks|obstacles|misc)-(\d+)\.jpg$/);
  if (!m || !live.has(`p:${m[1]}:${m[2]}`)) fs.rmSync(path.join(OG, "p", f), { force: true });
}

// ---------- brand pages: b/<brand>/ shows the museum filtered to that brand ----------
if (!ONLY) {
  const BRAND_LIMIT = Number(process.env.BRAND_LIMIT || 400);
  const br = await fetch(`${URL_}/rest/v1/brands?select=id,name,slug&limit=5000`, { headers: { apikey: KEY } });
  const brandList = br.ok ? (await br.json()).filter((b) => b.slug && /^[a-z0-9-]+$/i.test(b.slug)) : null;
  if (brandList) {
    const stat = {};   // brand id -> how many products and the newest one
    for (const x of products) { const k = x.brand_id; if (k == null) continue; stat[k] ||= { n: 0, top: 0 }; stat[k].n++; stat[k].top = Math.max(stat[k].top, x.id); }
    const withItems = brandList.filter((b) => stat[b.id]);
    const bkey = (b) => `b:${b.id}`, bsig = (b) => `${b.name}|${b.slug}|${stat[b.id].n}|${stat[b.id].top}|v1`;
    const btodo = withItems.filter((b) => stale(bkey(b), bsig(b))).slice(0, BRAND_LIMIT);
    fs.mkdirSync(path.join(OG, "b"), { recursive: true });
    const bstub = (b, at) => {
      const dir = path.join(ROOT, "b", b.slug); fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(b.name)} · MoMS</title>
  <meta name="description" content="${esc(b.name)} fingerboards in the Museum of Mini Skateboards: ${stat[b.id].n} entr${stat[b.id].n === 1 ? "y" : "ies"}.">
  <meta property="og:site_name" content="The Museum of Mini Skateboards">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${esc(b.name)} · MoMS">
  <meta property="og:description" content="${esc(b.name)} in the Museum of Mini Skateboards.">
  <meta property="og:url" content="${SITE}/b/${b.slug}/">
  <meta property="og:image" content="${SITE}/og/b/${b.slug}.jpg?v=${at}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <script>location.replace("/?brand=${b.id}" + (location.search ? "&" + location.search.slice(1) : "") + location.hash);</script>
</head>
<body></body>
</html>
`);
    };
    async function bworker() {
      const pg = await browser.newPage({ viewport: { width: 1200, height: 630 } });
      while (btodo.length) {
        const b = btodo.shift();
        let done = false;
        for (const [view, wait] of [["image", "#app .item img"], ["list", "#app .row.link"]]) {   // brands with no photos get the list view
          try {
            await pg.goto(`${SITE}/?brand=${b.id}&view=${view}`, { waitUntil: "networkidle", timeout: 45000 });
            await pg.waitForSelector(wait, { timeout: 15000 });
            await pg.waitForTimeout(2000);
            await pg.screenshot({ path: path.join(OG, "b", `${b.slug}.jpg`), type: "jpeg", quality: 70 });
            done = true; break;
          } catch (e) { /* try the list view */ }
        }
        if (!done) { console.log(`skipped brand ${b.slug}`); continue; }
        const at = Date.now();
        bstub(b, at);
        index[bkey(b)] = { sig: bsig(b), at };
      }
      await pg.close();
    }
    const btotal = btodo.length;
    await Promise.all(Array.from({ length: CONC }, bworker));
    console.log(`brands: ${btotal} taken, ${withItems.filter((b) => !index[bkey(b)]).length} still waiting`);
    // brands that are gone, renamed or now empty: their picture and little page go
    const blive = new Map(withItems.map((b) => [bkey(b), b.slug]));
    for (const k of Object.keys(index)) if (k.startsWith("b:") && !blive.has(k)) delete index[k];
    const slugs = new Set(withItems.filter((b) => index[bkey(b)]).map((b) => b.slug));
    for (const f of fs.readdirSync(path.join(OG, "b"))) if (!slugs.has(f.replace(/\.jpg$/, ""))) fs.rmSync(path.join(OG, "b", f), { force: true });
    if (fs.existsSync(path.join(ROOT, "b"))) for (const d of fs.readdirSync(path.join(ROOT, "b"))) if (!slugs.has(d)) fs.rmSync(path.join(ROOT, "b", d), { recursive: true, force: true });
  }
}

// ---------- collection items ----------
if (!ONLY_PRODUCTS) {
  const ITEM_LIMIT = Number(process.env.ITEM_LIMIT || 1500);
  const ikey = (x) => `i:${x.id}`;
  const ihash = (x) => [...(`${x.name}|${x.image_path}|${x.image_path_2 || ""}|${x.updated_at}|${x.profiles?.username || ""}|${x.profiles?.display_name || ""}|v1`)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
  const itodo = items.filter((x) => !index[ikey(x)] || index[ikey(x)].sig !== ihash(x)).reverse().slice(0, ITEM_LIMIT);   // newest first
  fs.mkdirSync(path.join(OG, "i"), { recursive: true });
  const istub = (x, at) => {
    const who = x.profiles?.display_name || x.profiles?.username || "";
    const title = [x.name, who].filter(Boolean).join(" · ");
    const dir = path.join(ROOT, "i", x.id); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)} · MoMS</title>
  <meta name="description" content="${esc(x.name)}${who ? ` from ${esc(who)}'s collection` : ""} in the Museum of Mini Skateboards.">
  <meta property="og:site_name" content="The Museum of Mini Skateboards">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${esc(title)} · MoMS">
  <meta property="og:description" content="${who ? `From ${esc(who)}'s collection in the Museum of Mini Skateboards.` : "From a collection in the Museum of Mini Skateboards."}">
  <meta property="og:url" content="${SITE}/i/${x.id}/">
  <meta property="og:image" content="${SITE}/og/i/${x.id}.jpg?v=${at}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <script>location.replace("/item.html?id=${x.id}" + location.hash);</script>
</head>
<body></body>
</html>
`);
  };
  async function iworker() {
    const pg = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    while (itodo.length) {
      const x = itodo.shift();
      try {
        await pg.goto(`${SITE}/item.html?id=${x.id}`, { waitUntil: "networkidle", timeout: 45000 });
        await pg.waitForSelector(".board-img img", { timeout: 20000 });
        await pg.waitForFunction(() => [...document.querySelectorAll(".board-img img")].every((i) => i.complete), null, { timeout: 20000 }).catch(() => {});
        await pg.waitForTimeout(1300);   // the page fades in
        await pg.screenshot({ path: path.join(OG, "i", `${x.id}.jpg`), type: "jpeg", quality: 62 });
        const at = Date.now();
        istub(x, at);
        index[ikey(x)] = { sig: ihash(x), at };
      } catch (e) { console.log(`skipped item ${x.id}: ${e.message.split("\n")[0]}`); }
    }
    await pg.close();
  }
  const itotal = itodo.length;
  await Promise.all(Array.from({ length: CONC }, iworker));
  console.log(`collection items: ${itotal} taken, ${items.filter((x) => !index[ikey(x)]).length} still waiting`);
  // items that are gone, hidden or now private: their picture and little page go too (only when the list loaded fully)
  if (itemsOk) {
    const ilive = new Set(items.map(ikey));
    for (const k of Object.keys(index)) {
      if (k.startsWith("i:") && !ilive.has(k)) {
        const id = k.slice(2);
        fs.rmSync(path.join(OG, "i", `${id}.jpg`), { force: true });
        fs.rmSync(path.join(ROOT, "i", id), { recursive: true, force: true });
        delete index[k];
      }
    }
    for (const f of fs.readdirSync(path.join(OG, "i"))) { const m = f.match(/^(.+)\.jpg$/); if (!m || !ilive.has(`i:${m[1]}`)) fs.rmSync(path.join(OG, "i", f), { force: true }); }
    if (fs.existsSync(path.join(ROOT, "i"))) for (const d of fs.readdirSync(path.join(ROOT, "i"))) if (!ilive.has(`i:${d}`)) fs.rmSync(path.join(ROOT, "i", d), { recursive: true, force: true });
  }
}
await browser.close();

// tidy: collections that are gone, private, or empty
for (const k of Object.keys(index)) {
  if (k.startsWith("u:") && !now.has(k.slice(2)) && !ONLY) {
    const u = k.slice(2);
    for (const f of [path.join(OG, `${u}.jpg`), path.join(ROOT, "u", u, "index.html")]) fs.rmSync(f, { force: true });
    fs.rmSync(path.join(ROOT, "u", u), { recursive: true, force: true });
    delete index[k];
  }
}
fs.writeFileSync(INDEX, JSON.stringify(index, null, 0) + "\n");
console.log(`done: ${now.size} collections`);
