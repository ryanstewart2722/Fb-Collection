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
const PARTS = { decks: "Deck", trucks: "Trucks", wheels: "Wheels" };   // what a setup is made of
const NO_DECK = "No deck";
const COLS = ["section", "name", "details", "image_path", "source_path", "image_path_2", "source_path_2", "position"];

let uid = null, items = new Map(), links = new Map(), museum = {}, urls = new Map();
const history = [];
let selecting = false, picked = new Set(), openId = null, busy = Promise.resolve(), lastSection = "decks";

/* ---------- loading ---------- */
async function load() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { app.innerHTML = `<p class="o-note">Sign in to organize your collection. <a href="/signin.html?next=organize.html">Sign in</a></p>`; return; }
  uid = session.user.id;
  await refresh();
}
async function refresh() {
  const { data, error } = await sb.from("collection_items").select("*").eq("user_id", uid).neq("status", "removed").order("position").order("created_at");
  if (error) { app.innerHTML = `<p class="o-note">Couldn't load your collection. ${esc(error.message)}</p>`; return; }
  items = new Map(data.map((r) => [r.id, r]));
  links = new Map(data.map((r) => [r.id, []]));
  if (data.length) {
    const res = await sb.from("collection_item_links").select("item_id,museum_type,museum_id,link_status").in("item_id", data.map((r) => r.id));
    (res.data || []).forEach((l) => links.get(l.item_id)?.push({ museum_type: l.museum_type, museum_id: l.museum_id, link_status: l.link_status }));
  }
  await Promise.all([loadMuseum(), signPhotos()]);
  render();
}
async function loadMuseum() {
  const want = {};
  links.forEach((list) => list.forEach((l) => { if (!museum[l.museum_type + ":" + l.museum_id]) (want[l.museum_type] ||= new Set()).add(l.museum_id); }));
  await Promise.all(Object.entries(want).map(async ([t, ids]) => {
    const { data } = await sb.from(t).select("id,name,image_path").in("id", [...ids]);
    (data || []).forEach((r) => (museum[t + ":" + r.id] = r));
  }));
}
const isUrl = (p) => /^(https?:|blob:|data:|\/)/.test(p || "");
async function signPhotos() {
  const want = new Set();
  const add = (p) => { if (p && !isUrl(p) && !urls.has(p)) want.add(p); };
  items.forEach((i) => { add(i.image_path); add(i.image_path_2); Object.values(i.details?.parts || {}).forEach((p) => add(p.image_path)); });
  if (!want.size) return;
  const { data } = await sb.storage.from("uploads").createSignedUrls([...want], 3600);
  (data || []).forEach((d) => d.signedUrl && urls.set(d.path, d.signedUrl));
}
const src = (p) => (!p ? "" : isUrl(p) ? p : urls.get(p) || "");

/* ---------- one way to change things, so everything can be undone ---------- */
// A change is a list of [id, itemAfter | null]; itemAfter = { row, links }.
const snap = (id) => (items.has(id) ? structuredClone({ row: items.get(id), links: links.get(id) || [] }) : null);
async function write(changes) {
  const must = (r) => { if (r.error) throw new Error(r.error.message); return r; };
  for (const [id, after] of [...changes].sort((a, b) => (a[1] ? 0 : 1) - (b[1] ? 0 : 1))) {   // additions and edits first, removals last
    const had = items.get(id);
    if (!after) {
      if (!had) continue;
      const r = must(await sb.from("collection_items").delete().eq("id", id).select("id"));
      if (!r.data?.length) throw new Error("Not allowed to remove that.");
      items.delete(id); links.delete(id); continue;
    }
    const fields = Object.fromEntries(COLS.map((k) => [k, after.row[k] ?? null]));
    fields.details ||= {};
    if (!had) {
      const r = must(await sb.from("collection_items").insert({ id, ...fields }).select());
      items.set(id, r.data[0]); links.set(id, []);
    } else if (COLS.some((k) => JSON.stringify(had[k] ?? null) !== JSON.stringify(fields[k] ?? null))) {
      const r = must(await sb.from("collection_items").update(fields).eq("id", id).select());
      if (!r.data?.length) throw new Error("Not allowed to change that.");
      items.set(id, r.data[0]);
    }
    // links: read them back first, because renaming an item makes the database drop its links
    const now = must(await sb.from("collection_item_links").select("museum_type,museum_id").eq("item_id", id)).data || [];
    const key = (l) => l.museum_type + ":" + l.museum_id;
    const want = new Map((after.links || []).map((l) => [key(l), l])), have = new Set(now.map(key));
    for (const l of now) if (!want.has(key(l))) must(await sb.from("collection_item_links").delete().eq("item_id", id).eq("museum_type", l.museum_type).eq("museum_id", l.museum_id));
    const add = [...want.values()].filter((l) => !have.has(key(l)));
    if (add.length) must(await sb.from("collection_item_links").insert(add.map((l) => ({ item_id: id, museum_type: l.museum_type, museum_id: l.museum_id, link_status: l.link_status || "pending" }))));
    links.set(id, [...want.values()]);
  }
}
function commit(label, changes, { remember = true } = {}) {
  if (!changes.length) return busy;
  return (busy = busy.then(async () => {
    const before = changes.map(([id]) => [id, snap(id)]);
    say(label + "…");
    try {
      await write(changes);
      if (remember) history.push({ label, before });
      await Promise.all([loadMuseum(), signPhotos()]);
      render(); say(label, remember);
    } catch (e) {
      await refresh(); say("That didn't work: " + e.message);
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
function card(i) {
  const m = (links.get(i.id) || []).map((l) => museum[l.museum_type + ":" + l.museum_id]).find((x) => x?.image_path);
  const photo = src(i.image_path) || (i.section !== "setups" && m?.image_path) || "";
  const parts = i.section === "setups" ? `<div class="o-parts">${Object.entries(PARTS).map(([k, label]) => {
    const p = partOf(i, k);
    return p ? `<div class="o-part" data-part="${k}" data-id="${i.id}" title="${label}: ${esc(p.name)}">${p.photo ? `<img src="${esc(p.photo)}" alt="${label}" draggable="false">` : `<span>${label}</span>`}</div>`
      : `<div class="o-part vacant" data-slot="${k}" data-id="${i.id}" title="Drag ${label.toLowerCase()} here"><span>${label}</span></div>`;
  }).join("")}</div>` : "";
  return `<article class="o-card${picked.has(i.id) ? " picked" : ""}${openId === i.id ? " open" : ""}" data-id="${i.id}">
    <div class="o-pic">${photo ? `<img src="${esc(photo)}" alt="" draggable="false">` : `<span>Drop a photo</span>`}${i.image_path_2 ? `<em class="o-two">2</em>` : ""}</div>
    <p class="o-name">${esc(i.name)}</p>
    ${i.details?.photo_stale ? `<p class="o-flag">Photo out of date</p>` : ""}${i.status === "pending" ? `<p class="o-flag">Waiting for review</p>` : ""}
    ${parts}
  </article>`;
}
function render() {
  const y = scrollY;
  app.innerHTML = `<div class="o-bar">
      <label class="o-btn dark">Add photos<input type="file" accept="image/*" multiple hidden id="o-files"></label>
      <button type="button" class="o-btn" data-act="select">${selecting ? "Done selecting" : "Select"}</button>
      <button type="button" class="o-btn" data-act="undo" ${history.length ? "" : "disabled"}>Undo</button>
      <span class="o-hint">Drop or paste photos anywhere. Drag to rearrange. On a phone, press and hold first.</span>
    </div>
    ${Object.entries(SECTIONS).map(([s, sec]) => `<section class="o-sec" data-section="${s}">
      <h2>${sec.title} <small>${inSection(s).length}</small></h2>
      <div class="o-grid ${s}">${inSection(s).map(card).join("") || `<p class="o-empty">Drop something here</p>`}</div>
    </section>`).join("")}
    ${selecting ? `<div class="o-selbar"><span>${picked.size} selected</span>
      <select id="o-field" aria-label="What to change"><option value="maker">Maker</option><option value="mold">Mold</option><option value="size">Size</option><option value="color">Color</option><option value="material">Material</option><option value="duro">Duro</option></select>
      <input id="o-value" placeholder="New value">
      <button type="button" class="o-btn" data-act="apply">Set for all</button>
      <button type="button" class="o-btn" data-act="delete-picked">Remove</button></div>` : ""}
    ${openId && items.has(openId) ? panel(items.get(openId)) : ""}`;
  document.body.classList.toggle("selecting", selecting);
  scrollTo(0, y);
}
function panel(i) {
  const val = (k) => (k === "name" ? i.name : i.details?.[k] ?? (k === "maker" ? i.details?.brand : "")) || "";
  return `<aside class="o-panel"><p class="o-panel-head"><b>${SECTIONS[i.section].title.replace(/s$/, "")}</b><button type="button" data-act="close">Close</button></p>
    ${SECTIONS[i.section].fields.map(([k, label]) => `<label>${label}<input data-field="${k}" value="${esc(val(k))}"></label>`).join("")}
    <div class="o-panel-photos">${i.image_path ? `<figure><img src="${esc(src(i.image_path))}" alt=""><button type="button" data-act="nophoto">Remove</button></figure>` : ""}${i.image_path_2 ? `<figure><img src="${esc(src(i.image_path_2))}" alt=""><button type="button" data-act="nophoto2">Remove</button></figure>` : ""}</div>
    ${i.image_path && i.image_path_2 ? `<button type="button" class="o-btn" data-act="swapphoto">Swap the two photos</button>` : ""}
    <label class="o-btn">${i.image_path ? "Add or replace photo 2" : "Add photo"}<input type="file" accept="image/*" hidden id="o-one"></label>
    <button type="button" class="o-btn" data-act="delete">Remove from collection</button></aside>`;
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
function takeOff(setupId, kind, section) {
  const part = partOf(items.get(setupId), kind);
  if (!part) return;
  commit(`Took the ${PARTS[kind].toLowerCase()} off`, [looseItem(part, section || kind), edit(setupId, (row, s) => { setPart(s, kind, null); stale(row); })]);
}
function putOn(itemId, setupId) {   // a loose deck, trucks or wheels goes onto a setup; what was there goes back to its section
  const item = items.get(itemId), kind = item.section, old = partOf(items.get(setupId), kind);
  const link = linkOf(itemId, kind);
  const changes = [edit(setupId, (row, s) => { setPart(s, kind, { name: item.name, link, stash: stashOf(item) }); stale(row); }), [itemId, null]];
  if (old) changes.push(looseItem(old, kind));
  commit(`Put ${PARTS[kind].toLowerCase()} on the setup`, changes);
}
const remove = (ids) => { if (ids.length && confirm(`Remove ${ids.length === 1 ? "this item" : ids.length + " items"} from your collection?`)) { picked.clear(); openId = null; commit("Removed", ids.map((id) => [id, null])); } };

/* ---------- photos ---------- */
async function upload(file, section) {
  const p = await window.momsPreparePhoto(file, section), id = crypto.randomUUID();
  const image_path = `${uid}/${id}.${p.ext}`;
  const up = await sb.storage.from("uploads").upload(image_path, p.blob, { contentType: p.type, cacheControl: "3600" });
  if (up.error) throw up.error;
  let source_path = null;
  if (p.source) { const sp = `${uid}/${id}-src.jpg`, u2 = await sb.storage.from("uploads").upload(sp, p.source, { contentType: "image/jpeg", cacheControl: "3600" }); if (!u2.error) source_path = sp; }
  else if (!p.cut) source_path = image_path;
  urls.set(image_path, URL.createObjectURL(p.blob));
  return { image_path, source_path };
}
const fileName = (f) => { const n = f.name.replace(/\.\w+$/, "").replace(/[_-]+/g, " ").trim(); return !n || /^(img|image|dsc|pxl|photo|screenshot|screen shot)\b|^[\d ]+$|^[0-9a-f ]{16,}$/i.test(n) ? "New item" : n; };
async function addPhotos(files, section, ontoId) {
  files = [...files].filter((f) => f.type.startsWith("image/"));
  if (!files.length) return;
  for (let k = 0; k < files.length; k++) {
    say(`Cutting out photo ${k + 1} of ${files.length}…`);
    try {
      const target = k === 0 && ontoId && items.get(ontoId);
      const up = await upload(files[k], target ? target.section : section);
      if (target) {
        const slot = target.image_path ? ["image_path_2", "source_path_2"] : ["image_path", "source_path"];
        await commit(slot[0] === "image_path" ? "Added the photo" : "Added as the second photo", [edit(ontoId, (row) => { row[slot[0]] = up.image_path; row[slot[1]] = up.source_path; setDetail(row, "photo_stale", null); })]);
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
  if (e.button || e.target.closest("button, input, select, label, a, .o-panel, .o-selbar")) return;
  const el = e.target.closest(".o-part:not(.vacant), .o-card");
  if (!el) return;
  const d = (drag = { el, part: el.dataset.part || null, id: el.dataset.id, x: e.clientX, y: e.clientY, live: false, pointer: e.pointerType, ghost: null });
  if (e.pointerType !== "mouse") d.hold = setTimeout(() => drag === d && start(d.x, d.y), 350);   // a finger holds first, so swiping still scrolls
});
function start(x, y) {
  drag.live = true;
  const r = drag.el.getBoundingClientRect(), g = drag.el.cloneNode(true);
  g.className += " o-ghost"; g.style.width = Math.min(r.width, 180) + "px";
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
    if (other && items.get(other).section === "setups") return other === drag.id ? null : { el: t.card.querySelector(`[data-slot="${drag.part}"], [data-part="${drag.part}"]`), run: () => swapParts(drag.id, other, drag.part) };
    if (sec && sec !== "setups") return { el: t.sec, run: () => takeOff(drag.id, drag.part, drag.part) };   // anywhere outside Setups: it goes to its own section
    return null;
  }
  const ids = picked.has(drag.id) ? [...picked] : [drag.id], me = items.get(drag.id);
  if (t.card && t.card.dataset.id !== drag.id) {
    const over = items.get(t.card.dataset.id);
    if (over.section === "setups" && PARTS[me.section] && ids.length === 1) return { el: t.card, run: () => putOn(me.id, over.id) };
    const r = t.card.getBoundingClientRect(), after = x > r.left + r.width / 2;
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
function scrollEdge() {   // near the top or bottom of the screen the page scrolls along
  edge = 0;
  if (!drag?.live) return;
  const v = drag.y < 90 ? -12 : drag.y > innerHeight - 90 ? 12 : 0;
  if (v) { scrollBy(0, v); move(drag.x, drag.y); edge = requestAnimationFrame(scrollEdge); }
}
function end(e) {
  if (!drag) return;
  const d = drag;
  clearTimeout(d.hold);
  if (d.live) {
    const w = e.type === "pointerup" ? whereWouldItGo(e.clientX, e.clientY) : null;
    d.ghost.remove(); d.el.classList.remove("lifting"); clearMarks();
    suppressClick = true; setTimeout(() => (suppressClick = false), 50);
    drag = d; w?.run();
  }
  drag = null;
}
document.addEventListener("pointerup", end);
document.addEventListener("pointercancel", end);
document.addEventListener("touchmove", (e) => { if (drag?.live) e.preventDefault(); }, { passive: false });
document.addEventListener("contextmenu", (e) => { if (e.target.closest(".o-card")) e.preventDefault(); });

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
  if (act === "select") { selecting = !selecting; picked.clear(); openId = null; return render(); }
  if (act === "close") { openId = null; return render(); }
  if (act === "delete") return remove([openId]);
  if (act === "delete-picked") return remove([...picked]);
  if (act === "nophoto") return commit("Removed the photo", [edit(openId, (r) => { r.image_path = r.image_path_2; r.source_path = r.source_path_2; r.image_path_2 = r.source_path_2 = null; })]);
  if (act === "nophoto2") return commit("Removed the second photo", [edit(openId, (r) => { r.image_path_2 = r.source_path_2 = null; })]);
  if (act === "swapphoto") return commit("Swapped the photos", [edit(openId, (r) => { [r.image_path, r.image_path_2] = [r.image_path_2, r.image_path]; [r.source_path, r.source_path_2] = [r.source_path_2, r.source_path]; })]);
  if (act === "apply") {
    const k = document.getElementById("o-field").value, v = document.getElementById("o-value").value.trim();
    const ids = [...picked].filter((id) => SECTIONS[items.get(id).section].fields.some(([f]) => f === k));
    if (!ids.length) return say("None of the selected items have a " + k + ".");
    if (!v) return say("Type the new value first.");
    return commit(`Set ${k} on ${ids.length}`, ids.map((id) => edit(id, (r) => setDetail(r, k, v))));
  }
  const c = e.target.closest(".o-card");
  if (!c) return;
  const id = c.dataset.id;
  if (selecting) picked.has(id) ? picked.delete(id) : picked.add(id); else openId = id;
  render();
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "o-files") return addPhotos(t.files, lastSection);
  if (t.id === "o-one") return addPhotos(t.files, items.get(openId).section, openId);
  const k = t.dataset.field;
  if (!k || !items.has(openId)) return;
  const v = t.value.trim();
  if (k === "name" && !v) return render();
  commit("Saved", [edit(openId, (r) => { if (k === "name") r.name = v.slice(0, 120); else setDetail(r, k, v); })]);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.dataset?.field) e.target.blur();
  if (e.key === "Escape" && openId) { openId = null; render(); }
  if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.target.closest("input")) { e.preventDefault(); undo(); }
});
load();
