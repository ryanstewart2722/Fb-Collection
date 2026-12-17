// The editor (edit.html), staging first (Ryan, 2026-12-16). One screen for everyone's own collection, and for admins the museum too.
// Everything saves as you go. Undo steps back one change; "Revert to original" puts an item back to how it was when you opened this page.
// Brand, mold, size, colour... are picked from what the museum already uses (a drop-down on computers, a full-screen list on phones).
// Anything new can be typed; a near-copy of an existing name (other capitals, spaces, dots, a small typo in a name) becomes the existing one.
(() => {   // kept to itself, so its names never clash with the site's other scripts
const sb = supabase.createClient(MOMS.url, MOMS.key, { auth: { persistSession: true, detectSessionInUrl: false } });
const root = document.getElementById("ed");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const phone = () => matchMedia("(max-width: 760px)").matches;
const ASSET = (p) => (window.MOMS_ASSET_BASE || "") + "/" + p;

/* ---------- what can be filled in ---------- */
const SEC = { setups: ["Setup", "Setups"], decks: ["Deck", "Decks"], trucks: ["Trucks", "Trucks"], wheels: ["Wheels", "Wheels"], obstacles: ["Obstacle", "Obstacles"], misc: ["Misc. item", "Misc."] };
const ORDER = ["setups", "decks", "trucks", "wheels", "obstacles", "misc"];
// [key, label, picker list, wide]. The first group is what shows in the museum's list and its black hover bar, so it comes first.
const CORE = {
  setups:    [["name", "Deck", null, "wide"], ["trucks", "Trucks", null, "wide"], ["wheels", "Wheels", null, "wide"], ["year", "Year", "year"]],   // a setup's name is its deck (Ryan); Deck brand is under More details
  decks:     [["maker", "Brand", "brand"], ["mold", "Mold", "mold"], ["size", "Size", "size"], ["color", "Color", "color"], ["year", "Year", "year"]],
  trucks:    [["maker", "Brand", "brand"], ["size", "Size", "size"], ["color", "Color", "color"], ["year", "Year", "year"]],
  wheels:    [["maker", "Brand", "brand"], ["color", "Color", "color"], ["material", "Material", "material"], ["duro", "Duro", "duro"], ["year", "Year", "year"]],
  obstacles: [["maker", "Brand", "brand"], ["material", "Material", "material"], ["color", "Color", "color"], ["year", "Year", "year"]],
  misc:      [["maker", "Brand", "brand"], ["material", "Material", "material"], ["color", "Color", "color"], ["year", "Year", "year"]],
};
const MORE = {
  setups: [["Deck"], ["maker", "Deck brand", "brand"], ["collab", "Collab brand", "brand"], ["deck_mold", "Mold", "mold"], ["deck_size", "Size", "size"], ["deck_shape", "Shape", "shape"],
    ["Trucks"], ["truck_maker", "Brand", "brand"], ["truck_size", "Size", "size"], ["truck_color", "Color", "color"], ["truck_collab", "Collab brand", "brand"],
    ["Wheels"], ["wheel_maker", "Brand", "brand"], ["wheel_color", "Color", "color"], ["wheel_material", "Material", "material"], ["wheel_duro", "Duro", "duro"], ["wheel_collab", "Collab brand", "brand"],
    ["notes", "Notes", null, "text"]],
  decks: [["collab", "Collab brand", "brand"], ["shape", "Shape", "shape"], ["graphic", "Graphic"], ["made_in", "Made in", "madein"], ["notes", "Notes", null, "text"]],
  trucks: [["collab", "Collab brand", "brand"], ["notes", "Notes", null, "text"]],
  wheels: [["collab", "Collab brand", "brand"], ["size", "Size", "size"], ["notes", "Notes", null, "text"]],
  obstacles: [["collab", "Collab brand", "brand"], ["size", "Size", "size"], ["notes", "Notes", null, "text"]],
  misc: [["collab", "Collab brand", "brand"], ["size", "Size", "size"], ["notes", "Notes", null, "text"]],
};
// the museum (admins): the same idea, on the museum's own columns
const MTYPES = ["decks", "trucks", "wheels", "obstacles", "misc"];
const MCORE = {
  decks: [["brand", "Brand", "brand"], ["color", "Color", "color"], ["size", "Size", "size"], ["molds", "Mold", "mold"], ["release", "Release", "release"]],
  trucks: [["brand", "Brand", "brand"], ["color", "Color", "color"], ["size", "Size", "size"], ["release", "Release", "release"]],
  wheels: [["brand", "Brand", "brand"], ["color", "Color", "color"], ["material", "Material", "material"], ["duro", "Duro", "duro"], ["release", "Release", "release"]],
  obstacles: [["brand", "Brand", "brand"], ["color", "Color", "color"], ["material", "Material", "material"], ["size", "Size", "size"], ["release", "Release", "release"]],
  misc: [["brand", "Brand", "brand"], ["color", "Color", "color"], ["material", "Material", "material"], ["size", "Size", "size"], ["release", "Release", "release"]],
};
const MMORE = {
  decks: [["collab", "Collab brand", "brand"], ["shape", "Shape", "shape"], ["drop_no", "Drop"], ["drop_title", "Drop title"], ["mold_code", "Mold letter"], ["graphic", "Graphic"], ["made_in", "Made in", "madein"], ["description", "Description", null, "text"]],
  trucks: [["collab", "Collab brand", "brand"], ["description", "Description", null, "text"]],
  wheels: [["collab", "Collab brand", "brand"], ["description", "Description", null, "text"]],
  obstacles: [["collab", "Collab brand", "brand"], ["description", "Description", null, "text"]],
  misc: [["collab", "Collab brand", "brand"], ["description", "Description", null, "text"]],
};
const MCOLS = { decks: ["name", "color", "size", "molds", "shape", "drop_no", "drop_title", "mold_code", "graphic", "made_in", "description"], trucks: ["name", "color", "size", "description"],
  wheels: ["name", "color", "material", "duro", "description"], obstacles: ["name", "color", "material", "size", "description"], misc: ["name", "color", "material", "size", "description"] };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/* ---------- the standard names: what the museum already uses ---------- */
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, "and").replace(/[^a-z0-9]+/g, "");
const brandKey = (n) => String(n || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, "and")
  .replace(/[^a-z0-9 ]+/g, "").replace(/^the /, "").replace(/( (co|company|inc|incorporated|llc|ltd|limited|corp|corporation))+$/, "").replace(/ +/g, "");
function lev(a, b, cap) {   // how many letters differ (stops counting past cap)
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); low = Math.min(low, cur[j]); }
    if (low > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length];
}
const LISTS = { brand: [], mold: [], shape: [], size: [], color: [], material: [], duro: [], madein: [] };
let listsReady = null;
function loadLists() {
  return (listsReady ||= (async () => {
    const top = (arr) => { const c = new Map(); arr.forEach((v) => { v = String(v ?? "").trim(); if (v && v.length <= 40 && !/^(unknown|n\/?a|none|-|\?)$/i.test(v)) c.set(v, (c.get(v) || 0) + 1); });
      const out = new Map(); [...c].sort((a, b) => b[1] - a[1]).forEach(([v]) => { const k = norm(v); if (!out.has(k)) out.set(k, v); }); return [...out.values()].slice(0, 400); };
    const get = async (t, cols) => { const { data } = await sb.from(t).select(cols).limit(6000); return data || []; };
    const [brands, decks, trucks, wheels, obst, misc] = await Promise.all([get("brands", "id,name,made_in"), get("decks", "molds,size,color,shape,made_in"), get("trucks", "size,color"), get("wheels", "color,material,duro"), get("obstacles", "color,material,size"), get("misc", "color,material,size")]);
    BRANDS = brands;
    LISTS.brand = brands.map((b) => b.name).filter(Boolean).sort((a, b) => a.localeCompare(b));
    LISTS.mold = top(decks.flatMap((d) => d.molds || [])); LISTS.shape = top(decks.map((d) => d.shape));
    LISTS.size = top([...decks, ...trucks, ...obst, ...misc].map((x) => x.size));
    LISTS.color = top([...decks, ...trucks, ...wheels, ...obst, ...misc].map((x) => x.color));
    LISTS.material = top([...wheels, ...obst, ...misc].map((x) => x.material)); LISTS.duro = top(wheels.map((w) => w.duro));
    LISTS.madein = top([...decks, ...brands].map((x) => x.made_in));
  })().catch((e) => console.error("lists", e)));
}
// what a typed value becomes: the museum's own spelling when it is really the same thing
function standard(kind, typed) {
  const v = String(typed ?? "").trim().replace(/\s+/g, " ");
  if (!v || !LISTS[kind]) return v;
  const list = LISTS[kind], k = norm(v);
  const same = list.find((x) => norm(x) === k) || (kind === "brand" && list.find((x) => brandKey(x) === brandKey(v)));
  if (same) return same;
  // a small typo, only in names (brands and molds), never across different numbers ("29.5mm" is not "28.5mm")
  if ((kind === "brand" || kind === "mold") && k.length >= 7) {
    const digits = (s) => s.replace(/\D/g, ""), cap = k.length >= 11 ? 2 : 1;
    const near = list.filter((x) => digits(norm(x)) === digits(k) && lev(norm(x), k, cap) <= cap);
    if (near.length === 1) return near[0];
  }
  return v;
}
const titleColour = (v) => String(v || "").replace(/(^|[\s/-])([a-z])/g, (m, a, b) => a + b.toUpperCase());

/* ---------- state ---------- */
let me = null, admin = false, myName = "", owner = null, ownerName = "";
let mode = "collection", BRANDS = [], tool = "";   // tool: a museum tool (add new, photos, brands, molds, featured) shown inside the editor
let items = new Map(), links = new Map(), urls = new Map(), RECUTS = {}; const okCuts = new Set();
let sec = "all", query = "", openId = null, adding = false;
let mtype = "decks", mrows = [], mtotal = 0, mquery = "", mopen = null, mbrand = "", msort = "site", mview = "one";
try { mview = localStorage.getItem("moms-ed-mview") === "table" ? "table" : "one"; } catch { /* private mode */ }
let moreMenu = false;
// the museum as a table (computers): [key, column name, picker, sort column]
const TCOLS = {
  decks: [["name", "Name", null, "name"], ["brand", "Brand", "brand", "brand(name)"], ["collab", "Collab", "brand"], ["color", "Color", "color", "color"], ["size", "Size", "size", "size"], ["molds", "Mold", "mold", "molds"], ["shape", "Shape", "shape", "shape"], ["drop_no", "Drop", null, "drop_no"], ["release", "Release", null, "release_date"]],
  trucks: [["name", "Name", null, "name"], ["brand", "Brand", "brand", "brand(name)"], ["collab", "Collab", "brand"], ["color", "Color", "color", "color"], ["size", "Size", "size", "size"], ["release", "Release", null, "release_date"]],
  wheels: [["name", "Name", null, "name"], ["brand", "Brand", "brand", "brand(name)"], ["collab", "Collab", "brand"], ["color", "Color", "color", "color"], ["material", "Material", "material", "material"], ["duro", "Duro", "duro", "duro"], ["release", "Release", null, "release_date"]],
  obstacles: [["name", "Name", null, "name"], ["brand", "Brand", "brand", "brand(name)"], ["color", "Color", "color", "color"], ["material", "Material", "material", "material"], ["size", "Size", "size", "size"], ["release", "Release", null, "release_date"]],
  misc: [["name", "Name", null, "name"], ["brand", "Brand", "brand", "brand(name)"], ["color", "Color", "color", "color"], ["material", "Material", "material", "material"], ["size", "Size", "size", "size"], ["release", "Release", null, "release_date"]],
};
const showPrev = true;   // the page preview always shows beside the editor on computers, as a phone sees it (no on/off button)
const tableOn = () => mode === "museum" && mview === "table" && innerWidth >= 1000;
const MSORTS = { site: ["As on the site", "release_date", false], new: ["Newest added", "created_at", false], old: ["Oldest added", "created_at", true], az: ["Name A–Z", "name", true], brand: ["Brand A–Z", "brand(name)", true], za: ["Name Z–A", "name", false], rel: ["Release, newest", "release_date", false], relold: ["Release, oldest", "release_date", true] }; const mcache = new Map();
const undos = [];                 // { label, mode, before: [[id, snapshot | null]] }
const originals = new Map();      // the first look at an item this visit, for "Revert to original"
let showMore = false;

/* ---------- loading ---------- */
async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { root.innerHTML = `<p class="ed-note">${new URLSearchParams(location.search).get("suggest") ? "Sign in to suggest an edit." : "Sign in to edit your collection."} <a href="/signin.html?next=${encodeURIComponent(location.pathname.slice(1) + location.search)}">Sign in</a></p>`; return; }
  me = owner = session.user.id;
  const p = await sb.from("profiles").select("role,username").eq("id", me).maybeSingle();
  myName = ownerName = p.data?.username || "";
  admin = ["admin", "editor"].includes(p.data?.role);
  setTimeout(loadJobs, 1500);   // strong recuts still on the way or ready (they carry on when you leave the page)
  const q = new URLSearchParams(location.search);
  if (admin && q.get("u")) {
    const o = await sb.from("profiles").select("id,username").eq("username", q.get("u")).maybeSingle();
    if (o.data) { owner = o.data.id; ownerName = o.data.username; }
  }
  if (admin && q.get("mode") === "museum") mode = "museum";
  if (admin && q.get("mode") === "review") mode = "review";
  if (admin && q.get("tool") && TOOLS[q.get("tool")]) { mode = "tool"; tool = q.get("tool"); }
  if (MTYPES.includes(q.get("suggest")) && q.get("slug")) {   // anyone signed in: suggest a fix to a museum entry
    mode = "suggest";
    await loadLists();
    const res = await sb.from(q.get("suggest")).select("*").eq("slug", q.get("slug")).maybeSingle();
    if (!res.data) { root.innerHTML = `<p class="ed-note">That museum entry wasn't found.</p>`; return; }
    const r = res.data; r._brand = brandName(r.brand_id); r._collab = brandName((r.extra_brand_ids || [])[0]);
    sug = { t: q.get("suggest"), r, vals: {}, sent: false };
    if (admin) countReview();
    return draw();
  }
  loadLists();
  if (admin) { countReview(); sb.from("profiles").select("id,username").order("username").then((r) => { people = (r.data || []).filter((x) => x.username); const el = root.querySelector(".ed-whose"); if (el) el.outerHTML = whoseSel(); }); }
  try { const r = await fetch(ASSET("user-cuts/index.json"), { cache: "no-cache" }); if (r.ok) RECUTS = await r.json(); } catch { /* none */ }
  if (admin && MTYPES.includes(q.get("type"))) mtype = q.get("type");
  await loadCollection();
  const want = q.get("item");
  if (want && !items.has(want) && admin) {   // an admin opening someone else's item: open their collection
    const r = await sb.from("collection_items").select("user_id").eq("id", want).maybeSingle();
    if (r.data && r.data.user_id !== owner) {
      owner = r.data.user_id;
      ownerName = (await sb.from("profiles").select("username").eq("id", owner).maybeSingle()).data?.username || "";
      await loadCollection();
    }
  }
  if (want && items.has(want)) openId = want;
  if (mode === "museum") {
    await loadMuseum(true);
    const slug = q.get("slug");
    if (slug) {
      let r = mrows.find((x) => x.slug === slug);
      if (!r) {
        const res = await sb.from(mtype).select("*").eq("slug", slug).maybeSingle();
        if (res.data) { r = res.data; r._brand = brandName(r.brand_id); r._collab = brandName((r.extra_brand_ids || [])[0]);
          mcache.set(mtype + ":" + r.id, r); saved.set(mtype + ":" + r.id, structuredClone(r)); mrows.unshift(r); }
      }
      if (r) { mopen = mtype + ":" + r.id; mview = "one"; }   // from a museum page's Edit: that entry, with all its details
    }
  }
  draw();
  root.querySelector(".ed-row.on")?.scrollIntoView({ block: "center" });
}
// The museum tools from before, shown inside the editor (their own pages now open the editor instead)
const TOOLS = { decks: "Decks: add new, photos", trucks: "Trucks: add new, photos", wheels: "Wheels: add new, photos", obstacles: "Obstacles: add new, photos", misc: "Misc.: add new, photos", brands: "Brands", molds: "Molds", featured: "Featured" };
function toolPane() {
  return `<div class="ed-review">
    <div class="ed-review-bar"><button type="button" class="ed-pill" data-act="toolback">← Museum</button><span class="ed-tooltitle">${esc(TOOLS[tool] || "")}</span></div>
    <iframe class="ed-review-frame" title="${esc(TOOLS[tool] || "")}" src="/museum-admin.html?tab=${encodeURIComponent(tool)}&embed=1"></iframe></div>`;
}
let reviewN = 0, rvCounts = [0, 0, 0], rvTab = "review";
function reviewPane() {   // the waiting list: the old editor's Review (all its actions kept), in the new look
  return `<div class="ed-review">
    <div class="ed-review-bar"><span class="ed-tabs"><button type="button" data-rvtab="review" class="${rvTab === "review" ? "on" : ""}">Uploads<span class="ed-long"> & submissions</span>${rvCounts[0] ? `<b class="ed-badge">${rvCounts[0]}</b>` : ""}</button><button type="button" data-rvtab="links" class="${rvTab === "links" ? "on" : ""}">In Use${rvCounts[1] ? `<b class="ed-badge">${rvCounts[1]}</b>` : ""}</button><button type="button" data-rvtab="details" class="${rvTab === "details" ? "on" : ""}"><span class="ed-long">Missing details</span><span class="ed-short">Details</span></button><button type="button" data-rvtab="edits" class="${rvTab === "edits" ? "on" : ""}"><span class="ed-long">Suggested edits</span><span class="ed-short">Suggestions</span>${rvCounts[2] ? `<b class="ed-badge">${rvCounts[2]}</b>` : ""}</button></span>
</div>
    ${rvTab === "edits" ? `<div class="ed-sugwrap">${suggestionsPane()}</div>` : `<iframe class="ed-review-frame" title="Review" src="/museum-admin.html?tab=${rvTab}&embed=1"></iframe>`}</div>`;
}
async function countReview() {   // how many uploads and submissions are waiting, like the old editor's Review tab
  const [a, b, l] = await Promise.all([
    sb.from("collection_items").select("id", { count: "exact", head: true }).in("status", ["pending", "flagged"]),
    sb.from("submissions").select("id", { count: "exact", head: true }).in("status", ["pending", "flagged"]),
    sb.from("collection_item_links").select("item_id", { count: "exact", head: true }).eq("link_status", "pending"),
  ]);
  const sg = await sb.from("museum_edits").select("id", { count: "exact", head: true }).eq("status", "pending");
  rvCounts = [(a.count || 0) + (b.count || 0), l.count || 0, sg.count || 0];
  reviewN = rvCounts[0] + rvCounts[1] + rvCounts[2];
  if (reviewN && root.querySelector(".ed-top")) draw();
}
async function loadCollection() {
  const { data, error } = await sb.from("collection_items").select("*").eq("user_id", owner).order("position").order("created_at");
  if (error) { root.innerHTML = `<p class="ed-note">Couldn't load the collection. ${esc(error.message)}</p>`; throw error; }
  items = new Map(data.filter((r) => owner !== me || r.status !== "removed").map((r) => [r.id, r]));
  saved.clear(); items.forEach((r, id) => saved.set(id, structuredClone(r)));   // what the database has, so every real change gets sent
  links = new Map([...items.keys()].map((id) => [id, []]));
  if (items.size) {
    const res = await sb.from("collection_item_links").select("item_id,museum_type,museum_id,link_status").in("item_id", [...items.keys()]);
    (res.data || []).forEach((l) => links.get(l.item_id)?.push({ museum_type: l.museum_type, museum_id: l.museum_id, link_status: l.link_status }));
  }
  await signPhotos(); await loadCuts();
}
const isUrl = (p) => /^(https?:|blob:|data:|\/)/.test(p || "");
async function signPhotos() {
  const want = new Set(), add = (p) => { if (p && !isUrl(p) && !urls.has(p)) want.add(p); };
  items.forEach((i) => { add(i.image_path); add(i.image_path_2); });
  if (!want.size) return;
  const { data } = await sb.storage.from("uploads").createSignedUrls([...want], 3600);
  (data || []).forEach((d) => d.signedUrl && urls.set(d.path, d.signedUrl));
}
const src = (p) => (!p ? "" : isUrl(p) ? p : urls.get(p) || "");
const recut = (i) => { const rc = RECUTS[i.id]; return rc && rc.file && i.source_path && rc.src === i.source_path ? rc : null; };
const usesRefined = (i) => { const rc = recut(i), pick = i.details?.cut; return !!rc && pick !== "quick" && (!rc.bad || pick === "refined"); };
const cutUrl = (rc) => ASSET(rc.file) + "?c=1";
const photo1 = (i) => (usesRefined(i) && okCuts.has(RECUTS[i.id].file) ? cutUrl(RECUTS[i.id]) : src(i.image_path));
async function loadCuts() {
  await Promise.all([...items.values()].map((i) => { const rc = recut(i); if (!rc || okCuts.has(rc.file)) return; return new Promise((done) => { const im = new Image(); im.onload = () => { okCuts.add(rc.file); done(); }; im.onerror = done; im.src = cutUrl(rc); }); }));
}
async function loadMuseum(reset) {
  if (reset) mrows = [];
  await loadLists();
  const custom = /^c:([^:]+):([01])$/.exec(msort);   // a click on a table column's name
  const [, col, up] = custom ? [0, custom[1], custom[2] === "1"] : MSORTS[msort] || MSORTS.new;
  let q = sb.from(mtype).select(col === "brand(name)" ? "*, brand:brands!brand_id(name)" : "*", { count: "exact" }).order(col, { ascending: up, nullsFirst: false });
  if (col !== "name" && msort !== "site") q = q.order("name", { ascending: true });
  if (msort === "site" && mtype === "decks") q = q.order("sort_rank", { ascending: false, nullsFirst: false });   // same day: drop and board number order, biggest first
  q = q.order("id", { ascending: false });
  if (mquery) q = q.ilike("name", `%${mquery}%`);
  if (mbrand) q = q.or(`brand_id.eq.${+mbrand},extra_brand_ids.cs.{${+mbrand}}`);   // the brand's own, and its collabs
  const { data, error, count } = await q.range(mrows.length, mrows.length + (tableOn() ? 99 : 59));
  if (error) { say("Couldn't load the museum: " + error.message); return; }
  await loadLists();
  data.forEach((r) => { delete r.brand; r._brand = brandName(r.brand_id); r._collab = brandName((r.extra_brand_ids || [])[0]); const k = mtype + ":" + r.id;
    if (saving.has(k) && mcache.has(k)) return; mcache.set(k, r); saved.set(k, structuredClone(r)); });
  mrows.push(...data.map((r) => mcache.get(mtype + ":" + r.id))); mtotal = count || 0;
}
const brandName = (id) => (id ? BRANDS.find((b) => b.id === id)?.name || "" : "");

/* ---------- reading an item ---------- */
const val = (i, k) => (k === "name" ? i.name : (i.details?.[k] ?? (k === "maker" ? i.details?.brand : "")) || "");
const sorted = (s) => [...items.values()].filter((i) => i.section === s).sort((a, b) => (a.position || 0) - (b.position || 0) || String(a.created_at).localeCompare(String(b.created_at)));
const hidden = (i) => (owner !== me ? i.status === "removed" : !!i.details?.hidden);
const year = (r) => (r.release_date ? r.release_date.slice(0, 4) : "");
function mval(r, k) {
  if (k === "brand") return r._brand || "";
  if (k === "collab") return r._collab || "";
  if (k === "molds") return (r.molds || []).join(", ");
  return r[k] ?? "";
}

/* ---------- drawing ---------- */
function draw() {
  const y = { list: root.querySelector(".ed-listcol")?.scrollTop, form: root.querySelector(".ed-formcol")?.scrollTop };
  const open = mode === "museum" ? mopen && mcache.get(mopen) : openId && items.get(openId);
  document.body.classList.toggle("ed-open", !!open || (mode === "collection" && !!adding));
  root.innerHTML = `<div class="ed-top">
      ${admin ? `<nav class="ed-tabs"><button type="button" data-mode="collection" class="${mode === "collection" ? "on" : ""}">${owner === me ? "My collection" : esc(ownerName)}</button><button type="button" data-mode="museum" class="${mode === "museum" || mode === "tool" ? "on" : ""}">Museum</button><button type="button" data-mode="review" class="${mode === "review" ? "on" : ""}">Review${reviewN ? `<b class="ed-badge">${reviewN}</b>` : ""}</button></nav>`
        : mode === "suggest" ? `<nav class="ed-tabs"><a href="/edit.html">My collection</a><button type="button" class="on">Suggest an edit</button></nav>`
        : `<nav class="ed-tabs"><button type="button" class="on">My collection</button></nav>`}
      <span class="ed-status" id="ed-status">${esc(statusText())}</span>
      ${mode === "museum" ? `<span class="ed-morewrap"><button type="button" class="ed-pill" data-act="moremenu" aria-expanded="${moreMenu}">More</button>${moreMenu ? `<span class="ed-menu">
        <button type="button" data-tool="${mtype}">Add a new ${esc(SEC[mtype][0].toLowerCase())}</button>
        <button type="button" data-tool="${mtype}">Photos: replace, recut, rotate</button>
        <button type="button" data-tool="brands">Brands</button>
        <button type="button" data-tool="molds">Molds</button>
        <button type="button" data-tool="featured">Featured</button></span>` : ""}</span>` : ""}
      <button type="button" class="ed-pill" data-act="undo" ${undos.length ? "" : "disabled"} title="Undo the last change">Undo</button>
      <a class="ed-pill dark" href="${mode === "museum" ? "/" : ownerName ? "/u/" + encodeURIComponent(ownerName) : "/"}" data-act="done">Done</a>
    </div>
    ${mode === "suggest" ? `<div class="ed-sugpage ed-panel">${suggestForm()}</div>` : mode === "review" ? reviewPane() : mode === "tool" ? toolPane() : tableOn() ? `<div class="ed-cols ed-tmode">
      <section class="ed-panel ed-listcol ed-tablecol">${museumHead()}${museumTable()}</section>
      <section class="ed-panel ed-prev">${preview(open)}</section>
    </div>` : `<div class="ed-cols">
      <aside class="ed-panel ed-listcol">${mode === "museum" ? museumList() : collectionList()}</aside>
      <section class="ed-panel ed-formcol">${mode === "collection" && adding ? addPane() : open ? (mode === "museum" ? museumForm(open) : itemForm(open)) : `<p class="ed-empty">${mode === "museum" ? "Pick something from the museum to edit it." : items.size ? "Pick something on the left to edit it, or drag it to move it." : "Your collection is empty. Press + Add to start."}</p>`}</section>
      <section class="ed-panel ed-prev">${preview(open)}</section>
    </div>`}`;
  document.body.classList.toggle("ed-table-on", tableOn());
  document.body.classList.toggle("ed-noprev", !showPrev);
  document.body.classList.toggle("ed-reviewing", mode === "review" || mode === "suggest" || mode === "tool");
  document.body.classList.toggle("ed-suggesting", mode === "suggest");
  const l = root.querySelector(".ed-listcol"), f = root.querySelector(".ed-formcol");
  if (l && y.list) l.scrollTop = y.list;
  if (f && y.form) f.scrollTop = y.form;
  sizeFrame();
}
function statusText() { return saving.size ? "Saving…" : failed ? failed : "All changes saved"; }
function paintStatus() { const s = document.getElementById("ed-status"); if (s) { s.textContent = statusText(); s.classList.toggle("err", !!failed); } const u = root.querySelector('[data-act="undo"]'); if (u) u.disabled = !undos.length; }

// admins: open anyone's collection from here (the same as their page's Edit)
const whoseSel = () => `<select class="ed-in ed-whose" data-whose aria-label="Whose collection"><option value="">Your collection</option>${(people || []).filter((x) => x.id !== me).map((x) => `<option value="${esc(x.username)}"${x.id === owner && owner !== me ? " selected" : ""}>${esc(x.username)}</option>`).join("")}${owner !== me && !(people || []).some((x) => x.id === owner) ? `<option selected>${esc(ownerName)}</option>` : ""}</select>`;
function collectionList() {
  const q = norm(query), match = (i) => !q || norm(i.name + " " + val(i, "maker")).includes(q);
  const groups = (sec === "all" ? ORDER : [sec]).map((s) => [s, sorted(s).filter(match)]).filter(([, l]) => l.length || sec !== "all");
  return `<div class="ed-panel-head">
      ${admin ? whoseSel() : ""}
      <p class="ed-panel-title"><span>${owner === me ? "Your collection" : esc(ownerName) + "'s collection"}</span><span>${items.size}</span></p>
      <div class="ed-chips"><button type="button" data-sec="all" class="${sec === "all" ? "on" : ""}">All</button>${ORDER.map((s) => `<button type="button" data-sec="${s}" class="${sec === s ? "on" : ""}">${SEC[s][1]}</button>`).join("")}</div>
      <input class="ed-search" type="search" placeholder="Search" value="${esc(query)}" data-search autocomplete="off">
      ${owner === me ? `<button type="button" class="ed-pill dark ed-add" data-act="add">+ Add</button>` : ""}
      ${admin ? `<label class="ed-skipcut"><input type="checkbox" id="skip-cut"${localStorage.getItem("moms-skip-cut") === "1" ? " checked" : ""}> Use my photos exactly as they are (transparent PNGs only)</label>` : ""}
    </div>
    <div class="ed-list">${groups.map(([s, l]) => `${sec === "all" ? `<p class="ed-group">${SEC[s][1]}</p>` : ""}${l.map(row).join("") || `<p class="ed-group">Nothing here yet.</p>`}`).join("") || `<p class="ed-group">Nothing matches.</p>`}</div>`;
}
function row(i) {
  const p = photo1(i), sub = [val(i, "maker"), val(i, "year")].filter(Boolean).join(" · ");
  const flag = hidden(i) ? "Hidden" : i.status === "pending" ? "In review" : "";
  return `<div class="ed-row${openId === i.id ? " on" : ""}${hidden(i) ? " dim" : ""}" data-id="${i.id}" data-sec="${i.section}">
    <div class="ed-thumb">${p ? `<img src="${esc(p)}" alt="" draggable="false" loading="lazy">` : ""}</div>
    <div style="min-width:0"><div class="ed-row-name">${esc(i.name)}</div>${sub ? `<div class="ed-row-sub">${esc(sub)}</div>` : ""}</div>
    <span class="ed-row-flag">${flag}</span></div>`;
}
function museumHead() {
  return `<div class="ed-panel-head">
      <p class="ed-panel-title"><span>The museum · ${mtotal}</span>${innerWidth >= 1000 ? `<button type="button" class="ed-tlink" data-mview="${mview === "table" ? "one" : "table"}">${mview === "table" ? "One at a time" : "Table view"}</button>` : ""}</p>
      <div class="ed-chips">${MTYPES.map((t) => `<button type="button" data-mtype="${t}" class="${mtype === t ? "on" : ""}">${SEC[t][1]}</button>`).join("")}</div>
      <input class="ed-search" type="search" placeholder="Search ${SEC[mtype][1].toLowerCase()}" value="${esc(mquery)}" data-msearch autocomplete="off">
      <div class="ed-filters ed-compact">
        <label><select class="ed-in" data-mbrand aria-label="Brand"><option value="">All brands</option>${[...BRANDS].sort((a, b) => a.name.localeCompare(b.name)).map((b) => `<option value="${b.id}"${String(b.id) === String(mbrand) ? " selected" : ""}>${esc(b.name)}</option>`).join("")}</select></label>
        <label><select class="ed-in" data-msort aria-label="Order">${/^c:/.test(msort) ? `<option value="${esc(msort)}" selected>By column</option>` : ""}${Object.entries(MSORTS).map(([k, [l]]) => `<option value="${k}"${k === msort ? " selected" : ""}>${l}</option>`).join("")}</select></label>
      </div>
      ${canDragM() ? `<p class="ed-hint" style="margin:8px 2px 0">Drag decks released the same day to put them in order (biggest first).</p>` : ""}
    </div>`;
}
// decks of one release day, in order: biggest rank first, then newest id (as on the site)
function sortDays() {
  if (msort !== "site" || mtype !== "decks") return;
  const firstAt = new Map(); mrows.forEach((r, n) => { const d = r.release_date || "none"; if (!firstAt.has(d)) firstAt.set(d, n); });
  mrows = [...mrows].sort((a, b) => firstAt.get(a.release_date || "none") - firstAt.get(b.release_date || "none") || (b.sort_rank ?? -1) - (a.sort_rank ?? -1) || b.id - a.id);
}
const canDragM = () => admin && mtype === "decks" && msort === "site";
function groupOf(r) {
  if (msort === "brand") return r._brand || "No brand";
  if (msort === "site" || msort === "rel" || msort === "relold") return r.release_date ? (r.release_precision === "year" ? r.release_date.slice(0, 4) : MONTHS[+r.release_date.slice(5, 7) - 1] + " " + r.release_date.slice(0, 4)) : "No release date";
  return "";
}
function museumList() {
  let last = null;
  return `${museumHead()}
    <div class="ed-list">${mrows.map((r) => {
      const sub = [r._brand, r.size, r.color].filter(Boolean).join(" · "), g = groupOf(r);
      const head = g && g !== last ? `<p class="ed-group">${esc(g)}</p>` : ""; last = g;
      return head + `<div class="ed-row${mopen === mtype + ":" + r.id ? " on" : ""}${r.hidden ? " dim" : ""}" data-mid="${r.id}"${canDragM() ? ` data-day="${esc(r.release_date || "none")}"` : ""}>
        <div class="ed-thumb">${r.image_path ? `<img src="${esc(r.image_path)}" alt="" loading="lazy" draggable="false">` : ""}</div>
        <div style="min-width:0"><div class="ed-row-name">${esc(r.name)}</div>${sub ? `<div class="ed-row-sub">${esc(sub)}</div>` : ""}</div>
        <span class="ed-row-flag">${r.hidden ? "Hidden" : ""}</span></div>`; }).join("")}
      ${mrows.length < mtotal ? `<button type="button" class="ed-pill ed-more" data-act="mmore" style="background:#f2f2f2">Show more</button>` : ""}</div>`;
}
function relText(r) {
  if (!r.release_date) return "";
  const p = r.release_precision;
  return p === "day" ? r.release_date.slice(0, 10) : p === "month" ? r.release_date.slice(0, 7) : r.release_date.slice(0, 4);
}
function museumTable() {
  const cols = TCOLS[mtype], cur = /^c:([^:]+):([01])$/.exec(msort);
  const head = cols.map(([k, l, , sc]) => {
    const on = cur && cur[1] === sc, arrow = on ? (cur[2] === "1" ? " ↑" : " ↓") : "";
    return sc ? `<th data-tsort="${sc}" class="${on ? "on" : ""}" title="Sort by ${esc(l.toLowerCase())}">${esc(l)}${arrow}</th>` : `<th>${esc(l)}</th>`;
  }).join("");
  const body = mrows.map((r) => {
    const key = mtype + ":" + r.id;
    return `<tr data-key="${key}" class="${mopen === key ? "on" : ""}${r.hidden ? " dim" : ""}">
      <td class="ed-tthumb"><button type="button" data-openone title="All details">${r.image_path ? `<img src="${esc(r.image_path)}" alt="" loading="lazy">` : ""}</button></td>
      ${cols.map(([k, , kind]) => k === "release"
        ? `<td><input class="ed-tin" data-trel value="${esc(relText(r))}" placeholder="—" autocomplete="off" inputmode="numeric"></td>`
        : `<td class="${kind ? "has-pick" : ""}"><input class="ed-tin${k === "name" ? " nm" : ""}" data-f="${k}"${kind ? ` data-pick="${kind}"` : ""} value="${esc(mval(r, k))}" placeholder="—" autocomplete="off"></td>`).join("")}
      <td class="ed-tc"><input type="checkbox" data-thide${r.hidden ? " checked" : ""} title="Hidden from the museum"></td>
      <td class="ed-tc"><button type="button" class="ed-link" data-openone>More</button></td></tr>`;
  }).join("");
  return `<div class="ed-tablewrap"><table class="ed-table ed-t-${mtype}"><thead><tr><th class="ed-tthumb"></th>${head}<th class="ed-tc">Hidden</th><th class="ed-tc"></th></tr></thead><tbody>${body}</tbody></table>
    ${mrows.length < mtotal ? `<button type="button" class="ed-pill ed-more" data-act="mmore" style="background:#f2f2f2">Show more (${mtotal - mrows.length} left)</button>` : ""}
    ${!mrows.length ? `<p class="ed-empty">Nothing matches.</p>` : ""}</div>`;
}
function setReleaseText(key, text, el) {
  const t = String(text || "").trim(), r = mcache.get(key);
  let date = null, prec = null;
  if (t) {
    const m = /^(\d{4})(?:[-/. ](\d{1,2}))?(?:[-/. ](\d{1,2}))?$/.exec(t);
    if (!m || +m[1] < 1900 || +m[1] > 2200 || (m[2] && (+m[2] < 1 || +m[2] > 12)) || (m[3] && (+m[3] < 1 || +m[3] > 31))) { say("Type the release like 2024, 2024-05 or 2024-05-12"); el.value = relText(r); return; }
    const pad = (n) => String(n).padStart(2, "0");
    date = `${m[1]}-${pad(m[2] || 1)}-${pad(m[3] || 1)}`; prec = m[3] ? "day" : m[2] ? "month" : "year";
  }
  if ((r.release_date || null) === date && (!date || r.release_precision === prec)) { el.value = relText(r); return; }
  change(key, "Release", (x) => { const o = mcache.get(x); o.release_date = date; if (prec) o.release_precision = prec; }, { group: key + ":release" });
  el.value = relText(mcache.get(key));
}
function paintPreview() {
  const box = root.querySelector(".ed-prev"); if (!box) return;
  box.innerHTML = preview(mopen && mcache.get(mopen)); sizeFrame();
  root.querySelectorAll("tr[data-key]").forEach((tr) => tr.classList.toggle("on", tr.dataset.key === mopen));
}
function field([key, label, kind, wide], value) {
  if (!label) return `<p class="ed-subgroup ed-group" style="margin-left:0">${esc(key)}</p>`;
  const pick = kind && kind !== "year" && kind !== "release";
  const input = wide === "text" ? `<textarea class="ed-in" data-f="${key}" rows="3">${esc(value)}</textarea>`
    : `<input class="ed-in${pick ? " pick" : ""}" data-f="${key}"${pick ? ` data-pick="${kind}"` : ""} value="${esc(value)}" autocomplete="off" autocapitalize="${kind === "year" ? "off" : "words"}"${kind === "year" ? ' inputmode="numeric" maxlength="4"' : ""}>`;
  return `<label class="ed-field${wide ? " wide" : ""}"><span>${esc(label)}</span>${input}</label>`;
}
function itemForm(i) {
  if (!originals.has(i.id)) originals.set(i.id, snap(i.id));
  const core = CORE[i.section] || [];
  const p1 = photo1(i), p2 = src(i.image_path_2), mine = owner === me;
  return `<div class="ed-panel-head ed-form-head" style="padding:14px 0 6px">
      <button type="button" class="ed-pill ed-back" data-act="back">‹ All</button>
      <span class="ed-kind">${SEC[i.section][0]}</span>
      <span class="ed-seg" style="margin-left:auto"><span class="ed-tabs"><button type="button" class="on">Details</button><button type="button" data-act="prev">Preview</button></span></span>
    </div>
    <div class="ed-form">
    ${i.section === "setups" ? `<p class="ed-name" data-setup-title>${esc(i.name)}</p>` : `<input class="ed-name" data-f="name" value="${esc(i.name)}" placeholder="Name" autocomplete="off" aria-label="Name">`}
    <p class="ed-hint" data-filled>${esc(filledText(i))}</p>
    <div class="ed-photos">
      ${[1, 2].map((n) => { const u = n === 1 ? p1 : p2; return `<div class="ed-photo" data-photo="${n}" draggable="${u ? "true" : "false"}" title="${u ? "Click or drop a photo to replace. Drag onto the other photo to swap." : "Click or drop a photo here"}">
        ${u ? `<img src="${esc(u)}" alt="">` : `<span>${n === 1 ? "Add a photo" : "Add a second photo"}<br>tap or drop</span>`}<em>${n === 1 ? "" : "2"}</em>
        <input type="file" accept="image/*" hidden data-file="${n}"></div>`; }).join("")}
    </div>
    ${recutting && recutting.id === i.id ? recutBox() : ""}
    ${cropBox(i.id)}${jobBox(i.id)}
    ${cutPick && cutPick.id === i.id ? cutsBox() : ""}
    <div class="ed-photo-acts">
      ${i.image_path ? `<button type="button" class="ed-link" data-act="recut" data-n="1">Recut photo</button>` : ""}
      ${i.image_path_2 ? `<button type="button" class="ed-link" data-act="recut" data-n="2">Recut second photo</button>` : ""}
      ${i.image_path && (recut(i) || i.source_path) ? `<button type="button" class="ed-link" data-act="cuts" data-n="1">Earlier cuts</button>` : ""}
      ${admin && (i.source_path || i.image_path) ? `<button type="button" class="ed-link" data-act="dl" data-n="1">Download original</button>` : ""}
      ${admin && (i.source_path_2 || i.image_path_2) ? `<button type="button" class="ed-link" data-act="dl" data-n="2">Download second original</button>` : ""}
      ${i.image_path && i.image_path_2 ? `<button type="button" class="ed-link" data-act="swap">Swap photos</button>` : ""}
      ${i.image_path_2 ? `<button type="button" class="ed-link" data-act="nophoto2">Remove second photo</button>` : ""}
      ${i.image_path && mine ? `<button type="button" class="ed-link" data-act="main">${i.details?.main ? "Your main photo ✓" : "Make this my main photo"}</button>` : ""}
    </div>
    <div class="ed-fields">${core.map((f) => field(f, val(i, f[0]))).join("")}</div>
    <p class="ed-sub"><span>More details</span><button type="button" data-act="more">${showMore ? "Hide" : "Show"}</button></p>
    ${showMore ? `<div class="ed-fields">${(MORE[i.section] || []).map((f) => field(f, f[1] ? val(i, f[0]) : "")).join("")}</div>` : ""}
    <p class="ed-sub"><span>In the museum</span></p>
    <p class="ed-hint">Link it to the museum's entry: it then shows under “In Use” on that page.</p>
    <div class="ed-inuse" data-inuse-item>${linkBox(i)}</div>
    <div class="ed-actions">
      <button type="button" class="ed-link" data-act="hide">${hidden(i) ? "Show on my page" : "Hide from my page"}</button>
      <button type="button" class="ed-link" data-act="revert">Revert to original</button>
      ${mine ? `<button type="button" class="ed-link danger" data-act="remove">Remove from collection</button>` : ""}
    </div></div>`;
}
function releaseParts(r) {
  if (!r.release_date) return { y: "", m: "", d: "" };
  const [y, m, d] = r.release_date.split("-"), p = r.release_precision;
  return { y, m: p === "year" ? "" : String(+m), d: p === "day" ? String(+d) : "" };
}
function museumForm(r) {
  const key = mtype + ":" + r.id;
  if (!originals.has(key)) originals.set(key, structuredClone(r));
  const rel = releaseParts(r);
  const f = (d) => (d[2] === "release" ? `<div class="ed-field wide"><span>Release</span><div class="ed-date">
      <input class="ed-in" data-rel="y" value="${esc(rel.y)}" placeholder="Year" inputmode="numeric" maxlength="4" autocomplete="off">
      <select class="ed-in" data-rel="m"><option value="">Month</option>${MONTHS.map((n, k) => `<option value="${k + 1}"${String(k + 1) === rel.m ? " selected" : ""}>${n}</option>`).join("")}</select>
      <input class="ed-in" data-rel="d" value="${esc(rel.d)}" placeholder="Day" inputmode="numeric" maxlength="2" autocomplete="off"></div></div>` : field(d, mval(r, d[0])));
  return `<div class="ed-panel-head ed-form-head" style="padding:14px 0 6px">
      <button type="button" class="ed-pill ed-back" data-act="back">‹ All</button>
      <span class="ed-kind">Museum · ${SEC[mtype][0]}</span>
      <span class="ed-seg" style="margin-left:auto"><span class="ed-tabs"><button type="button" class="on">Details</button><button type="button" data-act="prev">Preview</button></span></span>
    </div>
    <div class="ed-form">
    <input class="ed-name" data-f="name" value="${esc(r.name)}" placeholder="Name" autocomplete="off" aria-label="Name">
    <p class="ed-hint">${[r.created_at ? "Added " + new Date(r.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "", r.drop_no ? "Drop " + r.drop_no : "", r.sort_rank != null ? "Order " + r.sort_rank : "", "#" + r.id].filter(Boolean).map(esc).join(" · ")} · <a class="ed-link" href="${esc(pageUrl(r))}" target="_blank" rel="noopener">Open page ↗</a><br>Changes go live on the museum as you make them.</p>
    <div class="ed-photos">${[r.image_path, r.image_path_2].map((u, n) => `<div class="ed-photo">${u ? `<img src="${esc(u)}" alt="">` : `<span>No ${n ? "second " : ""}photo</span>`}<em>${n ? "2" : ""}</em></div>`).join("")}</div>
    ${recutting && recutting.id === key ? recutBox() : ""}
    ${cropBox(key)}${jobBox(key)}
    ${cutPick && cutPick.id === key ? cutsBox() : ""}
    <div class="ed-photo-acts">
      ${[1, 2].map((n) => { const u = n === 1 ? r.image_path : r.image_path_2, w = n === 1 ? "" : " second"; return u
        ? `<button type="button" class="ed-link" data-act="recut" data-n="${n}">Recut${w} photo</button><button type="button" class="ed-link" data-act="m-rotate" data-n="${n}">Rotate${w} photo</button><label class="ed-link" style="cursor:pointer">Replace${w} photo<input type="file" accept="image/*" hidden data-mfile="${n}"></label><button type="button" class="ed-link" data-act="m-remove" data-n="${n}">Remove${w} photo</button><button type="button" class="ed-link" data-act="cuts" data-n="${n}">Earlier${w === "" ? "" : " second"} photos</button><button type="button" class="ed-link" data-act="dl" data-n="${n}">Download${w} photo</button>`
        : n === 1 || r.image_path ? `<label class="ed-link" style="cursor:pointer">Add${w} photo<input type="file" accept="image/*" hidden data-mfile="${n}"></label>` : ""; }).join("")}
      ${r.image_path && r.image_path_2 ? `<button type="button" class="ed-link" data-act="m-swap">Swap photos</button>` : ""}</div>
    <div class="ed-fields">${MCORE[mtype].map(f).join("")}</div>
    <p class="ed-sub"><span>More details</span></p>
    <div class="ed-fields">${MMORE[mtype].map(f).join("")}</div>
    <p class="ed-sub"><span>In use · from people's collections</span></p>
    <div class="ed-inuse" data-inuse-museum>${useBox(key)}</div>
    <div class="ed-actions">
      <button type="button" class="ed-link" data-act="mhide">${r.hidden ? "Show in the museum" : "Hide from the museum"}</button>
      <button type="button" class="ed-link" data-act="revert">Revert to original</button>
    </div></div>`;
}

/* ---------- Suggest an edit: anyone signed in suggests fixes to a museum entry; admins approve them in Review ---------- */
let sug = null;   // { t, r, vals, sent }
const SUG_KEYS = (t) => [["name", "Name"], ...MCORE[t], ...MMORE[t]];
function suggestForm() {
  const { t, r } = sug, v = (k) => (k in sug.vals ? sug.vals[k] : mval(r, k));
  if (sug.sent) return `<div class="ed-form ed-sugdone"><p class="ed-name" style="margin:0">Thanks!</p>
      <p class="ed-hint">Your suggestion for “${esc(r.name)}” is with the museum's editors. Once they approve it, it shows on the page.</p>
      <p><a class="ed-pill dark" href="${esc(pageUrl(r))}">Back to ${esc(r.name)}</a> <a class="ed-pill" href="/edit.html">Your collection</a></p></div>`;
  const rel = releaseParts(r);
  const f = (d) => (d[2] === "release" ? `<div class="ed-field wide"><span>Release</span><div class="ed-date">
      <input class="ed-in" data-rel="y" value="${esc(rel.y)}" placeholder="Year" inputmode="numeric" maxlength="4" autocomplete="off">
      <select class="ed-in" data-rel="m"><option value="">Month</option>${MONTHS.map((n, k) => `<option value="${k + 1}"${String(k + 1) === rel.m ? " selected" : ""}>${n}</option>`).join("")}</select>
      <input class="ed-in" data-rel="d" value="${esc(rel.d)}" placeholder="Day" inputmode="numeric" maxlength="2" autocomplete="off"></div></div>` : field(d[0] === "name" ? [d[0], d[1], null, "wide"] : d, v(d[0])));
  return `<div class="ed-form">
    <p class="ed-kind" style="margin:4px 0 2px">Suggest an edit · ${esc(SEC[t][0])}</p>
    <p class="ed-name" style="margin:0">${esc(r.name)}</p>
    <p class="ed-hint">Change anything that's wrong or missing. The museum's editors check it before it goes on the page.</p>
    <div class="ed-sugtop">${r.image_path ? `<div class="ed-photo"><img src="${esc(r.image_path)}" alt=""></div>` : ""}</div>
    <div class="ed-fields">${SUG_KEYS(t).filter((d) => !["description"].includes(d[0])).map(f).join("")}</div>
    <label class="ed-field wide"><span>Anything else? (a source, a link, a correction)</span><textarea class="ed-in" data-sugnote rows="3" maxlength="1000"></textarea></label>
    <div class="ed-sugacts"><button type="button" class="ed-pill dark" data-act="sugsend">Send suggestion</button><a class="ed-pill" href="${esc(pageUrl(r))}">Cancel</a></div>
  </div>`;
}
function sugRelease() {   // what the release boxes say now, as { date, precision } (or null for none)
  const box = root.querySelector(".ed-date"); if (!box) return undefined;
  const g = (n) => box.querySelector(`[data-rel="${n}"]`).value.trim(), y = parseInt(g("y"), 10), m = parseInt(g("m"), 10), d = parseInt(g("d"), 10);
  if (g("y") && !(y > 1900 && y < 2200)) return "bad";
  const pad = (n) => String(n).padStart(2, "0");
  return y ? { date: `${y}-${pad(m || 1)}-${pad(d && m ? d : 1)}`, precision: d && m ? "day" : m ? "month" : "year" } : null;
}
async function sendSuggestion() {
  const { t, r } = sug, changes = {};
  root.querySelectorAll(".ed-form [data-f]").forEach((el) => {   // what's typed in every box, against what's on the page now
    const k = el.dataset.f, kind = el.dataset.pick; let v = el.value.trim();
    if (kind && LISTS[kind] && k !== "molds") v = standard(kind, v);
    if (k === "molds") v = v.split(",").map((x) => standard("mold", x)).filter(Boolean).join(", ");
    if (kind === "color") v = titleColour(v);
    if (v !== String(mval(r, k) ?? "")) changes[k] = v;
  });
  const rel = sugRelease();
  if (rel === "bad") return say("That year doesn't look right.");
  const relNow = r.release_date ? { date: r.release_date, precision: r.release_precision || "day" } : null;
  if (rel !== undefined && JSON.stringify(rel) !== JSON.stringify(relNow)) changes.release = rel;
  const note = root.querySelector("[data-sugnote]")?.value.trim() || "";
  if (!Object.keys(changes).length && !note) return say("Nothing changed yet. Change a box, or write a note.");
  const b = root.querySelector('[data-act="sugsend"]'); if (b) b.disabled = true;
  const res = await sb.from("museum_edits").insert({ museum_type: t, museum_id: r.id, changes, note: note || null });
  if (res.error) { if (b) b.disabled = false; return say("Couldn't send it: " + res.error.message); }
  sug.sent = true; draw(); scrollTo(0, 0);
}

/* ---------- Review › Suggested edits (admins) ---------- */
let sugList = null;   // [{ e: museum_edits row, r: museum row, who }]
const SUG_LABEL = (t, k) => (k === "release" ? "Release" : (SUG_KEYS(t).find((d) => d[0] === k) || [k, k])[1]);
function sugText(t, k, v) {
  if (k === "release") { if (!v) return "none"; const [y, m, d] = v.date.split("-"); return v.precision === "year" ? y : v.precision === "month" ? MONTHS[+m - 1] + " " + y : `${+d} ${MONTHS[+m - 1]} ${y}`; }
  return v === "" || v == null ? "empty" : String(v);
}
async function loadSuggestions() {
  const { data, error } = await sb.from("museum_edits").select("*, profiles(username)").eq("status", "pending").order("created_at");
  if (error) { sugList = []; say("Couldn't load the suggestions: " + error.message); return draw(); }
  await loadLists();
  const out = [];
  for (const e of data) {
    const res = await sb.from(e.museum_type).select("*").eq("id", e.museum_id).maybeSingle();
    if (!res.data) continue;
    const r = res.data; r._brand = brandName(r.brand_id); r._collab = brandName((r.extra_brand_ids || [])[0]);
    const key = e.museum_type + ":" + r.id; if (!saving.has(key)) { mcache.set(key, r); saved.set(key, structuredClone(r)); }
    out.push({ e, r: mcache.get(key), who: e.profiles?.username || "someone" });
  }
  sugList = out; draw();
}
function suggestionsPane() {
  if (!sugList) { loadSuggestions(); return `<p class="ed-hint" style="padding:10px">Loading…</p>`; }
  if (!sugList.length) return `<p class="ed-empty">No suggested edits waiting.</p>`;
  return `<div class="ed-sugs">${sugList.map(({ e, r, who }, n) => {
    const t = e.museum_type, keys = Object.keys(e.changes || {});
    const now = (k) => (k === "release" ? (r.release_date ? { date: r.release_date, precision: r.release_precision || "day" } : null) : mval(r, k));
    return `<div class="ed-sug" data-sug="${n}">
      <div class="ed-sug-head">${lkThumb(r.image_path)}<span class="ed-lk-txt"><b><a href="${esc(`/board.html?type=${t}&slug=${encodeURIComponent(r.slug)}`)}" target="_blank" rel="noopener">${esc(r.name)}</a></b><span>${esc(SEC[t][0])} · suggested by <a href="/u/${esc(who)}" target="_blank" rel="noopener">${esc(who)}</a> · ${esc(new Date(e.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" }))}</span></span></div>
      ${keys.length ? `<table class="ed-sug-t"><tr><th></th><th>Now</th><th>Suggested</th></tr>${keys.map((k) => `<tr><td><label><input type="checkbox" data-sugk="${esc(k)}" checked> ${esc(SUG_LABEL(t, k))}</label></td><td class="was">${esc(sugText(t, k, now(k)))}</td><td><b>${esc(sugText(t, k, e.changes[k]))}</b></td></tr>`).join("")}</table>` : ""}
      ${e.note ? `<p class="ed-sug-note">“${esc(e.note)}”</p>` : ""}
      <div class="ed-sugacts">${keys.length ? `<button type="button" class="ed-pill dark" data-act="sugok">Apply ticked</button>` : `<button type="button" class="ed-pill dark" data-act="sugok">Done</button>`}<button type="button" class="ed-pill" data-act="sugopen">Open in the editor</button><button type="button" class="ed-link danger" data-act="sugno">Reject</button></div>
    </div>`; }).join("")}</div>`;
}
async function sugDecide(n, ok) {
  const s = sugList[n]; if (!s) return;
  const { e } = s, key = e.museum_type + ":" + e.museum_id;
  if (ok) {
    const picked = [...root.querySelectorAll(`[data-sug="${n}"] [data-sugk]`)].filter((c) => c.checked).map((c) => c.dataset.sugk);
    const was = mode; mode = "museum";   // the museum's own saving (Undo, brands, molds) does the work
    try {
      for (const k of picked) {
        const v = e.changes[k];
        if (k === "release") change(key, "Release", (x) => { const o = mcache.get(x); o.release_date = v ? v.date : null; o.release_precision = v ? v.precision : null; });
        else { const d = SUG_KEYS(e.museum_type).find((x) => x[0] === k); setMuseumField(key, k, v, d?.[2]); }
      }
    } finally { mode = was; }
  }
  const r = await sb.from("museum_edits").update({ status: ok ? "approved" : "rejected", reviewed_at: new Date().toISOString() }).eq("id", e.id).select("id");
  if (r.error || !r.data?.length) return say("Couldn't mark it: " + (r.error?.message || "not allowed"));
  sugList.splice(n, 1); rvCounts[2] = Math.max(0, (rvCounts[2] || 1) - 1); reviewN = rvCounts[0] + rvCounts[1] + rvCounts[2];
  draw(); say(ok ? "Applied. It's on the museum page now." : "Rejected.", ok);
}

/* ---------- "In use": which museum entry a collection item is (or is made of), from both sides ---------- */
const LINKABLE = { setups: ["decks", "trucks", "wheels"], decks: ["decks"], trucks: ["trucks"], wheels: ["wheels"], obstacles: ["obstacles"], misc: ["misc"] };
const USE_SECS = { decks: ["decks", "setups"], wheels: ["wheels", "setups"], trucks: ["trucks", "setups"], obstacles: ["obstacles"], misc: ["misc"] };
const mlinked = new Map();   // item id -> [{ t, r, status }] (the museum entries it's linked to)
let finding = null;          // { id, t, q, res } while searching the museum for an item
const lkThumb = (u) => `<span class="ed-lk-pic">${u ? `<img src="${esc(u)}" alt="" loading="lazy">` : ""}</span>`;
function linkBox(i) {
  const have = mlinked.get(i.id);
  if (!have) { loadLinked(i.id); return `<p class="ed-hint">Loading…</p>`; }
  const kinds = LINKABLE[i.section] || [], kind = (t) => SEC[t][0].toLowerCase().replace(/\.$/, "");
  const rows = have.map(({ t, r, status }) => `<div class="ed-lk">${lkThumb(r.image_path)}<span class="ed-lk-txt"><b>${esc(museumName(t, r))}</b><span>${esc([SEC[t][0], museumInfo(t, r)].filter(Boolean).join(" · "))}${status === "pending" ? " · <em>waiting for approval</em>" : ""}</span></span>
      <a class="ed-link" href="/board.html?type=${t}&slug=${encodeURIComponent(r.slug)}" target="_blank" rel="noopener">View</a><button type="button" class="ed-link danger" data-act="unlink" data-t="${t}" data-mid="${r.id}">Remove</button></div>`).join("");
  const missing = kinds.filter((t) => !have.some((m) => m.t === t));
  const f = finding && finding.id === i.id ? finding : null;
  return rows + (f ? `<div class="ed-find">
        <p class="ed-group" style="margin:0 0 6px">Find the ${esc(kind(f.t))}</p>
        <input class="ed-in" type="search" data-findq value="${esc(f.q)}" placeholder="A name, brand, color or size" autocomplete="off">
        <div class="ed-find-res">${findResults(f)}</div>
        <p class="ed-find-foot"><button type="button" class="ed-link" data-act="findcancel">Cancel</button><a class="ed-link" href="/submit.html?type=${f.t}&name=${encodeURIComponent(i.name)}" target="_blank" rel="noopener">Not in the museum? Submit it ↗</a></p></div>`
      : missing.map((t) => `<button type="button" class="ed-pill ed-lkadd" data-act="findlink" data-t="${t}">+ Find the ${esc(kind(t))} in the museum</button>`).join(""))
    + (!rows && !f && !missing.length ? `<p class="ed-hint">Not linked.</p>` : "");
}
function findResults(f) {
  if (!f.res) return `<p class="ed-hint">Looking…</p>`;
  if (!f.res.length) return `<p class="ed-hint">${f.q.trim() ? "Nothing matched. Try fewer words." : "Type a few words."}</p>`;
  let close = false;
  return f.res.slice(0, 20).map(({ t, r, close: c }) => (c && !close ? (close = true, `<p class="ed-group">Close, but not exact</p>`) : "")
    + `<div class="ed-lk">${lkThumb(r.image_path)}<span class="ed-lk-txt"><b>${esc(museumName(t, r))}</b><span>${esc(museumInfo(t, r))}</span></span><button type="button" class="ed-pill dark" data-act="dolink" data-t="${t}" data-mid="${r.id}">Select</button></div>`).join("");
}
async function loadLinked(id) {
  const by = {};
  (links.get(id) || []).forEach((l) => (by[l.museum_type] ||= []).push(l));
  const out = [];
  await Promise.all(Object.keys(by).map(async (t) => {
    if (!MUSEUM_SEL[t]) return;
    const { data } = await sb.from(t).select(MUSEUM_SEL[t]).in("id", by[t].map((l) => l.museum_id));
    (data || []).forEach((r) => out.push({ t, r, status: by[t].find((l) => l.museum_id === r.id)?.link_status }));
  }));
  const rank = { decks: 0, trucks: 1, wheels: 2, obstacles: 3, misc: 4 };
  mlinked.set(id, out.sort((a, b) => rank[a.t] - rank[b.t]));
  paintLinks(id);
}
function paintLinks(id) { const box = root.querySelector("[data-inuse-item]"); if (box && openId === id) box.innerHTML = linkBox(items.get(id)); }
let findSeq = 0, findTimer;
async function runFind() {
  const f = finding, n = ++findSeq;
  if (!f) return;
  let res = [];
  try { res = await searchMuseum(f.t, f.q); } catch (e) { console.error(e); }
  if (n !== findSeq || finding !== f) return;
  f.res = res;
  const box = root.querySelector(".ed-find-res"); if (box) box.innerHTML = findResults(f);
}
function startText(i, t) {
  const d = i.details || {};
  return String(t === "decks" ? [i.section === "setups" || i.section === "decks" ? i.name : "", d.maker, d.mold || d.deck_mold, d.size || d.deck_size, d.color].filter(Boolean).join(" ")
    : t === "trucks" ? (i.section === "trucks" ? [i.name, d.size, d.color].join(" ") : [d.truck_maker, d.trucks].filter(Boolean).join(" "))
    : t === "wheels" ? (i.section === "wheels" ? [i.name, d.color].join(" ") : [d.wheel_maker, d.wheels].filter(Boolean).join(" "))
    : [i.name, d.maker, d.material].filter(Boolean).join(" ")).trim();
}
async function doLink(id, t, mid) {
  const r = await sb.from("collection_item_links").insert({ item_id: id, museum_type: t, museum_id: mid }).select("link_status").maybeSingle();
  if (r.error) return say("Couldn't link that: " + r.error.message);
  (links.get(id) || links.set(id, []).get(id)).push({ museum_type: t, museum_id: mid, link_status: r.data?.link_status || "pending" });
  finding = null;
  say(r.data?.link_status === "approved" ? "Linked. It shows under “In Use” on the museum page." : "Linked. It shows on the museum page once it's approved.");
  await loadLinked(id); refreshPreview();
}
async function unlink(id, t, mid) {
  const r = await sb.from("collection_item_links").delete().eq("item_id", id).eq("museum_type", t).eq("museum_id", mid).select("item_id");
  if (r.error || !r.data?.length) return say("Couldn't remove that link." + (r.error ? " " + r.error.message : ""));
  links.set(id, (links.get(id) || []).filter((l) => !(l.museum_type === t && l.museum_id === mid)));
  say("Link removed");
  await loadLinked(id); refreshPreview();
}
// the museum side (admins): people's items shown under this entry's "In Use"
const museUse = new Map();   // "type:id" -> [items]
let people = null, iuPerson = "", iuItems = null;
function useBox(key) {
  const list = museUse.get(key);
  if (!list) { loadUse(key); return `<p class="ed-hint">Loading…</p>`; }
  const [t] = key.split(":"), secs = USE_SECS[t];
  return (list.map((i) => `<div class="ed-lk">${lkThumb(i._url)}<span class="ed-lk-txt"><b>${esc(i.name)}</b><span>${esc(SEC[i.section]?.[0] || i.section)} · <a href="/u/${esc(i.profiles?.username || "")}" target="_blank" rel="noopener">${esc(i.profiles?.username || "?")}</a>${i.link_status === "pending" ? " · <em>waiting for approval</em>" : ""}</span></span>
      ${i.link_status === "pending" ? `<button type="button" class="ed-link" data-act="iu-ok" data-iid="${esc(i.id)}">Approve</button>` : ""}<button type="button" class="ed-link danger" data-act="iu-rm" data-iid="${esc(i.id)}">Remove</button></div>`).join("") || `<p class="ed-hint">Nobody has added this yet.</p>`)
    + `<div class="ed-iu-add">
      <select class="ed-in" data-iu-person><option value="">Add from someone's collection…</option>${(people || []).map((p) => `<option value="${esc(p.id)}"${p.id === iuPerson ? " selected" : ""}>${esc(p.username)}</option>`).join("")}</select>
      ${iuPerson && iuItems ? (iuItems.length ? `<select class="ed-in" data-iu-item>${iuItems.map((m) => `<option value="${esc(m.id)}">${secs.length > 1 ? esc(SEC[m.section][0]) + " · " : ""}${esc(m.name)}</option>`).join("")}</select><button type="button" class="ed-pill dark" data-act="iu-add">Add</button>` : `<p class="ed-hint">Nothing of theirs to add.</p>`) : ""}
    </div>`;
}
async function loadUse(key) {
  const [t, id] = key.split(":");
  const [{ data }, ppl] = await Promise.all([
    sb.from("collection_item_links").select("link_status,created_at,item:collection_items!inner(id,section,name,image_path,profiles(username))").eq("museum_type", t).eq("museum_id", +id).order("created_at"),
    people ? null : sb.from("profiles").select("id,username").order("username"),
  ]);
  if (ppl) people = ppl.data || [];
  const list = (data || []).filter((l) => l.item).map((l) => ({ ...l.item, link_status: l.link_status }));
  const paths = list.map((i) => i.image_path).filter((x) => x && !isUrl(x));
  const signed = {};
  if (paths.length) (await sb.storage.from("uploads").createSignedUrls(paths, 3600)).data?.forEach((u) => (signed[u.path] = u.signedUrl));
  list.forEach((i) => (i._url = isUrl(i.image_path) ? i.image_path : signed[i.image_path] || ""));
  museUse.set(key, list);
  const box = root.querySelector("[data-inuse-museum]"); if (box && mopen === key) box.innerHTML = useBox(key);
}
async function pickPerson(pid) {
  iuPerson = pid; iuItems = null;
  const [t, id] = mopen.split(":");
  if (pid) {
    const { data } = await sb.from("collection_items").select("id,section,name,links:collection_item_links(museum_type,museum_id)").eq("user_id", pid).in("section", USE_SECS[t]).neq("status", "removed").order("section").order("name");
    iuItems = (data || []).filter((m) => !(m.links || []).some((l) => l.museum_type === t && l.museum_id === +id));
  }
  const box = root.querySelector("[data-inuse-museum]"); if (box) box.innerHTML = useBox(mopen);
}
async function useAct(act, iid) {
  const [t, id] = mopen.split(":"), L = sb.from("collection_item_links");
  const r = act === "iu-add" ? await L.insert({ item_id: iid, museum_type: t, museum_id: +id }).select("item_id")
    : act === "iu-ok" ? await L.update({ link_status: "approved" }).eq("item_id", iid).eq("museum_type", t).eq("museum_id", +id).select("item_id")
    : await L.delete().eq("item_id", iid).eq("museum_type", t).eq("museum_id", +id).select("item_id");
  if (r.error || !r.data?.length) return say("Couldn't save that." + (r.error ? " " + r.error.message : ""));
  say(act === "iu-add" ? "Added under “In Use”" : act === "iu-ok" ? "Approved" : "Removed from “In Use”");
  if (act === "iu-add") { iuPerson = ""; iuItems = null; }
  museUse.delete(mopen); await loadUse(mopen); refreshPreview();
}

/* ---------- live preview: the real page, refreshed after each save ---------- */
function pageUrl(open) {
  if (!open) return "";
  if (mode === "suggest") return `/board.html?type=${sug.t}&slug=${encodeURIComponent(open.slug)}`;
  if (mode === "museum") return `/board.html?type=${mtype}&slug=${encodeURIComponent(open.slug)}`;
  return `/item.html?id=${encodeURIComponent(open.id)}`;
}
function preview(open) {
  const u = pageUrl(open);
  return `<div class="ed-prev-bar"><span class="ed-seg">${open ? `<span class="ed-tabs"><button type="button" data-act="details">Details</button><button type="button" class="on">Preview</button></span>` : ""}</span>
      <span>Preview${phone() ? "" : " · on a phone"}</span>${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">Open page ↗</a>` : "<span></span>"}</div>
    ${u ? `<div class="ed-prev-frame"><iframe title="Preview" src="${esc(u)}&loader=0&t=${Date.now()}" loading="lazy"></iframe></div>` : `<p class="ed-prev-empty">The page shows here when you pick something.</p>`}`;
}
function sizeFrame() {   // show the page as a phone sees it (Ryan: the shrunk laptop page looked weird)
  const box = root.querySelector(".ed-prev-frame"), f = box?.querySelector("iframe");
  if (!f) return;
  const w = box.clientWidth, h = box.clientHeight, base = phone() ? w : 390, s = Math.min(1, w / base);
  f.style.width = base + "px"; f.style.height = Math.ceil(h / s) + "px"; f.style.transform = `scale(${s})`; f.style.left = Math.max(0, (w - base * s) / 2) + "px";
}
let prevTimer;
function refreshPreview() {
  clearTimeout(prevTimer);
  prevTimer = setTimeout(() => {
    const open = mode === "museum" ? mopen && mcache.get(mopen) : openId && items.get(openId), f = root.querySelector(".ed-prev-frame iframe");
    if (f && open) f.src = pageUrl(open) + "&loader=0&t=" + Date.now();
  }, 250);
}
addEventListener("resize", sizeFrame);

/* ---------- changing and saving ---------- */
const COLS = ["section", "name", "details", "image_path", "source_path", "image_path_2", "source_path_2", "position"];
const snap = (id) => (items.has(id) ? structuredClone({ row: items.get(id), links: links.get(id) || [] }) : null);
const saving = new Set(); let failed = "";
const saved = new Map();          // what the database has, per item, so only real changes are sent
const timers = new Map();
// one change: remember how it was (for Undo), change it on screen, save a moment later
function change(ids, label, fn, { group } = {}) {
  ids = [].concat(ids);
  const last = undos[undos.length - 1];
  const joined = group && last && last.group === group && Date.now() - last.t < 5000;   // typing in one box is one Undo step
  if (joined) last.t = Date.now();
  else undos.push({ label, mode, group, t: Date.now(), before: ids.map((id) => [id, mode === "museum" ? structuredClone(mcache.get(id)) : snap(id)]) });
  ids.forEach((id) => { fn(id); queue(id); });
  if (!group) say(label, true);
  paintStatus();
}
function queue(id, now) {
  saving.add(id); failed = ""; paintStatus();
  clearTimeout(timers.get(id));
  timers.set(id, setTimeout(() => flush(id), now ? 0 : 600));
}
let chain = Promise.resolve();
function flush(id) {
  timers.delete(id);
  chain = chain.then(() => (id.includes(":") ? saveMuseum(id) : saveItem(id))).then(() => {
    saving.delete(id); paintStatus();
    if (id === openId || id === mopen) refreshPreview();
  }).catch((e) => { saving.delete(id); failed = "Couldn't save: " + (e.message || e); paintStatus(); console.error(e); });
  return chain;
}
const must = (r) => { if (r.error) throw new Error(r.error.message); return r; };
async function saveItem(id) {
  const i = items.get(id);
  if (!i) return;
  const had = saved.get(id);
  if (!had) throw new Error("Reload the page and try again.");
  const fields = Object.fromEntries(COLS.map((k) => [k, i[k] ?? null])); fields.details ||= {};
  if (!COLS.some((k) => JSON.stringify(had[k] ?? null) !== JSON.stringify(fields[k]))) return;
  const r = must(await sb.from("collection_items").update(fields).eq("id", id).select());
  if (!r.data?.length) throw new Error("Not allowed to change that.");
  i.status = r.data[0].status;
  saved.set(id, structuredClone(i));
  if (had.name !== fields.name) await relink(id);   // the database lets go of museum links on a rename: put them back, as the old editor does
}
async function relink(id) {
  const want = links.get(id) || [];
  if (!want.length) return;
  const now = must(await sb.from("collection_item_links").select("museum_type,museum_id").eq("item_id", id)).data || [];
  const have = new Set(now.map((l) => l.museum_type + ":" + l.museum_id));
  const add = want.filter((l) => !have.has(l.museum_type + ":" + l.museum_id));
  if (add.length) must(await sb.from("collection_item_links").insert(add.map((l) => ({ item_id: id, museum_type: l.museum_type, museum_id: l.museum_id, link_status: l.link_status || "pending" }))));
}
async function brandIdFor(name) {
  name = String(name || "").trim();
  if (!name) return null;
  const k = brandKey(name), got = BRANDS.find((b) => brandKey(b.name) === k);
  if (got) return got.id;
  const slug = name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "brand";
  for (let n = 0; n < 4; n++) {
    const { data, error } = await sb.from("brands").insert({ name, slug: n ? slug + "-" + Math.random().toString(36).slice(2, 6) : slug }).select("id,name").single();
    if (!error) { BRANDS.push(data); LISTS.brand.push(data.name); return data.id; }
    if (error.code !== "23505") throw error;
  }
  throw new Error("Couldn't add the brand " + name);
}
async function saveMuseum(key) {
  const [t, id] = key.split(":"), r = mcache.get(key);
  if (!r) return;
  const had = saved.get(key);
  if (!had) throw new Error("Reload the page and try again.");
  const patch = {};
  MCOLS[t].forEach((c) => { if (JSON.stringify(had[c] ?? null) !== JSON.stringify(r[c] ?? null)) patch[c] = r[c] ?? null; });
  ["release_date", "release_precision", "hidden", "sort_rank", "image_path", "image_path_2"].forEach((c) => { if ((had[c] ?? null) !== (r[c] ?? null)) patch[c] = r[c] ?? null; });
  if ((had._brand || "") !== (r._brand || "")) { if (!r._brand) throw new Error("A museum entry needs a brand."); patch.brand_id = r.brand_id = await brandIdFor(r._brand); r._brand = brandName(r.brand_id) || r._brand; }
  if ((had._collab || "") !== (r._collab || "")) {
    const rest = (r.extra_brand_ids || []).slice(1), cid = r._collab ? await brandIdFor(r._collab) : null;
    patch.extra_brand_ids = r.extra_brand_ids = [cid, ...rest].filter((x, n, a) => x && x !== r.brand_id && a.indexOf(x) === n);
  }
  if (!Object.keys(patch).length) return;
  const res = must(await sb.from(t).update(patch).eq("id", +id).select("id"));
  if (!res.data?.length) throw new Error("Not allowed to change that.");
  saved.set(key, structuredClone(r));
}
function undo() {
  const u = undos.pop();
  if (!u) return;
  if (u.mode !== mode) { mode = u.mode; }
  u.before.forEach(([id, was]) => {
    if (u.mode === "museum") { if (was) mcache.set(id, was), (mrows = mrows.map((x) => (mtype + ":" + x.id === id ? was : x))); }
    else if (was) { items.set(id, was.row); links.set(id, was.links); }
    else {   // undoing an add: take it away again
      sb.from("collection_items").delete().eq("id", id).then((r) => { if (r.error) say("Couldn't undo the add: " + r.error.message); });
      items.delete(id); links.delete(id); saved.delete(id); if (openId === id) openId = null; return;
    }
    queue(id, true);
  });
  if (u.mode === "museum") sortDays();
  draw(); say("Undone: " + u.label);
}

/* ---------- setting a value ---------- */
function labelOf(k) {
  if (k === "name") return "Name";
  const all = [...Object.values(CORE), ...Object.values(MORE), ...Object.values(MCORE), ...Object.values(MMORE)].flat();
  return all.find((f) => f[0] === k && f[1])?.[1] || "Change";
}
function setItemField(id, k, raw, kind) {
  const i = items.get(id);
  let v = String(raw ?? "").trim();
  const before = v;
  if (kind && LISTS[kind]) v = standard(kind, v);
  if (kind === "color") v = titleColour(v);
  if (k === "name" && !v) return draw();
  if (val(i, k) === v) return v;
  change(id, labelOf(k), (x) => { const r = items.get(x); if (k === "name") r.name = v.slice(0, 120); else { r.details = { ...(r.details || {}) }; if (v) r.details[k] = v; else delete r.details[k]; } }, { group: id + ":" + k });
  if (v !== before && before && v !== titleColour(before) && kind && (LISTS[kind] || []).includes(v)) say(`Matched to “${v}”, already on the site`);
  paintRow(id);
  return v;
}
function setMuseumField(key, k, raw, kind) {
  const r = mcache.get(key);
  let v = String(raw ?? "").trim();
  const before = v;
  if (kind && LISTS[kind] && k !== "molds" && k !== "size") v = standard(kind, v);
  if (k === "molds") v = multiStd("mold", v);
  if (k === "size") v = multiStd("size", v);
  if (kind === "color") v = titleColour(v);
  if (k === "name" && !v) return draw();
  if (String(mval(r, k)) === v) return v;
  change(key, labelOf(k), (x) => { const m = mcache.get(x);
    if (k === "brand") m._brand = v; else if (k === "collab") m._collab = v;
    else if (k === "molds") m.molds = v ? v.split(",").map((s) => s.trim()).filter(Boolean) : [];
    else if (k === "mold_code") m.mold_code = v.toLowerCase().replace(/[^a-z0-9.]/g, "").slice(0, 8) || null;
    else m[k] = v || null; }, { group: key + ":" + k });
  if (v !== before && before && v !== titleColour(before) && kind && (LISTS[kind] || []).includes(v)) say(`Matched to “${v}”, already on the site`);
  paintRow(key);
  return v;
}
function setRelease() {
  const box = root.querySelector(".ed-date"); if (!box) return;
  const g = (n) => box.querySelector(`[data-rel="${n}"]`).value.trim();
  const y = parseInt(g("y"), 10), m = parseInt(g("m"), 10), d = parseInt(g("d"), 10);
  if (g("y") && !(y > 1900 && y < 2200)) return say("That year doesn't look right.");
  if (g("d") && !(d >= 1 && d <= 31)) return say("The day should be 1–31.");
  const pad = (n) => String(n).padStart(2, "0");
  const date = y ? `${y}-${pad(m || 1)}-${pad(d && m ? d : 1)}` : null, prec = y ? (d && m ? "day" : m ? "month" : "year") : null;
  const r = mcache.get(mopen);
  if (r.release_date === date && (r.release_precision || null) === (prec || r.release_precision || null)) return;
  change(mopen, "Release", (x) => { const o = mcache.get(x); o.release_date = date; if (prec) o.release_precision = prec; }, { group: mopen + ":release" });
  paintRow(mopen);
}
function filledText(i) {
  const core = CORE[i.section] || [], all = core.some(([k]) => k === "name") ? core : [["name"], ...core], filled = all.filter(([k]) => String(val(i, k)).trim()).length;
  return `${filled} of ${all.length} filled${filled < all.length ? " · the more you fill in, the more shows in the list and when people hover it" : " ✓"}`;
}
function paintHint() { const h = root.querySelector(".ed-hint[data-filled]"), i = openId && items.get(openId); if (h && i && mode === "collection") h.textContent = filledText(i); }
function paintRow(id) {
  if (!id.includes(":")) { const tt = root.querySelector("[data-setup-title]"); if (tt && openId === id) tt.textContent = items.get(id)?.name || ""; }
  const el = root.querySelector(id.includes(":") ? `.ed-row[data-mid="${id.split(":")[1]}"]` : `.ed-row[data-id="${id}"]`);
  if (!el) return;
  const t = document.createElement("div");
  if (id.includes(":")) { const r = mcache.get(id); el.querySelector(".ed-row-name").textContent = r.name; const s = [r._brand, year(r)].filter(Boolean).join(" · "); const sub = el.querySelector(".ed-row-sub"); if (sub) sub.textContent = s; return; }
  t.innerHTML = row(items.get(id)); el.replaceWith(t.firstElementChild);
}

/* ---------- Recut: cut a photo out again, from the original if we have it; see old and new side by side, pick one ---------- */
let recutting = null;
// "Earlier cuts": go back to a cut that was there before a recut. Collection: the refined cut (the strong model's) or
// the original photo. Museum: every earlier file of this photo (none are ever deleted), newest first.
let cutPick = null;
// Admin only: download a photo as it was uploaded, before any cut-out (collection), or the museum's photo file,
// so it can be cut by hand and put back with Replace.
async function downloadOriginal(id, n) {
  const museum = id.includes(":"), i = museum ? mcache.get(id) : items.get(id); if (!i) return;
  const p = museum ? (n === 1 ? i.image_path : i.image_path_2) : n === 1 ? i.source_path || i.image_path : i.source_path_2 || i.image_path_2;
  if (!p) return;
  const nm = ((museum ? (i.slug || i.name) : (ownerName || "photo") + "-" + (i.name || "photo")) + (n === 2 ? "-photo2" : "")).replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 80);
  try {
    let blob;
    if (isUrl(p)) blob = await (await fetch(p, { cache: "no-store" })).blob();
    else { const { data, error } = await sb.storage.from("uploads").download(p); if (error) throw error; blob = data; }
    const ext = (blob.type.split("/")[1] || String(p).split("?")[0].split(".").pop() || "jpg").replace("jpeg", "jpg");
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nm + "." + ext; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch (e) { say("Couldn't download the original: " + (e.message || e)); }
}
async function openCuts(id, n) {
  recutting = null; cutPick = { id, n, list: null }; draw();
  const museum = id.includes(":"), list = [];
  try {
    if (museum) {
      const [t] = id.split(":"), row = mcache.get(id), base = row.slug || String(row.id), now = n === 1 ? row.image_path : row.image_path_2;
      const { data, error } = await sb.storage.from("photos").list(t, { search: base, limit: 200, sortBy: { column: "created_at", order: "desc" } });
      if (error) throw error;
      const re = new RegExp("^" + base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + (n === 2 ? "-2-" : "-(?!2-)") + "[a-z0-9]+\\.[a-z]+$");
      for (const f of data || []) if (re.test(f.name)) { const url = sb.storage.from("photos").getPublicUrl(`${t}/${f.name}`).data.publicUrl; if (url !== now) list.push({ label: new Date(f.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" }) + ", " + new Date(f.created_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }), url, set: url }); }
    } else {
      const i = items.get(id), rc = recut(i);
      if (rc && !usesRefined(i)) list.push({ label: "Refined cut (the strong cut-out)", url: cutUrl(rc), refined: true });
      if (i.source_path && i.source_path !== i.image_path) { let u = src(i.source_path); if (!u) { const s2 = await sb.storage.from("uploads").createSignedUrl(i.source_path, 3600); if (!s2.error) { u = s2.data.signedUrl; urls.set(i.source_path, u); } } if (u) list.push({ label: "Original photo (not cut out)", url: u, set: i.source_path }); }
    }
  } catch (e) { say("Couldn't load the earlier cuts: " + (e.message || e)); }
  if (cutPick?.id === id) { cutPick.list = list; draw(); }
}
function cutsBox() {
  const p = cutPick;
  return `<div class="ed-recut"><p class="ed-hint">${p.list ? (p.list.length ? "Pick one to put it back. Undo works." : "No earlier cuts for this photo.") : "Looking for earlier cuts…"}</p>
    ${p.list?.length ? `<div class="ed-recut-pair">${p.list.map((c, k) => `<figure><div><img src="${esc(c.url)}" alt=""></div><figcaption>${esc(c.label)}</figcaption><button type="button" class="ed-pill dark" data-act="cuts-use" data-cut="${k}" style="margin-top:6px">Use this</button></figure>`).join("")}</div>` : ""}
    <div class="ed-recut-acts"><button type="button" class="ed-pill" data-act="cuts-close">Close</button></div></div>`;
}
function useCut(k) {
  const p = cutPick, c = p?.list?.[k]; if (!c) return;
  cutPick = null;
  if (p.id.includes(":")) change(p.id, "Put back an earlier photo", (x) => { const o = mcache.get(x); if (p.n === 1) o.image_path = c.set; else o.image_path_2 = c.set; });
  else if (c.refined) change(p.id, "Back to the refined cut", (x) => { const o = items.get(x); o.details = { ...(o.details || {}), cut: "refined" }; });
  else change(p.id, "Back to the original photo", (x) => { const o = items.get(x); o.image_path = c.set; o.details = { ...(o.details || {}), cut: "quick" }; });
  draw();
}
const RECUT_LEVELS = [["strong", "Recut", "The strong cut-out, the same one a new photo gets. Takes a few minutes; you can leave this page and come back"], ["deck", "Trim to the deck", "Cuts off anything sticking out past the deck's sides (a truck peeking out, a finger). Decks only; leaves setups alone"]];   // the old "Detailed recut" (level 3) was slow and worse: off the menu, still in photo.js
const recutIsDeck = (id) => (id.includes(":") ? id.split(":")[0] : items.get(id)?.section) === "decks";
const recutLevels = (id) => RECUT_LEVELS.filter(([l]) => l !== "deck" || recutIsDeck(id));   // { id, n, busy, old, cut: { blob, ext, type, preview } }
/* ---------- strong recut: the same strong cut-out a new photo gets, done on GitHub's computers (a few minutes) ----------
   The request is saved in recut_jobs, so it carries on if you leave the page; when you come back to the item it is waiting
   there, old and new side by side. Nothing changes until "Use it". */
const JOB_BASE = "https://raw.githubusercontent.com/ryanstewart2722/Fb-Collection/main/";
const jobs = new Map();   // "id|n" -> { jid, id, n, state: "waiting" | "ready" | "failed", created, quick, strong, traced, best, pick }
let jobTimer = null;
async function loadJobs() {
  if (!me) return;
  try {
    const { data, error } = await sb.from("recut_jobs").select("id,item_id,photo,created_at").eq("status", "waiting").gte("created_at", new Date(Date.now() - 3 * 864e5).toISOString());
    if (error) return;
    for (const j of data || []) if (!jobs.has(j.item_id + "|" + j.photo)) jobs.set(j.item_id + "|" + j.photo, { jid: j.id, id: j.item_id, n: j.photo, state: "waiting", created: Date.parse(j.created_at) });
    if (jobs.size) { await checkJobs(); pollJobs(); }
  } catch { /* no recut requests */ }
}
function pollJobs() { if (!jobTimer) jobTimer = setInterval(checkJobs, 15000); }
async function checkJobs() {
  const wait = [...jobs.values()].filter((j) => j.state === "waiting" && j.jid);
  if (!wait.length) { clearInterval(jobTimer); jobTimer = null; return; }
  let changed = false;
  for (const j of wait) {
    try {
      const r = await fetch(`${JOB_BASE}user-cuts/jobs/${j.jid}.json?t=${Date.now()}`, { cache: "no-store" });
      if (!r.ok) continue;
      const res = await r.json(), t = Date.now();
      j.state = res.ok ? "ready" : "failed"; j.why = res.why;
      if (res.file) j.strong = `${JOB_BASE}${res.file}?t=${t}`;
      if (res.traced) j.traced = `${JOB_BASE}${res.traced}?t=${t}`;
      j.best = res.best || (j.traced ? "traced" : j.strong ? "strong" : j.quick ? "quick" : null);
      if (!j.touched) j.pick = j.best || j.pick;
      changed = true;
      say(res.ok ? `Recut ready: ${jobName(j.id)}` : `The strong recut didn't work: ${jobName(j.id)}`);
    } catch { /* try again next time */ }
  }
  if (changed) draw();
}
const jobName = (id) => { const i = id.includes(":") ? mcache.get(id) : items.get(id); return i?.name || "a photo"; };
const jobSrc = (id, n) => { const museum = id.includes(":"), i = museum ? mcache.get(id) : items.get(id); if (!i) return null; return museum ? (n === 1 ? i.image_path : i.image_path_2) : n === 1 ? i.source_path || i.image_path : i.source_path_2 || i.image_path_2; };
// Recut: three cut-outs side by side. Quick (in this browser, seconds), Strong and Traced (on GitHub, a few minutes, carries on if you leave).
// The best one is picked for you; tap another to choose it instead. Nothing changes until "Use it".
async function origBlob(from) {
  let url = isUrl(from) ? from : urls.get(from);
  if (!url) { const s2 = await sb.storage.from("uploads").createSignedUrl(from, 600); if (s2.error) throw s2.error; url = s2.data.signedUrl; }
  const blob = await (await fetch(url, { cache: "no-store" })).blob();
  if (/gif/i.test(blob.type)) throw new Error("GIFs can't be recut.");
  return blob;
}
// cropped: a photo cropped with "Crop" (the original otherwise); it is saved in your own uploads folder so the GitHub job can cut it too
async function recutAll(id, n, cropped) {
  const museum = id.includes(":"), i = museum ? mcache.get(id) : items.get(id), from = jobSrc(id, n); if (!i || !from) return;
  recutting = null; cutPick = null;
  const key = id + "|" + n, old = jobs.get(key);
  if (old?.jid && old.state === "waiting" && !cropped) return draw();   // already on its way
  if (old) await closeJob(id, n, "dismissed");
  const j = { id, n, state: "waiting", created: Date.now(), quickBusy: true, cropped: !!cropped };
  jobs.set(key, j); draw();
  try {
    let srcPath = from;
    if (cropped) {
      srcPath = `${me}/crop-${crypto.randomUUID()}.jpg`;
      const up = await sb.storage.from("uploads").upload(srcPath, cropped, { contentType: "image/jpeg" });
      if (up.error) throw up.error;
    }
    const { data, error } = await sb.from("recut_jobs").insert({ item_id: id, photo: n, section: museum ? id.split(":")[0] : i.section, src: srcPath }).select("id,created_at").single();
    if (error) throw error;
    j.jid = data.id; j.created = Date.parse(data.created_at); pollJobs();
  } catch (e) { j.noStrong = e.message || String(e); }
  try {   // the quick cut, from the original (or cropped) photo
    const blob = cropped || await origBlob(from);
    const cutBlob = await window.momsRecut(blob, 1);
    if (cutBlob) { const prepared = await window.momsPreparePhoto(new File([cutBlob], "recut.png", { type: "image/png" }), museum ? id.split(":")[0] : i.section, { recut: true }); j.quick = { ...prepared, preview: URL.createObjectURL(prepared.blob) }; if (!j.pick) j.pick = "quick"; }
  } catch (e) { console.warn("quick recut:", e); /* the quick one is optional */ }
  j.quickBusy = false;
  if (!j.jid && !j.quick) { jobs.delete(key); say("Couldn't recut that photo." + (j.noStrong ? " " + j.noStrong : "")); }
  draw();
}
// Crop: the original photo with a box over it; drag its four corners (or the box) so only this board is inside, then Recut.
// For a photo where another board touches this one: the cut-out programs can't tell two touching boards apart.
let cropping = null;   // { id, n, url, box: [left, top, right, bottom] as 0..1 }
async function openCrop(id, n) {
  const from = jobSrc(id, n); if (!from) return;
  try {
    const blob = await origBlob(from);
    if (cropping?.url) URL.revokeObjectURL(cropping.url);
    cropping = { id, n, url: URL.createObjectURL(blob), box: [0.03, 0.03, 0.97, 0.97] };
    draw();
  } catch (e) { say("Couldn't open the photo: " + (e.message || e)); }
}
function cropBox(id) {
  if (!cropping || cropping.id !== id) return "";
  const [l, t, r, b] = cropping.box, pct = (v) => (v * 100).toFixed(2) + "%";
  return `<div class="ed-recut ed-crop" data-crop="${esc(id)}|${cropping.n}">
    <p class="ed-hint" style="margin:0 0 8px">Drag the corners so only this board is inside the box, then Recut. Use it when another board or hand touches this one.</p>
    <div class="ed-crop-stage"><img src="${esc(cropping.url)}" alt="" draggable="false"><div class="ed-crop-box" style="left:${pct(l)};top:${pct(t)};width:${pct(r - l)};height:${pct(b - t)}"><i data-c="nw"></i><i data-c="ne"></i><i data-c="sw"></i><i data-c="se"></i></div></div>
    <div class="ed-recut-acts"><button type="button" class="ed-pill dark" data-act="crop-go">Recut</button><button type="button" class="ed-pill" data-act="crop-close">Cancel</button></div></div>`;
}
function cropDrag(e) {
  const box = e.target.closest(".ed-crop-box"); if (!box || !cropping) return;
  const stage = box.parentElement, c = e.target.dataset.c || "move", r0 = stage.getBoundingClientRect(), start = [e.clientX, e.clientY], b0 = cropping.box.slice(), min = 0.05;
  e.preventDefault(); box.setPointerCapture?.(e.pointerId);
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const move = (ev) => {
    const dx = (ev.clientX - start[0]) / r0.width, dy = (ev.clientY - start[1]) / r0.height, b = b0.slice();
    if (c === "move") { const w = b0[2] - b0[0], h = b0[3] - b0[1]; b[0] = Math.min(1 - w, clamp(b0[0] + dx)); b[1] = Math.min(1 - h, clamp(b0[1] + dy)); b[2] = b[0] + w; b[3] = b[1] + h; }
    else {
      if (c.includes("w")) b[0] = Math.min(b0[2] - min, clamp(b0[0] + dx));
      if (c.includes("e")) b[2] = Math.max(b0[0] + min, clamp(b0[2] + dx));
      if (c.includes("n")) b[1] = Math.min(b0[3] - min, clamp(b0[1] + dy));
      if (c.includes("s")) b[3] = Math.max(b0[1] + min, clamp(b0[3] + dy));
    }
    cropping.box = b;
    Object.assign(box.style, { left: b[0] * 100 + "%", top: b[1] * 100 + "%", width: (b[2] - b[0]) * 100 + "%", height: (b[3] - b[1]) * 100 + "%" });
  };
  const up = () => { box.removeEventListener("pointermove", move); box.removeEventListener("pointerup", up); box.removeEventListener("pointercancel", up); };
  box.addEventListener("pointermove", move); box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
}
document.addEventListener("change", (e) => { if (e.target.id === "skip-cut") localStorage.setItem("moms-skip-cut", e.target.checked ? "1" : "0"); });
document.addEventListener("pointerdown", (e) => { if (e.target.closest?.(".ed-crop-box")) cropDrag(e); });
async function cropGo() {
  const c = cropping; if (!c) return;
  const img = new Image(); img.src = c.url; await img.decode();
  const [l, t, r, b] = c.box, W = img.naturalWidth, H = img.naturalHeight, x = Math.round(l * W), y = Math.round(t * H), w = Math.round((r - l) * W), h = Math.round((b - t) * H);
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(img, x, y, w, h, 0, 0, w, h);
  const blob = await new Promise((res) => cv.toBlob(res, "image/jpeg", 0.93));
  URL.revokeObjectURL(c.url); cropping = null;
  return recutAll(c.id, c.n, blob);
}
function jobBox(id) {
  return [1, 2].map((n) => {
    const j = jobs.get(id + "|" + n); if (!j) return "";
    const k = `data-job="${esc(id)}|${n}"`, which = n === 2 ? "second photo" : "photo";
    const i = id.includes(":") ? mcache.get(id) : items.get(id), now = id.includes(":") ? (n === 1 ? i?.image_path : i?.image_path_2) : n === 1 ? (i ? photo1(i) : "") : src(i?.image_path_2);
    const mins = Math.max(0, Math.round((Date.now() - j.created) / 60000)), later = j.state === "waiting" && (j.jid || !j.noStrong);   // still starting counts as on its way
    const fig = (kind, label, url, wait) => `<figure class="ed-cut${j.pick === kind ? " on" : ""}"${url ? ` data-act="job-pick" data-kind="${kind}"` : ""}><div>${url ? `<img src="${esc(url)}" alt="">` : `<span class="ed-hint" style="margin:auto;padding:8px;text-align:center">${esc(wait)}</span>`}</div><figcaption>${label}${j.best === kind && url ? " · best" : ""}</figcaption></figure>`;
    const failed = j.state === "failed" && !j.quick;
    return `<div class="ed-recut" ${k}>
      <p class="ed-hint" style="margin:0 0 8px">${failed ? `The recut of this ${which} didn't work (${esc(j.why || "no clear subject")}). Nothing changed.` : later ? `Recutting this ${which}${j.cropped ? " (cropped)" : ""}: ${j.quickBusy ? "the quick one takes a few seconds, " : j.quick ? "the quick one is ready now, " : ""}the strong and traced ones take about 3 to 6 minutes (started ${mins ? mins + " min ago" : "just now"}). You can leave this page; they'll be here when you come back to this item.` : `Pick the one you like (the best one is picked for you), then Use it. Nothing changes until then.`}</p>
      ${failed ? "" : `<div class="ed-recut-quad">${fig("now", "Now", now, "")}${fig("quick", "Quick", j.quick?.preview, j.quickBusy ? "Cutting…" : "No quick cut")}${fig("strong", "Strong", j.strong, j.noStrong ? "Couldn't start" : later ? "On its way…" : "Didn't work")}${fig("traced", "Traced", j.traced, j.noStrong ? "Couldn't start" : later ? "On its way…" : "Didn't work")}</div>`}
      <div class="ed-recut-acts">${failed ? "" : `<button type="button" class="ed-pill dark" data-act="job-use"${!j.pick || j.pick === "now" ? " disabled" : ""}>Use it</button>`}<button type="button" class="ed-pill" data-act="job-close">${failed ? "OK" : later ? "Cancel" : "Keep old"}</button><button type="button" class="ed-pill" data-act="crop" data-n="${n}">Crop</button>${recutIsDeck(id) ? `<button type="button" class="ed-pill" data-act="job-deck">Trim to the deck</button>` : ""}${admin ? `<button type="button" class="ed-pill" data-act="dl" data-n="${n}">Download original</button>` : ""}</div></div>`;
  }).join("");
}
async function closeJob(id, n, status) {
  const j = jobs.get(id + "|" + n); if (!j) return;
  jobs.delete(id + "|" + n); if (j.quick) URL.revokeObjectURL(j.quick.preview); draw();
  if (j.jid) try { await sb.from("recut_jobs").update({ status }).eq("id", j.jid); } catch { /* it expires on its own */ }
}
async function useJob(id, n) {
  const j = jobs.get(id + "|" + n); if (!j || !j.pick || j.pick === "now") return;
  const museum = id.includes(":"), i = museum ? mcache.get(id) : items.get(id); if (!i) return;
  try {
    let cut;
    if (j.pick === "quick") cut = { ...j.quick, preview: URL.createObjectURL(j.quick.blob) };
    else {
      const blob = await (await fetch(j[j.pick], { cache: "no-store" })).blob();
      const prepared = await window.momsPreparePhoto(new File([blob], "recut.webp", { type: blob.type || "image/webp" }), museum ? id.split(":")[0] : i.section, { recut: true });
      cut = { ...prepared, preview: URL.createObjectURL(prepared.blob) };
    }
    recutting = { id, n, level: j.pick, busy: false, old: "", cut };
    await closeJob(id, n, "used");
    await useRecut();
  } catch (e) { say("Couldn't use the recut: " + (e.message || e)); }
}
function recutBox() {
  const r = recutting;
  if (r.choose) return `<div class="ed-recut"><p class="ed-hint" style="margin:0 0 8px">Pick a recut. You see old and new side by side before anything changes.</p>
    <div class="ed-recut-levels">${recutLevels(r.id).map(([l, name, note]) => `<button type="button" data-act="recut-go" data-level="${l}"><b>${name}</b><span>${note}</span></button>`).join("")}</div>
    <div class="ed-recut-acts"><button type="button" class="ed-pill" data-act="recut-keep">Cancel</button></div></div>`;
  return `<div class="ed-recut">${r.busy ? `<p class="ed-hint" data-recut-step>${esc(r.step || "Recutting… the first one can take a few seconds.")}</p>` : `
    <div class="ed-recut-pair"><figure><div><img src="${esc(r.old)}" alt=""></div><figcaption>Now</figcaption></figure><figure><div><img src="${esc(r.cut.preview)}" alt=""></div><figcaption>Recut</figcaption></figure></div>
    <div class="ed-recut-acts"><button type="button" class="ed-pill dark" data-act="recut-use">Use recut</button><button type="button" class="ed-pill" data-act="recut-keep">Keep old</button>${(() => { const ls = recutLevels(r.id), k = ls.findIndex(([l]) => l === r.level), nx = k >= 0 ? ls[k + 1] : null; return nx ? `<button type="button" class="ed-pill" data-act="recut-go" data-level="${nx[0]}">Try ${esc(nx[1].toLowerCase())}</button>` : ""; })()}</div>`}</div>`;
}
async function startRecut(id, n, level) {
  const museum = id.includes(":"), i = museum ? mcache.get(id) : items.get(id); if (!i) return;   // a museum entry ("decks:12") or a collection item
  const from = museum ? (n === 1 ? i.image_path : i.image_path_2) : n === 1 ? i.source_path || i.image_path : i.source_path_2 || i.image_path_2;
  const old = museum ? from : n === 1 ? photo1(i) : src(i.image_path_2);
  if (!from) return;
  recutting = { id, n, level, busy: true, old }; draw();
  const step = (lv, k, of) => { if (recutting?.id !== id) return; recutting.step = lv === "deck" ? "Trimming to the deck's sides…" : lv === 3 ? `Detailed recut: tracing the outline, part ${k} of ${of}…` : lv === 2 ? "Zooming in on it and cutting again…" : "Cutting it out…"; const el = root.querySelector("[data-recut-step]"); if (el) el.textContent = recutting.step; };
  try {
    let url = isUrl(from) ? from : urls.get(from);
    if (!url) { const s2 = await sb.storage.from("uploads").createSignedUrl(from, 600); if (s2.error) throw s2.error; url = s2.data.signedUrl; }
    const blob = await (await fetch(url, { cache: "no-store" })).blob();
    if (/gif/i.test(blob.type)) throw new Error("GIFs can't be recut.");
    const cutBlob = await window.momsRecut(blob, level, step);
    if (!cutBlob) { recutting = null; draw(); return say(level === "deck" ? "Couldn't trim that one: something sticks out too far (wheels on a setup?) or it isn't standing up. Nothing changed." : "Couldn't find one clear thing to cut out in that photo. Nothing changed."); }
    const prepared = await window.momsPreparePhoto(new File([cutBlob], "recut.png", { type: "image/png" }), museum ? id.split(":")[0] : i.section, { recut: true });
    if (recutting?.id !== id) return;
    recutting = { id, n, level, busy: false, old, cut: { ...prepared, preview: URL.createObjectURL(prepared.blob) } };
    draw();
  } catch (e) { recutting = null; draw(); say("Couldn't recut that photo: " + (e.message || e)); }
}
/* ---------- museum photos: replace, rotate, remove (the old file is always kept; Undo puts it back) ---------- */
async function museumPhoto(key, n, blob, label, prepared) {
  const row = mcache.get(key); if (!row) return;
  say(label === "Rotated the photo" ? "Rotating…" : "Saving the photo…");
  try {
    const p = prepared || await window.momsPreparePhoto(blob instanceof File ? blob : new File([blob], "photo.png", { type: blob.type || "image/png" }), key.split(":")[0]);
    const path = `${key.split(":")[0]}/${row.slug || row.id}${n === 2 ? "-2" : ""}-${Date.now().toString(36)}.${p.ext}`;
    must(await sb.storage.from("photos").upload(path, p.blob, { contentType: p.type || "image/png", cacheControl: "31536000" }));
    const url = sb.storage.from("photos").getPublicUrl(path).data.publicUrl;
    change(key, label, (x) => { const o = mcache.get(x); if (n === 1) o.image_path = url; else o.image_path_2 = url; });
    draw();
  } catch (e) { say("Couldn't save the photo: " + (e.message || e)); }
}
async function rotateMuseumPhoto(key, n) {
  const row = mcache.get(key), u = row && (n === 1 ? row.image_path : row.image_path_2); if (!u) return;
  say("Rotating…");
  try {
    const bmp = await createImageBitmap(await (await fetch(u, { cache: "no-store" })).blob());
    const c = document.createElement("canvas"); c.width = bmp.height; c.height = bmp.width;
    const x = c.getContext("2d"); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(bmp, 0, 0);   // a quarter turn clockwise
    let blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.92)), ext = "webp";
    if (!blob || blob.type !== "image/webp") { blob = await new Promise((r) => c.toBlob(r, "image/png")); ext = "png"; }
    await museumPhoto(key, n, blob, "Rotated the photo", { blob, ext, type: blob.type });   // turned as it is: no re-cut
  } catch (e) { say("Couldn't rotate that photo: " + (e.message || e)); }
}
async function useRecut() {
  const r = recutting; if (!r?.cut) return;
  recutting = null; draw(); say("Saving the recut…");
  try {
    if (r.id.includes(":")) {   // museum: a new file in the museum's photos; the old file is kept (Undo puts it back)
      const [t] = r.id.split(":"), row = mcache.get(r.id);
      const path = `${t}/${row.slug || row.id}${r.n === 2 ? "-2" : ""}-${Date.now().toString(36)}.${r.cut.ext}`;
      must(await sb.storage.from("photos").upload(path, r.cut.blob, { contentType: r.cut.type || "image/png", cacheControl: "31536000" }));
      const url = sb.storage.from("photos").getPublicUrl(path).data.publicUrl;
      change(r.id, "Recut", (x) => { const o = mcache.get(x); if (r.n === 1) o.image_path = url; else o.image_path_2 = url; });
      return draw();
    }
    const path = `${me}/${crypto.randomUUID()}.${r.cut.ext}`;
    must(await sb.storage.from("uploads").upload(path, r.cut.blob, { contentType: r.cut.type || "image/png", cacheControl: "3600" }));
    urls.set(path, r.cut.preview);
    // the original photo stays as the source; "quick" means: show this picture, not an automatic re-cut
    change(r.id, "Recut", (x) => { const o = items.get(x); if (r.n === 1) { o.source_path ||= o.image_path; o.image_path = path; o.details = { ...(o.details || {}), cut: "quick" }; } else { o.source_path_2 ||= o.image_path_2; o.image_path_2 = path; } });
    draw();
  } catch (e) { say("Couldn't save the recut: " + (e.message || e)); }
}

/* ---------- photos (collection) ---------- */
async function upload(file, section) {
  const p = await window.momsPreparePhoto(file, section), id = crypto.randomUUID();
  const image_path = `${me}/${id}.${p.ext}`;
  must(await sb.storage.from("uploads").upload(image_path, p.blob, { contentType: p.type, cacheControl: "3600" }));
  let source_path = null;
  if (p.source) { const sp = `${me}/${id}-src.jpg`, u2 = await sb.storage.from("uploads").upload(sp, p.source, { contentType: "image/jpeg", cacheControl: "3600" }); if (!u2.error) source_path = sp; }
  else if (!p.cut) source_path = image_path;
  urls.set(image_path, URL.createObjectURL(p.blob));
  return { image_path, source_path };
}
async function putPhoto(id, n, file) {
  if (!file || !file.type.startsWith("image/")) return;
  const box = root.querySelector(`.ed-photo[data-photo="${n}"]`);
  if (box) box.innerHTML = `<span>Cutting out…</span>`;
  say("Cutting out the photo…");
  try {
    const up = await upload(file, items.get(id).section);
    change(id, n === 1 ? "New photo" : "New second photo", (x) => { const r = items.get(x);
      if (n === 1) { r.image_path = up.image_path; r.source_path = up.source_path; if (r.details?.cut) { r.details = { ...r.details }; delete r.details.cut; } }
      else { r.image_path_2 = up.image_path; r.source_path_2 = up.source_path; }
      if (r.details?.photo_stale) { r.details = { ...r.details }; delete r.details.photo_stale; } });
    draw();
  } catch (e) { say("Couldn't add the photo: " + (e.message || e)); draw(); }
}

/* ---------- adding: what is it? is it in the museum? (it fills itself in and links), or add it yourself ---------- */
const FIND_IN = { setups: "decks", decks: "decks", trucks: "trucks", wheels: "wheels", obstacles: "obstacles", misc: "misc" };   // a setup starts from its deck
function addPane() {
  const a = adding, back = `<button type="button" class="ed-pill ed-addback" data-act="${a.step === "type" ? "cancel-add" : "add"}">‹ ${a.step === "type" ? "Cancel" : "Back"}</button>`;
  if (a.step === "type") return `<div class="ed-panel-head ed-form-head" style="padding:14px 0 6px">${back}</div><div class="ed-form ed-addpane">
      <p class="ed-name" style="margin:0">Add to your collection</p><p class="ed-hint">What is it?</p>
      <div class="ed-kinds">${ORDER.map((s) => `<button type="button" data-addkind="${s}">${SEC[s][0]}</button>`).join("")}</div></div>`;
  const k = SEC[a.sec][0].toLowerCase().replace(/\.$/, ""), t = FIND_IN[a.sec];
  if (a.step === "own") return `<div class="ed-panel-head ed-form-head" style="padding:14px 0 6px">${back}</div><div class="ed-form ed-addpane">
      <p class="ed-name" style="margin:0">Add it yourself</p><p class="ed-hint">Give it a name. You can add the photo and the rest next.</p>
      <input class="ed-in" data-addname value="${esc(a.name || a.q || "")}" placeholder="Name, with its color (e.g. Strings, Blue)" autocomplete="off" autocapitalize="words">
      <button type="button" class="ed-pill dark" data-act="addown" style="margin-top:12px">Add ${esc(k)}</button></div>`;
  return `<div class="ed-panel-head ed-form-head" style="padding:14px 0 6px">${back}</div><div class="ed-form ed-addpane">
      <p class="ed-name" style="margin:0">Is it in the museum?</p>
      <p class="ed-hint">${a.sec === "setups" ? "Find its deck. The name, brand, mold and size fill in, and it shows under “In Use” on that deck's page. You can link the trucks and wheels next." : `Find the ${esc(k)}. Its details fill in for you, and it shows under “In Use” on that page.`}</p>
      <input class="ed-in" type="search" data-addq value="${esc(a.q)}" placeholder="A name, brand, color or size" autocomplete="off">
      <div class="ed-find-res ed-add-res">${addResults()}</div>
      <button type="button" class="ed-pill ed-lkadd" data-act="addownstep" style="margin-top:12px">It's not in the museum: add it myself</button></div>`;
}
function addResults() {
  const a = adding;
  if (!a.q.trim()) return `<p class="ed-hint">Type a few words: a name, brand, color or size.</p>`;
  if (!a.res) return `<p class="ed-hint">Looking…</p>`;
  if (!a.res.length) return `<p class="ed-hint">Nothing matched. Try fewer words, or add it yourself below.</p>`;
  const mine = new Set([...links.values()].flat().map((l) => l.museum_type + ":" + l.museum_id));
  let close = false;
  return a.res.slice(0, 24).map(({ t, r, close: c }) => (c && !close ? (close = true, `<p class="ed-group">Close, but not exact</p>`) : "")
    + `<div class="ed-lk">${lkThumb(r.image_path)}<span class="ed-lk-txt"><b>${esc(museumName(t, r))}</b><span>${esc(museumInfo(t, r))}${mine.has(t + ":" + r.id) ? " · <em>you have this already</em>" : ""}</span></span><button type="button" class="ed-pill dark" data-act="addpick" data-t="${t}" data-mid="${r.id}">This is it</button></div>`).join("");
}
let addSeq = 0, addTimer;
async function runAddFind() {
  const a = adding, n = ++addSeq;
  if (!a || a.step !== "find" || !a.q.trim()) return;
  let res = [];
  try { res = await searchMuseum(FIND_IN[a.sec], a.q); } catch (e) { console.error(e); }
  if (n !== addSeq || adding !== a) return;
  a.res = res;
  const box = root.querySelector(".ed-add-res"); if (box) box.innerHTML = addResults();
}
// the item's details, read from the museum entry (names without the brand, with the color: the site's naming rules)
function fromMuseum(section, t, r) {
  const brand = r.brands?.name || brandName(r.brand_id), collab = brandName((r.extra_brand_ids || [])[0]);
  const yr = r.release_date ? String(r.release_date).slice(0, 4) : "";
  const mold = [].concat(r.molds || [])[0] || "";
  let name = t === "decks" ? momsDeckName(r) : r.name;
  if (brand && name.toLowerCase().startsWith(brand.toLowerCase() + " ")) name = name.slice(brand.length + 1);
  if (r.color && !name.toLowerCase().includes(String(r.color).toLowerCase())) name += ", " + r.color;
  const d = {}, put = (k, v) => { if (v) d[k] = String(v); };
  if (section === "setups") { put("maker", brand); put("collab", collab); put("deck_mold", mold); put("deck_size", r.size); put("deck_shape", r.shape); put("year", yr); }
  else { put("maker", brand); put("collab", collab); put("color", r.color); put("year", yr);
    if (section === "decks") { put("mold", mold); put("size", r.size); put("shape", r.shape); put("made_in", r.made_in); put("graphic", r.graphic); }
    if (section === "trucks" || section === "obstacles" || section === "misc") put("size", r.size);
    if (section === "wheels") { put("material", r.material); put("duro", r.duro); }
    if (section === "obstacles" || section === "misc") put("material", r.material); }
  return { name: name.slice(0, 120), details: d };
}
async function addItem(section, from) {
  adding = false;
  const position = sorted(section).reduce((m, i) => Math.max(m, i.position || 0), 0) + 1;
  try {
    const r = must(await sb.from("collection_items").insert({ section, name: from?.name || "New " + SEC[section][0].toLowerCase(), details: from?.details || {}, position }).select());
    const row = r.data[0];
    items.set(row.id, row); links.set(row.id, []); saved.set(row.id, structuredClone(row));
    if (from?.link) {   // linked to the museum entry it came from (it shows under that page's "In Use" once approved)
      const l = await sb.from("collection_item_links").insert({ item_id: row.id, museum_type: from.link.t, museum_id: from.link.id }).select("link_status").maybeSingle();
      if (!l.error) links.set(row.id, [{ museum_type: from.link.t, museum_id: from.link.id, link_status: l.data?.link_status || "pending" }]);
      mlinked.delete(row.id);
    }
    openId = row.id; sec = sec === "all" ? "all" : section;
    undos.push({ label: "Added", mode: "collection", t: Date.now(), before: [[row.id, null]] });
    draw();
    if (from) { root.querySelector('.ed-photo[data-photo="1"]')?.classList.add("ed-wants"); say(from.link ? "Added and linked to the museum. Now add your own photo." : "Added. Now add a photo.", true); }
    else { const n = root.querySelector('.ed-form [data-f="name"]'); n?.focus(); n?.select(); say("Added. Give it a name, and add a photo.", true); }
  } catch (e) { say("Couldn't add: " + e.message); }
}
async function removeItem(id) {
  const i = items.get(id);
  if (!confirm(`Remove “${i.name}” from your collection? You can press Undo straight after.`)) return;
  const was = snap(id);
  try {
    const r = must(await sb.from("collection_items").delete().eq("id", id).select("id"));
    if (!r.data?.length) throw new Error("Not allowed to remove that.");
    items.delete(id); links.delete(id); openId = null;
    undos.push({ label: "Removed", mode: "collection", t: Date.now(), restore: was, before: [] });
    draw(); say("Removed", true);
  } catch (e) { say("Couldn't remove: " + e.message); }
}
async function restore(was) {   // Undo after Remove: it comes back as it was (with a new id)
  const f = Object.fromEntries(COLS.map((k) => [k, was.row[k] ?? null]));
  const r = must(await sb.from("collection_items").insert(f).select());
  const row = r.data[0]; items.set(row.id, row); links.set(row.id, []); saved.set(row.id, structuredClone(row));
  if (was.links.length) { links.set(row.id, was.links); await relink(row.id); }
  openId = row.id; draw(); say("Brought back");
}

/* ---------- moving things in the list (mouse, or press and hold on a phone) ---------- */
let drag = null, noClick = false;
root.addEventListener("pointerdown", (e) => {
  const el = e.target.closest(".ed-row[data-id], .ed-row[data-day]");
  if (!el || e.button || (el.dataset.id && owner !== me && !admin)) return;
  if (e.pointerType === "mouse") e.preventDefault();
  const d = (drag = { el, id: el.dataset.id || el.dataset.mid, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, live: false, mouse: e.pointerType === "mouse" });
  if (!d.mouse) d.hold = setTimeout(() => drag === d && lift(), 380);
});
function lift() {
  drag.live = true;
  const g = drag.el.cloneNode(true); g.classList.add("ed-ghost"); g.classList.remove("on");
  document.body.append(g); drag.ghost = g; drag.el.classList.add("lifting");
  navigator.vibrate?.(10); moveGhost();
}
function moveGhost() {
  drag.ghost.style.transform = `translate(${drag.x - 30}px, ${drag.y - 24}px)`;
  root.querySelectorAll(".before, .after").forEach((x) => x.classList.remove("before", "after"));
  const t = dropTarget(); t?.el.classList.add(t.side);
}
function dropTarget() {
  const over = document.elementFromPoint(drag.x, drag.y)?.closest(".ed-row[data-id], .ed-row[data-day]");
  if (!over || over === drag.el) return null;
  if (drag.el.dataset.day ? over.dataset.day !== drag.el.dataset.day : over.dataset.sec !== drag.el.dataset.sec) return null;
  const r = over.getBoundingClientRect();
  return { el: over, side: drag.y > r.top + r.height / 2 ? "after" : "before" };
}
addEventListener("pointermove", (e) => {
  if (!drag) return;
  drag.x = e.clientX; drag.y = e.clientY;
  if (!drag.live) {
    if (drag.mouse && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) lift();
    else if (!drag.mouse && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 10) { clearTimeout(drag.hold); drag = null; }
    return;
  }
  e.preventDefault(); moveGhost();
}, { passive: false });
document.addEventListener("touchmove", (e) => { if (drag?.live) e.preventDefault(); }, { passive: false });
function endDrag() {
  if (!drag) return;
  const d = drag; clearTimeout(d.hold); drag = null;
  if (!d.live) return;
  const t = (drag = d, dropTarget()); drag = null;
  d.ghost.remove(); d.el.classList.remove("lifting"); root.querySelectorAll(".before, .after").forEach((x) => x.classList.remove("before", "after"));
  noClick = true; setTimeout(() => (noClick = false), 60);
  if (!t && d.el.dataset.day) return say("Only decks released the same day can be put in order. To move it further, change its release date.");
  if (!t) return;
  if (d.el.dataset.day) {   // museum decks of one day: biggest first, sort_rank 10, 20, 30… counted from the bottom
    const day = mrows.filter((r) => (r.release_date || "none") === d.el.dataset.day).map((r) => String(r.id)).filter((x) => x !== d.id);
    let at = day.indexOf(t.el.dataset.mid); if (t.side === "after") at++;
    day.splice(at, 0, d.id);
    const rank = (x) => (day.length - day.indexOf(x)) * 10, keys = day.filter((x) => mcache.get(mtype + ":" + x).sort_rank !== rank(x)).map((x) => mtype + ":" + x);
    if (!keys.length) return;
    change(keys, "Moved", (k) => { mcache.get(k).sort_rank = rank(k.split(":")[1]); });
    sortDays();
    return draw();
  }
  const s = d.el.dataset.sec, list = sorted(s).map((i) => i.id).filter((x) => x !== d.id);
  let at = list.indexOf(t.el.dataset.id); if (t.side === "after") at++;
  list.splice(at, 0, d.id);
  const moved = list.filter((x, n) => items.get(x).position !== n + 1);
  if (!moved.length) return;
  change(moved, "Moved", (x) => { items.get(x).position = list.indexOf(x) + 1; });
  draw();
}
addEventListener("pointerup", endDrag); addEventListener("pointercancel", endDrag);
document.addEventListener("contextmenu", (e) => { if (e.target.closest(".ed-row")) e.preventDefault(); });

/* ---------- the drop-down pickers ---------- */
let pickEl = null, pickAct = -1;
function options(kind, typed) {
  const q = norm(typed), list = LISTS[kind] || [];
  if (!q) return list.slice(0, 60);
  const starts = [], has = [];
  list.forEach((v) => { const n = norm(v); if (n.startsWith(q)) starts.push(v); else if (n.includes(q)) has.push(v); });
  return [...starts, ...has].slice(0, 60);
}
function optHtml(kind, typed) {
  const opts = options(kind, typed), t = String(typed || "").trim(), exact = opts.some((o) => norm(o) === norm(t));
  const std = t ? standard(kind, t) : "";
  return opts.map((o, n) => `<div class="ed-opt${n === pickAct ? " act" : ""}" data-opt="${esc(o)}">${esc(o)}</div>`).join("")
    + (t && !exact ? (std !== t ? `<div class="ed-opt" data-opt="${esc(std)}">${esc(std)}<small>same as what you typed</small></div>` : `<div class="ed-opt new" data-opt="${esc(t)}">Add new: <b>${esc(t)}</b></div>`) : "")
    + (!opts.length && !t ? `<div class="ed-opt new">Start typing</div>` : "");
}
// Museum Mold and Size hold several, as a comma list: picking from the list adds one, typing filters on the part after the last comma
const isMulti = (el) => (mode === "museum" || mode === "suggest") && (el.dataset.f === "molds" || el.dataset.f === "size");
const lastPart = (v) => String(v || "").split(",").pop().trim();
function addPick(el, opt) {   // what the box holds after choosing opt from the list
  if (!isMulti(el)) return opt;
  const parts = String(el.value || "").split(",").map((x) => x.trim());
  if (parts.length && !(el._was || "").split(",").map((x) => x.trim()).includes(parts[parts.length - 1])) parts.pop();   // drop the half-typed bit being searched for
  return [...new Set([...parts.filter(Boolean), opt])].join(", ");
}
function multiStd(kind, v) {
  const a = String(v || "").split(",").map((x) => standard(kind, x)).filter(Boolean).filter((x, n, l) => l.indexOf(x) === n);
  if (kind === "size" && a.every((x) => /^\d+(\.\d+)?\s*mm$/i.test(x))) a.sort((p, q) => parseFloat(p) - parseFloat(q));   // sizes smallest first
  return a.join(", ");
}
function withCurrent(kind, now, typed) {   // nothing typed yet: the whole list, with what's chosen now on top
  now = String(now || "").trim();
  if (String(typed || "").trim() || !now) return optHtml(kind, typed);
  return `<div class="ed-opt act" data-opt="${esc(now)}">${esc(now)}<small>chosen now</small></div>` + optHtml(kind, "").replace(`<div class="ed-opt" data-opt="${esc(now)}">${esc(now)}</div>`, "");
}
function openDrop(el) {
  closeDrop();
  pickEl = el; pickAct = -1; el._was = el.value;
  const d = document.createElement("div"); d.className = "ed-drop"; d.innerHTML = isMulti(el) ? optHtml(el.dataset.pick, "") : withCurrent(el.dataset.pick, el.value, "");
  el.parentElement.append(d);
}
function closeDrop() { root.querySelectorAll(".ed-drop").forEach((d) => d.remove()); pickEl = null; }
function commitField(el, v) {
  if (mode === "suggest") { const kind = el.dataset.pick; let x = String(v ?? "").trim(); if (kind && LISTS[kind] && el.dataset.f !== "molds" && el.dataset.f !== "size") x = standard(kind, x); if (el.dataset.f === "molds") x = multiStd("mold", x); if (el.dataset.f === "size") x = multiStd("size", x); if (kind === "color") x = titleColour(x); sug.vals[el.dataset.f] = x; if (el.isConnected) el.value = x; return; }
  const k = el.dataset.f, kind = el.dataset.pick || (k === "year" ? "year" : null);
  const m = el._mode || mode, key = el._for || el.closest("tr[data-key]")?.dataset.key || (m === "museum" ? mopen : openId);
  if (m === "museum" ? !mcache.has(key) : !items.has(key)) return;   // that entry isn't loaded any more: nothing to save to
  const now = mode; mode = m;   // save it as the tab it was typed in (Undo too), then come back
  let out; try { out = m === "museum" ? setMuseumField(key, k, v, kind) : setItemField(key, k, v, kind); } finally { mode = now; }
  if (typeof out === "string" && el.isConnected) el.value = out;
  paintHint();
}
function openSheet(el) {   // phones: a full-screen list with its own search box
  const kind = el.dataset.pick, label = el.closest(".ed-field")?.querySelector("span")?.textContent || "";
  const s = document.createElement("div"); s.className = "ed-sheet";
  s.innerHTML = `<div class="ed-sheet-top"><input class="ed-in" type="search" value="" placeholder="Search or type ${esc(label.toLowerCase())}" autocomplete="off" autocapitalize="words"><button type="button" class="ed-pill" data-sheet="clear" style="background:#f2f2f2">Clear</button><button type="button" class="ed-pill dark" data-sheet="close">Done</button></div><div class="ed-sheet-list"></div>`;
  document.body.append(s);
  const inp = s.querySelector("input"), box = s.querySelector(".ed-sheet-list");
  const multi = isMulti(el); el._was = el.value;
  if (multi && el.value) s.querySelector(".ed-sheet-top").insertAdjacentHTML("afterend", `<p class="ed-hint" style="margin:8px 14px 0">Now: ${esc(el.value)}. Pick one to add it; Clear empties the box.</p>`);
  const paint = () => (box.innerHTML = multi ? optHtml(kind, inp.value) : withCurrent(kind, el.value, inp.value));
  paint(); inp.addEventListener("input", paint);
  const done = (v) => { s.remove(); if (v != null) commitField(el, v); };
  s.addEventListener("click", (e) => {
    const o = e.target.closest("[data-opt]"); if (o) return done(multi ? [...new Set([...String(el.value || "").split(",").map((x) => x.trim()).filter(Boolean), o.dataset.opt])].join(", ") : o.dataset.opt);
    const b = e.target.closest("[data-sheet]")?.dataset.sheet;
    if (b === "clear") return done("");
    if (b === "close") return done(inp.value.trim() ? inp.value : null);
  });
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") done(inp.value.trim() ? inp.value : null); });
  setTimeout(() => inp.focus(), 30);
}

/* ---------- clicks, typing, files ---------- */
root.addEventListener("click", async (e) => {
  if (moreMenu && !e.target.closest(".ed-morewrap")) { moreMenu = false; draw(); if (!e.target.isConnected) return; }
  if (noClick) return e.preventDefault();
  const t = e.target, act = t.closest("[data-act]")?.dataset.act;
  const m = t.closest("[data-mode]")?.dataset.mode;
  const tl = t.closest("[data-tool]")?.dataset.tool;
  if (tl && TOOLS[tl]) { tool = tl; mode = "tool"; moreMenu = false; return draw(); }
  if (act === "toolback" || (m === "museum" && mode === "tool")) { mode = "museum"; tool = ""; if (!mrows.length) { draw(); await loadMuseum(true); } return draw(); }
  const rt = t.closest("[data-rvtab]")?.dataset.rvtab;
  if (rt && rt !== rvTab) { rvTab = rt; if (rt === "edits") sugList = null; return draw(); }
  if (m && m !== mode) { if (mode === "review") countReview(); mode = m; showMore = false; if (mode === "museum" && !mrows.length) { draw(); await loadMuseum(true); } return draw(); }
  const s = t.closest("[data-sec]:not(.ed-row)")?.dataset.sec;
  if (s) { sec = s; return draw(); }
  const mv = t.closest("[data-mview]")?.dataset.mview;
  if (mv && mv !== mview) { mview = mv; try { localStorage.setItem("moms-ed-mview", mv); } catch { /* private mode */ } await loadMuseum(true); return draw(); }
  const ts = t.closest("[data-tsort]")?.dataset.tsort;
  if (ts) { const cur = /^c:([^:]+):([01])$/.exec(msort); msort = `c:${ts}:${cur && cur[1] === ts && cur[2] === "1" ? "0" : "1"}`; await loadMuseum(true); draw(); root.querySelector(".ed-tablecol")?.scrollTo(0, 0); return; }
  if (t.closest("[data-openone]")) { mopen = t.closest("tr").dataset.key; mview = "one"; showMore = false; return draw(); }
  const trow = t.closest("tr[data-key]");
  if (trow && mopen !== trow.dataset.key) { mopen = trow.dataset.key; paintPreview(); }
  const mt = t.closest("[data-mtype]")?.dataset.mtype;
  if (mt) { mtype = mt; mopen = null; await loadMuseum(true); return draw(); }
  const ak = t.closest("[data-addkind]")?.dataset.addkind;
  if (ak) { adding = { step: "find", sec: ak, q: "", res: null }; draw(); return root.querySelector("[data-addq]")?.focus(); }
  const r = t.closest(".ed-row");
  if (r && !act) {
    if (r.dataset.mid) mopen = mtype + ":" + r.dataset.mid; else openId = r.dataset.id;
    iuPerson = ""; iuItems = null; finding = null; adding = false; recutting = null;
    document.body.classList.remove("ed-show-prev");
    if (phone()) history.pushState({ ed: 1 }, "");
    draw(); root.querySelector(".ed-formcol")?.scrollTo(0, 0); if (phone()) scrollTo(0, 0);
    return;
  }
  const ph = t.closest(".ed-photo[data-photo]");
  if (ph && !act) return ph.querySelector("input[type=file]").click();
  const i = openId && items.get(openId);
  switch (act) {
    case "undo": { const u = undos[undos.length - 1]; if (u?.restore) { undos.pop(); return restore(u.restore); } if (u && !u.before.length) undos.pop(); return undo(); }
    case "done": if (saving.size) { e.preventDefault(); say("Saving…"); await Promise.all([...timers.keys()].map((id) => flush(id))); await chain; location.href = t.closest("a").href; } return;
    case "findlink": finding = { id: openId, t: t.closest("[data-act]").dataset.t, q: startText(i, t.closest("[data-act]").dataset.t), res: null }; paintLinks(openId); root.querySelector("[data-findq]")?.focus(); return runFind();
    case "findcancel": finding = null; return paintLinks(openId);
    case "dolink": { const b = t.closest("[data-act]"); b.disabled = true; return doLink(openId, b.dataset.t, +b.dataset.mid); }
    case "unlink": { const b = t.closest("[data-act]"); if (!confirm("Remove this link? It stops showing under “In Use” on that museum page.")) return; return unlink(openId, b.dataset.t, +b.dataset.mid); }
    case "iu-add": { const sel = root.querySelector("[data-iu-item]"); if (sel?.value) return useAct("iu-add", sel.value); return; }
    case "iu-ok": return useAct("iu-ok", t.closest("[data-act]").dataset.iid);
    case "iu-rm": if (!confirm("Remove it from “In Use” on this museum page? Their item stays in their collection.")) return; return useAct("iu-rm", t.closest("[data-act]").dataset.iid);
    case "add": adding = { step: "type" }; openId = null; finding = null; if (phone() && !history.state?.ed) history.pushState({ ed: 1 }, ""); return draw();
    case "addownstep": adding = { ...adding, step: "own" }; draw(); return root.querySelector("[data-addname]")?.focus();
    case "addown": { const nm = root.querySelector("[data-addname]")?.value.trim(); if (!nm) return say("Give it a name first."); return addItem(adding.sec, { name: nm, details: {} }); }
    case "addpick": { const b = t.closest("[data-act]"), hit = adding.res.find((x) => x.t === b.dataset.t && String(x.r.id) === b.dataset.mid); if (!hit) return; b.disabled = true;
      const f = fromMuseum(adding.sec, hit.t, hit.r); return addItem(adding.sec, { ...f, link: { t: hit.t, id: hit.r.id } }); }
    case "cancel-add": adding = false; return draw();
    case "back": if (phone() && history.state?.ed) return history.back(); openId = null; mopen = null; adding = false; return draw();
    case "prev": document.body.classList.add("ed-show-prev"); return sizeFrame();
    case "details": document.body.classList.remove("ed-show-prev"); return;
    case "more": showMore = !showMore; return draw();
    case "moremenu": moreMenu = !moreMenu; return draw();
    case "sugsend": return sendSuggestion();
    case "sugok": return sugDecide(+t.closest("[data-sug]").dataset.sug, true);
    case "sugno": return confirm("Reject this suggestion? Nothing on the museum changes.") && sugDecide(+t.closest("[data-sug]").dataset.sug, false);
    case "sugopen": { const s = sugList[+t.closest("[data-sug]").dataset.sug]; location.href = `/edit.html?mode=museum&type=${s.e.museum_type}&slug=${encodeURIComponent(s.r.slug)}`; return; }
    case "recut": return recutAll(mode === "museum" ? mopen : openId, +t.closest("[data-act]").dataset.n);
    case "recut-go": { const lv0 = t.closest("[data-act]").dataset.level, lv = lv0 === "deck" ? "deck" : lv0 === "strong" ? "strong" : +lv0, rc = recutting; if (!rc) return; if (rc.cut) URL.revokeObjectURL(rc.cut.preview); return lv === "strong" ? recutAll(rc.id, rc.n) : startRecut(rc.id, rc.n, lv); }
    case "job-use": { const [id, n] = t.closest("[data-job]").dataset.job.split("|"); return useJob(id, +n); }
    case "crop": return openCrop(mode === "museum" ? mopen : openId, +t.closest("[data-act]").dataset.n);
    case "crop-go": return cropGo();
    case "crop-close": if (cropping) URL.revokeObjectURL(cropping.url); cropping = null; return draw();
    case "job-pick": { const [id, n] = t.closest("[data-job]").dataset.job.split("|"), j = jobs.get(id + "|" + n); if (j) { j.pick = t.closest("[data-kind]").dataset.kind; j.touched = true; } return draw(); }
    case "job-deck": { const [id, n] = t.closest("[data-job]").dataset.job.split("|"); return startRecut(id, +n, "deck"); }
    case "job-close": { const [id, n] = t.closest("[data-job]").dataset.job.split("|"); return closeJob(id, +n, "dismissed"); }
    case "recut-use": return useRecut();
    case "cuts": return openCuts(mode === "museum" ? mopen : openId, +t.closest("[data-act]").dataset.n);
    case "cuts-use": return useCut(+t.closest("[data-cut]").dataset.cut);
    case "cuts-close": cutPick = null; return draw();
    case "dl": return admin && downloadOriginal(mode === "museum" ? mopen : openId, +t.closest("[data-act]").dataset.n);
    case "m-rotate": return rotateMuseumPhoto(mopen, +t.closest("[data-act]").dataset.n);
    case "m-swap": change(mopen, "Swapped the photos", (x) => { const o = mcache.get(x); [o.image_path, o.image_path_2] = [o.image_path_2, o.image_path]; }); return draw();
    case "m-remove": { const n = +t.closest("[data-act]").dataset.n;
      if (!confirm(n === 1 ? "Remove this photo from the museum page?" + (mcache.get(mopen)?.image_path_2 ? " The second photo moves up to be the main one." : " The page will have no photo.") + " Undo brings it back." : "Remove the second photo? Undo brings it back.")) return;
      change(mopen, n === 1 ? "Removed the photo" : "Removed the second photo", (x) => { const o = mcache.get(x); if (n === 1) { o.image_path = o.image_path_2 || null; o.image_path_2 = null; } else o.image_path_2 = null; }); return draw(); }
    case "recut-keep": { const had = recutting?.cut; if (had) URL.revokeObjectURL(had.preview); recutting = null; if (had) say("Kept the old photo."); return draw(); }
    case "mmore": await loadMuseum(false); return draw();
    case "swap": change(openId, "Swapped the photos", (x) => { const o = items.get(x); [o.image_path, o.image_path_2] = [o.image_path_2, o.image_path]; [o.source_path, o.source_path_2] = [o.source_path_2, o.source_path]; }); return draw();
    case "nophoto2": change(openId, "Removed the second photo", (x) => { const o = items.get(x); o.image_path_2 = o.source_path_2 = null; }); return draw();
    case "main": { const on = !i.details?.main, ids = [...items.values()].filter((x) => x.id === openId || (on && x.details?.main)).map((x) => x.id);
      change(ids, on ? "That's your main photo" : "Not your main photo any more", (x) => { const o = items.get(x); o.details = { ...(o.details || {}) }; if (x === openId && on) o.details.main = true; else delete o.details.main; }); return draw(); }
    case "hide": {
      if (owner !== me) { const status = i.status === "removed" ? "approved" : "removed"; const res = await sb.from("collection_items").update({ status }).eq("id", openId).select("status"); if (res.error || !res.data?.length) return say("Couldn't change that."); i.status = status; saved.set(openId, structuredClone(i)); draw(); return refreshPreview(); }
      const to = !i.details?.hidden; change(openId, to ? "Hidden from your page" : "Showing on your page", (x) => { const o = items.get(x); o.details = { ...(o.details || {}) }; if (to) o.details.hidden = true; else delete o.details.hidden; }); return draw(); }
    case "mhide": { const to = !mcache.get(mopen).hidden; change(mopen, to ? "Hidden from the museum" : "Showing in the museum", (x) => { mcache.get(x).hidden = to; }); return draw(); }
    case "remove": return removeItem(openId);
    case "revert": {
      if (mode === "museum") { const o = originals.get(mopen); change(mopen, "Back to how it was", (x) => { const c = structuredClone(o); mcache.set(x, c); mrows = mrows.map((y) => (mtype + ":" + y.id === x ? c : y)); }); return draw(); }
      const o = originals.get(openId); change(openId, "Back to how it was", (x) => { items.set(x, structuredClone(o.row)); links.set(x, structuredClone(o.links)); }); return draw();
    }
  }
});
addEventListener("popstate", () => { if (openId || mopen || adding) { openId = null; mopen = null; adding = false; document.body.classList.remove("ed-show-prev"); draw(); } });
root.addEventListener("focusin", (e) => {
  const el = e.target, tr = el.closest?.("tr[data-key]");
  if (el.matches?.(".ed-tin")) requestAnimationFrame(() => el === document.activeElement && el.select());   // a click on a cell selects what's in it, like a spreadsheet
  if (tr && mopen !== tr.dataset.key) { mopen = tr.dataset.key; paintPreview(); }
  if (el.dataset?.f) { el._mode = mode; el._for = mode === "museum" ? (tr?.dataset.key || mopen) : openId; }   // a box always saves to what it belonged to, even after a switch
  if (!el.dataset?.pick) return;
  if (phone()) { el.blur(); return openSheet(el); }
  openDrop(el);
});
root.addEventListener("input", (e) => {
  const el = e.target;
  if (el.dataset.search != null) { query = el.value; const at = el.selectionStart; draw(); const n = root.querySelector("[data-search]"); n.focus(); n.setSelectionRange(at, at); return; }
  if (el.dataset.addq != null && adding) { adding.q = el.value; adding.res = null; clearTimeout(addTimer); addTimer = setTimeout(runAddFind, 200); return; }
  if (el.dataset.findq != null && finding) { finding.q = el.value; clearTimeout(findTimer); findTimer = setTimeout(runFind, 200); return; }
  if (el.dataset.msearch != null) { mquery = el.value; clearTimeout(el._t); const at = el.selectionStart; el._t = setTimeout(async () => { await loadMuseum(true); draw(); const n = root.querySelector("[data-msearch]"); n.focus(); n.setSelectionRange(at, at); }, 300); return; }
  if (el.dataset.pick && pickEl === el) { pickAct = -1; const d = el.parentElement.querySelector(".ed-drop"); if (d) d.innerHTML = isMulti(el) ? optHtml(el.dataset.pick, el.value === el._was ? "" : lastPart(el.value)) : withCurrent(el.dataset.pick, el._was, el.value === el._was ? "" : el.value); }
  if (el.dataset.f && !el.dataset.pick && el.dataset.f !== "year") {   // plain boxes save while typing (as one Undo step)
    clearTimeout(el._t); el._t = setTimeout(() => commitField(el, el.value), 700);
  }
});
root.addEventListener("change", (e) => {
  if (e.target.matches("[data-whose]")) { location.href = "/edit.html" + (e.target.value ? "?u=" + encodeURIComponent(e.target.value) : ""); return; }
  const el = e.target;
  if (el.dataset.file) return putPhoto(openId, +el.dataset.file, el.files[0]);
  if (el.dataset.mfile) { const f = el.files[0]; el.value = ""; return f && museumPhoto(mopen, +el.dataset.mfile, f, "Replaced the photo"); }
  if (el.dataset.rel) return mode === "suggest" ? undefined : setRelease();
  if (el.dataset.iuPerson != null) return pickPerson(el.value);
  if (el.dataset.trel != null) return setReleaseText(el.closest("tr").dataset.key, el.value, el);
  if (el.dataset.thide != null) { const key = el.closest("tr").dataset.key, to = el.checked; change(key, to ? "Hidden from the museum" : "Showing in the museum", (x) => { mcache.get(x).hidden = to; }); el.closest("tr").classList.toggle("dim", to); return; }
  if (el.dataset.mbrand != null || el.dataset.msort != null) {
    if (el.dataset.mbrand != null) mbrand = el.value; else msort = el.value;
    return loadMuseum(true).then(() => { draw(); root.querySelector(".ed-list")?.scrollTo(0, 0); });
  }
  if (el.dataset.f && !el.dataset.pick) { clearTimeout(el._t); commitField(el, el.value); }
});
root.addEventListener("mousedown", (e) => {   // choosing from the drop-down (before the box loses focus)
  const o = e.target.closest(".ed-drop [data-opt]");
  if (!o) return;
  e.preventDefault();
  const el = o.closest(".ed-field").querySelector("[data-pick]");
  const v = addPick(el, o.dataset.opt); closeDrop(); commitField(el, v); el.blur();
});
root.addEventListener("focusout", (e) => {
  const el = e.target;
  if (el.dataset?.pick && !phone()) { if (pickEl === el) closeDrop(); if (el._skipCommit) { el._skipCommit = false; return; } commitField(el, el.value); }
});
root.addEventListener("keydown", (e) => {
  const el = e.target;
  if (el.dataset?.pick && pickEl === el) {
    const opts = [...el.parentElement.querySelectorAll(".ed-drop [data-opt]")];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); pickAct = Math.max(0, Math.min(opts.length - 1, pickAct + (e.key === "ArrowDown" ? 1 : -1))); opts.forEach((o, n) => o.classList.toggle("act", n === pickAct)); opts[pickAct]?.scrollIntoView({ block: "nearest" }); return; }
    if (e.key === "Enter") { e.preventDefault(); const v = opts[pickAct] ? addPick(el, opts[pickAct].dataset.opt) : el.value; closeDrop(); commitField(el, v); if (!el.matches(".ed-tin")) { el.blur(); return; } }
    if (e.key === "Escape") { closeDrop(); return; }
  }
  if (e.key === "Enter" && el.matches("input.ed-tin")) {   // like a spreadsheet: Enter goes down a row
    e.preventDefault(); closeDrop(); el._skipCommit = !!el.dataset.pick;
    const td = el.closest("td"), n = [...td.parentElement.children].indexOf(td), next = td.parentElement[e.shiftKey ? "previousElementSibling" : "nextElementSibling"];
    el.blur(); const to = next?.children[n]?.querySelector("input"); if (to) { to.focus(); to.select?.(); }
    return;
  }
  if (e.key === "Enter" && el.dataset.addname != null) { e.preventDefault(); root.querySelector('[data-act="addown"]')?.click(); return; }
  if (e.key === "Enter" && el.matches("input.ed-in, input.ed-name")) el.blur();
});
document.addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.target.closest("input, textarea")) { e.preventDefault(); root.querySelector('[data-act="undo"]')?.click(); } });
// photos: drop a file on a photo square (or on the list to add new things); drag one photo onto the other to swap them
root.addEventListener("dragstart", (e) => {
  const p = e.target.closest?.(".ed-photo[data-photo]");
  if (p) { e.dataTransfer.setData("text/ed-photo", p.dataset.photo); e.dataTransfer.effectAllowed = "move"; } else e.preventDefault();
});
root.addEventListener("dragover", (e) => {
  const p = e.target.closest?.(".ed-photo[data-photo]");
  if (p && mode === "collection") { e.preventDefault(); root.querySelectorAll(".ed-photo.over").forEach((x) => x.classList.remove("over")); p.classList.add("over"); }
});
root.addEventListener("dragleave", (e) => e.target.closest?.(".ed-photo")?.classList.remove("over"));
root.addEventListener("drop", (e) => {
  const p = e.target.closest?.(".ed-photo[data-photo]");
  if (!p) return;
  e.preventDefault(); p.classList.remove("over");
  const from = e.dataTransfer.getData("text/ed-photo");
  if (from && from !== p.dataset.photo) { root.querySelector('[data-act="swap"]')?.click(); return; }
  if (e.dataTransfer.files.length) putPhoto(openId, +p.dataset.photo, e.dataTransfer.files[0]);
});
addEventListener("beforeunload", (e) => { if (saving.size) { e.preventDefault(); e.returnValue = ""; } });

let sayTimer;
function say(text, canUndo) {
  const t = document.getElementById("ed-toast");
  t.innerHTML = `<span>${esc(text)}</span>${canUndo && undos.length ? `<button type="button" data-toast="undo">Undo</button>` : ""}`;
  t.hidden = false; clearTimeout(sayTimer);
  if (!/…$/.test(text)) sayTimer = setTimeout(() => (t.hidden = true), 5000);
}
document.getElementById("ed-toast").addEventListener("click", (e) => { if (e.target.dataset.toast) { root.querySelector('[data-act="undo"]')?.click(); e.currentTarget.hidden = true; } });

start().catch((e) => { console.error(e); if (!root.querySelector(".ed-top")) root.innerHTML = `<p class="ed-note">Couldn't open the editor. ${esc(e.message || e)}</p>`; });
})();
