// The Museum of Mini Skateboards: Decks, Trucks, Wheels and Obstacles read live from the database.
const app = document.getElementById("app");
const preview = document.querySelector(".preview");
const canHover = matchMedia("(hover: hover)").matches;
// "Mobile" = a touch screen or a narrow window: the image view then follows your scrolling instead of hovering.
const narrow = matchMedia("(max-width: 760px)");
const isMobile = () => !canHover || narrow.matches;
const FIRST = 25, PAGE = 50; // the first batch per section is short so the page stays short; each "Show more" adds PAGE

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const spans = (list) => list.map((c) => `<span>${esc(c)}</span>`).join("");
const BRANDS = new Map();   // id -> name, so a board with several brands can list them all
const BRAND_SLUG = new Map();   // id -> slug: the museum showing one brand lives at /b/<slug>/ (that address has the brand's own link preview)
const brandName = (r) => [r.brands?.name, ...(r.extra_brand_ids || []).map((id) => BRANDS.get(id))].filter(Boolean).join(" x ");

// Columns follow the Figma frames.
const SECTIONS = [
  { type: "decks", title: "Decks", square: false,
    select: "id,brand_id,name,mold_code,drop_no,drop_title,slug,color,size,release_date,release_precision,image_path,image_path_2,extra_brand_ids,brands(name,slug)",
    cols: [["Deck name", (r) => momsDeckName(r)], ["Manufacturer", brandName], ["Year", (r) => momsYear(r.release_date)], ["Color", (r) => r.color]] },
  { type: "trucks", title: "Trucks", square: true,
    select: "id,brand_id,name,slug,color,size,release_date,release_precision,image_path,image_path_2,extra_brand_ids,brands(name,slug)",
    cols: [["Manufacturer", (r) => r.name], ["Color", (r) => r.color], ["Size", (r) => r.size]] },
  { type: "wheels", title: "Wheels", square: true,
    select: "id,brand_id,name,slug,color,material,duro,release_date,release_precision,image_path,image_path_2,extra_brand_ids,brands(name,slug)",
    cols: [["Wheel", (r) => r.name], ["Manufacturer", brandName], ["Color", (r) => r.color], ["Material", (r) => r.material]] },
  { type: "obstacles", title: "Obstacles", square: true,
    select: "id,brand_id,name,slug,color,size,material,release_date,release_precision,image_path,image_path_2,extra_brand_ids,brands(name,slug)",
    cols: [["Obstacle", (r) => r.name], ["Brand", brandName], ["Material", (r) => r.material], ["Year", (r) => momsYear(r.release_date)]] },
  { type: "misc", title: "Misc.", square: true,
    select: "id,brand_id,name,slug,color,size,material,release_date,release_precision,image_path,image_path_2,extra_brand_ids,brands(name,slug)",
    cols: [["Object name", (r) => r.name], ["Brand", brandName], ["Material", (r) => r.material], ["Year", (r) => momsYear(r.release_date)]] },
];
SECTIONS.forEach((s) => Object.assign(s, { rows: [], total: 0 }));

// A board's own photo, or nothing (boards without one are left out of the image view).
const photoFor = (s, r) => r.image_path || "";

// View and sort live in the address (?view=image&sort=brand) so they can be shared.
const params = new URLSearchParams(location.search);
let view = params.get("view") === "image" ? "image" : "list";
let Q = (params.get("q") || "").trim();   // a search: the lists show only matching entries, in the same list / image views
const searching = () => Q.length >= 2;
let sort = ["brand", "newest", "match", "shuffle"].includes(params.get("sort")) ? params.get("sort") : (Q.length >= 2 ? "match" : "newest");
if (sort === "match" && Q.length < 2) sort = "newest";
let MATCH = null;   // the entries each kind matched for the current search
// ?type=wheels shows only that kind (used by "Browse the museum" on an item page); no ?type shows everything as before
const WANT = params.get("type") || window.MOMS_ONLY || "";   // the type pages (/wheels/ ...) set MOMS_ONLY
const ONLY = SECTIONS.some((s) => s.type === WANT) ? WANT : "";
if (ONLY) SECTIONS.splice(0, SECTIONS.length, ...SECTIONS.filter((s) => s.type === ONLY));

let PENDING_BRAND = "";
// Refine filters live in the address too, e.g. ?brand=11&mold=Freshwater&size=30-33&color=Black&from=2025-01
const F = { brand: [], mold: [], shape: [], color: [], year: [], size: ["", ""], order: "" };
(function readFilters() {
  F.brand = params.getAll("brand").filter((x) => /^\d+$/.test(x));
  const b = (params.get("b") || "").toLowerCase();   // /b/<slug>/ before its little page exists: the not-found page sends ?b=<slug>
  if (/^[a-z0-9-]+$/.test(b) && !F.brand.length) PENDING_BRAND = b;
  F.mold = params.getAll("mold"); F.shape = params.getAll("shape"); F.color = params.getAll("color");
  const sz = (params.get("size") || "").split("-");
  F.size = [/^\d+(\.\d+)?$/.test(sz[0] || "") ? sz[0] : "", /^\d+(\.\d+)?$/.test(sz[1] || "") ? sz[1] : ""];
  F.year = params.getAll("year").filter((y) => /^\d{4}$/.test(y));
  F.order = ["new", "old", "added"].includes(params.get("order")) ? params.get("order") : "";
})();
const filterCount = () => F.brand.length + F.mold.length + F.shape.length + F.color.length + (F.size[0] || F.size[1] ? 1 : 0) + F.year.length;

// The database query for the active filters, or null when a filter can't apply to this kind of board
// (wheels have no mold or size; trucks and wheels have no mold or shape).
function filterParams(s) {
  const wantsSize = F.size[0] || F.size[1];
  if ((F.mold.length || F.shape.length) && s.type !== "decks") return null;
  if (wantsSize && (s.type === "wheels" || s.type === "obstacles" || s.type === "misc")) return null;
  const q = [];
  if (F.brand.length) q.push(`or=(brand_id.in.(${F.brand.join(",")}),extra_brand_ids.ov.{${F.brand.join(",")}})`);
  if (F.mold.length) q.push("molds=ov." + encodeURIComponent("{" + F.mold.map((m) => '"' + m.replace(/(["\\])/g, "\\$1") + '"').join(",") + "}"));
  if (F.shape.length) q.push("shape=in." + encodeURIComponent("(" + F.shape.map((m) => '"' + m.replace(/(["\\])/g, "\\$1") + '"').join(",") + ")"));
  // "any of these colors" and "any of these years" are each an OR group; the groups are ANDed together
  const any = [];
  if (F.color.length) any.push("or(" + F.color.map((c) => `color.ilike.*${c.replace(/[,()*]/g, "")}*`).join(",") + ")");
  if (F.year.length) any.push("or(" + F.year.map((y) => `and(release_date.gte.${y}-01-01,release_date.lt.${+y + 1}-01-01)`).join(",") + ")");
  if (any.length) q.push("and=" + encodeURIComponent("(" + any.join(",") + ")"));
  if (F.size[0]) q.push(`size_mm=gte.${F.size[0]}`);
  if (F.size[1]) q.push(`size_mm=lte.${F.size[1]}`);
  return q.join("&");
}

// Newest first, unless a year is chosen: then that year reads in order, January to December.
// An explicit choice in Refine ("New to old" / "Old to new") wins over both.
const releaseDir = () => (F.order === "old" ? "asc" : F.order === "new" ? "desc" : F.year.length ? "asc" : "desc");
const chronological = () => releaseDir() === "asc";
const orderBy = (type) => {
  const rank = (dir) => (type === "decks" ? `sort_rank.${dir}.nullslast,` : "");   // decks that share a day: drop and board number order
  if (F.order === "added") return `created_at.desc,${rank("desc")}id.desc`;   // Refine > "Recently uploaded": newest uploads first, in every section
  const dir = releaseDir();
  return (sort === "brand" ? "brands(name).asc," : "") + `release_date.${dir}.nullslast,${rank(dir)}id.${dir}`;
};
// A line goes between two rows only when the brand changes (in both Newest and Brand order).
const groupKey = (r) => r.brands?.slug;   // a line goes between boards of different brands, in every order (Newest, Brand, Shuffle, upload order)   // no brand dividers when ordered by upload or shuffled   // no brand dividers when ordered by upload
const boardUrl = (s, r) => `board.html?type=${s.type}&slug=${encodeURIComponent(r.slug)}`;

// Refine filters applied to search matches (the same rules filterParams sends to the database)
function passes(s, r) {
  const wantsSize = F.size[0] || F.size[1];
  if ((F.mold.length || F.shape.length) && s.type !== "decks") return false;
  if (wantsSize && (s.type === "wheels" || s.type === "obstacles" || s.type === "misc")) return false;
  if (F.brand.length && !F.brand.some((b) => String(r.brand_id) === b || (r.extra_brand_ids || []).map(String).includes(b))) return false;
  if (F.mold.length && !F.mold.some((x) => [].concat(r.molds || []).includes(x))) return false;
  if (F.shape.length && !F.shape.includes(r.shape)) return false;
  if (F.color.length && !F.color.some((c) => String(r.color || "").toLowerCase().includes(c.toLowerCase()))) return false;
  if (F.year.length && !F.year.includes(String(r.release_date || "").slice(0, 4))) return false;
  const mm = parseFloat(r.size_mm ?? r.size);
  if (F.size[0] && !(mm >= +F.size[0])) return false;
  if (F.size[1] && !(mm <= +F.size[1])) return false;
  return true;
}
// Shuffle: a random order that spreads the brands out, so the big brands (Dynamic, Blackriver, Dr. M…) don't sit side by side.
// Each next board comes from a brand picked at random (weighted by how many it has left), never the same brand twice in a row while another is left.
function spreadShuffle(list, brandOf) {
  const groups = new Map();
  for (const x of list) { const k = brandOf(x) ?? ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
  for (const g of groups.values()) for (let i = g.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [g[i], g[j]] = [g[j], g[i]]; }
  const out = []; let last = null, left = list.length;
  while (left) {
    const keys = [...groups.keys()].filter((k) => groups.get(k).length && (k !== last || groups.size === 1));
    const pool = keys.length ? keys : [last];
    let r = Math.random() * pool.reduce((a, k) => a + groups.get(k).length, 0), pick = pool[0];
    for (const k of pool) { r -= groups.get(k).length; if (r <= 0) { pick = k; break; } }
    out.push(groups.get(pick).pop()); left--; last = pick;
    if (!groups.get(pick).length) groups.delete(pick);
  }
  return out;
}
function poolFor(s) {
  const rows = (MATCH?.[s.type] || []).map((e) => e.r).filter((r) => passes(s, r));
  if (sort === "match") return rows;   // best match first (the order the search gave)
  if (sort === "shuffle") return spreadShuffle(rows, (r) => r.brand_id);
  const dir = releaseDir() === "asc" ? 1 : -1, date = (r) => r.release_date || "";
  return rows.sort((a, b) => (sort === "brand" ? String(a.brands?.name || "").localeCompare(String(b.brands?.name || "")) : 0) || (date(a) < date(b) ? -dir : date(a) > date(b) ? dir : 0));
}
async function loadSection(s, reset) {
  if (reset) { s.rows = []; if (sort !== "shuffle") s.shuf = null; }
  const take = s.rows.length ? PAGE : FIRST;
  const my = (s.tok = (s.tok || 0) + 1);   // if another load starts while this one waits on the server, this one drops out (otherwise both add their rows)
  if (searching()) {
    if (reset || !s.pool) s.pool = poolFor(s);
    s.rows.push(...s.pool.slice(s.rows.length, s.rows.length + take));
    s.total = s.pool.length;
    return;
  }
  const fp = filterParams(s);
  if (fp === null) { s.rows = []; s.total = 0; return; }
  if (sort === "shuffle") {   // a random order: get every matching id once, mix them, then fetch the boards a batch at a time
    if (reset || !s.shuf) {
      const ids = [];
      for (let off = 0; ; off += 1000) {
        const { rows } = await momsFetch(`${s.type}?select=id,brand_id&order=id.asc&limit=1000&offset=${off}${fp ? "&" + fp : ""}`);
        ids.push(...rows);
        if (rows.length < 1000) break;
      }
      if (s.tok !== my) return;
      s.shuf = spreadShuffle(ids, (r) => r.brand_id).map((r) => r.id);
    }
    s.total = s.shuf.length;
    const next = s.shuf.slice(s.rows.length, s.rows.length + take);
    if (next.length) {
      const { rows } = await momsFetch(`${s.type}?select=${s.select}&id=in.(${next.join(",")})`);
      const at = new Map(next.map((id, i) => [id, i]));
      if (s.tok !== my) return;
      s.rows.push(...rows.sort((a, b) => at.get(a.id) - at.get(b.id)));
    }
    return;
  }
  const { rows, total } = await momsFetch(
    `${s.type}?select=${s.select}&order=${orderBy(s.type)}&limit=${take}&offset=${s.rows.length}${fp ? "&" + fp : ""}`, { count: true });
  if (s.tok !== my) return;
  s.rows.push(...rows);
  s.total = total;
}

let loadSeq = 0;
function paintSearchBits() {
  const chip = document.getElementById("m-chip"), bm = document.getElementById("sort-match");
  if (bm) bm.hidden = !searching();
  if (!chip) return;
  const n = SECTIONS.reduce((a, x) => a + (x.total || 0), 0);
  chip.hidden = !searching();
  chip.innerHTML = searching() ? `\u201c${esc(Q)}\u201d \u00b7 ${n} result${n === 1 ? "" : "s"} \u00b7 <a href="#" data-clear-q>Clear</a>` : "";
}
// the search box calls this: filter the lists to a search (or, with empty text, back to everything)
window.momsSearch = (text) => {
  Q = String(text || "").trim();
  sort = searching() ? "match" : (sort === "match" ? "newest" : sort);
  MATCH = null; saveState(); return loadAll();
};
document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-clear-q]")) return;
  e.preventDefault();
  const i = document.getElementById("m-q"); if (i) i.value = "";
  window.momsSearch("");
});
async function loadAll() {
  const mine = ++loadSeq;                 // ignore a slow older request if filters changed again
  app.classList.add("loading");
  window.momsLoader?.begin();   // the loading screen plays while new results load (staging test)
  if (!BRANDS.size) { try { (await momsFetch("brands?select=id,name,slug&limit=2000")).rows.forEach((b) => { BRANDS.set(b.id, b.name); if (b.slug) BRAND_SLUG.set(String(b.id), b.slug); }); } catch (e) { /* names of extra brands just won't show */ } }
  if (PENDING_BRAND) {
    const id = [...BRAND_SLUG].find(([, s]) => s.toLowerCase() === PENDING_BRAND)?.[0];
    PENDING_BRAND = "";
    if (id) F.brand = [id];
  }
  if (F.brand.length === 1) saveState();   // show the brand's own address
  if (searching() && MATCH?.q !== Q) {
    const found = { q: Q };
    await Promise.all(SECTIONS.map(async (s) => { found[s.type] = (await searchMuseum(s.type, Q)).filter((e) => !e.close); }));
    MATCH = found;
  }
  await Promise.all(SECTIONS.map((s) => { s.pool = null; return loadSection(s, true); }));
  // "Show more" / "View all" are remembered, so coming back to the list shows as many boards as you had opened
  const sig = sort + "|" + SECTIONS.map((s) => filterParams(s) || "").join("|");
  let kept = null;
  try { const m = JSON.parse(sessionStorage.getItem("moms-loaded") || "null"); if (m && m.sig === sig) kept = m.n; } catch (e) {}
  if (kept && !searching()) await Promise.all(SECTIONS.map(async (s) => {
    let before = -1;
    while (s.rows.length < Math.min(kept[s.type] || 0, s.total) && s.rows.length !== before) { before = s.rows.length; await loadSection(s, false); }
  }));
  if (mine !== loadSeq) return;
  render();
  if (!app.children.length) {
    const n = SECTIONS.reduce((a, x) => a + (x.total || 0), 0);
    if (view === "image" && n) {   // the boards exist, but none of them has a photo yet: image view only shows photos
      app.innerHTML = `<p class="empty">${n} ${n === 1 ? "board matches" : "boards match"}, but ${n === 1 ? "it has" : "none have"} a photo yet. <a href="#" class="linklike">See ${n === 1 ? "it" : "them"} in the list</a></p>`;
      app.querySelector("a.linklike").addEventListener("click", (e) => { e.preventDefault(); view = "list"; saveState(); render(); });
    } else if (searching()) app.innerHTML = `<p class="empty">Nothing matched \u201c${esc(Q)}\u201d${filterCount() ? " with these filters" : ""}. Try fewer words, or <button type="button" class="linklike" data-clear-q>clear the search</button>.</p>`;
    else app.innerHTML = filterCount()
      ? `<p class="empty">No boards match these filters. <button type="button" class="linklike" data-clear>Clear filters</button></p>`
      : `<p class="empty">Nothing here yet.</p>`;
  }
  app.classList.remove("loading");
  paintSearchBits();
  document.dispatchEvent(new Event("museum:loaded"));
}

// Photos of any width stay on the grid's columns: a photo takes as many columns as its own proportions need
// (a normal board takes one, a group shot maybe two or three), always starting at a column edge.
function fitItem(item) {
  const img = item.querySelector("img");
  if (!img || !img.naturalHeight) return;
  if (img.dataset.gifFit || item.parentElement.classList.contains("grid-misc")) { item.classList.remove("wide"); item.style.gridColumn = ""; return; }   // a GIF, and every Misc photo, keeps one square cell   // a GIF keeps one cell like every other deck
  const grid = item.parentElement, cs = getComputedStyle(grid);
  const tracks = cs.gridTemplateColumns.split(" ").map(parseFloat);
  const cols = tracks.length, cell = tracks[0];
  const inner = grid.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const gap = cols > 1 ? (inner - cols * cell) / (cols - 1) : 0;      // columns are spread edge to edge
  const need = item.offsetHeight * img.naturalWidth / img.naturalHeight;
  let span = 1;
  while (span < cols && span * cell + (span - 1) * gap < need - 2) span++;
  item.classList.toggle("wide", span > 1);
  item.style.gridColumn = span > 1 ? `span ${span}` : "";
}
// Trucks and wheels: measure the product inside its square photo and scale it so the longest side is the same
// share of the box everywhere, centred. Photos that can't be read (no CORS) keep the default scale in the CSS.
function normalizeSquare(img) {
  try {
    const n = 96, c = document.createElement("canvas"); c.width = c.height = n;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(img, 0, 0, n, n);
    const d = x.getImageData(0, 0, n, n).data;
    let x0 = n, y0 = n, x1 = -1, y1 = -1;
    for (let y = 0; y < n; y++) for (let i = 0; i < n; i++) if (d[(y * n + i) * 4 + 3] > 24) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return;
    const bw = (x1 - x0 + 1) / n, bh = (y1 - y0 + 1) / n;
    if (img.closest(".grid-misc")) {
      // Misc: every photo sits in the same square cell. Size the object by its height (what's too wide is cropped by the cell).
      const a = img.naturalWidth / img.naturalHeight, dw = a >= 1 ? 1 : a, dh = a >= 1 ? 1 / a : 1;
      const sw = bw * dw, sh = bh * dh, k = Math.min(0.8 / sh, 1 / sw);
      const cx = 0.5 + ((x0 + x1 + 1) / 2 / n - 0.5) * dw, cy = 0.5 + ((y0 + y1 + 1) / 2 / n - 0.5) * dh;
      img.style.transform = `scale(${k.toFixed(3)}) translate(${((0.5 - cx) * 100).toFixed(2)}%, ${((0.5 - cy) * 100).toFixed(2)}%)`;
      return;
    }
    const k = 0.78 / Math.max(bw, bh);
    const tx = (0.5 - (x0 + x1 + 1) / 2 / n) * 100, ty = (0.5 - (y0 + y1 + 1) / 2 / n) * 100;
    img.style.transform = `scale(${k.toFixed(3)}) translate(${tx.toFixed(2)}%, ${ty.toFixed(2)}%)`;
  } catch (e) { /* tainted canvas: leave the CSS default */ }
}
// A GIF is kept at its original size, so its board may fill only part of the frame. Scale it so the board is as tall as the others.
const gifScale = new Map();
const gifAsked = new Set();
// Enlarge a GIF so its board is as tall as the other decks, keeping the board's top edge where an ordinary deck photo's top edge would be.
function applyGifScale(src) {
  const g = gifScale.get(src);
  if (!g) return Object.assign(preview.style, { transformOrigin: "", translate: "", scale: "" });
  // the size an ordinary deck photo (529×1200) gets in this spot, against the size this GIF's frame gets
  const cs = getComputedStyle(preview), mh = parseFloat(cs.maxHeight) || innerHeight * 0.8, mw = parseFloat(cs.maxWidth) || innerWidth * 0.92;
  const boxH = Math.min(mh, mw / g.ar), deckH = Math.min(mh, mw * 1200 / 529);
  const k = deckH / (g.f * boxH);
  // the preview is centred with a CSS transform, which the enlargement would also multiply; cancel that part out
  const m = new DOMMatrix(cs.transform === "none" ? "" : cs.transform);
  Object.assign(preview.style, { transformOrigin: `50% ${(g.t * 100).toFixed(2)}%`,
    translate: `${(m.e * (1 - k) + (0.5 - g.cx) * boxH * g.ar * k).toFixed(1)}px ${(-g.t * boxH + m.f * (1 - k) + m.f * (deckH - boxH) / boxH).toFixed(1)}px`, scale: k.toFixed(3) });
}
const gifWaiting = new Map();   // GIF url -> things to do once it has been measured
function measureGif(src, done) {   // finds how tall the board is inside a GIF (1 = fills it) and remembers it
  if (!/\.gif($|\?)/i.test(src)) return;
  if (gifScale.has(src)) return done && done();
  if (done) gifWaiting.set(src, [...(gifWaiting.get(src) || []), done]);
  if (gifAsked.has(src)) return;
  gifAsked.add(src);
  const probe = new Image(); probe.crossOrigin = "anonymous";
  probe.onload = () => {
    try {
      const c = document.createElement("canvas"); c.width = probe.naturalWidth; c.height = probe.naturalHeight;
      const x = c.getContext("2d"); x.drawImage(probe, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      let top = c.height, bot = -1;
      for (let y = 0; y < c.height; y++) for (let i = y * c.width * 4 + 3, e = i + c.width * 4; i < e; i += 4) if (d[i] > 40) { top = Math.min(top, y); bot = y; break; }
      const f = (bot - top + 1) / c.height;
      let left = c.width, right = -1;   // the board is not always in the middle of the frame either
      for (let y = Math.max(0, top); y <= bot; y += 4) for (let xx = 0, i = y * c.width * 4 + 3; xx < c.width; xx++, i += 4) if (d[i] > 40) { if (xx < left) left = xx; if (xx > right) right = xx; }
      const cx = right >= 0 ? (left + right + 1) / 2 / c.width : 0.5;
      if (bot >= 0 && f > 0.2 && f < 0.98) { gifScale.set(src, { f, cx, t: top / c.height, ar: c.width / c.height }); if (preview.src === src) applyGifScale(src); }
    } catch (e) { /* no pixel access: leave it as is */ }
    (gifWaiting.get(src) || []).forEach((fn) => fn()); gifWaiting.delete(src);
  };
  // its own address, so the browser fetches a copy the page is allowed to read (the copy already shown on the page is not)
  probe.src = src + (src.includes("?") ? "&" : "?") + "measure=1";
}
// In the grid a GIF keeps one cell like every other deck, enlarged so its board is as tall as the others.
function fitGif(img) {
  if (!/\.gif($|\?)/i.test(img.src) || img.closest(".grid.square") || img.dataset.gifFit) return;
  img.dataset.gifFit = "1"; img.closest(".item").classList.remove("wide");
  const src = img.src;
  measureGif(src, () => {
    const g = gifScale.get(src);
    if (!g || !img.isConnected) return;
    Object.assign(img.style, { width: "auto", height: "100%", maxWidth: "none", flex: "none", aspectRatio: String(g.ar), transform: `translateX(${((0.5 - g.cx) / g.f * 100).toFixed(2)}%) scale(${(1 / g.f).toFixed(3)})`, pointerEvents: "none" });
    fitItem(img.closest(".item"));
  });
}
const markWide = (img) => {
  img.classList.add("in");
  fitGif(img);
  if (img.closest(".grid.square")) normalizeSquare(img);
  fitItem(img.closest(".item"));
};            // runs when a photo finishes loading
let gridWatchers = [];                                              // re-fit when the grid's width changes (window resize, Refine panel)
const stopWatching = () => { gridWatchers.forEach((w) => w.disconnect()); gridWatchers = []; };

const warmed = new Set();   // photos already requested, so a hover never waits on the network
const warm = (src) => { if (src && !warmed.has(src)) { warmed.add(src); new Image().src = src; measureGif(src); } };
function showPreview(src, type) {
  if (!src) return hidePreview();
  preview.classList.toggle("even", type === "misc");   // Misc: every hover preview is the same height, whatever the photo's own size
  preview.src = src;
  measureGif(src);
  applyGifScale(src);   // the big preview gets the same GIF correction as the grid
  preview.classList.add("show");
}
function hidePreview() { preview.classList.remove("show"); window.momsPreview2?.(""); }
preview.addEventListener("load", () => applyGifScale(preview.src));   // the preview's own size is only known once the new photo has loaded

let activeUrl = null;   // the board the big preview is showing (mobile image view)
let scrubGrids = [];    // image-view grids that follow the scroll position

function clearActive() {
  activeUrl = null;
  document.querySelectorAll(".row.on, .item.on").forEach((x) => x.classList.remove("on"));
  document.querySelectorAll(".hovering").forEach((x) => x.classList.remove("hovering"));
  document.querySelectorAll(".bar.show").forEach((x) => x.classList.remove("show"));
  hidePreview();
}

// Mouse: hover previews, click opens the board. Touch: first tap previews, second tap opens it.
function bindItem(el, url, activate) {
  if (canHover) {
    el.addEventListener("mouseenter", () => activate(el));
    el.addEventListener("click", () => (location.href = url));
    return;
  }
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    if (el.classList.contains("on")) location.href = url;
    else activate(el);
  });
}
if (!canHover) {
  document.body.classList.add("touch");
  document.addEventListener("click", () => { if (view === "list") clearActive(); });
}

/* Hover while scrolling: browsers don't fire mouseenter when the page moves under a still pointer,
   so after each scroll re-check what is under the pointer and hover it. */
if (canHover) {
  let px = -1, py = -1, ticking = false;
  document.addEventListener("mousemove", (e) => { px = e.clientX; py = e.clientY; }, { passive: true });
  document.addEventListener("wheel", (e) => { px = e.clientX; py = e.clientY; }, { passive: true });   // scrolling without moving the mouse (e.g. right after a refresh) still knows where the pointer is
  window.addEventListener("scroll", () => {
    if (ticking || px < 0) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const el = document.elementFromPoint(px, py)?.closest(".row:not(.head), .item");
      const cur = document.querySelector(".row.on, .item.on");
      if (el === cur) return;
      if (el) el.dispatchEvent(new MouseEvent("mouseenter"));
      else if (cur) cur.dispatchEvent(new MouseEvent("mouseleave"));
    });
  }, { passive: true });
}

let animFrom = null;
const moreButton = (s, si) => s.rows.length < s.total
  ? `<button class="more" data-s="${si}">Show more ${esc(s.title.toLowerCase())} (${s.total - s.rows.length})</button><button class="more all" data-s="${si}" data-all>Show all</button>` : "";

/* ---------- List view ---------- */
function renderList() {
  stopWatching();
  app.innerHTML = SECTIONS.map((s, si) => !s.rows.length ? "" : `
    <section class="list-section">
      <h2>${esc(s.title)}</h2>
      <div class="list-wrap"><div class="list" data-s="${si}">
        <div class="row head">${spans(s.cols.map((c) => c[0]))}</div>
        ${s.rows.map((r, i) => `<div class="row link${i > 0 && (sort === "shuffle" || groupKey(r) !== groupKey(s.rows[i - 1])) ? " divide" : ""}" data-i="${i}">${spans(s.cols.map((c) => c[1](r)))}</div>`).join("")}
        <a class="add-new submit-row" href="submit.html?type=${esc(s.type)}">+ Submit</a>
      </div></div>
      ${moreButton(s, si)}
    </section>`).join("");

  app.querySelectorAll(".list").forEach((list) => {
    const s = SECTIONS[list.dataset.s];
    list.querySelectorAll(".row:not(.head)").forEach((row) => {
      const r = s.rows[row.dataset.i];
      bindItem(row, boardUrl(s, r), () => {
        clearActive();
        row.classList.add("on");
        showPreview(photoFor(s, r), s.type);
        const i = +row.dataset.i;   // fetch the neighbours now so scrolling down or up never waits
        for (let k = -3; k <= 6; k++) if (s.rows[i + k]) warm(photoFor(s, s.rows[i + k]));
      });
      if (canHover) row.addEventListener("mouseleave", clearActive);
    });
  });
}

/* ---------- Image view ---------- */
function renderGrid() {
  app.innerHTML = SECTIONS.map((s, si) => {
    const rows = s.rows.filter((r) => photoFor(s, r));
    if (!rows.length) return "";
    return `<section class="grid-section">
      <h2>${esc(s.title)}</h2>
      <div class="grid${s.square ? " square" : ""}${s.type === "misc" ? " grid-misc" : ""}" data-s="${si}">
        ${rows.map((r) => `<div class="item link" data-i="${s.rows.indexOf(r)}"><img src="${esc(photoFor(s, r))}"${r.image_path_2 ? ` data-src2="${esc(r.image_path_2)}"` : ""} alt="${esc(r.name)}" loading="lazy"${s.square ? ' crossorigin="anonymous"' : ""} onload="markWide(this)"></div>`).join("")}
        <div class="bar"></div>
      </div>
      ${moreButton(s, si)}
      <a class="add-new submit-row" href="submit.html?type=${esc(s.type)}">+ Submit</a>
    </section>`;
  }).join("");

  scrubGrids = [];
  stopWatching();
  const mobile = isMobile();
  document.body.classList.toggle("scrub", mobile);
  app.querySelectorAll(".grid").forEach((grid) => {
    const s = SECTIONS[grid.dataset.s];
    const bar = grid.querySelector(".bar");
    const els = [...grid.querySelectorAll(".item")];
    const watcher = new ResizeObserver(() => els.forEach(fitItem));
    watcher.observe(grid);
    gridWatchers.push(watcher);

    const activate = (el) => {
      clearActive();
      const r = s.rows[el.dataset.i];
      el.classList.add("on");
      grid.classList.add("hovering");
      if (!mobile) momsPlaceBar(bar, grid, el);   // desktop: the bar sits in the gap under the hovered row, kept on screen
      bar.innerHTML = spans(s.cols.map((c) => c[1](r)));
      bar.classList.add("show");
      activeUrl = boardUrl(s, r);
      showPreview(photoFor(s, r), s.type);
      window.momsPreview2?.(r.image_path_2, el.querySelector("img"));   // the hovered board in the grid shows its second photo (top ply)
    };

    if (mobile) {
      els.forEach((el) => el.addEventListener("click", () => (location.href = boardUrl(s, s.rows[el.dataset.i]))));
      bar.addEventListener("click", () => activeUrl && (location.href = activeUrl));
      scrubGrids.push({ grid, els, activate });
    } else {
      if (canHover) momsGridHover(grid, els, activate, clearActive, (el) => (location.href = boardUrl(s, s.rows[el.dataset.i])));   // hover only while on the board itself
      else els.forEach((el) => bindItem(el, boardUrl(s, s.rows[el.dataset.i]), () => activate(el)));
    }
  });
  scrubUpdate();
}

// Mobile image view: the board at a fixed line on the screen (a bit above the middle) is the active one.
// Scrolling moves through the boards in order, so the big photo and the info bar change as you scroll.
let scrubPending = false;
let scrubEl = null;
function scrubUpdate() {
  scrubPending = false;
  if (view !== "image" || !isMobile() || !scrubGrids.length || document.body.classList.contains("rf-open")) return;
  const focus = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--bar-h")) || 43) + 112;   // where the black bar sits (same spot as list view)
  for (const g of scrubGrids) {
    const rect = g.grid.getBoundingClientRect();
    if (focus < rect.top || focus > rect.bottom || !g.els.length) continue;
    const first = g.els[0].offsetTop;
    const cols = g.els.filter((e) => e.offsetTop === first).length || 1;
    const pitch = g.els[cols] ? g.els[cols].offsetTop - first : g.els[0].offsetHeight + parseFloat(getComputedStyle(g.grid).rowGap);
    const idx = Math.max(0, Math.min(g.els.length - 1, Math.floor(((focus - rect.top - first) / pitch) * cols)));
    if (g.els[idx] !== scrubEl || !activeUrl) { scrubEl = g.els[idx]; g.activate(scrubEl); }
    return;
  }
  const top = scrubGrids[0];   // above the first board (page just opened): start on the first one
  if (top && top.els.length && focus < top.grid.getBoundingClientRect().top) {
    if (top.els[0] !== scrubEl || !activeUrl) { scrubEl = top.els[0]; top.activate(scrubEl); }
    return;
  }
  scrubEl = null;
  clearActive();
}
const scrubSoon = () => { if (!scrubPending) { scrubPending = true; requestAnimationFrame(scrubUpdate); } };
addEventListener("scroll", scrubSoon, { passive: true });
addEventListener("resize", scrubSoon);
preview.addEventListener("click", () => { if (view === "image" && isMobile() && activeUrl) location.href = activeUrl; });
narrow.addEventListener("change", () => render());

function render() {
  scrubEl = null;
  document.body.classList.remove("scrub");
  document.body.classList.toggle("list-view", view === "list");
  clearActive();
  document.querySelectorAll("[data-view]").forEach((a) => a.classList.toggle("active", a.dataset.view === view));
  document.querySelectorAll("[data-sort]").forEach((a) => a.classList.toggle("active", a.dataset.sort === sort));
  const newestLink = document.querySelector('[data-sort="newest"]');
  if (newestLink) newestLink.textContent = F.order === "added" ? "Recent uploads" : F.order === "old" ? "Oldest" : chronological() ? "Chronological" : "Newest";
  const draw = () => (view === "list" ? renderList() : renderGrid());
  window.momsKeepScroll ? window.momsKeepScroll(app, draw) : draw();   // redraw without the page jumping (e.g. after "Show more")
  if (animFrom) {   // after "Show more": the boards already there stay still, the new ones fade in one after another
    const from = animFrom; animFrom = null;
    app.querySelectorAll(".list[data-s], .grid[data-s]").forEach((box) => {
      let k = 0;
      box.querySelectorAll(".row:not(.head), .item").forEach((el) => {
        if (+el.dataset.i < (from[+box.dataset.s] || 0)) el.classList.add("seen");
        else { el.classList.add("fresh"); el.style.setProperty("--d", Math.min(k++, 24) * 0.03 + "s"); }
      });
    });
  }
  // photos fade in as they arrive (a safety timer shows any that never report back)
  app.querySelectorAll(".grid .item img").forEach((img) => { if (img.complete && img.naturalWidth) img.classList.add("in"); });
  setTimeout(() => app.querySelectorAll(".grid .item img:not(.in)").forEach((img) => img.classList.add("in")), 5000);
}

function saveState() {
  const p = new URLSearchParams();
  // one brand and nothing else narrowing it: the address is /b/<brand>/, which has that brand's own link preview
  const slug = !ONLY && !window.MOMS_ONLY && F.brand.length === 1 && !searching() ? BRAND_SLUG.get(String(F.brand[0])) : null;
  const base = slug ? `/b/${slug}/` : location.pathname.startsWith("/b/") ? "/" : location.pathname;
  if (ONLY && !window.MOMS_ONLY) p.set("type", ONLY);
  if (searching()) p.set("q", Q);
  if (searching() && sort === "newest") p.set("sort", "newest");
  if (sort === "shuffle") p.set("sort", "shuffle");
  if (view === "image") p.set("view", "image");
  if (sort === "brand") p.set("sort", "brand");
  if (!slug) F.brand.forEach((v) => p.append("brand", v));
  F.mold.forEach((v) => p.append("mold", v));
  F.shape.forEach((v) => p.append("shape", v)); F.color.forEach((v) => p.append("color", v));
  if (F.size[0] || F.size[1]) p.set("size", F.size.join("-"));
  F.year.forEach((v) => p.append("year", v));
  if (F.order) p.set("order", F.order);
  // the page's own path goes in front: the type pages (/trucks/ etc.) set <base href="/">, so a bare "?..." would turn into the main page's address
  history.replaceState(null, "", p.toString() ? `${base}?${p}` : base);
}

document.querySelectorAll("[data-view]").forEach((a) => a.addEventListener("click", (e) => {
  e.preventDefault();
  view = a.dataset.view; saveState(); render(); window.momsLoader?.begin();
}));
document.querySelectorAll("[data-sort]").forEach((a) => a.addEventListener("click", (e) => {
  e.preventDefault();
  if (sort === a.dataset.sort && sort !== "shuffle") return;   // pressing Shuffle again mixes them again
  sort = a.dataset.sort; saveState(); loadAll();
}));
app.addEventListener("click", async (e) => {
  const btn = e.target.closest(".more");
  if (!btn) return;
  e.stopPropagation();
  btn.disabled = true;
  animFrom = SECTIONS.map((x) => x.rows.length);   // so only the boards that get added slide in
  const s = SECTIONS[btn.dataset.s];
  if (btn.hasAttribute("data-all")) {
    let before = -1;
    while (s.rows.length < s.total && s.rows.length !== before) { before = s.rows.length; await loadSection(s, false); }
  } else await loadSection(s, false);
  rememberLoaded();
  render();
});
function rememberLoaded() {
  try {
    const n = {}; SECTIONS.forEach((x) => (n[x.type] = x.rows.length));
    sessionStorage.setItem("moms-loaded", JSON.stringify({ sig: sort + "|" + SECTIONS.map((x) => filterParams(x) || "").join("|"), n }));
  } catch (e) {}
}

loadAll().catch((err) => {
  app.innerHTML = `<p class="load-error">Couldn't load the archive. Please refresh the page.</p>`;
  console.error(err);
});

// Add ?debug=1 to the address to see where the loading time goes (for troubleshooting only; nothing changes without it).
if (/[?&]debug=1/.test(location.search)) {
  const box = document.createElement("pre");
  box.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:99999;background:#000;color:#0f0;font:11px/1.35 monospace;padding:8px;max-width:96vw;max-height:60vh;overflow:auto;white-space:pre-wrap";
  document.body.appendChild(box);
  const show = () => {
    const n = performance.getEntriesByType("navigation")[0] || {}, r = performance.getEntriesByType("resource");
    const f = (e) => Math.round(e);
    const lines = [`now ${f(performance.now())}ms  navType ${n.type}  html done ${f(n.responseEnd)}  DOMready ${f(n.domContentLoadedEventEnd)}  load ${f(n.loadEventEnd)}`,
      `rows drawn: ${document.querySelectorAll(".row:not(.head), .item").length}   loading class: ${app.classList.contains("loading")}`,
      ...r.filter((e) => /rest\/v1|\.js|\.css|\.ttf|\.woff/.test(e.name)).map((e) => `${f(e.startTime)}→${f(e.responseEnd)}  (${f(e.duration)}ms) ${e.name.replace(/https?:\/\/[^/]+/, "").slice(0, 60)}`)];
    box.textContent = lines.join("\n");
  };
  show(); setInterval(show, 1000);
}
