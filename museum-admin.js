// Museum editor: sign in with Supabase, then add/edit decks, trucks, wheels, obstacles and brands.
// The database security rules decide who can save; this page only shows the tools.
const sb = supabase.createClient(MOMS.url, MOMS.key);
const BUCKET = "photos";
const PAGE = 50;

const $ = (s) => document.querySelector(s);
// Brand names that are really the same brand: ignore capitals, punctuation, spacing, a leading "the", and endings like Co, Co., Company, Inc, LLC, Ltd.
const brandKey = (n) => String(n || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, "and")
  .replace(/[^a-z0-9 ]+/g, "").replace(/^the /, "").replace(/( (co|company|inc|incorporated|llc|ltd|limited|corp|corporation))+$/, "").replace(/ +/g, "");
const sameBrand = (list, name) => { const k = brandKey(name); return k ? list.find((b) => brandKey(b.name) === k) : undefined; };
const app = $("#me-app");
const fileInput = $("#file");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const slugify = (s) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/['’]/g, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "item";
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// What each tab edits. Field kinds: text, textarea, brand, molds, release.
const TYPES = {
  decks:  { one: "deck",  fields: [["brand_id", "Brand", "brand"], ["extra_brand_ids", "Second brand", "morebrands", "For collabs: shows as “first brand x second brand”."], ["name", "Deck name"], ["color", "Color", "text", "Primary color first, then secondary, joined with / (e.g. White/Black). Use Multicolor for lots of colors or a graphic. Capitals are added for you."], ["size", "Size", "text", "e.g. 32mm"],
            ["molds", "Molds", "molds", "Separate with commas, e.g. Freshwater, Freshwater Deep, Saltwater, NotCool FB, KS1"],
            ["shape", "Shape", "text", "e.g. Egg, Cruiser, Old School. Adds a Shape filter to the site once any board has one."],
            ["drop_no", "Drop", "text", "Dr. M's drop number, e.g. 57. Shows in front of the name, with the drop title: “Drop 127, Title - 1740”."],
            ["drop_title", "Drop title", "text", "The drop's name, e.g. Dr.M x NotCool FB “Medicinal Practice”. Shows after the drop number: “Drop 127, Dr.M x NotCool FB “Medicinal Practice” - 1740”."],
            ["mold_code", "Mold letter", "text", "Fills in by itself from the mold (f, d, s, nc, os…) and shows after the name, e.g. “3078 (f)”. Clear it to reset."],
            ["graphic", "Graphic", "text", "e.g. Screenprint Graphic"], ["made_in", "Made in", "text", "e.g. Chicago, IL"], ["release", "Release date", "release"], ["description", "Description", "textarea"]],
            slug: (v, b) => `${v.name} ${v.color || ""} ${b}` },
  trucks: { one: "truck", fields: [["brand_id", "Brand", "brand"], ["extra_brand_ids", "Second brand", "morebrands", "For collabs: shows as “first brand x second brand”."], ["name", "Truck name"], ["color", "Color", "text", "Primary color first, then secondary, joined with / (e.g. White/Black). Use Multicolor for lots of colors or a graphic. Capitals are added for you."], ["size", "Size", "text", "e.g. 32mm"],
            ["release", "Release date", "release"], ["description", "Description", "textarea"]],
            slug: (v, b) => `${v.name} ${v.color || ""} ${v.size || ""} ${b}` },
  wheels: { one: "wheel", fields: [["brand_id", "Brand", "brand"], ["extra_brand_ids", "Second brand", "morebrands", "For collabs: shows as “first brand x second brand”."], ["name", "Wheel name"], ["color", "Color", "text", "Primary color first, then secondary, joined with / (e.g. White/Black). Use Multicolor for lots of colors or a graphic. Capitals are added for you."], ["material", "Material", "text", "e.g. Urethane"],
            ["duro", "Duro", "text", "e.g. 70d"], ["release", "Release date", "release"], ["description", "Description", "textarea"]],
            slug: (v, b) => `${v.name} ${v.color || ""} ${b}` },
  obstacles: { one: "obstacle", fields: [["brand_id", "Brand", "brand"], ["extra_brand_ids", "Second brand", "morebrands", "For collabs: shows as “first brand x second brand”."], ["name", "Obstacle name"], ["color", "Color", "text", "Primary color first, then secondary, joined with / (e.g. White/Black). Capitals are added for you."], ["material", "Material", "text", "e.g. Wood, Resin"], ["size", "Size", "text", "e.g. 4in"], ["release", "Release date", "release"], ["description", "Description", "textarea"]],
            slug: (v, b) => `${v.name} ${v.color || ""} ${b}` },
  misc: { one: "misc object", fields: [["brand_id", "Brand", "brand"], ["extra_brand_ids", "Second brand", "morebrands", "For collabs: shows as “first brand x second brand”."], ["name", "Object name"], ["color", "Color", "text", "Primary color first, then secondary, joined with / (e.g. White/Black). Capitals are added for you."], ["material", "Material", "text", "e.g. Metal, Corduroy"], ["size", "Size", "text", "e.g. 4in"], ["release", "Release date", "release"], ["description", "Description", "textarea"]],
            slug: (v, b) => `${v.name} ${v.color || ""} ${b}` },
  brands: { one: "brand", fields: [["name", "Brand name"], ["made_in", "Made in", "text", "e.g. Chicago, IL"], ["website", "Website"], ["notes", "Notes", "textarea"]],
            slug: (v) => v.name },
};

let brands = [];
const TAB_KEY = "moms-editor-tab";   // the page you were on comes back after a refresh
const savedTab = () => { try { const t = new URLSearchParams(location.search).get("tab") || localStorage.getItem(TAB_KEY); return document.querySelector(`.ad-tabs [data-tab="${t}"]`) ? t : "decks"; } catch { return "decks"; } };
const rememberTab = (t) => { if (document.documentElement.classList.contains("embed")) return; try { localStorage.setItem(TAB_KEY, t); } catch { /* private window */ } };
let tab = savedTab();
let list = { rows: [], total: 0, search: "", brand: "", photo: "", tab: "", sort: (() => { try { return localStorage.getItem("me-sort") === "added" ? "added" : "release"; } catch { return "release"; } })() };
let fromReview = false;   // the entry being edited was just added from the Review tab
let editing = null;   // row being edited ({} for a new one), or null when showing the list
let photo2 = null, target = 1, drop2 = false;   // second photo (shown below the first on the board page)
let photo = null;     // new photo waiting to upload: { blob, ext, preview }
let formDirty = false;
let selMode = false, sel = new Set();   // quick select: tick several entries, then delete them or move them to another section
let view = (() => { try { return localStorage.getItem("me-view") === "images" ? "images" : "list"; } catch { return "list"; } })();

function setStatus(text, isError = false) {
  const el = $("#status");
  el.textContent = text;
  el.classList.toggle("ad-error", isError);
}
const fail = (prefix) => (err) => setStatus(`${prefix}: ${err.message || err}`, true);

/* ---------- Data ---------- */
async function loadBrands() {
  const { data, error } = await sb.from("brands").select("id,name,slug,made_in,website,notes").order("name");
  if (error) throw error;
  brands = data;
}

async function loadList(reset = true) {
  if (reset) list.rows = [];
  list.tab = tab;
  const added = list.sort === "added";   // "Recently added": newest first, whatever the release date
  let q = tab === "brands"
    ? sb.from("brands").select("*", { count: "exact" }).order(...(added ? ["created_at", { ascending: false }] : ["name"]))
    : added ? sb.from(tab).select("*,brands(name)", { count: "exact" }).order("created_at", { ascending: false }).order("id", { ascending: false })
      : sb.from(tab).select("*,brands(name)", { count: "exact" }).order("release_date", { ascending: false, nullsFirst: false }).order("id", { ascending: false });
  if (list.search) q = q.ilike("name", `%${list.search}%`);
  if (list.brand && tab !== "brands") q = q.eq("brand_id", list.brand);
  if (list.photo === "without") q = q.is("image_path", null);
  if (list.photo === "with") q = q.not("image_path", "is", null);
  const size = view === "images" ? 120 : PAGE;
  const { data, error, count } = await q.range(list.rows.length, list.rows.length + size - 1);
  if (error) throw error;
  list.rows.push(...data);
  list.total = count;
}

/* ---------- List screen ---------- */
let listY = 0;   // where the list was scrolled to when an entry was opened, so Back / Save lands you there again
function renderList() {   // redraw the list without the page jumping (coming back from an entry returns to where you were)
  const fromForm = !app.querySelector(".me-toolbar");
  if (!fromForm) return window.momsKeepScroll ? window.momsKeepScroll(app, renderListNow) : renderListNow();
  renderListNow();
  window.scrollTo({ top: listY, behavior: "instant" });
  requestAnimationFrame(() => window.scrollTo({ top: listY, behavior: "instant" }));
}
function renderListNow() {
  const t = TYPES[tab];
  const year = (r) => (r.release_date ? r.release_date.slice(0, 4) : "");
  app.innerHTML = `
    <div class="me-toolbar">
      <input id="search" type="search" placeholder="Search ${tab}…" value="${esc(list.search)}">
      ${`<select id="photo-filter" aria-label="Filter by photo"><option value="">${tab === "brands" ? "All brands" : "All boards"}</option><option value="without" ${list.photo === "without" ? "selected" : ""}>No photo yet</option><option value="with" ${list.photo === "with" ? "selected" : ""}>Has a photo</option></select>`}
      ${tab === "brands" ? "" : `<select id="brand-filter" aria-label="Filter by brand"><option value="">All brands</option>${brands.map((b) => `<option value="${b.id}" ${String(b.id) === String(list.brand) ? "selected" : ""}>${esc(b.name)}</option>`).join("")}</select>`}
      <select id="sort-by" aria-label="Sort"><option value="release" ${list.sort === "release" ? "selected" : ""}>${tab === "brands" ? "A to Z" : "By release date"}</option><option value="added" ${list.sort === "added" ? "selected" : ""}>Recently added</option></select>
      ${tab === "brands" ? "" : `<button class="ad-btn${selMode ? " ad-btn-dark" : ""}" data-act="sel-toggle">${selMode ? "Done selecting" : "Select"}</button>`}
      ${tab === "misc" ? `<button class="ad-btn" data-act="fit-misc" title="Make every misc photo the same size as the FBcon tee (same area as the FBcon tee). Photos already that size are left alone.">Same size for all</button>` : ""}
      <button class="ad-btn ad-btn-dark" data-act="new">+ Add ${t.one}</button>
    </div>
    <p class="me-count">${list.total} ${list.total === 1 ? t.one : tab}${`<span class="me-views"><button class="ad-link${view === "list" ? " on" : ""}" data-act="view-list">List</button> / <button class="ad-link${view === "images" ? " on" : ""}" data-act="view-images">Images</button></span>`}</p>
    ${view === "images" ? `<div class="me-grid">
      ${list.rows.map((r, i) => `<div class="me-card${sel.has(r.id) ? " picked" : ""}${r.hidden ? " is-hidden" : ""}" data-i="${i}">
        <button class="me-card-img${r.image_path ? "" : " none"}" data-act="open" title="Open ${esc(r.name)}">${r.image_path ? `<img src="${esc(r.image_path)}" alt="${esc(r.name)}" loading="lazy">` : `<span>No photo yet</span>`}</button>
        <span class="me-card-name">${esc(momsDeckName(r))}</span>
        ${r.image_path ? `<button class="ad-btn me-card-rot" data-act="rotate-card">Rotate 180°</button>` : `<button class="ad-btn me-card-rot" data-act="open">Add photo</button>`}
      </div>`).join("") || `<p class="me-empty">Nothing here.</p>`}
    </div>` : tab !== "brands" ? quickList() : `<div class="me-list">
      ${list.rows.map((r, i) => `<button class="me-item${sel.has(r.id) ? " picked" : ""}" data-i="${i}">
        ${`<span class="me-thumb">${r.image_path ? `<img src="${esc(r.image_path)}" alt="" loading="lazy">` : ""}</span>`}
        <span class="me-name">${esc(momsDeckName(r))}${r.color ? ` <em>${esc(r.color)}</em>` : ""}</span>
        <span class="me-meta">${esc(tab === "brands" ? r.made_in : [r.brands?.name, year(r), !r.image_path && "no photo: not on the site yet"].filter(Boolean).join(" · "))}</span>
      </button>`).join("") || `<p class="me-empty">Nothing here yet.</p>`}
    </div>`}
    ${selMode && tab !== "brands" ? `<div class="me-selbar" id="me-selbar"><span id="me-selcount"></span> <button class="ad-btn" data-act="sel-all">Select all shown</button> <button class="ad-btn" data-act="sel-none">Clear</button> ${quickSetControls()} <select id="me-moveto" aria-label="Move to"><option value="">Move to…</option>${Object.keys(TYPES).filter((k) => k !== "brands" && k !== tab).map((k) => `<option value="${k}">${k[0].toUpperCase() + k.slice(1)}</option>`).join("")}</select> <button class="ad-btn" data-act="sel-move">Move</button> <button class="ad-btn me-danger" data-act="sel-delete">Delete</button></div>` : ""}
    ${list.rows.length < list.total ? `<button class="ad-btn" data-act="more">Show more</button> <button class="ad-btn" data-act="all">View all (${list.total - list.rows.length} more)</button>` : ""}`;

  paintSel();
  $("#photo-filter")?.addEventListener("change", (e) => {
    list.photo = e.target.value;
    loadList().then(renderList).catch(fail("Couldn't load"));
  });
  $("#sort-by")?.addEventListener("change", (e) => {
    list.sort = e.target.value;
    try { localStorage.setItem("me-sort", list.sort); } catch {}
    loadList().then(renderList).catch(fail("Couldn't load"));
  });
  $("#brand-filter")?.addEventListener("change", (e) => {
    list.brand = e.target.value;
    loadList().then(renderList).catch(fail("Couldn't load"));
  });
  let timer;
  $("#search").addEventListener("input", (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => { list.search = e.target.value.trim(); loadList().then(renderList).catch(fail("Search failed")); }, 250);
  });
}

/* ---------- Form screen ---------- */
function releaseParts(r) {
  if (!r.release_date) return { y: "", m: "", d: "" };
  const [y, m, d] = r.release_date.split("-");
  const p = r.release_precision;
  return { y, m: p === "year" ? "" : String(+m), d: p === "day" ? String(+d) : "" };
}

function extraRow(selected) {   // one more brand on the same board: type a name or pick one
  const name = brands.find((b) => b.id === selected)?.name || "";
  return `<div class="me-extra"><input data-x list="me-brands" placeholder="Type or pick a brand" value="${esc(name)}" autocomplete="off"><button type="button" class="ad-btn" data-act="rm-extra" title="Remove this brand">×</button></div>`;
}

function fieldHtml([key, label, kind = "text", hint = ""], r) {
  const val = r[key] ?? "";
  let input;
  if (kind === "textarea") input = `<textarea data-f="${key}" rows="4">${esc(val)}</textarea>`;
  else if (kind === "morebrands") return `<div class="ad-field"><span>${label}</span><div class="me-extras">${(r.extra_brand_ids || []).map((id) => extraRow(id)).join("")}</div><button type="button" class="ad-btn" data-act="add-extra">+ Add another brand</button>${hint ? `<small>${hint}</small>` : ""}</div>`;
  else if (kind === "molds") input = `<input data-f="molds" value="${esc((r.molds || []).join(", "))}">`;
  else if (kind === "brand") input = `<input data-f="brand_name" list="me-brands" placeholder="Type or pick a brand" value="${esc(brands.find((b) => b.id === r.brand_id)?.name || "")}" autocomplete="off">
    <datalist id="me-brands">${brands.map((b) => `<option value="${esc(b.name)}"></option>`).join("")}</datalist>`;
  else if (kind === "release") {
    const { y, m, d } = releaseParts(r);
    input = `<div class="me-release">
      <input data-f="rel_y" inputmode="numeric" placeholder="Year" value="${y}" maxlength="4">
      <select data-f="rel_m"><option value="">Month</option>${MONTH_NAMES.map((n, i) => `<option value="${i + 1}" ${String(i + 1) === m ? "selected" : ""}>${n}</option>`).join("")}</select>
      <input data-f="rel_d" inputmode="numeric" placeholder="Day" value="${d}" maxlength="2">
    </div>`;
    hint = "Leave month or day empty if you don't know them.";
  } else input = `<input data-f="${key}" value="${esc(val)}">`;
  return `<label class="ad-field"><span>${label}</span>${input}${hint ? `<small>${hint}</small>` : ""}</label>`;
}

// Previous / Next while editing: walks the list you opened this from (or, right after adding from Review, goes back for the next one)
function navHtml() {
  if (!editing || !editing.id) return "";
  if (fromReview) return `<span class="me-step"><button class="ad-link" data-act="next-review">Next in review →</button></span>`;
  const i = list.tab === tab ? list.rows.findIndex((x) => x.id === editing.id) : -1;
  if (i < 0) return "";
  const more = list.rows.length < list.total;
  return `<span class="me-step">${i > 0 ? `<button class="ad-link" data-act="prev">← Previous</button>` : `<span class="me-off">← Previous</span>`}
    <span class="me-pos">${i + 1} of ${list.total}</span>
    ${i < list.rows.length - 1 || more ? `<button class="ad-link" data-act="next">Next →</button>` : `<span class="me-off">Next →</span>`}</span>`;
}
async function stepTo(dir) {
  if (!leaveForm()) return;
  let i = list.rows.findIndex((x) => x.id === editing.id) + dir;
  try {
    if (i >= list.rows.length && list.rows.length < list.total) { setStatus("Loading…"); await loadList(false); setStatus(""); }
  } catch (err) { return fail("Couldn't load")(err); }
  if (i < 0 || i >= list.rows.length) return;
  editing = { ...list.rows[i] }; photo = null; photo2 = null; drop2 = false;
  setStatus("");
  renderForm();
}
function renderForm() {
  recutPending = null;
  const t = TYPES[tab];
  const r = editing;
  const isNew = !r.id;
  const img = photo?.preview || r.image_path;
  app.innerHTML = `
    <div class="me-nav">
      <button class="ad-link me-back" data-act="back">${fromReview ? "← Back to review" : `← All ${tab}`}</button>
      ${navHtml()}
    </div>
    <h2 class="me-title">${isNew ? `New ${t.one}` : esc(r.name)}</h2>
    <div class="me-form">
      ${`<div class="me-photo">
        <div class="me-photo-box">${img ? `<img src="${esc(img)}" alt="">` : `<span>No photo yet</span>`}</div>
        <button class="ad-btn" data-act="photo">${img ? "Replace photo" : "Add photo"}</button>
        ${img && tab !== "decks" && tab !== "brands" ? `<button class="ad-btn" data-act="fill" title="Trim the photo and scale it up to fill the frame (90%). Save afterwards to put it on the site.">Make bigger</button>` : ""}
        ${img ? `<button class="ad-btn" data-act="rotate" title="Turn the photo upside down">Rotate 180°</button>` : ""}
        ${img && tab !== "brands" ? `<button class="ad-btn" data-act="recut" title="Cut the photo out again to clean up leftover background, shadows and rough edges. You see the old and new side by side and pick one; save afterwards. The old file is kept.">Recut</button>` : ""}
        ${r.id && r.image_path ? `<button class="ad-btn" data-act="dl-photo" title="Download the photo that is on the site now, to edit it and put it back with Replace photo">Download photo</button>` : ""}
        ${tab === "brands" ? "" : `        <div class="me-photo2">
          ${(photo2?.preview || (!drop2 && r.image_path_2)) ? `<div class="me-photo-box"><img src="${esc(photo2?.preview || r.image_path_2)}" alt=""></div>` : ""}
          <button class="ad-btn" data-act="photo2">${(photo2?.preview || (!drop2 && r.image_path_2)) ? "Replace second photo" : "+ Add a second photo"}</button>
          ${(photo2?.preview || (!drop2 && r.image_path_2)) ? `<button class="ad-btn" data-act="recut2" title="Cut the second photo out again. You see the old and new side by side and pick one; save afterwards. The old file is kept.">Recut second photo</button>` : ""}
          ${(photo2 || (!drop2 && r.image_path_2)) ? `<button class="ad-btn" data-act="rm-photo2">Remove second photo</button>` : ""}
          ${r.id && r.image_path && r.image_path_2 && !photo && !photo2 && !drop2 ? `<button class="ad-btn" data-act="swap-photos" title="Make the second photo the first, and the first the second">Swap photos 1 and 2</button>` : ""}
          ${r.id && !drop2 && r.image_path_2 ? `<button class="ad-btn" data-act="dl-photo2" title="Download the second photo that is on the site now">Download second photo</button>` : ""}
        </div>`}
        <small>Transparent PNGs are kept exactly as they are, just sized to match. Photos on a plain backdrop (white, grey, any single colour) have the backdrop removed.</small>
      </div>`}
      <div class="me-fields">${t.fields.map((f) => fieldHtml(f, r)).join("")}</div>
    </div>
    <div class="me-actions">
      <button class="ad-btn ad-btn-dark" data-act="save">${isNew ? `Add ${t.one}` : "Save changes"}</button>
      ${!isNew && tab !== "brands" ? `<a class="ad-btn" href="board.html?type=${tab}&slug=${encodeURIComponent(r.slug)}" target="_blank" rel="noopener">View on site ↗</a>` : ""}
      ${!isNew && tab !== "brands" ? `<button class="ad-btn" data-act="duplicate" title="Start a new ${t.one} with everything filled in the same, then change the photo, name or color">Duplicate</button>` : ""}
      ${!isNew ? `<button class="ad-btn me-danger" data-act="delete">Delete</button>` : ""}
    </div>
    ${!isNew && tab === "brands" ? `<div class="me-merge">
      <p>Same brand under two names? Move everything from “${esc(r.name)}” into another brand, then remove “${esc(r.name)}”.</p>
      <select id="merge-to"><option value="">Merge into…</option>${brands.filter((b) => b.id !== r.id).map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join("")}</select>
      <button class="ad-btn" data-act="merge">Merge</button>
    </div>` : ""}`;
  formDirty = false;
  window.scrollTo(0, 0);
  if (!isNew && USE_SECS[tab]) loadInUse().catch(fail("Couldn't load who uses this"));
}

/* ---------- In use: the collection items (setups, decks) shown on this product's page; add or remove them here ---------- */
const USE_SECS = { decks: ["decks", "setups"], wheels: ["wheels", "setups"], trucks: ["trucks", "setups"], obstacles: ["obstacles"], misc: ["misc"] };
let inusePeople = null;
async function loadInUse() {
  const type = tab, id = editing.id, secs = USE_SECS[type];
  let box = document.getElementById("inuse");
  if (!box) { box = document.createElement("section"); box.id = "inuse"; box.className = "me-inuse"; app.appendChild(box); }
  box.innerHTML = `<h3>In use</h3><p class="me-count">Loading…</p>`;
  const { data: rows, error } = await sb.from("collection_item_links").select("link_status,created_at,item:collection_items!inner(id,section,name,image_path,source_path,details,profiles(username))").eq("museum_type", type).eq("museum_id", id).order("created_at");
  if (error) throw error;
  const items = (rows || []).filter((l) => l.item).map((l) => ({ ...l.item, link_status: l.link_status }));
  if (tab !== type || editing?.id !== id) return;   // moved on while loading
  const paths = (items || []).map((i) => i.image_path).filter((p) => p && !/^https?:/.test(p));
  const urls = {};
  if (paths.length) (await sb.storage.from("uploads").createSignedUrls(paths, 3600)).data?.forEach((u) => (urls[u.path] = u.signedUrl));
  if (!inusePeople) inusePeople = (await sb.from("profiles").select("id,username").order("username")).data || [];
  const label = { decks: "Deck", setups: "Setup", wheels: "Wheels", trucks: "Trucks", obstacles: "Obstacle", misc: "Misc." };
  inuseRows = items;
  box.innerHTML = `<h3>In use</h3>
    <p class="me-hint">Decks${secs.includes("decks") ? " and setups" : "'s setups"} from people's collections that show under this product's “In Use”. Add one yourself (no review needed) or remove one.</p>
    <div class="me-inuse-list">${(items || []).map((i) => `<div class="me-inuse-item" data-id="${esc(i.id)}">
      <div class="me-lk-img">${(/^https?:/.test(i.image_path || "") ? i.image_path : urls[i.image_path]) ? `<img src="${esc(/^https?:/.test(i.image_path || "") ? i.image_path : urls[i.image_path])}" alt="">` : "<span>No photo</span>"}</div>
      <b>${esc(i.name)}</b><span>${esc(label[i.section] || i.section)} · <a href="/u/${esc(i.profiles?.username || "")}" target="_blank" rel="noopener">${esc(i.profiles?.username || "?")}</a>${i.link_status === "pending" ? " · <em>waiting for approval</em>" : ""}</span>
      ${i.image_path ? `<button class="ad-btn" data-act="iu-photo" title="Put this person's photo on the museum entry (the photo there now is replaced on the site; nothing is deleted)">Use this photo</button>` : ""}
      <button class="ad-btn me-danger" data-act="iu-rm">Remove</button></div>`).join("") || `<p class="me-empty">Nobody has added this yet.</p>`}</div>
    <div class="me-inuse-add">
      <select id="iu-person"><option value="">Add from someone's collection…</option>${inusePeople.map((p) => `<option value="${esc(p.id)}">${esc(p.username)}</option>`).join("")}</select>
      <select id="iu-item" hidden></select>
      <button class="ad-btn ad-btn-dark" data-act="iu-add" hidden>Add to this product</button>
    </div>`;
}
let inuseRows = [];
// "Use this photo": someone's collection photo becomes the museum entry's photo. Their better (refined) cut is used when there is one; it is copied into the museum's own public storage.
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act='iu-photo']");
  if (!b || !editing?.id) return;
  const it = inuseRows.find((x) => x.id === b.closest(".me-inuse-item").dataset.id);
  if (!it || !confirm(`Use ${it.profiles?.username || "their"}'s photo for this ${TYPES[tab]?.one || "entry"}? The photo on the site now is replaced (nothing is deleted).`)) return;
  b.disabled = true; setStatus("Copying the photo…");
  try {
    const cuts = await loadFeatCuts(), rc = cuts[it.id];
    let url;
    if (rc && rc.file && it.source_path && rc.src === it.source_path && it.details?.cut !== "quick" && (!rc.bad || it.details?.cut === "refined")) {
      const blob = await (await fetch("/" + rc.file)).blob(), path = `refined/${it.id}.webp`;
      const up = await sb.storage.from("user-photos").upload(path, blob, { contentType: "image/webp", cacheControl: "31536000", upsert: true });
      if (up.error) throw up.error;
      url = sb.storage.from("user-photos").getPublicUrl(path).data.publicUrl + "?v=" + Date.now();
    } else url = await publishPhoto(it.image_path);
    if (!url) throw { message: "no photo" };
    const { data, error } = await sb.from(tab).update({ image_path: url }).eq("id", editing.id).select("id");
    if (error || !data?.length) throw error || { message: "not allowed" };
    editing.image_path = url;
    const wasDirty = formDirty; renderForm2(); formDirty = wasDirty;   // the photo is already saved; typed changes (if any) still count
    setStatus("Photo updated ✓ It's on the site now.");
  } catch (err) { setStatus("Couldn't use that photo: " + friendly(err), true); }
  b.disabled = false;
});
document.addEventListener("change", async (e) => {
  if (e.target.id !== "iu-person") return;
  const item = $("#iu-item"), add = document.querySelector("[data-act='iu-add']");
  item.hidden = add.hidden = true;
  if (!e.target.value) return;
  const { data } = await sb.from("collection_items").select("id,section,name,links:collection_item_links(museum_type,museum_id)").eq("user_id", e.target.value).in("section", USE_SECS[tab]).neq("status", "removed").order("section").order("name");
  const names = { decks: "Deck", setups: "Setup", wheels: "Wheels", trucks: "Trucks", obstacles: "Obstacle", misc: "Misc." };
  const opts = (data || []).filter((m) => !(m.links || []).some((l) => l.museum_type === tab && l.museum_id === editing.id));
  item.innerHTML = opts.length ? opts.map((m) => `<option value="${esc(m.id)}">${USE_SECS[tab].length > 1 ? esc(names[m.section]) + " · " : ""}${esc(m.name)}</option>`).join("") : `<option value="">Nothing to add</option>`;
  item.hidden = false; add.hidden = !opts.length;
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act='iu-add'],[data-act='iu-rm']");
  if (!b || !editing?.id) return;
  b.disabled = true;
  const rm = b.dataset.act === "iu-rm";
  const id = rm ? b.closest(".me-inuse-item").dataset.id : $("#iu-item").value;
  if (!id) return (b.disabled = false);
  const { error } = rm   // the museum's staff skip the review
    ? await sb.from("collection_item_links").delete().eq("item_id", id).eq("museum_type", tab).eq("museum_id", editing.id)
    : await sb.from("collection_item_links").insert({ item_id: id, museum_type: tab, museum_id: editing.id });
  b.disabled = false;
  if (error) return setStatus("Couldn't save that: " + error.message, true);
  setStatus(rm ? "Removed." : "Added. It shows under “In Use” on the product page.");
  loadInUse().catch(fail("Couldn't reload"));
});

function readForm() {
  const v = {};
  app.querySelectorAll("[data-f]").forEach((el) => (v[el.dataset.f] = el.value.trim()));
  return v;
}

async function save() {
  const t = TYPES[tab];
  const v = readForm();
  if (!v.name) return setStatus("Please fill in the name.", true);
  const row = {};
  t.fields.forEach(([key, , kind]) => {
    if (kind === "brand" || kind === "release" || kind === "morebrands") return;
    row[key] = kind === "molds" ? v.molds.split(",").map((s) => s.trim()).filter(Boolean) : (v[key] || null);
  });
  row.name = v.name;
  if ("mold_code" in row) row.mold_code = (v.mold_code || "").toLowerCase().replace(/[^a-z0-9.]/g, "").slice(0, 8) || null;

  if (tab !== "brands") {
    // Brand: existing, or a new one (created when saving, below).
    if (!v.brand_name) return setStatus("Please type or pick a brand.", true);

    // Release date: year, optional month and day.
    const y = parseInt(v.rel_y, 10), m = parseInt(v.rel_m, 10), d = parseInt(v.rel_d, 10);
    if (v.rel_y && !(y > 1900 && y < 2200)) return setStatus("Release year doesn't look right.", true);
    if (v.rel_d && !(d >= 1 && d <= 31)) return setStatus("Release day should be 1–31.", true);
    if (v.rel_d && !m) return setStatus("Pick a month to go with the day.", true);
    const pad = (n) => String(n).padStart(2, "0");
    row.release_date = y ? `${y}-${pad(m || 1)}-${pad(d && m ? d : 1)}` : null;
    row.release_precision = d && m ? "day" : m ? "month" : "year";
  }

  const btn = app.querySelector('[data-act="save"]');
  btn.disabled = true;
  setStatus("Saving…");
  try {
    const typed = tab !== "brands" ? xSplit(v.brand_name) : [];   // "A x B" in the Brand box = brand A, second brand B
    if (tab !== "brands") row.brand_id = await brandIdFor(typed[0] || v.brand_name);
    if (tab !== "brands") {   // other brands on the same board
      const ids = [];
      for (const nn of typed.slice(1)) { const id = await brandIdFor(nn); if (id && id !== row.brand_id && !ids.includes(id)) ids.push(id); }
      for (const el of app.querySelectorAll(".me-extra")) {
        const nn = el.querySelector("[data-x]").value.trim();
        if (!nn) continue;
        const id = await brandIdFor(nn);
        if (id && id !== row.brand_id && !ids.includes(id)) ids.push(id);
      }
      row.extra_brand_ids = ids;
    }
    const brandName = brands.find((b) => b.id === row.brand_id)?.name || "";
    const slugBase = t.slug(row, brandName);
    let saved;
    if (editing.id) {
      // A refused update comes back as zero rows rather than an error.
      const { data, error } = await sb.from(tab).update(row).eq("id", editing.id).select();
      if (error) throw error;
      if (!data.length) throw { code: "42501", message: "not allowed" };
      saved = data[0];
    } else {
      saved = await insertWithSlug(tab, row, slugBase);
    }

    if (photo) {
      setStatus("Uploading photo…");
      const path = `${tab}/${saved.slug}-${Date.now().toString(36)}.${photo.ext}`;
      const { error: upErr } = await sb.storage.from(BUCKET).upload(path, photo.blob, { contentType: photo.blob.type, cacheControl: "31536000" });
      if (upErr) throw upErr;
      const url = sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      const { error } = await sb.from(tab).update({ image_path: url }).eq("id", saved.id);
      if (error) throw error;
      if (!photo.keepOld) await removeOurPhoto(editing.image_path); // the old one, if it was uploaded here (a recut keeps it)
      saved.image_path = url;
    }

    if (photo2) {
      setStatus("Uploading second photo…");
      const path = `${tab}/${saved.slug}-2-${Date.now().toString(36)}.${photo2.ext}`;
      const { error: upErr } = await sb.storage.from(BUCKET).upload(path, photo2.blob, { contentType: photo2.blob.type, cacheControl: "31536000" });
      if (upErr) throw upErr;
      const url = sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      const { error } = await sb.from(tab).update({ image_path_2: url }).eq("id", saved.id);
      if (error) throw error;
      if (!photo2.keepOld) await removeOurPhoto(editing.image_path_2);
      saved.image_path_2 = url;
    } else if (drop2 && editing.image_path_2) {
      const { error } = await sb.from(tab).update({ image_path_2: null }).eq("id", saved.id);
      if (error) throw error;
      await removeOurPhoto(editing.image_path_2);
      saved.image_path_2 = null;
    }
    drop2 = false; photo2 = null;
    if (tab === "brands") await loadBrands();
    photo = null;
    editing = saved;
    const li = list.tab === tab ? list.rows.findIndex((x) => x.id === saved.id) : -1;
    if (li >= 0) list.rows[li] = { ...list.rows[li], ...saved };   // so Previous / Next and the list show what you just saved
    if (fromReview) {   // finished reviewing this one: straight back to the Review page
      fromReview = false; editing = null; photo = null; photo2 = null; drop2 = false;
      document.querySelectorAll(".ad-tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === "review"));
      tab = "review"; rememberTab(tab); window.scrollTo({ top: 0, behavior: "instant" });
      await renderReview().catch(fail("Couldn't load the review list"));
      return setStatus("Saved ✓ It's live on the museum now.");
    }
    renderForm();
    setStatus(`Saved ✓ It's live on the museum now.`);
  } catch (err) {
    setStatus("Couldn't save: " + friendly(err), true);
    btn.disabled = false;
  }
}

// Insert with a unique web address (slug), adding a short suffix if it's taken.
async function insertWithSlug(table, row, base) {
  let slug = slugify(base);
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data, error } = await sb.from(table).insert({ ...row, slug }).select().single();
    if (!error) return data;
    if (error.code !== "23505") throw error;
    slug = `${slugify(base)}-${Math.random().toString(36).slice(2, 6)}`;
  }
  throw new Error("Couldn't make a unique address for this item.");
}

async function removeOurPhoto(url) {
  const marker = `/storage/v1/object/public/${BUCKET}/`;
  if (!url || !url.includes(marker)) return;
  await sb.storage.from(BUCKET).remove([url.split(marker)[1]]);
}

// Move every board from the open brand to another brand (as main brand and as an extra brand), then remove the open one.
async function mergeBrand() {
  const to = parseInt($("#merge-to").value, 10), from = editing.id, target = brands.find((b) => b.id === to);
  if (!to || !target) return setStatus("Choose which brand to merge into.", true);
  if (!confirm(`Move everything from “${editing.name}” into “${target.name}” and remove “${editing.name}”? This can't be undone.`)) return;
  setStatus("Merging…");
  try {
    for (const t of ["decks", "trucks", "wheels", "obstacles", "misc"]) {
      let r = await sb.from(t).update({ brand_id: to }).eq("brand_id", from).select("id");
      if (r.error) throw r.error;
      r = await sb.from(t).select("id,brand_id,extra_brand_ids").contains("extra_brand_ids", [from]);
      if (r.error) throw r.error;
      for (const row of r.data) {
        const ids = [...new Set(row.extra_brand_ids.map((i) => (i === from ? to : i)))].filter((i) => i !== row.brand_id);
        const u = await sb.from(t).update({ extra_brand_ids: ids }).eq("id", row.id);
        if (u.error) throw u.error;
      }
    }
    const d = await sb.from("brands").delete().eq("id", from).select("id");
    if (d.error || !d.data.length) throw d.error || { code: "42501", message: "not allowed" };
    await loadBrands();
    editing = null; photo = null; photo2 = null; drop2 = false;
    await loadList(); renderList();
    setStatus(`Merged into ${target.name}.`);
  } catch (err) { setStatus("Couldn't merge: " + friendly(err), true); }
}

async function del() {
  const t = TYPES[tab];
  if (!confirm(`Delete “${editing.name}”? This can't be undone.`)) return;
  setStatus("Deleting…");
  const { data, error } = await sb.from(tab).delete().eq("id", editing.id).select("id");
  if (error || !data.length) return setStatus("Couldn't delete: " + friendly(error || { code: "42501", message: "not allowed" }), true);
  await removeOurPhoto(editing.image_path).catch(() => {});
  if (tab === "brands") await loadBrands();
  setStatus(`Deleted the ${t.one}.`);
  editing = null;
  await loadList();
  renderList();
}

function friendly(err) {
  if (err.code === "23503") return "this brand still has boards. Move or delete them first.";
  if (err.code === "42501" || /row-level security|permission/i.test(err.message)) return "your account doesn't have permission to do that.";
  return err.message || String(err);
}

/* ---------- Photos ---------- */
// Every photo ends up the same size: decks match the collection deck photos (529×1200),
// trucks and wheels are square. The photo is scaled evenly (never stretched) and centred in the frame.
// Transparent PNGs are kept as they are; a solid backdrop (white sheet, grey card) is removed.
const PHOTO_SIZE = { decks: [529, 1200], trucks: [800, 800], wheels: [800, 800], obstacles: [800, 800], misc: [800, 800] };

// Misc things are sized so they take up the same AREA as the FBcon tee (about 71% of the frame): a tall hoodie fills a bit more of the height than a wide tee, a tiny keychain is capped at 97%.
function miscFill(w, h) { const r = Math.min(w, h) / Math.max(w, h); return Math.min(0.97, Math.sqrt(0.71 / r)); }
async function preparePhoto(file, fillOverride) {
  const head = new TextDecoder("latin1").decode(await file.slice(0, 6).arrayBuffer());
  if (file.type === "image/gif" || /\.gif$/i.test(file.name) || head.startsWith("GIF8")) return { blob: file.type === "image/gif" ? file : new Blob([file], { type: "image/gif" }), ext: "gif", preview: URL.createObjectURL(file) };   // GIFs are kept as they are so they keep playing
  const bitmap = await createImageBitmap(file);
  // Work at a moderate size so cleanup is quick even for big phone photos.
  const s0 = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * s0), h = Math.round(bitmap.height * s0);
  const work = document.createElement("canvas");
  work.width = w; work.height = h;
  const wctx = work.getContext("2d");
  wctx.drawImage(bitmap, 0, 0, w, h);
  const img = wctx.getImageData(0, 0, w, h);
  // Photos that already have a transparent background are left exactly as they are (only trimmed);
  // the backdrop is removed only from photos shot on a solid background.
  let box;
  if (hasTransparentEdges(img.data, w, h)) box = visibleBox(img.data, w, h);
  else { box = removeBackground(img.data, w, h); wctx.putImageData(img, 0, 0); }

  // Fit the trimmed board into the standard frame, centred, on a transparent background.
  const [W, H] = PHOTO_SIZE[tab] || PHOTO_SIZE.decks;
  // Trucks and wheels keep breathing room (the longest side fills 68% of the square) so they sit at the size
  // in the design instead of being zoomed to the edges; decks fill their tall frame.
  // Misc (shirts, hoodies, bags) is wide and flat, so it fills 90% of the frame like the FBcon tee; trucks, wheels and the rest keep 68%.
  const fill = fillOverride || (tab === "decks" ? 1 : tab === "misc" ? miscFill(box.w, box.h) : 0.68);
  const scale = Math.min(W / box.w, H / box.h) * fill;
  const dw = Math.round(box.w * scale), dh = Math.round(box.h * scale);
  const out = document.createElement("canvas");
  out.width = W; out.height = H;
  const octx = out.getContext("2d");
  octx.imageSmoothingQuality = "high";
  octx.drawImage(work, box.x, box.y, box.w, box.h, Math.round((W - dw) / 2), Math.round((H - dh) / 2), dw, dh);

  let blob = await new Promise((r) => out.toBlob(r, "image/webp", 0.88));
  if (!blob || blob.type !== "image/webp") blob = await new Promise((r) => out.toBlob(r, "image/png"));
  return { blob, ext: blob.type === "image/webp" ? "webp" : "png", preview: URL.createObjectURL(blob) };
}

// True when any of the photo's edge pixels are see-through, i.e. the background is already removed.
function hasTransparentEdges(px, w, h) {
  const a = (x, y) => px[(y * w + x) * 4 + 3];
  for (let x = 0; x < w; x += 2) if (a(x, 0) < 250 || a(x, h - 1) < 250) return true;
  for (let y = 0; y < h; y += 2) if (a(0, y) < 250 || a(w - 1, y) < 250) return true;
  return false;
}

// Makes a plain background transparent (flood-filled in from the edges, so light colours inside
// the graphic are kept) and returns the box around what's left.
function removeBackground(px, w, h) {
  const at = (x, y) => (y * w + x) * 4;
  const corners = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)];
  const bg = [0, 1, 2].map((c) => corners.reduce((sum, i) => sum + px[i + c], 0) / 4);
  const isBg = (i) => px[i + 3] < 16 ||
    Math.max(Math.abs(px[i] - bg[0]), Math.abs(px[i + 1] - bg[1]), Math.abs(px[i + 2] - bg[2])) <= 26;

  const seen = new Uint8Array(w * h);
  const stack = [];
  for (let x = 0; x < w; x++) stack.push(x, 0, x, h - 1);
  for (let y = 0; y < h; y++) stack.push(0, y, w - 1, y);
  while (stack.length) {
    const y = stack.pop(), x = stack.pop();
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const k = y * w + x;
    if (seen[k] || !isBg(k * 4)) continue;
    seen[k] = 1;
    px[k * 4 + 3] = 0;
    stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
  }
  // Soften the cut edge.
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const k = y * w + x;
    if (!seen[k] && (seen[k - 1] || seen[k + 1] || seen[k - w] || seen[k + w])) px[k * 4 + 3] = Math.min(px[k * 4 + 3], 140);
  }

  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (px[at(x, y) + 3] > 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return { x: 0, y: 0, w, h }; // nothing left: keep the whole photo
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// Box around the visible part of the photo.
function visibleBox(px, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (px[(y * w + x) * 4 + 3] > 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return { x: 0, y: 0, w, h };
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// Image view: turn one board's saved photo upside down and put it live right away.
async function rotateCard(card) {
  const row = list.rows[card.dataset.i];
  const btn = card.querySelector(".me-card-rot"), img = card.querySelector("img");
  btn.disabled = true; btn.textContent = "Rotating…";
  try {
    const bitmap = await createImageBitmap(await (await fetch(row.image_path, { cache: "no-store" })).blob());
    const c = document.createElement("canvas");
    c.width = bitmap.width; c.height = bitmap.height;
    const x = c.getContext("2d");
    x.translate(c.width, c.height); x.rotate(Math.PI); x.drawImage(bitmap, 0, 0);
    const blob = await new Promise((res) => c.toBlob(res, "image/png"));
    const path = `${tab}/${row.slug}-${Date.now().toString(36)}.png`;
    const { error: upErr } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: "image/png", cacheControl: "31536000" });
    if (upErr) throw upErr;
    const url = sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    const { data, error } = await sb.from(tab).update({ image_path: url }).eq("id", row.id).select("id");
    if (error || !data.length) throw error || { code: "42501", message: "not allowed" };
    const old = row.image_path;
    row.image_path = url; img.src = url;
    removeOurPhoto(old).catch(() => {});
    setStatus(`Rotated “${row.name}” ✓ Live on the site.`);
  } catch (err) {
    setStatus("Couldn't rotate: " + friendly(err), true);
  }
  btn.disabled = false; btn.textContent = "Rotate 180°";
}

// Turn the current photo (the one being added, or the saved one) upside down. Nothing goes live until Save.
async function swapPhotos() {   // the first and second photo trade places on the site right away (no new upload, nothing is deleted)
  const r = editing;
  if (!r?.id || !r.image_path || !r.image_path_2 || photo || photo2 || drop2) return;
  const btn = app.querySelector('[data-act="swap-photos"]'); if (btn) btn.disabled = true;
  try {
    const { data, error } = await sb.from(tab).update({ image_path: r.image_path_2, image_path_2: r.image_path }).eq("id", r.id).select();
    if (error) throw error;
    if (!data.length) throw { code: "42501", message: "not allowed" };
    editing = { ...r, image_path: data[0].image_path, image_path_2: data[0].image_path_2 };
    const li = list.tab === tab ? list.rows.findIndex((x) => x.id === r.id) : -1;
    if (li >= 0) list.rows[li] = { ...list.rows[li], image_path: data[0].image_path, image_path_2: data[0].image_path_2 };
    renderForm2();
    setStatus(`Swapped the photos on “${r.name}” ✓ Live on the site.`);
  } catch (err) {
    if (btn) btn.disabled = false;
    setStatus("Couldn't swap the photos: " + friendly(err), true);
  }
}
async function downloadPhoto(url, suffix) {   // the photo as it is on the site now, saved to the computer (so it can be edited and put back with Replace)
  if (!url) return;
  const ext = ((url.split("?")[0].split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png").slice(0, 4);
  const nm = ((editing.slug || editing.name || "photo") + suffix).replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 80) + "." + ext;
  try {
    const blob = await (await fetch(url, { cache: "no-store" })).blob();
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nm; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch { window.open(url, "_blank", "noopener"); }   // if the browser won't fetch it, open it so it can be saved from there
}
// Every misc photo gets the same size: longest side fills 90% of the frame. Ones already there are skipped; old files are kept.
async function fitAllMisc() {
  if (tab !== "misc") return;
  const { data: rows, error } = await sb.from("misc").select("id,slug,image_path").not("image_path", "is", null).order("id");
  if (error) return setStatus(friendly(error), true);
  const todo = [];
  setStatus(`Checking ${rows.length} photos…`);
  for (const r of rows) {
    if (/\.gif($|\?)/i.test(r.image_path)) continue;
    try {
      const blob = await (await fetch(r.image_path, { cache: "no-store" })).blob();
      const bmp = await createImageBitmap(blob);
      const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
      const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(bmp, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      if (!hasTransparentEdges(d, c.width, c.height)) continue;   // a photo with a backdrop: leave it, it needs a person to look at it
      const b = visibleBox(d, c.width, c.height);
      const fill = Math.max(b.w / c.width, b.h / c.height);
      if (Math.abs(fill - miscFill(b.w, b.h)) > 0.02) todo.push({ r, blob });
    } catch (e) { /* skip anything that will not load */ }
  }
  if (!todo.length) return setStatus("All misc photos are already the same size.");
  if (!confirm(`${todo.length} misc ${todo.length === 1 ? "photo is" : "photos are"} not the standard size. Resize ${todo.length === 1 ? "it" : "them"} now? The old files are kept.`)) return setStatus("Nothing changed.");
  let done = 0;
  for (const { r, blob } of todo) {
    setStatus(`Resizing ${++done} of ${todo.length}…`);
    try {
      const p = await preparePhoto(new File([blob], "photo.png", { type: blob.type || "image/png" }));
      const path = `misc/${r.slug}-${Date.now().toString(36)}.${p.ext}`;
      const up = await sb.storage.from(BUCKET).upload(path, p.blob, { contentType: p.blob.type, cacheControl: "31536000" });
      if (up.error) throw up.error;
      const url = sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      const { error: e2 } = await sb.from("misc").update({ image_path: url }).eq("id", r.id);
      if (e2) throw e2;
    } catch (e) { return setStatus(`Stopped at ${r.slug}: ${friendly(e)}`, true); }
  }
  setStatus(`Done: ${todo.length} resized. Refresh the museum to see them.`);
}
async function fillPhoto() {
  const src = photo?.preview || editing?.image_path;
  if (!src) return;
  setStatus("Scaling up…");
  try {
    const blob = await (await fetch(src, { cache: "no-store" })).blob();
    const p = await preparePhoto(new File([blob], "photo.png", { type: blob.type || "image/png" }));
    if (photo?.preview) URL.revokeObjectURL(photo.preview);
    photo = { ...p, keepOld: photo?.keepOld };
    app.querySelector(".me-photo-box").innerHTML = `<img src="${photo.preview}" alt="">`;
    formDirty = true;
    setStatus("Scaled up. Save to put it on the site.");
  } catch (err) { setStatus("Couldn't scale that photo: " + err.message, true); }
}
// Recut: cut the photo out again (photo.js, momsRecut), show old and new side by side, and let the admin pick.
// It only takes away (leftover backdrop, shadows, stray bits). Using it still needs Save; the old file is never deleted.
let recutPending = null;   // { slot: 1 | 2, p: prepared photo }
const recutBox = (slot) => app.querySelector(slot === 2 ? ".me-photo2 .me-photo-box" : ".me-photo > .me-photo-box");
function dropRecut(msg) {
  if (recutPending?.p?.preview) URL.revokeObjectURL(recutPending.p.preview);
  recutPending = null;
  app.querySelectorAll(".me-recut").forEach((el) => el.remove());
  if (msg) setStatus(msg);
}
async function recutPhoto(slot) {
  const src = slot === 2 ? (photo2?.preview || (!drop2 && editing?.image_path_2)) : (photo?.preview || editing?.image_path);
  if (!src) return;
  dropRecut();
  const btn = app.querySelector(`[data-act="${slot === 2 ? "recut2" : "recut"}"]`);
  if (btn) btn.disabled = true;
  setStatus("Recutting… the first one can take a few seconds.");
  try {
    if (!window.momsRecut) await new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = "/photo.js?r=" + Date.now(); sc.onload = ok; sc.onerror = () => no(new Error("couldn't load the cut-out tool")); document.head.appendChild(sc); });
    if (!window.momsRecut) throw new Error("couldn't load the cut-out tool");
    const blob = await (await fetch(src, { cache: "no-store" })).blob();
    if (/gif/i.test(blob.type)) throw new Error("GIFs can't be recut.");
    const cut = await window.momsRecut(blob);
    if (!cut) return setStatus("Couldn't find one clear thing to cut out in that photo. Nothing changed.", true);
    const p = await preparePhoto(new File([cut], "recut.png", { type: "image/png" }));
    recutPending = { slot, p };
    recutBox(slot)?.insertAdjacentHTML("afterend", `<div class="me-recut">
      <div class="me-recut-pair">
        <figure><div class="me-recut-img"><img src="${esc(src)}" alt=""></div><figcaption>Now</figcaption></figure>
        <figure><div class="me-recut-img"><img src="${p.preview}" alt=""></div><figcaption>Recut</figcaption></figure>
      </div>
      <div class="me-recut-actions"><button class="ad-btn ad-btn-dark" data-act="recut-use">Use recut</button><button class="ad-btn" data-act="recut-keep">Keep old</button></div>
    </div>`);
    setStatus("Compare the two, then pick one.");
  } catch (err) {
    setStatus("Couldn't recut that photo: " + (err.message || err), true);
  } finally { if (btn) btn.disabled = false; }
}
function useRecut() {
  if (!recutPending) return;
  const { slot, p } = recutPending;
  recutPending = null;   // the preview now belongs to the photo, so it is not revoked
  if (slot === 2) { if (photo2?.preview) URL.revokeObjectURL(photo2.preview); photo2 = { ...p, keepOld: true }; drop2 = false; }
  else { if (photo?.preview) URL.revokeObjectURL(photo.preview); photo = { ...p, keepOld: true }; }
  const box = recutBox(slot); if (box) box.innerHTML = `<img src="${p.preview}" alt="">`;
  app.querySelectorAll(".me-recut").forEach((el) => el.remove());
  formDirty = true;
  setStatus("Recut is in. Save to put it on the site. The old photo file is kept.");
}

async function rotatePhoto() {
  const src = photo?.preview || editing?.image_path;
  if (!src) return;
  setStatus("Rotating…");
  try {
    const bitmap = await createImageBitmap(await (await fetch(src, { cache: "no-store" })).blob());
    const c = document.createElement("canvas");
    c.width = bitmap.width; c.height = bitmap.height;
    const x = c.getContext("2d");
    x.translate(c.width, c.height); x.rotate(Math.PI);
    x.drawImage(bitmap, 0, 0);
    const blob = await new Promise((res) => c.toBlob(res, "image/png"));
    if (photo?.preview) URL.revokeObjectURL(photo.preview);
    photo = { blob, ext: "png", preview: URL.createObjectURL(blob), keepOld: photo?.keepOld };
    app.querySelector(".me-photo-box").innerHTML = `<img src="${photo.preview}" alt="">`;
    formDirty = true;
    setStatus("Rotated. Save to put it on the site.");
  } catch (err) {
    setStatus("Couldn't rotate that photo: " + err.message, true);
  }
}

fileInput.addEventListener("change", async () => {
  const file = fileInput.files[0];
  if (!file) return;
  setStatus("Preparing photo…");
  try {
    if (target === 2) {
      photo2 = await preparePhoto(file); drop2 = false; formDirty = true;
      renderForm2();
      return setStatus(`Second photo ready (${Math.round(photo2.blob.size / 1024)} KB). Save to upload it.`);
    }
    photo = await preparePhoto(file);
    const box = app.querySelector(".me-photo-box");
    box.innerHTML = `<img src="${photo.preview}" alt="">`;
    app.querySelector('[data-act="photo"]').textContent = "Replace photo";
    formDirty = true;
    setStatus(`Photo ready (${Math.round(photo.blob.size / 1024)} KB). Save to upload it.`);
  } catch (err) {
    setStatus("Couldn't read that image: " + err.message, true);
  }
});

/* ---------- Events ---------- */
function renderForm2() {   // redraw the form without losing what was typed
  const y = window.scrollY;
  const prev = {}; app.querySelectorAll("[data-f]").forEach((el) => (prev[el.dataset.f] = el.value));
  renderForm();
  app.querySelectorAll("[data-f]").forEach((el) => { if (el.dataset.f in prev) el.value = prev[el.dataset.f]; });
  formDirty = true; window.scrollTo(0, y);
}

/* ---------- Quick select: delete several, or move them to another section ---------- */
function paintSel() { const c = $("#me-selcount"); if (c) c.textContent = sel.size ? `${sel.size} selected` : "Tap entries to select them"; }
const COMMON = ["brand_id", "name", "color", "release_date", "release_precision", "description", "image_path", "image_path_2", "extra_brand_ids", "attributes", "extra_images"];
const HAS_SIZE = new Set(["decks", "trucks", "obstacles", "misc"]), HAS_MAT = new Set(["wheels", "obstacles", "misc"]);
async function selDelete() {
  const ids = [...sel]; if (!ids.length) return;
  if (!confirm(`Delete ${ids.length} ${ids.length === 1 ? "entry" : "entries"} from ${tab}? This can't be undone.`)) return;
  setStatus("Deleting…");
  const rows = list.rows.filter((r) => sel.has(r.id));
  const { data, error } = await sb.from(tab).delete().in("id", ids).select("id");
  if (error) return setStatus("Couldn't delete: " + friendly(error), true);
  const gone = new Set((data || []).map((d) => d.id));
  const done = [...gone];
  if (done.length) {   // tidy up what pointed at them
    await sb.from("collection_item_links").delete().eq("museum_type", tab).in("museum_id", done).then(() => {}, () => {});
    await sb.from("favorites").delete().eq("museum_type", tab).in("museum_id", done).then(() => {}, () => {});
    for (const r of rows) if (gone.has(r.id)) await removeOurPhoto(r.image_path).catch(() => {});
  }
  sel = new Set([...sel].filter((i) => !gone.has(i)));
  setStatus(`Deleted ${done.length}${done.length < ids.length ? ` (${ids.length - done.length} couldn't be deleted: not allowed)` : ""}.`);
  await loadList(); renderList();
}
async function selMove() {
  const to = $("#me-moveto")?.value, ids = [...sel];
  if (!ids.length) return setStatus("Select some entries first.", true);
  if (!to) return setStatus("Choose where to move them first.", true);
  if (!confirm(`Move ${ids.length} ${ids.length === 1 ? "entry" : "entries"} from ${tab} to ${to}? Details that ${to} doesn't have (like mold or duro) are left behind.`)) return;
  const rows = list.rows.filter((r) => sel.has(r.id)); let moved = 0;
  for (const r of rows) {
    setStatus(`Moving ${moved + 1} of ${rows.length}…`);
    try {
      const row = {}; COMMON.forEach((k) => { if (r[k] !== undefined) row[k] = r[k]; });
      if (HAS_SIZE.has(tab) && HAS_SIZE.has(to) && r.size != null) row.size = r.size;
      if (HAS_MAT.has(tab) && HAS_MAT.has(to) && r.material != null) row.material = r.material;
      if (tab === "wheels" && to === "wheels") row.duro = r.duro;
      const made = await insertWithSlug(to, row, `${r.name} ${r.color || ""} ${r.brands?.name || ""}`);
      await sb.from("collection_item_links").update({ museum_type: to, museum_id: made.id }).eq("museum_type", tab).eq("museum_id", r.id).then(() => {}, () => {});
      await sb.from("favorites").update({ museum_type: to, museum_id: made.id }).eq("museum_type", tab).eq("museum_id", r.id).then(() => {}, () => {});
      const del = await sb.from(tab).delete().eq("id", r.id).select("id");
      if (del.error || !del.data?.length) { await sb.from(to).delete().eq("id", made.id); throw del.error || new Error("not allowed"); }
      sel.delete(r.id); moved++;
    } catch (err) { setStatus(`Moved ${moved}. Stopped at “${r.name}”: ${friendly(err)}`, true); await loadList(); return renderList(); }
  }
  setStatus(`Moved ${moved} to ${to}.`);
  await loadList(); renderList();
}

function leaveForm() {
  return !editing || !(formDirty || photo || photo2) || confirm("Leave without saving your changes?");
}

app.addEventListener("input", (e) => {
  if (e.target.closest(".me-form")) formDirty = true;
});
app.addEventListener("click", async (e) => {
  if (selMode && tab !== "brands" && !editing && !e.target.closest("#me-selbar, .me-toolbar, .me-views, [data-act='more'], [data-act='all']")) {   // quick select: a click ticks the entry instead of opening it
    const c = e.target.closest(".me-item, .me-card, .me-q");
    if (c) { e.preventDefault(); const id = list.rows[c.dataset.i]?.id; if (id != null) { sel.has(id) ? sel.delete(id) : sel.add(id); c.classList.toggle("picked", sel.has(id)); paintSel(); } return; }
  }
  {
    const sa = e.target.closest("[data-act]")?.dataset.act;
    if (sa === "sel-toggle") { selMode = !selMode; if (!selMode) sel.clear(); return renderList(); }
    if (sa === "sel-all") { list.rows.forEach((r) => sel.add(r.id)); return renderList(); }
    if (sa === "sel-none") { sel.clear(); return renderList(); }
    if (sa === "sel-delete") return selDelete();
    if (sa === "sel-move") return selMove();
  }
  const card = e.target.closest(".me-card");
  if (card) {
    const a = e.target.closest("[data-act]")?.dataset.act;
    if (a === "rotate-card") return rotateCard(card);
    if (a === "open") { listY = window.scrollY; fromReview = false; editing = { ...list.rows[card.dataset.i] }; photo = null; photo2 = null; drop2 = false; return renderForm(); }
  }
  const item = e.target.closest(".me-item");
  if (item) {
    listY = window.scrollY; fromReview = false;
    editing = { ...list.rows[item.dataset.i] }; photo = null; photo2 = null; drop2 = false;
    photo = null;
    return renderForm();
  }
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "view-list" || act === "view-images") {
    view = act === "view-images" ? "images" : "list";
    try { localStorage.setItem("me-view", view); } catch {}
    await loadList().catch(fail("Couldn't load")); return renderList();
  }
  if (act === "new") { fromReview = false; editing = {}; photo = null; photo2 = null; drop2 = false; renderForm(); }
  if (act === "prev") stepTo(-1);
  if (act === "next") stepTo(1);
  if ((act === "next-review" || (act === "back" && fromReview)) && leaveForm()) {
    fromReview = false; editing = null; photo = null; photo2 = null; drop2 = false; setStatus("");
    document.querySelectorAll(".ad-tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === "review"));
    tab = "review"; rememberTab(tab); renderReview().catch(fail("Couldn't load the review list")); window.scrollTo({ top: 0, behavior: "instant" });
    return;
  }
  if (act === "back" && leaveForm()) { editing = null; photo = null; photo2 = null; drop2 = false; setStatus(""); await loadList().catch(fail("Couldn't load")); renderList(); }
  if (act === "all") {
    setStatus("Loading everything…");
    try { let before = -1; while (list.rows.length < list.total && list.rows.length !== before) { before = list.rows.length; await loadList(false); } setStatus(""); }
    catch (err) { fail("Couldn't load")(err); }
    renderList();
  }
  if (act === "more") { await loadList(false).catch(fail("Couldn't load")); renderList(); }
  if (act === "photo") { target = 1; fileInput.value = ""; fileInput.click(); }
  if (act === "add-extra") { app.querySelector(".me-extras").insertAdjacentHTML("beforeend", extraRow(null)); formDirty = true; }
  if (act === "rm-extra") { e.target.closest(".me-extra").remove(); formDirty = true; }
  if (act === "photo2") { target = 2; fileInput.value = ""; fileInput.click(); }
  if (act === "rm-photo2") { photo2 = null; drop2 = true; renderForm2(); }
  if (act === "rotate") rotatePhoto();
  if (act === "recut") recutPhoto(1);
  if (act === "recut2") recutPhoto(2);
  if (act === "recut-use") useRecut();
  if (act === "recut-keep") dropRecut("Kept the old photo. Nothing changed.");
  if (act === "fill") fillPhoto();
  if (act === "fit-misc") fitAllMisc();
  if (act === "swap-photos") swapPhotos();
  if (act === "dl-photo") downloadPhoto(editing.image_path, "");
  if (act === "dl-photo2") downloadPhoto(editing.image_path_2, "-photo2");
  if (act === "save") save();
  if (act === "duplicate" && leaveForm()) {   // a new entry with the same info; photos start empty
    const v = readForm(), copy = { ...editing };
    for (const k of ["id", "slug", "image_path", "image_path_2", "created_at", "updated_at"]) delete copy[k];
    TYPES[tab].fields.forEach(([key, , kind]) => { if (!["brand", "release", "morebrands", "molds"].includes(kind) && key in v) copy[key] = v[key] || null; });
    if (v.molds != null) copy.molds = v.molds.split(",").map((x) => x.trim()).filter(Boolean);
    fromReview = false; editing = copy; photo = null; photo2 = null; drop2 = false;
    renderForm(); formDirty = true;
    setStatus("Duplicated: add a photo and change the name or color, then press Add.");
  }
  if (act === "delete") del();
  if (act === "merge") mergeBrand();
});

document.querySelectorAll(".ad-tabs button").forEach((b) => b.addEventListener("click", async () => {
  if (!leaveForm()) return;
  tab = b.dataset.tab; fromReview = false; rememberTab(tab); sel.clear();
  editing = null; photo = null; list.search = ""; list.brand = ""; list.photo = "";
  document.querySelectorAll(".ad-tabs button").forEach((x) => x.classList.toggle("active", x === b));
  setStatus("");
  if (tab === "review") return renderReview().catch(fail("Couldn't load the review list"));
  if (tab === "links") return renderLinks().catch(fail("Couldn't load the In Use list"));
  if (tab === "details") return renderDetailsTab();
  if (tab === "molds") return renderMolds().catch(fail("Couldn't load the molds"));
  if (tab === "featured") return renderFeatured().catch(fail("Couldn't load the featured items"));
  await loadList().catch(fail("Couldn't load"));
  renderListNow(); listY = 0; window.scrollTo({ top: 0, behavior: "instant" });   // a different tab starts at the top
}));


/* ---------- Product links: "this item in my collection is that museum product" (kept apart from Review) ---------- */
let linkItems = [];
const setLinksBadge = (n) => { const b = $("#links-n"); if (b) { b.textContent = n; b.hidden = !n; } };
function renderDetailsTab() {   // its own tab now (it used to sit on top of Review)
  app.innerHTML = `<section class="me-inuse me-ds-box" id="ds-box"><h3>Missing details</h3><p class="me-count">Loading…</p></section>`;
  return renderDetailSuggestions().catch(fail("Couldn't load the missing details"));
}
async function renderLinks() {
  app.innerHTML = `<p class="me-count">Loading…</p>`;
  const { data, error } = await sb.from("collection_item_links").select("museum_type,museum_id,created_at,item:collection_items!inner(id,section,name,image_path,source_path,details,created_at,profiles(username))").eq("link_status", "pending").order("created_at");
  if (error) throw error;
  linkItems = (data || []).filter((l) => l.item).map((l) => ({ ...l.item, museum_type: l.museum_type, museum_id: l.museum_id }));
  const byType = {};
  linkItems.forEach((i) => (byType[i.museum_type] ||= new Set()).add(i.museum_id));
  const prods = {};
  await Promise.all(Object.entries(byType).map(async ([t, ids]) => {
    const { data: rows } = await sb.from(t).select("*,brands(name)").in("id", [...ids]);
    (rows || []).forEach((r) => (prods[t + ":" + r.id] = r));
  }));
  const paths = linkItems.map((i) => i.image_path).filter((p) => p && !/^https?:/.test(p));
  const urls = {};
  if (paths.length) (await sb.storage.from("uploads").createSignedUrls(paths, 3600)).data?.forEach((u) => (urls[u.path] = u.signedUrl));
  let index = {};
  try { const r = await fetch("/user-cuts/index.json?" + Date.now()); if (r.ok) index = await r.json(); } catch { /* quick cuts only */ }
  linkItems.forEach((i) => {
    const e = index[i.id];
    i.url = e && e.file && !e.bad && i.source_path && e.src === i.source_path && i.details?.cut !== "quick" ? "/" + e.file : /^https?:/.test(i.image_path || "") ? i.image_path : urls[i.image_path] || "";
    i.prod = prods[i.museum_type + ":" + i.museum_id];
  });
  setLinksBadge(linkItems.length);
  const kind = { decks: "Deck", setups: "Setup", wheels: "Wheels", trucks: "Trucks", obstacles: "Obstacle", misc: "Misc." };
  const LABEL = { trucks: "Trucks", wheels: "Wheels", maker: "Manufacturer", mold: "Mold", size: "Size", color: "Color", material: "Material", duro: "Duro", year: "Year" };
  const facts = (rows) => rows.filter(([, v]) => v).map(([k, v]) => `<div class="me-lk-row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("");
  app.innerHTML = `<p class="me-hint">People say the item in their collection is this museum board. Approve it and their item shows under “In Use” on that board's page.</p><p class="me-count">${linkItems.length} waiting</p><div class="me-lk-list">` + (linkItems.map((i, n) => {
    const who = i.profiles?.username || "someone", p = i.prod;
    const when = p?.release_date ? String(p.release_date).slice(0, p.release_precision === "year" ? 4 : 7) : "";
    const prodName = p ? [p.brands?.name, p.name].filter(Boolean).join(" · ") : "(product not found)";
    const mine = i.section === "setups"
      ? facts([["Deck", i.name], ...["trucks", "wheels"].map((k) => [LABEL[k], i.details?.[k]]), ["Size", i.details?.size]])
      : facts([["Name", i.name], ...["maker", "mold", "size", "color"].map((k) => [LABEL[k], i.details?.[k]])]);
    return `<article class="me-lk" data-i="${n}">
      <div class="me-lk-boxes">
        <section class="me-lk-box">
          <h3>The ${esc({ decks: "deck", wheels: "wheels", trucks: "trucks", obstacles: "obstacle", misc: "item" }[i.museum_type] || "product")} in the museum</h3>
          <div class="me-lk-img">${p?.image_path ? `<img src="${esc(p.image_path)}" alt="">` : "<span>No photo</span>"}</div>
          <div class="me-lk-facts">${facts([["Name", prodName], ["Color", p?.color], ["Shape", p?.shape], ["Size", p?.size], ["Released", when]])}
            ${p ? `<a href="board.html?type=${esc(i.museum_type)}&slug=${esc(p.slug)}" target="_blank" rel="noopener">Open its museum page ↗</a>` : ""}</div>
        </section>
        <section class="me-lk-box">
          <h3>${esc(kind[i.section] || i.section)} from <a href="/u/${esc(who)}" target="_blank" rel="noopener">${esc(who)}</a>'s collection</h3>
          <div class="me-lk-img">${i.url ? `<img src="${esc(i.url)}" alt="">` : "<span>No photo</span>"}</div>
          <div class="me-lk-facts">${mine}</div>
        </section>
      </div>
      <div class="me-lk-act"><button class="ad-btn ad-btn-dark" data-act="lk-ok">Approve link</button> <button class="ad-btn me-danger" data-act="lk-no">Reject</button></div>
    </article>`;
  }).join("") || `<p class="me-empty">No product links waiting.</p>`) + `</div>`;
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act='lk-ok'],[data-act='lk-no']");
  if (!b) return;
  const card = b.closest(".me-lk"), it = card && linkItems[card.dataset.i];
  if (!it) return;
  b.disabled = true;
  const ok = b.dataset.act === "lk-ok";
  const link = sb.from("collection_item_links");
  const { error } = await (ok ? link.update({ link_status: "approved" }) : link.delete()).eq("item_id", it.id).eq("museum_type", it.museum_type).eq("museum_id", it.museum_id);
  if (error) { b.disabled = false; return setStatus("Couldn't save that: " + error.message); }
  linkItems[card.dataset.i] = null; card.remove();
  setLinksBadge(linkItems.filter(Boolean).length);
  setStatus(ok ? "Link approved. It now shows under the product." : "Link rejected.");
});


/* ---------- Featured: hide items from the Featured Setups page ---------- */
// The Featured Setups page shows every approved item from every public collection. Hiding an item here only takes it off that page
// (a flag on the item); it stays in its owner's collection and on its own page. The usual edit tools stay where they were: "Edit" opens the owner's
// collection page, where you can change or hide their entries and photos.
let featRows = [];
// Your own hand-uploaded setups and decks that have extra empty space around the board look small next to everyone else's. This crops that space and
// puts the board in the standard 530x1200 frame (board ~96% tall). Only photos you uploaded yourself (no automatic re-cut involved), only your own account; old files are kept.
async function fitMySetups() {
  const { data: { session } } = await sb.auth.getSession();
  const me = session?.user?.id; if (!me) return setStatus("Sign in first.", true);
  const mine = featRows.filter((r) => r.user_id === me && ["setups", "decks"].includes(r.section) && r.image_path && !r.source_path && !/^https?:/.test(r.image_path) && !/\.gif$/i.test(r.image_path));
  setStatus(`Checking ${mine.length} of your photos…`);
  const todo = [];
  for (const r of mine) {
    try {
      const blob = (await sb.storage.from("uploads").download(r.image_path)).data; if (!blob) continue;
      const bm = await createImageBitmap(blob);
      const c = document.createElement("canvas"); c.width = bm.width; c.height = bm.height;
      const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(bm, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      if (!hasTransparentEdges(d, c.width, c.height)) continue;
      const b = visibleBox(d, c.width, c.height);
      if (b.h / c.height < 0.9) todo.push({ r, bm, b });
    } catch (e) { /* skip */ }
  }
  if (!todo.length) return setStatus("None of your setups or decks need enlarging.");
  if (!confirm(`${todo.length} of your own setups/decks sit small in their picture (${todo.map((t) => t.r.name).slice(0, 4).join(", ")}${todo.length > 4 ? ", …" : ""}). Enlarge them to match the others? Old files are kept.`)) return setStatus("Nothing changed.");
  let done = 0;
  for (const { r, bm, b } of todo) {
    setStatus(`Enlarging ${++done} of ${todo.length}…`);
    try {
      const W = 530, H = 1200, k = Math.min((W * 0.96) / b.w, (H * 0.96) / b.h);
      const out = document.createElement("canvas"); out.width = W; out.height = H;
      const o = out.getContext("2d"); o.imageSmoothingQuality = "high";
      o.drawImage(bm, b.x, b.y, b.w, b.h, (W - b.w * k) / 2, (H - b.h * k) / 2, b.w * k, b.h * k);
      const blob = await new Promise((res) => out.toBlob(res, "image/png"));
      const path = `${me}/${crypto.randomUUID()}.png`;
      const up = await sb.storage.from("uploads").upload(path, blob, { contentType: "image/png", cacheControl: "3600" });
      if (up.error) throw up.error;
      const { data, error } = await sb.from("collection_items").update({ image_path: path }).eq("id", r.id).select("id");
      if (error || !data?.length) { sb.storage.from("uploads").remove([path]).catch(() => {}); throw error || new Error("not saved"); }
      r.image_path = path;
    } catch (e) { return setStatus(`Stopped at ${r.name}: ${friendly(e)}`, true); }
  }
  setStatus(`Done: enlarged ${todo.length}. They show on the Featured page and your collection after a refresh.`);
}
async function renderFeatured() {
  app.innerHTML = `<p class="me-count">Loading…</p>`;
  featRows = await allRows(() => sb.from("collection_items").select("id,user_id,section,name,details,image_path,source_path,profiles(username)").eq("status", "approved").order("id"));
  app.innerHTML = `<p class="me-count" id="feat-count"></p>
    <div class="me-feat-bar"><input id="feat-q" type="search" placeholder="Search name or username" autocomplete="off">
      <select id="feat-sec"><option value="">All sections</option><option value="setups">Setups</option><option value="decks">Decks</option><option value="obstacles">Obstacles</option><option value="wheels">Wheels</option><option value="trucks">Trucks</option><option value="misc">Misc.</option></select>
      <label><input id="feat-hid" type="checkbox"> Hidden only</label>
      <button class="ad-btn" data-act="feat-fit" title="Finds your own hand-uploaded setups and decks that sit small in their picture and enlarges them to match everyone else's. Only yours; nobody else's photos are touched.">Enlarge my small setups</button></div>
    <div id="feat-list" class="me-feat"></div>`;
  drawFeatured();
}
function drawFeatured() {
  const q = ($("#feat-q")?.value || "").trim().toLowerCase(), sec = $("#feat-sec")?.value || "", only = $("#feat-hid")?.checked;
  const list = $("#feat-list"); if (!list) return;
  const hid = featRows.filter((r) => r.details?.featured_hidden).length;
  $("#feat-count").textContent = `${featRows.length} items in collections, ${hid} hidden from the Featured page. (The Featured page shows setups, decks, obstacles and misc.; wheels and trucks are off for now.)`;
  const rows = featRows.filter((r) => (!sec || r.section === sec) && (!only || r.details?.featured_hidden) && (!q || (r.name || "").toLowerCase().includes(q) || (r.profiles?.username || "").toLowerCase().includes(q))).slice(0, 300);
  list.innerHTML = rows.map((r) => { const h = !!r.details?.featured_hidden, u = r.profiles?.username || "";
    return `<div class="me-feat-row${h ? " is-hidden" : ""}" data-id="${esc(r.id)}"><span class="me-feat-pic"><img alt="" data-pic="${esc(r.id)}"></span><span><b>${esc(r.name || "(no name)")}</b></span><span class="me-meta">${esc(r.section)} · ${esc(u)}</span>
      <span class="me-feat-act"><button class="ad-btn" data-act="feat-photo">Photo</button> <a class="ad-btn" href="/u/${esc(u)}" target="_blank" rel="noopener">Edit ↗</a> <button class="ad-btn${h ? "" : " me-danger"}" data-act="feat-toggle">${h ? "Show" : "Hide"}</button></span></div>`; }).join("") || `<p class="me-empty">Nothing matches.</p>`;
  fillFeatPics(rows);
}
// a small picture on each row: the one the pages show right now (the re-cut when it is the active one, otherwise the photo as saved)
const featPic = {};
async function fillFeatPics(rows) {
  const cuts = await loadFeatCuts();
  const need = [];
  rows.forEach((r) => {
    if (featPic[r.id]) return;
    const rc = featRefined(r, cuts);
    if (rc && featNow(r, rc) === "refined") featPic[r.id] = "/" + rc.file + "?c=1";
    else if (/^https?:/.test(r.image_path || "")) featPic[r.id] = r.image_path;
    else if (r.image_path) need.push(r);
  });
  for (let k = 0; k < need.length; k += 200) {
    const part = need.slice(k, k + 200);
    const { data } = await sb.storage.from("uploads").createSignedUrls(part.map((r) => r.image_path), 3600);
    (data || []).forEach((u) => { const r = part.find((x) => x.image_path === u.path); if (r && u.signedUrl) featPic[r.id] = u.signedUrl; });
  }
  document.querySelectorAll("#feat-list img[data-pic]").forEach((im) => { const u = featPic[im.dataset.pic]; if (u && im.getAttribute("src") !== u) im.src = u; });
}
document.addEventListener("input", (e) => { if (tab === "featured" && ["feat-q"].includes(e.target.id)) drawFeatured(); });
document.addEventListener("change", (e) => { if (tab === "featured" && ["feat-sec", "feat-hid"].includes(e.target.id)) drawFeatured(); });
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act='feat-toggle']");
  if (!b || tab !== "featured") return;
  const row = featRows.find((r) => r.id === b.closest(".me-feat-row").dataset.id); if (!row) return;
  b.disabled = true;
  const details = { ...(row.details || {}) };
  if (details.featured_hidden) delete details.featured_hidden; else details.featured_hidden = true;
  const { error } = await sb.from("collection_items").update({ details }).eq("id", row.id);
  b.disabled = false;
  if (error) return setStatus("Couldn't save that: " + error.message, true);
  row.details = details;
  setStatus(details.featured_hidden ? "Hidden from Featured Setups." : "Showing on Featured Setups again.");
  drawFeatured();
});


/* ---- Photo tools for one item: see both cuts and pick one, download the original, replace the photo ---- */
let featCuts = null;
async function loadFeatCuts() { if (featCuts) return featCuts; try { const r = await fetch("/user-cuts/index.json", { cache: "no-cache" }); featCuts = r.ok ? await r.json() : {}; } catch { featCuts = {}; } return featCuts; }
const signedUpload = async (p, opts) => (!p ? "" : /^https?:/.test(p) ? p : (await sb.storage.from("uploads").createSignedUrl(p, 3600, opts)).data?.signedUrl || "");
const featRefined = (row, cuts) => { const rc = cuts[row.id]; return rc && rc.file && row.source_path && rc.src === row.source_path ? rc : null; };
// which one the pages show: the stronger re-cut unless it failed its check or the first cut was chosen
const featNow = (row, rc) => rc && row.details?.cut !== "quick" && (!rc.bad || row.details?.cut === "refined") ? "refined" : "quick";
async function openFeatPhoto(row) {
  const cuts = await loadFeatCuts();
  document.getElementById("me-photo-modal")?.remove();
  const box = document.createElement("div"); box.id = "me-photo-modal"; box.className = "me-modal";
  const draw = async (note) => {
    const rc = featRefined(row, cuts), now = featNow(row, rc), quick = await signedUpload(row.image_path);
    const col = (key, title, url, sub) => `<div class="me-cut"><div class="me-cut-img">${url ? `<img src="${esc(url)}" alt="${esc(title)}">` : "<span>No image</span>"}</div><b>${title}</b><span class="me-meta">${esc(sub)}</span>
      ${rc ? `<button class="ad-btn${now === key ? "" : " ad-btn-dark"}" data-cut="${key}"${now === key ? " disabled" : ""}>${now === key ? "Showing" : "Use this one"}</button>` : ""}</div>`;
    box.innerHTML = `<div class="me-modal-panel" role="dialog" aria-label="Photo tools">
      <p class="me-modal-head"><b>${esc(row.name || "(no name)")}</b> <span class="me-meta">${esc(row.section)} · ${esc(row.profiles?.username || "")}</span> <button class="ad-btn" data-close>Close</button></p>
      <div class="me-cuts">${col("quick", rc ? "Quick cut" : "Photo", quick, rc ? "Made on upload, in the browser" : "The only version saved")}${rc ? col("refined", "Refined cut", "/" + rc.file + "?c=1", rc.bad ? "Failed the quality check, so it isn't shown unless you pick it" : "Stronger model" + (rc.q ? " · shape score " + rc.q : "")) : ""}</div>
      <div class="me-modal-actions"><button class="ad-btn" data-dl>Download original photo</button>
        <label class="ad-btn ad-btn-dark">Replace photo<input type="file" accept="image/*" hidden data-replace></label>
        <label class="me-keep"><input type="checkbox" data-keep checked> Keep the image exactly as uploaded (no cut-out, trimming, resizing or filled-in holes)</label></div>
      <p class="me-modal-msg" aria-live="polite">${esc(note || "")}</p></div>`;
  };
  const say = (t) => { const m = box.querySelector(".me-modal-msg"); if (m) m.textContent = t; };
  const close = () => { box.remove(); document.removeEventListener("keydown", onKey); drawFeatured(); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  box.addEventListener("click", async (e) => {
    if (e.target === box || e.target.closest("[data-close]")) return close();
    const pick = e.target.closest("[data-cut]")?.dataset.cut;
    if (pick) {
      const details = { ...(row.details || {}), cut: pick };
      const { error } = await sb.from("collection_items").update({ details }).eq("id", row.id);
      if (error) return say("Couldn't save that: " + error.message);
      row.details = details; await draw((pick === "quick" ? "Quick" : "Refined") + " cut is showing now."); return;
    }
    if (e.target.closest("[data-dl]")) {
      const p = row.source_path || row.image_path; if (!p) return say("There's no photo saved for this item.");
      const ext = (p.split(".").pop() || "jpg").toLowerCase(), nm = ((row.profiles?.username || "") + "-" + (row.name || "photo")).replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 80) + "." + ext;
      const url = await signedUpload(p, { download: nm }); if (!url) return say("Couldn't get the original.");
      const a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener"; a.download = ""; document.body.appendChild(a); a.click(); a.remove();
    }
  });
  box.addEventListener("change", async (e) => {
    const file = e.target.matches("[data-replace]") && e.target.files[0]; if (!file) return;
    try {
      say("Uploading…");
      const keep = box.querySelector("[data-keep]")?.checked;
      let p;
      if (keep) {   // your file goes in untouched: nothing is cut, trimmed, resized or filled in
        const ext = { "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg", "image/gif": "gif" }[file.type];
        if (!ext) throw new Error("Keep-as-uploaded works with PNG, WebP, JPG or GIF files.");
        if (file.size > 10 * 1024 * 1024) throw new Error("That file is over 10 MB. Make it smaller and try again.");
        p = { blob: file, ext, type: file.type };
      } else {
        if (!window.momsPreparePhoto) await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "/photo.js"; s.onload = ok; s.onerror = () => no(new Error("couldn't load the photo tool")); document.head.appendChild(s); });
        p = await window.momsPreparePhoto(file, row.section);
      }
      const { data: { session } } = await sb.auth.getSession();
      const path = `${session.user.id}/${crypto.randomUUID()}.${p.ext}`;   // an admin's uploads go in the admin's own folder
      const up = await sb.storage.from("uploads").upload(path, p.blob, { contentType: p.type, cacheControl: "3600" });
      if (up.error) throw up.error;
      // source_path is cleared on purpose: a photo you replace is final, so no automatic re-cut can replace it later. The old files are kept.
      const { data, error } = await sb.from("collection_items").update({ image_path: path, source_path: null }).eq("id", row.id).select("id");
      if (error || !data?.length) { sb.storage.from("uploads").remove([path]).catch(() => {}); throw error || new Error("not saved"); }
      row.image_path = path; row.source_path = null;
      await draw(keep ? "Photo replaced, exactly as you uploaded it. No automatic re-cut will change it." : "Photo replaced. It's final: no automatic re-cut will change it.");
    } catch (err) { say("Couldn't replace the photo: " + (err.message || err)); }
  });
  await draw();
  document.body.appendChild(box);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act='feat-photo']");
  if (!b || tab !== "featured") return;
  const row = featRows.find((r) => r.id === b.closest(".me-feat-row").dataset.id); if (row) openFeatPhoto(row).catch(fail("Couldn't open the photo tools"));
});

/* ---------- Molds: every mold name in use, to rename or merge ---------- */
// Molds are plain text on each deck (museum decks keep a list, collection decks one name), so this gathers them all,
// shows how many boards use each spelling, and lets you rename one or merge it into another everywhere at once.
let moldRows = [];   // [{ name, museum: [deck rows], coll: [collection rows] }]
async function allRows(make) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make().range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}
async function renderMolds() {
  app.innerHTML = `<p class="me-count">Loading…</p>`;
  const [decks, items] = await Promise.all([
    allRows(() => sb.from("decks").select("id,molds").order("id")),
    allRows(() => sb.from("collection_items").select("id,details").eq("section", "decks").order("id")),
  ]);
  const by = new Map();
  const slot = (n) => by.get(n) || by.set(n, { name: n, museum: [], coll: [] }).get(n);
  decks.forEach((d) => (d.molds || []).forEach((m) => { if (m && m.trim()) slot(m).museum.push(d); }));
  items.forEach((i) => { const m = (i.details?.mold || "").trim(); if (m) slot(m).coll.push(i); });
  moldRows = [...by.values()].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.name.localeCompare(b.name));
  drawMolds();
}
function drawMolds(open) { window.momsKeepScroll ? window.momsKeepScroll(app, () => drawMoldsNow(open)) : drawMoldsNow(open); }
function drawMoldsNow(open) {
  const names = moldRows.map((m) => m.name);
  app.innerHTML = `<p class="me-count">${moldRows.length} molds. Rename fixes a spelling everywhere; Merge moves everything from one mold into another.</p><div class="me-molds">` +
    moldRows.map((m, i) => `<div class="me-mold" data-i="${i}">
      <span class="me-name"><b>${esc(m.name)}</b></span>
      <span class="me-meta">${m.museum.length} in the museum · ${m.coll.length} in collections</span>
      ${open === i ? `<span class="me-mold-edit"><input class="me-mold-in" value="${esc(m.name)}" maxlength="60"> <button class="ad-btn ad-btn-dark" data-act="mold-save">Save</button> <button class="ad-btn" data-act="mold-cancel">Cancel</button></span>`
        : `<span class="me-mold-edit"><button class="ad-btn" data-act="mold-rename">Rename</button>
        <select class="me-mold-merge" aria-label="Merge ${esc(m.name)} into"><option value="">Merge into…</option>${names.map((n, j) => j === i ? "" : `<option value="${j}">${esc(n)}</option>`).join("")}</select></span>`}
    </div>`).join("") + `</div>`;
  if (open != null) app.querySelector(".me-mold-in")?.select();
}
async function moldReplace(m, to) {
  to = to.trim().replace(/\s+/g, " ");
  if (!to || to === m.name) return;
  const want = moldRows.find((x) => x.name === to);
  const n = m.museum.length + m.coll.length;
  if (want && !confirm(`Merge “${m.name}” into “${to}”? That changes ${n} board${n === 1 ? "" : "s"}.`)) return;
  setStatus("Saving…");
  const jobs = [];
  m.museum.forEach((d) => {
    const next = [...new Set((d.molds || []).map((x) => (x === m.name ? to : x)))];
    jobs.push(sb.from("decks").update({ molds: next }).eq("id", d.id));
  });
  m.coll.forEach((i) => jobs.push(sb.from("collection_items").update({ details: { ...i.details, mold: to } }).eq("id", i.id)));
  const res = await Promise.all(jobs);
  const bad = res.find((r) => r.error);
  if (bad) return setStatus("Couldn't save every board: " + friendly(bad.error), true);
  // the suggestion list people pick from while typing
  try {
    const have = await sb.from("user_terms").select("id").eq("kind", "mold").eq("name", to).limit(1);
    if (have.data?.length) await sb.from("user_terms").delete().eq("kind", "mold").eq("name", m.name);
    else await sb.from("user_terms").update({ name: to }).eq("kind", "mold").eq("name", m.name);
  } catch { /* the suggestion list is optional */ }
  setStatus(want ? `Merged into ${to}.` : `Renamed to ${to}.`);
  await renderMolds();
}
app.addEventListener("click", (e) => {
  const act = e.target.closest("[data-act]")?.dataset.act, row = e.target.closest(".me-mold");
  if (!row || !act?.startsWith("mold-")) return;
  const i = +row.dataset.i;
  if (act === "mold-rename") drawMolds(i);
  if (act === "mold-cancel") drawMolds();
  if (act === "mold-save") moldReplace(moldRows[i], row.querySelector(".me-mold-in").value).catch(fail("Couldn't rename"));
});
app.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || !e.target.classList.contains("me-mold-in")) return;
  e.preventDefault();
  const row = e.target.closest(".me-mold");
  moldReplace(moldRows[+row.dataset.i], e.target.value).catch(fail("Couldn't rename"));
});
app.addEventListener("change", (e) => {
  if (!e.target.classList.contains("me-mold-merge") || !e.target.value) return;
  const row = e.target.closest(".me-mold");
  moldReplace(moldRows[+row.dataset.i], moldRows[+e.target.value].name).catch(fail("Couldn't merge"));
});

/* ---------- Review: what people uploaded, waiting for you ---------- */
// Photos people upload sit in a private folder. Nothing is public until you approve it here.
let reviewItems = [];
let rvFilter = "all";   // which kind the Review list is showing: all, decks, trucks, wheels, obstacles, misc
function applyReviewFilter() {
  const counts = {};
  reviewItems.forEach((x) => { if (x) counts[x.r.section] = (counts[x.r.section] || 0) + 1; });
  if (rvFilter !== "all" && !counts[rvFilter]) rvFilter = "all";
  document.querySelectorAll(".me-filter button").forEach((b) => b.classList.toggle("active", b.dataset.sec === rvFilter));
  const shown = new Set();   // people with at least one card matching the filters (folded or not)
  document.querySelectorAll(".me-rv").forEach((c) => {
    const match = !((rvFilter !== "all" && c.dataset.sec !== rvFilter) || (rvUser && c.dataset.user !== rvUser));
    const gk = rvSort === "brand" ? "b:" + c.dataset.brand : c.dataset.user;   // the group this card sits under
    if (match) shown.add(gk);
    c.hidden = !match || ((rvSort === "user" || rvSort === "brand") && rvFolded.has(gk));
  });
  document.querySelectorAll(".me-rv-user").forEach((h) => {
    h.hidden = !shown.has(h.dataset.user);
    const f = rvFolded.has(h.dataset.user), b = h.querySelector(".me-fold"); if (b) b.textContent = f ? "▸" : "▾";
  });
  const fa = document.getElementById("rv-foldall"); if (fa) fa.hidden = rvSort !== "user" && rvSort !== "brand";
  document.querySelectorAll(".me-sort button[data-s]").forEach((b) => b.classList.toggle("active", b.dataset.s === rvSort));
  const pick = document.getElementById("rv-userpick"); if (pick) pick.innerHTML = rvUser ? ` Showing only ${esc(rvUser)} <button class="ad-btn" data-act="rv-user" data-user="">Show everyone</button>` : "";
  document.querySelectorAll(".me-bulk button[data-section]").forEach((b) => { b.hidden = rvFilter !== "all" && b.dataset.section !== rvFilter; });
}
const rvFolded = new Set();   // people whose cards are folded away so the others are quicker to reach
let rvSort = "oldest", rvUser = "";   // how the Review list is ordered, and (optionally) one submitter to show
const rvWho = (x) => x.r.profiles?.username || "someone";
const rvBrand = (x) => String(rvValue(x, "brand") || "").trim() || "No brand";
// the cards, in the chosen order; "By user" puts each person's submissions together under their name
function rvCards() {
  const order = reviewItems.map((x, i) => ({ x, i })).filter((o) => o.x);
  if (rvSort === "newest") order.reverse();
  if (rvSort === "user") order.sort((a, b) => rvWho(a.x).toLowerCase().localeCompare(rvWho(b.x).toLowerCase()) || a.i - b.i);
  if (rvSort === "brand") {   // "By brand": each brand's things together under its name, with Approve all buttons
    const bk = (x) => (rvBrand(x) === "No brand" ? "\uffff" : rvBrand(x).toLowerCase());
    order.sort((a, b) => bk(a.x).localeCompare(bk(b.x)) || a.i - b.i);
    const nb = {}; order.forEach(({ x }) => { nb[rvBrand(x)] = (nb[rvBrand(x)] || 0) + 1; });
    let lastB = null;
    return (order.map(({ x, i }) => {
      const b = rvBrand(x), head = b !== lastB ? `<h3 class="me-rv-user me-rv-bhead" data-user="${esc("b:" + b)}"><button class="ad-btn me-fold" data-act="rv-fold" data-user="${esc("b:" + b)}" title="Fold away / open up" aria-label="Fold away or open up ${esc(b)}">▾</button> <strong>${esc(b)} (${nb[b]})</strong> ${rvBrandButtons(b)}</h3>` : "";
      lastB = b;
      return head + rvCard(x, i);
    }).join("") || `<p class="me-empty">Nothing waiting.</p>`);
  }
  const per = {}; order.forEach(({ x }) => { per[rvWho(x)] = (per[rvWho(x)] || 0) + 1; });
  let last = null;
  return (order.map(({ x, i }) => {
    const head = rvSort === "user" && rvWho(x) !== last ? `<h3 class="me-rv-user" data-user="${esc(rvWho(x))}"><button class="ad-btn me-fold" data-act="rv-fold" data-user="${esc(rvWho(x))}" title="Fold away / open up" aria-label="Fold away or open up ${esc(rvWho(x))}">▾</button> <button class="ad-btn" data-act="rv-user" data-user="${esc(rvWho(x))}">${esc(rvWho(x))} (${per[rvWho(x)]})</button> ${rvUserButtons(rvWho(x))}</h3>` : "";
    last = rvWho(x);
    return head + rvCard(x, i);
  }).join("") || `<p class="me-empty">Nothing waiting.</p>`);
}
// "Approve all decks (3)" next to a person's name: one button per kind of thing they have waiting
function rvUserButtons(user) {
  const n = {};
  reviewItems.forEach((x) => { if (x && rvWho(x) === user) n[x.r.section] = (n[x.r.section] || 0) + 1; });
  return ["decks", "trucks", "wheels", "obstacles", "misc"].filter((k) => n[k]).map((k) => `<button class="ad-btn" data-act="rv-user-sec" data-user="${esc(user)}" data-section="${k}">Approve all ${k} (${n[k]})</button>`).join(" ");
}
// "Approve all decks (3)" next to a brand's name, the same as next to a person's
function rvBrandButtons(brand) {
  const n = {};
  reviewItems.forEach((x) => { if (x && rvBrand(x) === brand) n[x.r.section] = (n[x.r.section] || 0) + 1; });
  return ["decks", "trucks", "wheels", "obstacles", "misc"].filter((k) => n[k]).map((k) => `<button class="ad-btn" data-act="rv-brand-sec" data-brand="${esc(brand)}" data-section="${k}">Approve all ${k} (${n[k]})</button>`).join(" ");
}
// What can be typed on a waiting row. A submission keeps these in "fields"; a collection item in its name and "details".
const RV_COMMON = [["name", "Name"], ["brand", "Brand"], ["collab", "Second brand"], ["color", "Color"]];
const RV_FIELDS = { decks: [["size", "Size"], ["mold", "Mold"], ["shape", "Shape"], ["year", "Year"], ["description", "Description"]],
  trucks: [["size", "Size"], ["year", "Year"], ["description", "Description"]], wheels: [["material", "Material"], ["duro", "Duro"], ["year", "Year"], ["description", "Description"]],
  obstacles: [["size", "Size"], ["material", "Material"], ["year", "Year"], ["description", "Description"]], misc: [["size", "Size"], ["material", "Material"], ["year", "Year"], ["description", "Description"]] };
const rvKey = (x, k) => (x.kind === "item" && k === "brand" ? "maker" : k);
const rvValue = (x, k) => (x.kind === "item" ? (k === "name" ? x.r.name : x.r.details?.[rvKey(x, k)]) : x.r.fields?.[k]) || "";
function rvCard(x, i) {
  const r = x.r, who = rvWho(x);
  const box = ([k, label]) => `<label class="me-rv-f me-rv-${k}"><span>${label}</span><input class="me-q-in" data-rv="${k}" value="${esc(rvValue(x, k))}" aria-label="${label}" autocomplete="off"${k === "brand" || k === "collab" ? ' list="rv-brands"' : ""}></label>`;
  return `<div class="me-rv" data-i="${i}" data-sec="${esc(r.section)}" data-user="${esc(who)}" data-brand="${esc(rvBrand(x))}">
    <div class="me-rv-img">${x.url ? `<img src="${esc(x.url)}" alt="" loading="lazy">` : `<span>No photo</span>`}${x.url2 ? `<img src="${esc(x.url2)}" alt="" title="Second photo" loading="lazy">` : ""}</div>
    <div class="me-rv-info">
      <div class="me-rv-fields">${[...RV_COMMON, ...(RV_FIELDS[r.section] || [])].map(box).join("")}</div>
      <div class="me-rv-sim" data-sim="${i}"></div>
      <em>${x.kind === "item" ? "collection" : "museum submission"} · ${esc(r.section)} · by <a href="/u/${esc(who)}" target="_blank" rel="noopener">${esc(who)}</a>${r.fields?.notes ? ` · ${esc(r.fields.notes)}` : ""}</em>
    </div>
    <div class="me-rv-act"><button class="ad-btn ad-btn-dark" data-act="rv-ok">${x.kind === "sub" ? "Add to museum" : "Approve"}</button> <button class="ad-btn" data-act="iu-pick" title="It's already in the museum: show this under that board's “In Use” instead">Add to In Use</button> <button class="ad-btn me-danger" data-act="rv-no">Reject</button></div>
    <div class="me-iu-pick" hidden></div>
  </div>`;
}
// Typing saves by itself. The row's own data changes at once, so pressing Add straight after typing uses the new words.
let rvSaving = Promise.resolve();
app.addEventListener("change", (e) => {
  const input = e.target.closest("[data-rv]");
  if (!input) return;
  const x = reviewItems[input.closest(".me-rv").dataset.i], k = input.dataset.rv, v = input.value.trim();
  if (!x) return;
  if (k === "name" && !v) { input.value = rvValue(x, k); return setStatus("It needs a name.", true); }
  let patch;
  if (x.kind === "item" && k === "name") patch = { name: (x.r.name = v.slice(0, 120)) };
  else {
    const col = x.kind === "item" ? "details" : "fields", next = { ...(x.r[col] || {}) };
    if (v) next[rvKey(x, k)] = v; else delete next[rvKey(x, k)];
    patch = { [col]: (x.r[col] = next) };
  }
  rvSaving = rvSaving.then(async () => {
    const { data, error } = await sb.from(x.kind === "item" ? "collection_items" : "submissions").update(patch).eq("id", x.r.id).select("id");
    if (error || !data?.length) throw error || { message: "not allowed" };
    setStatus("Saved ✓");
  }).catch((err) => setStatus("Couldn't save: " + friendly(err), true));
});
async function renderReview() {
  app.innerHTML = `<p class="me-count">Loading…</p>`;
  const [ci, sub] = await Promise.all([
    sb.from("collection_items").select("*,profiles(username)").in("status", ["pending", "flagged"]).order("created_at"),
    sb.from("submissions").select("*,profiles(username)").in("status", ["pending", "flagged"]).order("created_at"),
  ]);
  if (ci.error) throw ci.error;
  if (sub.error) throw sub.error;
  reviewItems = [...ci.data.map((r) => ({ kind: "item", r })), ...sub.data.map((r) => ({ kind: "sub", r }))];
  const paths = reviewItems.flatMap((x) => [x.r.image_path, x.r.image_path_2]).filter((p) => p && !/^https?:/.test(p));
  const urls = {};
  if (paths.length) (await sb.storage.from("uploads").createSignedUrls(paths, 3600)).data?.forEach((u) => (urls[u.path] = u.signedUrl));
  reviewItems.forEach((x) => { x.url = /^https?:/.test(x.r.image_path || "") ? x.r.image_path : urls[x.r.image_path] || ""; x.url2 = /^https?:/.test(x.r.image_path_2 || "") ? x.r.image_path_2 : urls[x.r.image_path_2] || ""; });
  await useRefinedCuts();
  setReviewBadge(reviewItems.length);
  const subCounts = {}; reviewItems.forEach((x) => { if (x.kind === "sub") subCounts[x.r.section] = (subCounts[x.r.section] || 0) + 1; });
  const bulk = Object.entries(subCounts).map(([sec, n]) => `<button class="ad-btn" data-act="rv-all" data-section="${esc(sec)}">Add all ${esc(sec)} (${n})</button>`).join(" ");
  const secCounts = {}; reviewItems.forEach((x) => { secCounts[x.r.section] = (secCounts[x.r.section] || 0) + 1; });
  const kinds = [["all", "All"], ["decks", "Decks"], ["trucks", "Trucks"], ["wheels", "Wheels"], ["obstacles", "Obstacles"], ["misc", "Misc."]];
  const filterBar = `<p class="me-filter">` + kinds.map(([k, label]) => `<button class="ad-btn" data-act="rv-filter" data-sec="${k}">${label}${k === "all" ? ` (${reviewItems.length})` : secCounts[k] ? ` (${secCounts[k]})` : ""}</button>`).join(" ") + `</p>`;
  const sortBar = `<p class="me-filter me-sort">Sort: ` + [["oldest", "Oldest first"], ["newest", "Newest first"], ["user", "By user"], ["brand", "By brand"]].map(([k, label]) => `<button class="ad-btn" data-act="rv-sort" data-s="${k}">${label}</button>`).join(" ") + `<span id="rv-foldall" hidden> <button class="ad-btn" data-act="rv-foldall" data-fold="1">Collapse all</button> <button class="ad-btn" data-act="rv-foldall" data-fold="0">Expand all</button></span><span class="me-userpick" id="rv-userpick"></span></p>`;
  app.innerHTML = `<p class="me-count">${reviewItems.length} waiting for review</p>${filterBar}${sortBar}${bulk ? `<p class="me-bulk">${bulk}</p>` : ""}<div class="me-review">${rvCards()}</div><datalist id="rv-brands">${brands.map((b) => `<option value="${esc(b.name)}">`).join("")}</datalist>`;
  applyReviewFilter();
  fillSimilar().catch(() => {});
}

/* ---------- Similar in the museum: on each waiting card, boards already in the museum that look like the same thing ---------- */
const simRows = {};   // museum rows per section, loaded once
const SIM_STOP = new Set(["the", "a", "an", "of", "and", "x", "mm", "deck", "decks", "board", "fingerboard", "truck", "trucks", "wheel", "wheels", "set", "edition", "pro", "model", "v1", "v2"]);
const SIM_COLORS = new Set("black white red blue green yellow orange purple pink brown grey gray silver gold natural clear tan navy teal olive cream camo multicolor".split(" "));
const simWords = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter((w) => w && !SIM_STOP.has(w) && !/^\d+(mm)?$/.test(w));
async function simLoad(sec) {
  if (!simRows[sec]) simRows[sec] = allRows(() => sb.from(sec).select("id,name,slug,image_path,brand_id,color").order("id"));
  return simRows[sec];
}
function simFind(x, rows) {
  const name = rvValue(x, "name"), bn = rvValue(x, "brand"), b = bn ? sameBrand(brands, bn) : null;
  const w = simWords(name), color = simWords(rvValue(x, "color"));
  if (!w.length) return [];
  const ws = new Set(w);
  return rows.map((r) => {
    const rw = simWords(r.name); if (!rw.length) return null;
    const hits = rw.filter((t) => ws.has(t)), hit = hits.length;
    if (!hits.some((t) => !SIM_COLORS.has(t))) return null;   // a colour word alone isn't a match
    let score = hit / Math.max(ws.size, new Set(rw).size);
    const sameB = b && r.brand_id === b.id;
    if (b && !sameB) return null;   // different brand: not the same board
    if (!b && score < 0.6) return null;   // no brand typed: only very close names
    if (color.length && simWords(r.color).some((c) => color.includes(c))) score += 0.2;
    return { r, score };
  }).filter((m) => m && m.score >= 0.34).sort((a, c) => c.score - a.score).slice(0, 4);
}
async function fillSimilar(only) {
  const secs = ["decks", "trucks", "wheels", "obstacles", "misc"];
  for (const el of document.querySelectorAll(".me-rv-sim")) {
    const i = +el.dataset.sim, x = reviewItems[i];
    if (!x || !secs.includes(x.r.section) || (only != null && only !== i)) continue;
    const found = simFind(x, await simLoad(x.r.section));
    x.sim = found.map((m) => m.r);
    el.innerHTML = found.length ? `<b>Similar already in the museum:</b><div class="me-sim-list">${found.map((m, k) => `<div class="me-sim">
      <a href="/board.html?type=${esc(x.r.section)}&slug=${esc(encodeURIComponent(m.r.slug || ""))}" target="_blank" rel="noopener" title="${esc(m.r.name)}">${m.r.image_path ? `<img src="${esc(m.r.image_path)}" alt="" loading="lazy">` : "<span>No photo</span>"}<small>${esc(m.r.name)}${m.r.color ? " · " + esc(m.r.color) : ""}</small></a>
      ${x.url ? `<button class="ad-btn" data-act="sim-photo" data-k="${k}" title="Put this person's photo on that museum board (its photo now is replaced on the site; nothing is deleted)">Use this photo</button>` : ""}
    </div>`).join("")}</div>` : "";
  }
}
app.addEventListener("change", (e) => {   // name or brand typed again: look again
  const input = e.target.closest("[data-rv='name'],[data-rv='brand']"); if (!input) return;
  setTimeout(() => fillSimilar(+input.closest(".me-rv").dataset.i).catch(() => {}), 50);
});
app.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act='sim-photo']"); if (!b) return;
  const x = reviewItems[+b.closest(".me-rv").dataset.i], m = x?.sim?.[+b.dataset.k];
  if (!x || !m || !confirm(`Use ${rvWho(x)}'s photo for “${m.name}” in the museum? Its photo now is replaced on the site (nothing is deleted). This card stays here to add or reject.`)) return;
  b.disabled = true; setStatus("Copying the photo…");
  try {
    const url = await reviewPhoto(x);   // the cleaned-up photo when there is one
    if (!url) throw { message: "no photo" };
    const { data, error } = await sb.from(x.r.section).update({ image_path: url }).eq("id", m.id).select("id");
    if (error || !data?.length) throw error || { message: "not allowed" };
    m.image_path = url;
    const img = b.closest(".me-sim").querySelector("img"); if (img) img.src = url;
    setStatus("Photo updated on the museum board ✓");
    b.textContent = "Used ✓";
  } catch (err) { b.disabled = false; setStatus("Couldn't use that photo: " + friendly(err), true); }
});

/* ---------- Add to In Use: pick a board that's already in the museum (search for it) and show this person's item under its "In Use" ---------- */
const IU_TYPES = { decks: ["decks"], trucks: ["trucks"], wheels: ["wheels"], obstacles: ["obstacles"], misc: ["misc"], setups: ["decks", "trucks", "wheels"] };
function iuResults(box, x) {
  const type = box.querySelector(".me-iu-type").value, q = simWords(box.querySelector(".me-iu-q").value);
  simLoad(type).then((rows) => {
    let found;
    if (q.length) {
      found = rows.map((r) => { const hay = simWords(r.name + " " + brandName(r.brand_id) + " " + (r.color || "")); const n = q.filter((w) => hay.some((h) => h.startsWith(w))).length; return n === q.length ? { r, n: hay.length } : null; })
        .filter(Boolean).sort((a, c) => a.n - c.n).slice(0, 24).map((m) => m.r);
    } else found = (x.sim || []).filter(() => type === x.r.section);
    box.querySelector(".me-iu-list").innerHTML = found.map((r) => `<button type="button" class="me-iu-res" data-type="${esc(type)}" data-id="${r.id}" title="${esc(r.name)}">${r.image_path ? `<img src="${esc(r.image_path)}" alt="" loading="lazy">` : "<span>No photo</span>"}<small>${esc(brandName(r.brand_id))} · ${esc(r.name)}${r.color ? " · " + esc(r.color) : ""}</small></button>`).join("") || `<p class="me-empty">${q.length ? "Nothing found. Try fewer words." : "Type to search the museum."}</p>`;
  }).catch((err) => setStatus("Couldn't search: " + friendly(err), true));
}
const brandName = (id) => brands.find((b) => b.id === id)?.name || "";
let iuTimer;
app.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act='iu-pick']"); if (!b) return;
  const card = b.closest(".me-rv"), x = reviewItems[+card.dataset.i], box = card.querySelector(".me-iu-pick");
  if (!x) return;
  if (!box.hidden) { box.hidden = true; return; }
  const types = IU_TYPES[x.r.section] || ["decks"];
  box.innerHTML = `<div class="me-iu-bar">${types.length > 1 ? `<select class="me-iu-type">${types.map((t) => `<option value="${t}">${t}</option>`).join("")}</select>` : `<select class="me-iu-type" hidden><option value="${types[0]}">${types[0]}</option></select>`}
    <input class="me-q-in me-iu-q" placeholder="Search the museum: brand, name, color…" value="${esc([rvValue(x, "brand"), rvValue(x, "name")].filter(Boolean).join(" "))}" autocomplete="off"></div><div class="me-iu-list"></div>`;
  box.hidden = false;
  box.querySelector(".me-iu-q").focus();
  iuResults(box, x);
});
app.addEventListener("input", (e) => {
  if (!e.target.closest(".me-iu-q")) return;
  const card = e.target.closest(".me-rv"), x = reviewItems[+card.dataset.i];
  clearTimeout(iuTimer); iuTimer = setTimeout(() => iuResults(card.querySelector(".me-iu-pick"), x), 200);
});
app.addEventListener("change", (e) => {
  if (!e.target.closest(".me-iu-type")) return;
  const card = e.target.closest(".me-rv"); iuResults(card.querySelector(".me-iu-pick"), reviewItems[+card.dataset.i]);
});
app.addEventListener("click", async (e) => {
  const b = e.target.closest(".me-iu-res"); if (!b) return;
  const card = b.closest(".me-rv"), x = reviewItems[+card.dataset.i]; if (!x) return;
  const type = b.dataset.type, museum_id = +b.dataset.id, r = x.r;
  const row = (await simLoad(type)).find((m) => m.id === museum_id);
  card.querySelectorAll("button").forEach((t) => (t.disabled = true));
  try {
    await rvSaving;
    let ids = [];
    if (x.kind === "item") ids = [r.id];
    else if (r.user_id && r.image_path) {
      const found = await sb.from("collection_items").select("id").eq("user_id", r.user_id).neq("status", "removed").or(`image_path.eq.${r.image_path},source_path.eq.${r.image_path}`);
      ids = (found.data || []).map((f) => f.id);
    }
    if (!ids.length && x.ciId) ids = [x.ciId];
    if (!ids.length) {   // not in their collection yet: put it there (approved, with the photo and details from the submission), so it can show under In Use
      if (!r.user_id) throw { message: "no one to add it for" };
      const f = r.fields || {}, details = {};
      const typed = xSplit(f.brand || "");
      if (typed[0]) details.maker = typed[0];
      const collab = [...typed.slice(1), ...xSplit(f.collab || "")].join(" x "); if (collab) details.collab = collab;
      ["color", "size", "mold", "shape", "year", "material", "duro"].forEach((k) => { if (f[k]) details[k] = f[k]; });
      const image_path = await reviewPhoto(x);
      const { data: made, error } = await sb.from("collection_items").insert({ user_id: r.user_id, section: r.section, name: f.name || row?.name || "Untitled", details, image_path, status: "approved" }).select("id").single();
      if (error) throw error;
      ids = [made.id];
    }
    for (const item_id of ids) {
      const ins = await sb.from("collection_item_links").insert({ item_id, museum_type: type, museum_id });
      if (ins.error && !/duplicate|unique/i.test(ins.error.message || "")) throw ins.error;
      const up = await sb.from("collection_item_links").update({ link_status: "approved" }).eq("item_id", item_id).eq("museum_type", type).eq("museum_id", museum_id);
      if (up.error) throw up.error;
    }
    if (x.kind === "sub") {
      const { error } = await sb.from("submissions").update({ status: "approved", review_note: `Added to In Use on ${type}/${row?.slug || museum_id}` }).eq("id", r.id);
      if (error) throw error;
      card.remove(); reviewItems[card.dataset.i] = null;
      const left = reviewItems.filter(Boolean).length; setReviewBadge(left); $(".me-count").textContent = `${left} waiting for review`;
    } else {
      card.querySelectorAll("button").forEach((t) => (t.disabled = false));
      card.querySelector(".me-iu-pick").hidden = true;
    }
    setStatus(`Added to In Use on “${row?.name || "the board"}” ✓`);
  } catch (err) {
    card.querySelectorAll("button").forEach((t) => (t.disabled = false));
    setStatus("Couldn't add to In Use: " + friendly(err), true);
  }
});

/* ---------- Details from collections: what people typed on items linked to a museum entry, for details that entry doesn't have yet ---------- */
// [what they typed, the museum's column]. A setup feeds whichever part (deck, trucks or wheels) it is linked to.
const DS_MAP = {
  decks:     { decks: [["color", "color"], ["size", "size"], ["mold", "molds"], ["shape", "shape"], ["graphic", "graphic"], ["made_in", "made_in"], ["year", "release_date"], ["collab", "extra_brand_ids"]],
               setups: [["deck_size", "size"], ["deck_mold", "molds"], ["deck_shape", "shape"], ["collab", "extra_brand_ids"], ["year", "release_date"]] },
  trucks:    { trucks: [["color", "color"], ["size", "size"], ["year", "release_date"], ["collab", "extra_brand_ids"]],
               setups: [["truck_color", "color"], ["truck_size", "size"], ["truck_collab", "extra_brand_ids"]] },
  wheels:    { wheels: [["color", "color"], ["material", "material"], ["duro", "duro"], ["year", "release_date"], ["collab", "extra_brand_ids"]],
               setups: [["wheel_color", "color"], ["wheel_material", "material"], ["wheel_duro", "duro"], ["wheel_collab", "extra_brand_ids"]] },
  obstacles: { obstacles: [["color", "color"], ["material", "material"], ["size", "size"], ["year", "release_date"], ["collab", "extra_brand_ids"]] },
  misc:      { misc: [["color", "color"], ["material", "material"], ["size", "size"], ["year", "release_date"], ["collab", "extra_brand_ids"]] },
};
const DS_LABEL = { color: "Color", size: "Size", molds: "Mold", shape: "Shape", graphic: "Graphic", made_in: "Made in", release_date: "Year", extra_brand_ids: "Collab brand", material: "Material", duro: "Duro" };
const dsEmpty = (v) => v == null || v === "" || (Array.isArray(v) && !v.length);
let dsRows = [];
async function renderDetailSuggestions() {
  const box = document.getElementById("ds-box"); if (!box) return;
  const [lk, sk] = await Promise.all([
    sb.from("collection_item_links").select("museum_type,museum_id,item:collection_items!inner(id,section,name,details,status,profiles(username))").eq("link_status", "approved").limit(10000),
    sb.from("museum_detail_skips").select("museum_type,museum_id,field,value").limit(10000),
  ]);
  if (lk.error) throw lk.error;
  const skip = new Set((sk.data || []).map((x) => [x.museum_type, x.museum_id, x.field, x.value.toLowerCase()].join("|")));
  const want = {}, cand = [];
  (lk.data || []).forEach((l) => {
    const it = l.item, map = DS_MAP[l.museum_type]?.[it?.section];
    if (!map || it.status !== "approved") return;
    map.forEach(([k, col]) => {
      const v = String(it.details?.[k] ?? "").trim();
      if (!v || v.length > 60 || (col === "release_date" && !/^(19|20)\d\d$/.test(v))) return;
      if (skip.has([l.museum_type, l.museum_id, col, v.toLowerCase()].join("|"))) return;
      cand.push({ t: l.museum_type, id: l.museum_id, col, v, who: it.profiles?.username || "someone", item: it.id });
      (want[l.museum_type] ||= new Set()).add(l.museum_id);
    });
  });
  const rows = {};
  await Promise.all(Object.entries(want).map(async ([t, ids]) => {
    const cols = ["id", "name", "slug", "image_path", "brand_id", ...new Set(Object.values(DS_MAP[t]).flat().map((x) => x[1]))].join(",");
    const list = [...ids];
    for (let k = 0; k < list.length; k += 200) {
      const { data } = await sb.from(t).select(cols).in("id", list.slice(k, k + 200));
      (data || []).forEach((r) => (rows[t + ":" + r.id] = r));
    }
  }));
  const seen = new Set();
  dsRows = cand.filter((c) => {
    const r = rows[c.t + ":" + c.id], key = [c.t, c.id, c.col, c.v.toLowerCase()].join("|");
    if (!r || !dsEmpty(r[c.col]) || seen.has(key)) return false;
    if (c.col === "extra_brand_ids") { const own = brands.find((b) => b.id === r.brand_id); if (own && brandKey(own.name) === brandKey(c.v)) return false; }   // the entry's own brand isn't a collab
    seen.add(key); c.r = r; return true;
  });
  drawDetailSuggestions();
}
const dsEditUrl = (c) => `/edit.html?mode=museum&type=${encodeURIComponent(c.t)}&slug=${encodeURIComponent(c.r.slug || "")}`;   // that board in the editor
function drawDetailSuggestions() {
  const box = document.getElementById("ds-box"); if (!box) return;
  box.innerHTML = `<h3>Missing details</h3>
    <p class="me-hint">Someone typed a detail on their own copy of a museum board, and that board's museum page doesn't have it yet. “Add to museum page” fills it in and opens the board in a new tab so you can double check it. “Ignore” hides it for good. Details the museum already has are never changed.</p>
    <p class="me-count">${dsRows.length} waiting</p>
    ${dsRows.length ? dsRows.map((c, i) => `<div class="me-ds" data-i="${i}">
      <div class="me-lk-img">${c.r.image_path ? `<img src="${esc(c.r.image_path)}" alt="" loading="lazy">` : "<span>No photo</span>"}</div>
      <span>Add <b>${esc(DS_LABEL[c.col] || c.col)}: ${esc(c.v)}</b> to <a href="${dsEditUrl(c)}" target="_blank" rel="noopener"><b>${esc(c.r.name)}</b></a> <em>(${esc(TYPES[c.t]?.one || c.t)})</em>?<br>Typed by <a href="/item.html?id=${esc(c.item)}" target="_blank" rel="noopener">${esc(c.who)}</a></span>
      <span class="me-ds-act"><button class="ad-btn ad-btn-dark" data-act="ds-ok">Add to museum page</button> <button class="ad-btn me-danger" data-act="ds-no">Ignore</button></span>
    </div>`).join("") : `<p class="me-empty">Nothing new from collections.</p>`}`;
}
app.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act='ds-ok'],[data-act='ds-no']"); if (!b) return;
  const c = dsRows[+b.closest(".me-ds").dataset.i]; if (!c) return;
  b.disabled = true;
  const win = b.dataset.act === "ds-ok" ? window.open("about:blank", "_blank") : null;   // opened now (on the click), filled in once saved, so it shows the new detail
  try {
    if (b.dataset.act === "ds-no") {
      const { error } = await sb.from("museum_detail_skips").upsert({ museum_type: c.t, museum_id: c.id, field: c.col, value: c.v });
      if (error) throw error;
      dsRows = dsRows.filter((x) => !(x.t === c.t && x.id === c.id && x.col === c.col && x.v.toLowerCase() === c.v.toLowerCase()));
      setStatus("Hidden.");
    } else {
      const { data: now, error: e1 } = await sb.from(c.t).select(c.col).eq("id", c.id).single();   // only ever fills an empty detail
      if (e1) throw e1;
      if (!dsEmpty(now[c.col])) { setStatus("That entry already has this detail, so nothing changed."); }
      else {
        let patch;
        if (c.col === "molds") patch = { molds: [c.v] };
        else if (c.col === "release_date") patch = { release_date: c.v + "-01-01", release_precision: "year" };
        else if (c.col === "extra_brand_ids") patch = { extra_brand_ids: [await brandIdFor(c.v)] };
        else patch = { [c.col]: c.v };
        const { data, error } = await sb.from(c.t).update(patch).eq("id", c.id).select("id");
        if (error || !data?.length) throw error || { message: "not allowed" };
        setStatus("Added to the museum ✓");
      }
      if (win) win.location.href = dsEditUrl(c);   // open the board to double check it
      dsRows = dsRows.filter((x) => !(x.t === c.t && x.id === c.id && x.col === c.col));
    }
    drawDetailSuggestions();
  } catch (err) { win?.close(); b.disabled = false; setStatus("Couldn't save: " + friendly(err), true); }
});
// A museum submission that came from someone's collection should show (and publish) the better re-cut of that photo, not the first quick one.
async function useRefinedCuts() {
  // Each card shows the photo the person's collection shows: the refined cut-out when it's used there, otherwise the collection item's own photo
  // (a hand-made cut-out or a cleaned-up copy). A submission is matched to its collection item by photo, or else by the same name.
  try {
    const users = [...new Set(reviewItems.filter((x) => x && x.kind === "sub").map((x) => x.r.user_id).filter(Boolean))];
    const [mine, index] = await Promise.all([
      users.length ? allRows(() => sb.from("collection_items").select("id,user_id,name,section,image_path,source_path,details").in("user_id", users).neq("status", "removed").order("id")) : [],
      fetch("/user-cuts/index.json?" + Date.now()).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
    ]);
    const norm = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const findItem = (x) => {
      if (x.kind === "item") return x.r;
      const r = x.r, own = mine.filter((i) => i.user_id === r.user_id);
      const byPhoto = r.image_path && own.find((i) => i.image_path === r.image_path || i.source_path === r.image_path);
      if (byPhoto) return byPhoto;
      const same = own.filter((i) => norm(i.name) === norm(r.fields?.name) && i.section === r.section);
      return same.length === 1 ? same[0] : null;   // only when exactly one item has that name (two with the same name could be different things)
    };
    const signNeeded = [];
    reviewItems.forEach((x) => {
      if (!x) return;
      const it = findItem(x); if (!it) return;
      x.ciId = it.id;   // their collection item (used by Add to In Use)
      const rc = index[it.id], pick = it.details?.cut;
      if (rc && rc.file && it.source_path && rc.src === it.source_path && pick !== "quick" && (!rc.bad || pick === "refined")) { x.cutUrl = "/" + rc.file; x.url = x.cutUrl; return; }
      if (x.kind === "sub" && it.image_path && it.image_path !== x.r.image_path) {   // their collection photo has been changed or cleaned up since: use that one
        x.ciPath = it.image_path;
        if (/^https?:/.test(it.image_path)) x.url = it.image_path; else signNeeded.push(x);
      }
    });
    if (signNeeded.length) {
      const { data } = await sb.storage.from("uploads").createSignedUrls(signNeeded.map((x) => x.ciPath), 3600);
      const urls = {}; (data || []).forEach((u) => (urls[u.path] = u.signedUrl));
      signNeeded.forEach((x) => { if (urls[x.ciPath]) x.url = urls[x.ciPath]; });
    }
  } catch (err) { console.warn("couldn't find the cleaned-up photos", err); /* the first photo is still there */ }
}
// What gets saved in the museum: the refined cut copied into our own storage, or the uploaded photo
async function reviewPhoto(x) {
  if (!x.cutUrl) return publishPhoto(x.ciPath || x.r.image_path);
  const blob = await (await fetch(x.cutUrl)).blob();
  const path = `refined/${x.r.id}.webp`;
  const up = await sb.storage.from("user-photos").upload(path, blob, { contentType: "image/webp", cacheControl: "31536000", upsert: true });
  if (up.error) throw up.error;
  return sb.storage.from("user-photos").getPublicUrl(path).data.publicUrl;
}
function setReviewBadge(n) { const b = $("#review-n"); if (b) { b.textContent = n; b.hidden = !n; } }

async function publishPhoto(path) {
  if (!path || /^https?:/.test(path)) return path;
  const { data: blob, error } = await sb.storage.from("uploads").download(path);
  if (error) throw error;
  const up = await sb.storage.from("user-photos").upload(path, blob, { contentType: blob.type, cacheControl: "31536000", upsert: true });
  if (up.error) throw up.error;
  return sb.storage.from("user-photos").getPublicUrl(path).data.publicUrl;
}
let brandLock = Promise.resolve();
// One at a time, and always looking at the live list, so clicking quickly can't make the same brand twice.
// An existing brand is reused; otherwise the brand is made with the name exactly as typed.
// "A x B" (or "A, B") is a collab: the brands in order. An x always splits.
const xSplit = (v) => String(v || "").split(/,|\s+x\s+/i).map((t) => t.trim()).filter(Boolean);
function brandIdFor(name) {
  const run = brandLock.then(async () => {
    name = String(name || "").trim().replace(/\s+/g, " ");
    const have = (await sb.from("brands").select("id,name")).data || [];
    const hit = sameBrand(have, name);
    if (hit) return hit.id;
    const made = await insertWithSlug("brands", { name }, name);
    brands = [...brands, { id: made.id, name }].sort((a, b) => a.name.localeCompare(b.name));
    return made.id;
  });
  brandLock = run.catch(() => {});
  return run;
}
// Puts one waiting museum submission into the museum (brand found or made, photo published) and marks it approved.
async function addSubmission(x, setStep = () => {}) {
  const r = x.r, f = r.fields, table = r.section;
  setStep("finding or making the brand");
  const typed = xSplit(f.brand || "");   // "A x B" in the Brand box = brand A, second brand B
  const brand_id = await brandIdFor(typed[0] || "Unknown");
  setStep("copying the photo");
  const row = { brand_id, name: f.name, color: f.color || null, description: f.description || null, image_path: await reviewPhoto(x) };
  const more = [...typed.slice(1), ...xSplit(f.collab || "")];
  if (more.length) { setStep("finding or making the second brand"); const ids = []; for (const n of more) { const cid = await brandIdFor(n); if (cid !== brand_id && !ids.includes(cid)) ids.push(cid); } row.extra_brand_ids = ids; }   // collab: “first brand x second brand”
  if (table === "decks") { row.size = f.size || null; row.molds = f.mold ? f.mold.split(",").map((m) => m.trim()).filter(Boolean) : []; row.shape = f.shape || null; row.attributes = { source: "Museum submission", submitted_by: r.profiles?.username || null }; }
  if (table === "trucks" || table === "obstacles" || table === "misc") row.size = f.size || null;
  if (table === "obstacles" || table === "misc") row.material = f.material || null;
  const yr = parseInt(String(f.year || "").slice(0, 4), 10);
  const ym = String(f.year || "").match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);   // 2022-09 or 2022-09-06 keeps the month (or day)
  if (ym && +ym[2] >= 1 && +ym[2] <= 12) { row.release_date = `${ym[1]}-${ym[2]}-${ym[3] || "01"}`; row.release_precision = ym[3] ? "day" : "month"; }
  else if (yr > 1900 && yr < 2200) { row.release_date = `${yr}-01-01`; row.release_precision = "year"; }   // the year they typed
  if (r.image_path_2) row.image_path_2 = await publishPhoto(r.image_path_2);   // the second photo comes along
  if (table === "wheels") { row.material = f.material || null; row.duro = f.duro || null; }
  setStep(`adding it to ${table}`);
  const made = await insertWithSlug(table, row, `${f.name} ${f.color || ""} ${f.brand || ""}`);
  // when it came from someone's collection, that item is linked to the new museum entry (so it shows under "In Use" and on the item page)
  try {
    if (r.user_id && r.image_path) {
      const found = await sb.from("collection_items").select("id").eq("user_id", r.user_id).neq("status", "removed").or(`image_path.eq.${r.image_path},source_path.eq.${r.image_path}`);
      for (const it of found.data || []) {
        const link = { item_id: it.id, museum_type: table, museum_id: made.id };
        const ins = await sb.from("collection_item_links").insert(link);
        if (!ins.error || /duplicate|unique/i.test(ins.error.message || "")) await sb.from("collection_item_links").update({ link_status: "approved" }).eq("item_id", it.id).eq("museum_type", table).eq("museum_id", made.id);
      }
    }
  } catch (err) { console.warn("could not link the collection item", err); }
  setStep("marking the submission approved");
  const { error } = await sb.from("submissions").update({ status: "approved", review_note: "Added as " + made.slug }).eq("id", r.id);
  if (error) throw error;
  return made;
}
async function reviewAct(card, ok) {
  const x = reviewItems[card.dataset.i], r = x.r;
  card.querySelectorAll("button").forEach((b) => (b.disabled = true));
  let step = "starting";
  try {
    await rvSaving;
    if (x.kind === "item") {
      if (ok) {
        const image_path = await publishPhoto(r.image_path);
        const { data, error } = await sb.from("collection_items").update({ status: "approved", image_path }).eq("id", r.id).select("id");
        if (error || !data.length) throw error || { message: "not allowed" };
      } else {
        const { data, error } = await sb.from("collection_items").update({ status: "removed" }).eq("id", r.id).select("id");
        if (error || !data.length) throw error || { message: "not allowed" };
        if (r.image_path && !/^https?:/.test(r.image_path)) await sb.storage.from("uploads").remove([r.image_path]).catch(() => {});
      }
    } else if (ok) {
      await addSubmission(x, (t) => (step = t));
    } else {
      const { error } = await sb.from("submissions").update({ status: "rejected" }).eq("id", r.id);
      if (error) throw error;
      if (r.image_path && !/^https?:/.test(r.image_path)) {
        // the same file may still be somebody's collection photo; only delete it if nothing uses it
        const used = await sb.from("collection_items").select("id").eq("image_path", r.image_path).limit(1);
        if (!used.data?.length) await sb.storage.from("uploads").remove([r.image_path]).catch(() => {});
      }
    }
    card.remove();
    reviewItems[card.dataset.i] = null;
    const left = reviewItems.filter(Boolean).length;
    setReviewBadge(left);
    $(".me-count").textContent = `${left} waiting for review`;
    setStatus(ok ? (x.kind === "sub" ? "Added to the museum." : "Approved. It's visible now.") : "Rejected.");
  } catch (err) {
    card.querySelectorAll("button").forEach((b) => (b.disabled = false));
    setStatus(`Couldn't do that (while ${step}): ` + friendly(err), true);
    console.error("review action failed", step, err);
  }
}
// "Add all obstacles": every waiting submission in one section goes into the museum, one at a time. Details can be filled in later from the editor.
// "Approve all decks" for one person: their waiting collection items go live and their waiting museum submissions are added to the museum, one at a time.
function approveUserSection(user, section) { return approveGroup(user, (x) => rvWho(x) === user, section, "from"); }
function approveBrandSection(brand, section) { return approveGroup(brand, (x) => rvBrand(x) === brand, section, "by"); }
async function approveGroup(user, test, section, word) {
  const todo = reviewItems.map((x, i) => ({ x, i })).filter(({ x }) => x && test(x) && x.r.section === section);
  if (!todo.length) return;
  const nSub = todo.filter(({ x }) => x.kind === "sub").length, nItem = todo.length - nSub;
  const what = [nItem ? `${nItem} collection ${nItem === 1 ? "item" : "items"} go live` : "", nSub ? `${nSub} museum ${nSub === 1 ? "submission is" : "submissions are"} added to the museum` : ""].filter(Boolean).join(" and ");
  if (!confirm(`Approve all ${todo.length} ${section} ${word} ${user}? ${what[0].toUpperCase() + what.slice(1)} just as they are.`)) return;
  document.querySelectorAll(".me-bulk button, .me-rv button, .me-rv-user button").forEach((b) => (b.disabled = true));
  let done = 0; const failed = [];
  for (const { x, i } of todo) {
    setStatus(`Approving ${section} ${word} ${user}… ${done + 1} of ${todo.length}`);
    try {
      if (x.kind === "sub") await addSubmission(x);
      else {
        const image_path = await publishPhoto(x.r.image_path);
        const { data, error } = await sb.from("collection_items").update({ status: "approved", image_path }).eq("id", x.r.id).select("id");
        if (error || !data.length) throw error || { message: "not allowed" };
      }
      done++;
      reviewItems[i] = null;
      document.querySelector(`.me-rv[data-i="${i}"]`)?.remove();
    } catch (err) { failed.push(`${(x.kind === "sub" ? x.r.fields?.name : x.r.name) || "(no name)"}: ${friendly(err)}`); console.error("approve all failed", x.r.id, err); }
  }
  await renderReview();
  setStatus(`Approved ${done} of ${todo.length} ${section} ${word} ${user}.` + (failed.length ? ` Couldn't approve: ${failed.join("; ")}` : ""), !!failed.length);
}
async function addAllSubmissions(section, btn) {
  const todo = reviewItems.map((x, i) => ({ x, i })).filter(({ x }) => x && x.kind === "sub" && x.r.section === section);
  if (!todo.length || !confirm(`Add all ${todo.length} waiting ${section} to the museum? Each one goes live as it is.`)) return;
  document.querySelectorAll(".me-bulk button, .me-rv button").forEach((b) => (b.disabled = true));
  let done = 0; const failed = [];
  for (const { x, i } of todo) {
    setStatus(`Adding ${section}… ${done + 1} of ${todo.length}`);
    try {
      await addSubmission(x);
      done++;
      reviewItems[i] = null;
      document.querySelector(`.me-rv[data-i="${i}"]`)?.remove();
    } catch (err) { failed.push(`${x.r.fields?.name || "(no name)"}: ${friendly(err)}`); console.error("bulk add failed", x.r.id, err); }
  }
  const left = reviewItems.filter(Boolean).length;
  setReviewBadge(left);
  const c = $(".me-count"); if (c) c.textContent = `${left} waiting for review`;
  document.querySelectorAll(".me-bulk button, .me-rv button").forEach((b) => (b.disabled = false));
  if (!left) await renderReview();
  setStatus(`Added ${done} of ${todo.length} ${section} to the museum.` + (failed.length ? ` Couldn't add: ${failed.join("; ")}` : ""), !!failed.length);
}
app.addEventListener("click", (e) => {
  const a = e.target.closest("[data-act]")?.dataset.act;
  if (a === "rv-sort") { rvSort = e.target.closest("[data-act]").dataset.s; document.querySelector(".me-review").innerHTML = rvCards(); applyReviewFilter(); return; }
  if (a === "rv-fold") { const u = e.target.closest("[data-act]").dataset.user; rvFolded.has(u) ? rvFolded.delete(u) : rvFolded.add(u); applyReviewFilter(); return; }
  if (a === "rv-foldall") { const fold = e.target.closest("[data-act]").dataset.fold === "1"; document.querySelectorAll(".me-rv-user").forEach((h) => (fold ? rvFolded.add(h.dataset.user) : rvFolded.delete(h.dataset.user))); applyReviewFilter(); return; }
  if (a === "rv-user") { const u = e.target.closest("[data-act]").dataset.user; rvUser = rvUser === u ? "" : u; if (rvUser) rvFolded.delete(rvUser); applyReviewFilter(); return; }
  if (a === "rv-filter") { rvFilter = e.target.closest("[data-act]").dataset.sec; applyReviewFilter(); return; }
  if (a === "feat-fit") return fitMySetups().catch(fail("Couldn't enlarge them"));
  if (a === "rv-user-sec") { const d = e.target.closest("[data-act]").dataset; return approveUserSection(d.user, d.section).catch(fail("Couldn't approve them all")); }
  if (a === "rv-brand-sec") { const d = e.target.closest("[data-act]").dataset; return approveBrandSection(d.brand, d.section).catch(fail("Couldn't approve them all")); }
  if (a === "rv-all") return addAllSubmissions(e.target.closest("[data-act]").dataset.section).catch(fail("Couldn't add them all"));
  if (a === "rv-ok" || a === "rv-no") reviewAct(e.target.closest(".me-rv"), a === "rv-ok");
});
// Show how many are waiting as soon as the editor opens.
(async () => {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return;
  const [a, b] = await Promise.all([
    sb.from("collection_items").select("id", { count: "exact", head: true }).in("status", ["pending", "flagged"]),
    sb.from("submissions").select("id", { count: "exact", head: true }).in("status", ["pending", "flagged"]),
  ]);
  setReviewBadge((a.count || 0) + (b.count || 0));
  const l = await sb.from("collection_item_links").select("item_id", { count: "exact", head: true }).eq("link_status", "pending");
  setLinksBadge(l.count || 0);
})();

window.addEventListener("beforeunload", (e) => { if (editing && (formDirty || photo)) e.preventDefault(); });

/* ---------- Sign in ---------- */
function show(id) {
  ["login", "denied", "editor"].forEach((x) => ($("#" + x).hidden = x !== id));
}

async function enter(session) {
  const { data: profile, error } = await sb.from("profiles").select("role,display_name,username").eq("id", session.user.id).single();
  if (error || !["admin", "editor"].includes(profile?.role)) return show("denied");
  $("#who").textContent = `Signed in as ${session.user.email} (${profile.role})`;
  show("editor");
  document.querySelector(`.ad-tabs [data-tab="${tab}"]`).classList.add("active");
  await loadBrands();
  if (tab === "review") return renderReview().catch(fail("Couldn't load the review list"));
  if (tab === "links") return renderLinks().catch(fail("Couldn't load the In Use list"));
  if (tab === "details") return renderDetailsTab();
  if (tab === "molds") return renderMolds().catch(fail("Couldn't load the molds"));
  if (tab === "featured") return renderFeatured().catch(fail("Couldn't load the featured items"));
  await loadList();
  renderList();
}

$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("#login-error");
  err.hidden = true;
  const { data, error } = await sb.auth.signInWithPassword({ email: $("#email").value.trim(), password: $("#password").value });
  if (error) { err.textContent = "Sign-in failed: " + error.message; err.hidden = false; return; }
  enter(data.session).catch(fail("Couldn't open the editor"));
});

document.querySelectorAll("[data-signout]").forEach((b) => b.addEventListener("click", async () => {
  if (!leaveForm()) return;
  await sb.auth.signOut();
  location.reload();
}));

sb.auth.getSession().then(({ data }) => {
  if (data.session) enter(data.session).catch(fail("Couldn't open the editor"));
  else show("login");
});
