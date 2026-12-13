// Organize: your own collection on one screen. Drag photos in, drag things around, move deck / trucks / wheels between setups.
// Every change goes through commit(), which remembers how things were, so any change can be undone.
const sb = supabase.createClient(MOMS.url, MOMS.key, { auth: { persistSession: true, detectSessionInUrl: false } });
const app = document.getElementById("app");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const SECTIONS = {
  setups:    { title: "Setups",    fields: [["name", "Deck & maker"], ["trucks", "Trucks"], ["wheels", "Wheels"]] },
  decks:     { title: "Decks",     fields: [["name", "Name / color"], ["maker", "Maker"], ["mold", "Mold"], ["size", "Size"]] },
  trucks:    { title: "Trucks",    fields: [["name", "Name"], ["size", "Size"], ["color", "Color"]] },
  wheels:    { title: "Wheels",    fields: [["name", "Wheel / maker"], ["color", "Color"], ["material", "Material"], ["duro", "Duro"]] },
  obstacles: { title: "Obstacles", fields: [["name", "Name"], ["maker", "Maker"], ["material", "Material"]] },
  misc:      { title: "Misc.",     fields: [["name", "Name"], ["maker", "Brand"], ["material", "Material"], ["year", "Year"]] },
};
// more details, all optional: shown in the side panel under the main boxes (not in the list, so it stays readable)
const EXTRA = {
  setups:    [["maker", "Deck brand"], ["collab", "Collab brand (deck)"], ["deck_size", "Deck size"], ["deck_mold", "Deck mold"], ["deck_shape", "Deck shape"], ["truck_maker", "Truck maker"], ["truck_size", "Truck size"], ["truck_color", "Truck color"], ["truck_collab", "Truck collab brand"], ["wheel_maker", "Wheel maker"], ["wheel_color", "Wheel color"], ["wheel_material", "Wheel material"], ["wheel_duro", "Wheel duro"], ["wheel_collab", "Wheel collab brand"], ["year", "Year"], ["notes", "Notes"]],
  decks:     [["collab", "Collab brand"], ["shape", "Shape"], ["graphic", "Graphic"], ["color", "Color"], ["year", "Year"], ["made_in", "Made in"], ["notes", "Notes"]],
  trucks:    [["maker", "Maker"], ["collab", "Collab brand"], ["year", "Year"], ["notes", "Notes"]],
  wheels:    [["collab", "Collab brand"], ["size", "Size"], ["year", "Year"], ["notes", "Notes"]],
  obstacles: [["collab", "Collab brand"], ["color", "Color"], ["size", "Size"], ["year", "Year"], ["notes", "Notes"]],
  misc:      [["collab", "Collab brand"], ["color", "Color"], ["size", "Size"], ["notes", "Notes"]],
};
// Typing suggestions (phone and desktop), like the old editor: the museum's brands, and the shapes, sizes, molds, colors... already in use. Anything else can still be typed.
const SUGGEST = { maker: "brand", collab: "brand", truck_maker: "brand", wheel_maker: "brand", truck_collab: "brand", wheel_collab: "brand",
  mold: "mold", deck_mold: "mold", shape: "shape", deck_shape: "shape", size: "size", deck_size: "size", truck_size: "size",
  color: "color", truck_color: "color", wheel_color: "color", material: "material", wheel_material: "material", duro: "duro", wheel_duro: "duro", made_in: "madein" };
const listAttr = (k) => (SUGGEST[k] ? ` list="dl-${SUGGEST[k]}"` : "");
let suggestReady = null;
function loadSuggestions() {
  return (suggestReady ||= (async () => {
    const top = (arr) => { const c = new Map(); arr.forEach((v) => { v = String(v ?? "").trim(); if (v && v.length <= 40 && !/^(unknown|n\/?a|none|-|\?)$/i.test(v)) c.set(v, (c.get(v) || 0) + 1); }); return [...c].sort((a, b) => b[1] - a[1]).map((x) => x[0]).slice(0, 200); };
    const get = async (t, cols) => { const { data } = await sb.from(t).select(cols).limit(5000); return data || []; };
    const [brands, decks, trucks, wheels, obst, misc] = await Promise.all([get("brands", "name,made_in"), get("decks", "molds,size,color,shape,made_in"), get("trucks", "size,color"), get("wheels", "color,material,duro"), get("obstacles", "color,material,size"), get("misc", "color,material,size")]);
    const lists = {
      brand: brands.map((b) => b.name).filter(Boolean).sort((a, b) => a.localeCompare(b)),
      mold: top(decks.flatMap((d) => d.molds || [])), shape: top(decks.map((d) => d.shape)),
      size: top([...decks, ...trucks, ...obst, ...misc].map((x) => x.size)),
      color: top([...decks, ...trucks, ...wheels, ...obst, ...misc].map((x) => x.color)),
      material: top([...wheels, ...obst, ...misc].map((x) => x.material)), duro: top(wheels.map((w) => w.duro)),
      madein: top([...decks, ...brands].map((x) => x.made_in)),
    };
    document.getElementById("dl-box")?.remove();
    const box = document.createElement("div"); box.id = "dl-box"; box.hidden = true;
    box.innerHTML = Object.entries(lists).map(([k, vals]) => `<datalist id="dl-${k}">${vals.map((v) => `<option value="${esc(v)}">`).join("")}</datalist>`).join("");
    document.body.appendChild(box);
  })().catch(() => {}));
}
const PARTS = { decks: "Deck", trucks: "Trucks", wheels: "Wheels" };   // what a setup is made of
const NO_DECK = "No deck";
const COLS = ["section", "name", "details", "image_path", "source_path", "image_path_2", "source_path_2", "position"];

let uid = null, items = new Map(), links = new Map(), museum = {}, urls = new Map();
const history = [];
let asList = (() => { try { return localStorage.getItem("organize-view") === "list"; } catch { return false; } })();
let me_ = null, myName = "", other = null, skipCut = false, admin = false, RECUTS = {};
const okCuts = new Set();
let selecting = false, picked = new Set(), openId = null, busy = Promise.resolve(), lastSection = "decks";

/* ---------- loading ---------- */
async function load() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { app.innerHTML = `<p class="o-note">Sign in to organize your collection. <a href="/signin.html?next=organize.html">Sign in</a></p>`; return; }
  uid = me_ = session.user.id;
  const me = await sb.from("profiles").select("role,username").eq("id", uid).maybeSingle();
  myName = me.data?.username || "";
  admin = ["admin", "editor"].includes(me.data?.role);
  try { const r = await fetch("/user-cuts/index.json", { cache: "no-cache" }); if (r.ok) RECUTS = await r.json(); } catch { /* none yet */ }
  const name = new URLSearchParams(location.search).get("u");
  if (name && admin) {
    const p = await sb.from("profiles").select("id,username").eq("username", name).maybeSingle();
    if (!p.data) { app.innerHTML = `<p class="o-note">There's no collection called ${esc(name)}.</p>`; return; }
    uid = p.data.id; other = uid === me_ ? null : p.data.username;
  }
  await refresh();
}
async function refresh() {
  const { data, error } = await sb.from("collection_items").select("*").eq("user_id", uid).order("position").order("created_at");
  if (error) { app.innerHTML = `<p class="o-note">Couldn't load your collection. ${esc(error.message)}</p>`; return; }
  if (!other) data.splice(0, data.length, ...data.filter((r) => r.status !== "removed"));   // someone else's hidden entries stay visible to the museum's owner
  realId.clear();
  items = new Map(data.map((r) => [r.id, r]));
  links = new Map(data.map((r) => [r.id, []]));
  if (data.length) {
    const res = await sb.from("collection_item_links").select("item_id,museum_type,museum_id,link_status").in("item_id", data.map((r) => r.id));
    (res.data || []).forEach((l) => links.get(l.item_id)?.push({ museum_type: l.museum_type, museum_id: l.museum_id, link_status: l.link_status }));
  }
  await Promise.all([loadMuseum(), signPhotos(), loadCuts()]);
  render();
}
async function loadMuseum() {
  const want = {};
  links.forEach((list) => list.forEach((l) => { if (!museum[l.museum_type + ":" + l.museum_id]) (want[l.museum_type] ||= new Set()).add(l.museum_id); }));
  await Promise.all(Object.entries(want).map(async ([t, ids]) => {
    const { data } = await sb.from(t).select("id,name,image_path,image_path_2").in("id", [...ids]);
    (data || []).forEach((r) => (museum[t + ":" + r.id] = r));
  }));
}
// the same rule the public page uses for which cut of a photo is showing
const recut = (i) => { const rc = RECUTS[i.id]; return rc && rc.file && i.source_path && rc.src === i.source_path ? rc : null; };
const cutUrl = (rc) => "/" + rc.file + "?c=1";
const usesRefined = (i) => { const rc = recut(i), pick = i.details?.cut; return !!rc && pick !== "quick" && (!rc.bad || pick === "refined"); };
const shown = (i) => (usesRefined(i) && okCuts.has(RECUTS[i.id].file) ? cutUrl(RECUTS[i.id]) : src(i.image_path));
async function loadCuts() {   // only use a re-cut once it really loads
  await Promise.all([...items.values()].map((i) => { const rc = recut(i); if (!rc || okCuts.has(rc.file)) return; return new Promise((done) => { const im = new Image(); im.onload = () => { okCuts.add(rc.file); done(); }; im.onerror = done; im.src = cutUrl(rc); }); }));
}
const isUrl = (p) => /^(https?:|blob:|data:|\/)/.test(p || "");
async function signPhotos() {
  const want = new Set();
  const add = (p) => { if (p && !isUrl(p) && !urls.has(p)) want.add(p); };
  items.forEach((i) => { add(i.image_path); add(i.image_path_2); if (admin) { add(i.source_path); add(i.source_path_2); } Object.values(i.details?.parts || {}).forEach((p) => add(p.image_path)); });
  if (!want.size) return;
  const { data } = await sb.storage.from("uploads").createSignedUrls([...want], 3600);
  (data || []).forEach((d) => d.signedUrl && urls.set(d.path, d.signedUrl));
}
const src = (p) => (!p ? "" : isUrl(p) ? p : urls.get(p) || "");

/* ---------- one way to change things, so everything can be undone ---------- */
// A change is a list of [id, itemAfter | null]; itemAfter = { row, links }.
const snap = (id) => (items.has(id) ? structuredClone({ row: items.get(id), links: links.get(id) || [] }) : null);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const must = (r) => { if (r.error) throw new Error(r.error.message); return r; };
const realId = new Map();   // a new item's id on this screen -> the id the database gave it
const real = (id) => realId.get(id) || id;
async function save(id, had, after) {   // put one item in the database; `had` is how it was before
  if (!after) {
    const r = must(await sb.from("collection_items").delete().eq("id", real(id)).select("id"));
    if (!r.data?.length) throw new Error("Not allowed to remove that.");
    return;
  }
  const fields = Object.fromEntries(COLS.map((k) => [k, after.row[k] ?? null]));
  fields.details ||= {};
  let r = null;
  if (!had) { r = must(await sb.from("collection_items").insert(fields).select()); realId.set(id, r.data[0].id); }
  else if (COLS.some((k) => !same(had.row[k], fields[k]))) {
    r = must(await sb.from("collection_items").update(fields).eq("id", real(id)).select());
    if (!r.data?.length) throw new Error("Not allowed to change that.");
  }
  if (r && items.has(id)) items.set(id, { ...items.get(id), status: r.data[0].status, created_at: r.data[0].created_at });
  // museum links only need looking at when they changed, or on a rename (the database drops them then)
  if (had ? same(had.links, after.links) && had.row.name === fields.name : !after.links?.length) return;
  const now = must(await sb.from("collection_item_links").select("museum_type,museum_id").eq("item_id", real(id))).data || [];
  const key = (l) => l.museum_type + ":" + l.museum_id;
  const want = new Map((after.links || []).map((l) => [key(l), l])), have = new Set(now.map(key));
  for (const l of now) if (!want.has(key(l))) must(await sb.from("collection_item_links").delete().eq("item_id", real(id)).eq("museum_type", l.museum_type).eq("museum_id", l.museum_id));
  const add = [...want.values()].filter((l) => !have.has(key(l)));
  if (add.length) must(await sb.from("collection_item_links").insert(add.map((l) => ({ item_id: real(id), museum_type: l.museum_type, museum_id: l.museum_id, link_status: l.link_status || "pending" }))));
}
async function write(changes, before) {   // many at once; removals last, so nothing is lost if something fails
  const had = new Map(before);
  await Promise.all(changes.filter(([, a]) => a).map(([id, a]) => save(id, had.get(id), a)));
  await Promise.all(changes.filter(([id, a]) => !a && had.get(id)).map(([id]) => save(id, had.get(id), null)));
}
function commit(label, changes, { remember = true } = {}) {   // the screen changes at once; saving follows behind
  if (!changes.length) return busy;
  const before = changes.map(([id]) => [id, snap(id)]);
  for (const [id, after] of changes) {
    if (after) { items.set(id, structuredClone({ ...(items.get(id) || {}), ...after.row })); links.set(id, structuredClone(after.links || [])); }
    else { items.delete(id); links.delete(id); }
  }
  if (remember) history.push({ label, before });
  render(); say(label, remember);
  return (busy = busy.then(async () => {
    try {
      await write(changes, before);
      const had = okCuts.size;
      await Promise.all([loadMuseum(), signPhotos(), loadCuts()]);
      if (okCuts.size !== had) render();   // only when a new cut arrived, so typing is never interrupted
    } catch (e) {
      history.length = 0; await refresh(); say("That didn't save: " + e.message);
    }
  }));
}
function undo() {
  const last = history.pop();
  if (last) commit("Undone: " + last.label, last.before, { remember: false });
}
let sayTimer;
function say(text, canUndo) {
  const t = document.getElementById("o-toast");
  t.innerHTML = `<span>${esc(text)}</span>${canUndo ? ` <button type="button" data-act="undo">Undo</button>` : ""}`;
  t.hidden = false; clearTimeout(sayTimer);
  if (!/…$/.test(text)) sayTimer = setTimeout(() => (t.hidden = true), 8000);
}

/* ---------- what is on screen ---------- */
const isHidden = (i) => (other ? i.status === "removed" : !!i.details?.hidden);
const inSection = (s) => [...items.values()].filter((i) => i.section === s).sort((a, b) => (a.position || 0) - (b.position || 0) || String(a.created_at).localeCompare(String(b.created_at)));
const linkOf = (id, type) => (links.get(id) || []).find((l) => l.museum_type === type);
function partOf(setup, kind) {   // what a setup has in one of its three places
  const link = linkOf(setup.id, kind), m = link && museum[kind + ":" + link.museum_id];
  const stash = setup.details?.parts?.[kind];
  let name = kind === "decks" ? setup.name : setup.details?.[kind] || "";
  if (name === NO_DECK) name = "";
  if (!name && !link) return null;
  return { name: name || m?.name || "", link, stash, photo: src(stash?.image_path) || m?.image_path || "" };
}
function partTiles(i) {   // a setup's deck, trucks and wheels, shown in its side panel and dragged from there
  return `<div class="o-parts">${Object.entries(PARTS).map(([k, label]) => {
    const p = partOf(i, k);
    return p ? `<div class="o-part" data-part="${k}" data-id="${i.id}" title="${label}: ${esc(p.name)}">${p.photo ? `<img src="${esc(p.photo)}" alt="${label}" draggable="false">` : `<span>${label}</span>`}</div>`
      : `<div class="o-part vacant" data-slot="${k}" data-id="${i.id}" title="Drag ${label.toLowerCase()} here"><span>${label}</span></div>`;
  }).join("")}</div><p class="o-tip">Drag a part onto another setup, or into a section.</p>`;
}
function card(i) {
  const m = (links.get(i.id) || []).map((l) => museum[l.museum_type + ":" + l.museum_id]).find((x) => x?.image_path);
  const photo = shown(i) || (i.section !== "setups" && m?.image_path) || "";
  return `<article class="o-card${picked.has(i.id) ? " picked" : ""}${openId === i.id ? " open" : ""}${isHidden(i) ? " is-hidden" : ""}" data-id="${i.id}">
    <div class="o-pic">${photo ? `<img src="${esc(photo)}" alt="" decoding="sync" draggable="false">` : `<span>Drop a photo</span>`}${i.image_path_2 ? `<em class="o-two">2</em>` : ""}</div>
    <p class="o-name">${esc(i.name)}</p>
    ${isHidden(i) ? `<p class="o-flag">Hidden</p>` : ""}${i.details?.photo_stale ? `<p class="o-flag">Photo out of date</p>` : ""}${i.status === "pending" ? `<p class="o-flag">Waiting for review</p>` : ""}
  </article>`;
}
const fieldValue = (i, k) => (k === "name" ? i.name : i.details?.[k] ?? (k === "maker" ? i.details?.brand : "")) || "";
function row(i) {   // list view: type in the boxes, drag by the dots or the picture
  const m = (links.get(i.id) || []).map((l) => museum[l.museum_type + ":" + l.museum_id]).find((x) => x?.image_path);
  const own = (p) => (p ? src(p) : ""), photo = shown(i) || (i.section !== "setups" && m?.image_path) || "";
  const two = own(i.image_path_2) || (!i.image_path && i.section !== "setups" && m?.image_path_2) || "";
  return `<article class="o-card o-row${picked.has(i.id) ? " picked" : ""}${openId === i.id ? " open" : ""}${isHidden(i) ? " is-hidden" : ""}" data-id="${i.id}">
    <span class="o-grip" aria-hidden="true">⠿</span>
    <div class="o-pic">${photo ? `<img src="${esc(photo)}" alt="" decoding="sync" draggable="false">` : `<span>+</span>`}</div>
    <div class="o-pic">${two ? `<img src="${esc(two)}" alt="" decoding="sync" draggable="false">` : ""}</div>
    ${SECTIONS[i.section].fields.map(([k, label]) => `<input data-field="${k}" value="${esc(fieldValue(i, k))}" placeholder="${label}" aria-label="${label}" autocomplete="off"${listAttr(k)}>`).join("")}
    ${i.section === "setups" ? partRow(i) : ""}
    <button type="button" data-act="more">More</button><button type="button" data-act="hide-one">${isHidden(i) ? "Show" : "Hide"}</button>
  </article>`;
}
function group(s) {
  const all = inSection(s), empty = `<p class="o-empty">Drop something here</p>`;
  if (!asList) return `<div class="o-grid ${s}">${all.map(card).join("") || empty}</div>`;
  return `<div class="o-listwrap"><div class="o-list ${s}">${all.length ? `<div class="o-listhead"><span></span><span></span><span></span>${SECTIONS[s].fields.map((f) => `<span>${f[1]}</span>`).join("")}${s === "setups" ? "<span>Drag a part</span>" : ""}<span></span><span></span></div>` + all.map(row).join("") : empty}</div></div>`;
}
function render() {
  loadSuggestions();
  const y = scrollY, at = document.activeElement, focus = at?.dataset?.field && at.closest(".o-row") ? [at.closest(".o-row").dataset.id, at.dataset.field] : null;
  app.innerHTML = `${other ? `<p class="o-note">You're editing <a href="/u/${esc(other)}">${esc(other)}</a>'s collection.</p>` : ""}<div class="o-bar">
      <button type="button" class="o-btn" data-act="undo" ${history.length ? "" : "disabled"}>Undo</button>
      <button type="button" class="o-btn o-done" data-act="done">Done</button>
      <span class="o-views"><button type="button" data-act="view-images" class="${asList ? "" : "on"}">Images</button> / <button type="button" data-act="view-list" class="${asList ? "on" : ""}">List</button></span>
    </div>
    ${Object.entries(SECTIONS).map(([s, sec]) => `<section class="o-sec" data-section="${s}">
      <h2>${sec.title} <small>${inSection(s).length}</small></h2>
      ${other ? "" : `<button type="button" class="o-btn o-add" data-act="add" data-section="${s}">+ Add new</button>`}
      ${group(s)}
    </section>`).join("")}
    ${openId && items.has(openId) ? panel(items.get(openId)) : ""}`;
  document.body.classList.toggle("selecting", selecting);
  scrollTo(0, y);
  if (focus) app.querySelector(`.o-row[data-id="${focus[0]}"] [data-field="${focus[1]}"]`)?.focus({ preventScroll: true });
}
function partRow(i) { return partTiles(i).split('<p class="o-tip">')[0]; }
function photos(i) {   // both photos; an item without its own shows the museum's
  const m = (links.get(i.id) || []).map((l) => museum[l.museum_type + ":" + l.museum_id]).find((x) => x?.image_path);
  const own = i.image_path || i.image_path_2;
  const list = own ? [[i.image_path, "nophoto"], [i.image_path_2, "nophoto2"]] : i.section !== "setups" && m ? [[m.image_path], [m.image_path_2]] : [];
  const figs = list.filter(([p]) => p).map(([p, act]) => `<figure><img src="${esc(act === "nophoto" ? shown(i) : src(p))}" alt="">${act ? `<button type="button" data-act="${act}">Remove</button>` : ""}</figure>`).join("");
  return figs ? `<div class="o-panel-photos">${figs}</div>` : "";
}
function panel(i) {
  const val = (k) => (k === "name" ? i.name : i.details?.[k] ?? (k === "maker" ? i.details?.brand : "")) || "";
  return `<aside class="o-panel"><p class="o-panel-head"><b>${SECTIONS[i.section].title.replace(/s$/, "")}</b><button type="button" data-act="close">Close</button></p>
    ${photos(i)}
    ${i.section === "setups" ? partTiles(i) : ""}
    ${SECTIONS[i.section].fields.map(([k, label]) => `<label>${label}<input data-field="${k}" value="${esc(val(k))}" autocomplete="off"${listAttr(k)}></label>`).join("")}
    ${(EXTRA[i.section] || []).length ? `<p class="o-more-head">More details</p>` + EXTRA[i.section].map(([k, label]) => `<label>${label}<input data-field="${k}" value="${esc(val(k))}" autocomplete="off"${listAttr(k)}></label>`).join("") : ""}
    ${i.image_path && i.image_path_2 ? `<button type="button" class="o-btn" data-act="swapphoto">Swap the two photos</button>` : ""}
    ${i.image_path ? `<label class="o-btn">Replace main picture<input type="file" accept="image/*" hidden id="o-main"></label>` : ""}
    <label class="o-btn">${i.image_path ? "Add or replace photo 2" : "Add photo"}<input type="file" accept="image/*" hidden id="o-one"></label>
    ${i.image_path ? `<button type="button" class="o-btn" data-act="main">${i.details?.main ? "Main photo ✓" : "Make this my main photo"}</button>` : ""}
    ${admin ? `<label class="o-check"><input type="checkbox" id="skip-cut"${skipCut ? " checked" : ""}> Skip cutout, use my photo exactly as it is (transparent PNGs only)</label>${cuts(i)}` : ""}
    <button type="button" class="o-btn" data-act="hide">${isHidden(i) ? "Show on the page" : "Hide from the page"}</button>
    ${other ? "" : `<button type="button" class="o-btn" data-act="delete">Remove from collection</button>`}</aside>`;
}

// for the museum's owner: the photo as it was uploaded, and both cut-outs of it
function cuts(i) {
  const fig = (url, label, extra) => (url ? `<figure><a href="${esc(url)}" target="_blank" rel="noopener"><img src="${esc(url)}" alt="${label}"></a><figcaption>${label}${extra || ""}</figcaption></figure>` : "");
  const original = (p, label) => { const u = src(p); return fig(u, label, u ? ` · <a href="${esc(u + (u.includes("?") ? "&" : "?") + "download=")}" download>Download</a>` : ""); };
  const rc = recut(i), now = usesRefined(i) ? "refined" : "quick";
  const pick = (key) => (!rc ? "" : now === key ? " · Showing" : ` · <button type="button" data-act="cut" data-cut="${key}">Use this one</button>`);
  const out = original(i.source_path, "Original") + (rc ? fig(src(i.image_path), "Quick cut", pick("quick")) + fig(cutUrl(rc), "Refined cut", pick("refined")) : "") + original(i.source_path_2, "Original 2");
  return out ? `<div class="o-cuts">${out}</div>${rc?.bad ? `<p class="o-tip">The refined cut failed the quality check.</p>` : ""}` : "";
}

/* ---------- changing things ---------- */
const edit = (id, fn) => { const s = snap(id); fn(s.row, s); return [id, s]; };
const setDetail = (row, k, v) => { row.details = { ...(row.details || {}) }; if (v) row.details[k] = v; else delete row.details[k]; };
const nextPos = (s) => inSection(s).reduce((m, i) => Math.max(m, i.position || 0), 0) + 1;
const blank = (id, section, name, position) => ({ row: { id, section, name: name.slice(0, 120), details: {}, position }, links: [] });

function reorder(ids, section, beforeId) {   // put ids, in order, into a section in front of beforeId (or at the end)
  const rest = inSection(section).map((i) => i.id).filter((id) => !ids.includes(id));
  const at = beforeId ? rest.indexOf(beforeId) : -1;
  rest.splice(at < 0 ? rest.length : at, 0, ...ids);
  const changes = [];
  rest.forEach((id, n) => { const i = items.get(id); if (i.position !== n + 1 || i.section !== section) changes.push(edit(id, (row) => { row.position = n + 1; row.section = section; })); });
  commit(ids.some((id) => items.get(id).section !== section) ? "Moved to " + SECTIONS[section].title : "Rearranged", changes);
}
function stale(row) { if (row.image_path) setDetail(row, "photo_stale", true); }
function setPart(s, kind, part) {   // write a part (or nothing) into a setup snapshot
  const row = s.row, parts = { ...(row.details?.parts || {}) };
  if (kind === "decks") row.name = part?.name || NO_DECK; else setDetail(row, kind, part?.name || "");
  if (part?.stash) parts[kind] = part.stash; else delete parts[kind];
  setDetail(row, "parts", Object.keys(parts).length ? parts : null);
  s.links = s.links.filter((l) => l.museum_type !== kind);
  if (part?.link) s.links.push(part.link);
}
const stashOf = (i) => ({ image_path: i.image_path || null, source_path: i.source_path || null, image_path_2: i.image_path_2 || null, source_path_2: i.source_path_2 || null,
  details: Object.fromEntries(Object.entries(i.details || {}).filter(([k]) => k !== "parts")) });
function looseItem(part, kind) {   // a part taken off a setup becomes its own item again, with whatever it had before
  const id = crypto.randomUUID(), b = blank(id, kind, part.name || PARTS[kind], nextPos(kind));
  const st = part.stash || {};
  Object.assign(b.row, { details: st.details || {}, image_path: st.image_path || null, source_path: st.source_path || null, image_path_2: st.image_path_2 || null, source_path_2: st.source_path_2 || null });
  if (part.link) b.links = [part.link];
  return [id, b];
}
function swapParts(fromId, toId, kind) {
  if (fromId === toId) return;
  const a = partOf(items.get(fromId), kind), b = partOf(items.get(toId), kind);
  if (!a) return;
  commit(`${b ? "Swapped" : "Moved"} ${PARTS[kind].toLowerCase()}`, [
    edit(fromId, (row, s) => { setPart(s, kind, b); stale(row); }),
    edit(toId, (row, s) => { setPart(s, kind, a); stale(row); }),
  ]);
}
const notTheirs = () => say("On someone else's collection you can edit, move and hide, but not add or remove items.");
function takeOff(setupId, kind, section) {
  if (other) return notTheirs();
  const part = partOf(items.get(setupId), kind);
  if (!part) return;
  commit(`Took the ${PARTS[kind].toLowerCase()} off`, [looseItem(part, section || kind), edit(setupId, (row, s) => { setPart(s, kind, null); stale(row); })]);
}
function putOn(itemId, setupId) {   // a loose deck, trucks or wheels goes onto a setup; what was there goes back to its section
  if (other) return notTheirs();
  const item = items.get(itemId), kind = item.section, old = partOf(items.get(setupId), kind);
  const link = linkOf(itemId, kind);
  const changes = [edit(setupId, (row, s) => { setPart(s, kind, { name: item.name, link, stash: stashOf(item) }); stale(row); }), [itemId, null]];
  if (old) changes.push(looseItem(old, kind));
  commit(`Put ${PARTS[kind].toLowerCase()} on the setup`, changes);
}
const remove = (ids) => { if (ids.length && confirm(`Remove ${ids.length === 1 ? "this item" : ids.length + " items"} from your collection?`)) { picked.clear(); openId = null; commit("Removed", ids.map((id) => [id, null])); } };

function hide(ids) {   // stays in the collection, just not on the public page; all hidden already = show them again
  if (!ids.length) return;
  if (other) return takeDown(ids[0]);
  const to = !ids.every((id) => items.get(id).details?.hidden);
  commit(`${to ? "Hidden" : "Showing"}${ids.length > 1 ? " " + ids.length : ""}`, ids.map((id) => edit(id, (r) => setDetail(r, "hidden", to || null))));
}

async function takeDown(id) {   // the museum's owner hiding someone else's entry: nobody but the owner sees it, nothing is deleted
  const status = items.get(id).status === "removed" ? "approved" : "removed";
  await busy;
  const r = await sb.from("collection_items").update({ status }).eq("id", real(id)).select("status");
  if (r.error || !r.data?.length) return say("Couldn't change that. " + (r.error?.message || "Not allowed."));
  items.get(id).status = status; render(); say(status === "removed" ? "Hidden. Press Show to bring it back." : "Showing again");
}

/* ---------- photos ---------- */
async function upload(file, section) {
  const p = await window.momsPreparePhoto(file, section), id = crypto.randomUUID();
  const image_path = `${me_}/${id}.${p.ext}`;
  const up = await sb.storage.from("uploads").upload(image_path, p.blob, { contentType: p.type, cacheControl: "3600" });
  if (up.error) throw up.error;
  let source_path = null;
  if (p.source) { const sp = `${me_}/${id}-src.jpg`, u2 = await sb.storage.from("uploads").upload(sp, p.source, { contentType: "image/jpeg", cacheControl: "3600" }); if (!u2.error) source_path = sp; }
  else if (!p.cut) source_path = image_path;
  urls.set(image_path, URL.createObjectURL(p.blob));
  return { image_path, source_path };
}
const fileName = (f) => { const n = f.name.replace(/\.\w+$/, "").replace(/[_-]+/g, " ").trim(); return !n || /^(img|image|dsc|pxl|photo|screenshot|screen shot)\b|^[\d ]+$|^[0-9a-f ]{16,}$/i.test(n) ? "New item" : n; };
async function addPhotos(files, section, ontoId, replace) {
  files = [...files].filter((f) => f.type.startsWith("image/"));
  if (!files.length) return;
  for (let k = 0; k < files.length; k++) {
    say(`Cutting out photo ${k + 1} of ${files.length}…`);
    try {
      const target = k === 0 && ontoId && items.get(ontoId);
      if (other && !target) return notTheirs();
      const up = await upload(files[k], target ? target.section : section);
      if (target) {
        const slot = target.image_path && !replace ? ["image_path_2", "source_path_2"] : ["image_path", "source_path"];
        await commit(slot[0] === "image_path" ? "Added the photo" : "Added as the second photo", [edit(ontoId, (row) => { row[slot[0]] = up.image_path; row[slot[1]] = up.source_path; setDetail(row, "photo_stale", null); if (slot[0] === "image_path") setDetail(row, "cut", null); })]);
      } else {
        const id = crypto.randomUUID(), b = blank(id, section, fileName(files[k]), nextPos(section));
        Object.assign(b.row, up);
        await commit("Added", [[id, b]]);
      }
    } catch (e) { say("Couldn't add " + files[k].name + ": " + (e.message || e)); }
  }
}

/* ---------- dragging (mouse and finger) ---------- */
let drag = null, suppressClick = false;
document.addEventListener("pointerdown", (e) => {
  if (e.button || e.target.closest("button, input, select, label, a, .o-selbar") || (e.target.closest(".o-panel") && !e.target.closest(".o-part"))) return;
  const el = e.target.closest(".o-part:not(.vacant), .o-card");
  if (!el) return;
  if (e.pointerType === "mouse") e.preventDefault();   // no text selecting or native dragging
  const d = (drag = { el, part: el.dataset.part || null, id: el.dataset.id, x: e.clientX, y: e.clientY, live: false, pointer: e.pointerType, ghost: null });
  if (e.pointerType !== "mouse") d.hold = setTimeout(() => drag === d && start(d.x, d.y), 350);   // a finger holds first, so swiping still scrolls
});
function start(x, y) {
  drag.live = true;
  const r = drag.el.getBoundingClientRect(), g = drag.el.cloneNode(true);
  g.className += " o-ghost"; g.style.width = Math.min(r.width, 180) + "px";
  if (drag.part) document.body.classList.add("moving-part");   // the panel gets out of the way
  const n = !drag.part && picked.has(drag.id) ? picked.size : 1;
  if (n > 1) g.insertAdjacentHTML("beforeend", `<em class="o-count">${n}</em>`);
  document.body.append(g); drag.ghost = g; drag.el.classList.add("lifting");
  move(x, y);
}
function targetAt(x, y) {
  const t = document.elementFromPoint(x, y);
  if (!t) return null;
  return { slot: t.closest(".o-part"), card: t.closest(".o-card"), sec: t.closest(".o-sec") };
}
function whereWouldItGo(x, y) {   // what letting go here would do: { el, run }
  const t = targetAt(x, y);
  if (!t) return null;
  const sec = t.sec?.dataset.section;
  if (drag.part) {
    const other = t.card?.dataset.id;
    if (other && items.get(other).section === "setups") return other === drag.id ? null : { el: t.card, run: () => swapParts(drag.id, other, drag.part) };
    if (sec && sec !== "setups") return { el: t.sec, run: () => takeOff(drag.id, drag.part, drag.part) };   // anywhere outside Setups: it goes to its own section
    return null;
  }
  const ids = picked.has(drag.id) ? [...picked] : [drag.id], me = items.get(drag.id);
  if (t.card && t.card.dataset.id !== drag.id) {
    const over = items.get(t.card.dataset.id);
    if (over.section === "setups" && PARTS[me.section] && ids.length === 1) return { el: t.card, run: () => putOn(me.id, over.id) };
    const r = t.card.getBoundingClientRect(), after = asList ? y > r.top + r.height / 2 : x > r.left + r.width / 2;
    const list = inSection(over.section).map((i) => i.id).filter((id) => !ids.includes(id));
    const before = after ? list[list.indexOf(over.id) + 1] : over.id;
    return ids.includes(over.id) ? null : { el: t.card, side: after ? "after" : "before", run: () => reorder(ids, over.section, before) };
  }
  if (!t.card && sec) return { el: t.sec, run: () => reorder(ids, sec, null) };
  return null;
}
const clearMarks = () => document.querySelectorAll(".over, .before, .after").forEach((x) => x.classList.remove("over", "before", "after"));
function move(x, y) {
  drag.ghost.style.transform = `translate(${x - 40}px, ${y - 40}px)`;
  clearMarks();
  const w = whereWouldItGo(x, y);
  w?.el?.classList.add(w.side || "over");
}
let edge = 0;
document.addEventListener("pointermove", (e) => {
  if (!drag) return;
  if (!drag.live) {
    const far = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
    if (drag.pointer === "mouse") { if (far > 6) start(e.clientX, e.clientY); }
    else if (far > 10) { clearTimeout(drag.hold); drag = null; }
    return;
  }
  e.preventDefault();
  drag.x = e.clientX; drag.y = e.clientY;
  move(e.clientX, e.clientY);
  if (!edge) edge = requestAnimationFrame(scrollEdge);
});
function scrollEdge() {   // near the top or bottom of the screen the page scrolls along, faster the closer you get
  edge = 0;
  if (!drag?.live) return;
  const top = (document.querySelector(".o-bar")?.getBoundingClientRect().bottom || 0) + 90, bottom = innerHeight - 120;
  const v = drag.y < top ? -Math.min(36, 6 + (top - drag.y) / 4) : drag.y > bottom ? Math.min(36, 6 + (drag.y - bottom) / 4) : 0;
  if (v) { scrollBy(0, v); move(drag.x, drag.y); edge = requestAnimationFrame(scrollEdge); }
}
function end(e) {
  if (!drag) return;
  const d = drag;
  clearTimeout(d.hold);
  if (d.live) {
    const w = e.type === "pointerup" ? whereWouldItGo(e.clientX, e.clientY) : null;
    d.ghost.remove(); d.el.classList.remove("lifting"); document.body.classList.remove("moving-part"); clearMarks();
    suppressClick = true; setTimeout(() => (suppressClick = false), 50);
    drag = d; w?.run();
  }
  drag = null;
}
document.addEventListener("pointerup", end);
document.addEventListener("dragstart", (e) => e.preventDefault());   // stop the browser dragging the picture itself (Firefox)
document.addEventListener("pointercancel", end);
document.addEventListener("touchmove", (e) => { if (drag?.live) e.preventDefault(); }, { passive: false });
document.addEventListener("contextmenu", (e) => { if (e.target.closest(".o-card, .o-part")) e.preventDefault(); });

/* photo files dragged in from the computer, or pasted */
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
document.addEventListener("dragover", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault(); clearMarks();
  (e.target.closest?.(".o-card") || e.target.closest?.(".o-sec"))?.classList.add("over");
});
document.addEventListener("dragleave", (e) => { if (!e.relatedTarget) clearMarks(); });
document.addEventListener("drop", (e) => {
  if (!hasFiles(e) || !uid) return;
  e.preventDefault(); clearMarks();
  const c = e.target.closest?.(".o-card"), s = e.target.closest?.(".o-sec")?.dataset.section || lastSection;
  addPhotos(e.dataTransfer.files, (lastSection = s), c?.dataset.id);
});
document.addEventListener("paste", (e) => { if (uid && e.clipboardData?.files.length) { e.preventDefault(); addPhotos(e.clipboardData.files, lastSection, openId); } });
document.addEventListener("mouseover", (e) => { const s = e.target.closest?.(".o-sec"); if (s) lastSection = s.dataset.section; });

/* ---------- clicks and typing ---------- */
document.addEventListener("click", (e) => {
  if (suppressClick) { e.preventDefault(); return; }
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "undo") return undo();
  if (act === "done") {   // back to the collection page, once anything just typed has saved
    document.activeElement?.blur?.();
    const who = other || myName;
    return void setTimeout(() => busy.finally(() => { location.href = who ? "/u/" + encodeURIComponent(who) : "/"; }), 50);
  }
  if (act === "view-list" || act === "view-images") { asList = act === "view-list"; try { localStorage.setItem("organize-view", asList ? "list" : "images"); } catch {} return render(); }
  if (act === "more") { openId = e.target.closest(".o-card").dataset.id; return render(); }
  if (act === "hide-one") return hide([e.target.closest(".o-card").dataset.id]);
  if (act === "close") { openId = null; return render(); }
  if (act === "delete") return remove([openId]);
  if (act === "add") {
    const section = e.target.closest("[data-section]").dataset.section, id = crypto.randomUUID();
    openId = id;
    commit("Added", [[id, blank(id, section, "New item", nextPos(section))]]);
    const name = app.querySelector('.o-panel [data-field="name"]'); name?.focus(); name?.select();
    return;
  }
  if (act === "main") {   // one main photo per person: it shows when someone hovers your name on the Users page
    const on = !items.get(openId).details?.main;
    return commit(on ? "That's your main photo" : "Not your main photo any more", [...items.values()].filter((i) => i.id === openId || (on && i.details?.main)).map((i) => edit(i.id, (r) => setDetail(r, "main", i.id === openId && on ? true : null))));
  }
  if (act === "cut") { const key = e.target.closest("[data-cut]").dataset.cut; return commit("Showing the " + key + " cut", [edit(openId, (r) => setDetail(r, "cut", key))]); }
  if (act === "hide") return hide([openId]);
  if (act === "nophoto") return commit("Removed the photo", [edit(openId, (r) => { r.image_path = r.image_path_2; r.source_path = r.source_path_2; r.image_path_2 = r.source_path_2 = null; })]);
  if (act === "nophoto2") return commit("Removed the second photo", [edit(openId, (r) => { r.image_path_2 = r.source_path_2 = null; })]);
  if (act === "swapphoto") return commit("Swapped the photos", [edit(openId, (r) => { [r.image_path, r.image_path_2] = [r.image_path_2, r.image_path]; [r.source_path, r.source_path_2] = [r.source_path_2, r.source_path]; })]);
  const c = e.target.closest(".o-card");
  if (!c || (!selecting && (e.target.closest("input, button, label") || (asList && !e.target.closest(".o-pic"))))) return;
  const id = c.dataset.id;
  if (selecting) picked.has(id) ? picked.delete(id) : picked.add(id); else openId = id;
  render();
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "o-one") return addPhotos(t.files, items.get(openId).section, openId);
  if (t.id === "o-main") return addPhotos([t.files[0]], items.get(openId).section, openId, true);
  if (t.id === "skip-cut") { skipCut = t.checked; return; }
  const k = t.dataset.field, id = t.closest(".o-row")?.dataset.id || openId;
  if (!k || !items.has(id)) return;
  const v = t.value.trim();
  if (k === "name" && !v) return render();
  commit("Saved", [edit(id, (r) => { if (k === "name") r.name = v.slice(0, 120); else setDetail(r, k, v); })]);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.dataset?.field) e.target.blur();
  if (e.key === "Escape" && openId) { openId = null; render(); }
  if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.target.closest("input")) { e.preventDefault(); undo(); }
});
load();
