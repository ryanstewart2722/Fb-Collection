// Museum editor, list view: type straight into the rows (like the list on a collection page). Each change saves by itself and can be undone.
// The main fields are on the row, "More" opens the rest underneath, "Open" is the full page. In Select mode one value can be set on many entries.
(function () {
  const MAIN = { decks: ["name", "brand_id", "extra_brand_ids", "color", "size", "molds"], trucks: ["name", "brand_id", "extra_brand_ids", "color", "size"], wheels: ["name", "brand_id", "extra_brand_ids", "color", "material", "duro"],
    obstacles: ["name", "brand_id", "extra_brand_ids", "color", "material", "size"], misc: ["name", "brand_id", "extra_brand_ids", "color", "material", "size"] };
  const SELECT = "*,brands(name)";
  const open = new Set(), history = [];
  let queue = Promise.resolve();
  const defs = () => TYPES[tab].fields.map(([key, label, kind = "text"]) => ({ key, label: key === "name" ? "Name" : label, kind }));
  const main = () => MAIN[tab].map((k) => defs().find((f) => f.key === k)).filter(Boolean);
  const rest = () => defs().filter((f) => !MAIN[tab].includes(f.key) && f.kind !== "morebrands");

  /* ---------- how a field reads and what typing in it means ---------- */
  function showDate(r) {
    if (!r.release_date) return "";
    const { y, m, d } = releaseParts(r);
    return [m && MONTH_NAMES[m - 1], d && d + ",", y].filter(Boolean).join(" ");
  }
  function readDate(text) {   // "2024", "May 2024", "May 3, 2024", "3 May 2024", "2024-05-03", "5/3/2024"
    const t = text.trim().toLowerCase();
    if (!t) return { release_date: null, release_precision: "year" };
    let y, m, d, x;
    const month = (w) => MONTH_NAMES.findIndex((n) => w.startsWith(n.toLowerCase())) + 1;
    if ((x = t.match(/^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/))) [, y, m, d] = x;
    else if ((x = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) [, m, d, y] = x;
    else if ((x = t.match(/^([a-z]+)\.? (?:(\d{1,2})(?:st|nd|rd|th)?,? )?(\d{4})$/))) { m = month(x[1]); d = x[2]; y = x[3]; if (!m) return null; }
    else if ((x = t.match(/^(\d{1,2}) ([a-z]+)\.?,? (\d{4})$/))) { d = x[1]; m = month(x[2]); y = x[3]; if (!m) return null; }
    else return null;
    y = +y; m = m ? +m : 0; d = d ? +d : 0;
    if (y < 1901 || y > 2199 || m > 12 || (d && (!m || d > new Date(y, m, 0).getDate()))) return null;
    const pad = (n) => String(n).padStart(2, "0");
    return { release_date: `${y}-${pad(m || 1)}-${pad(d || 1)}`, release_precision: d ? "day" : m ? "month" : "year" };
  }
  const brandName = (id) => brands.find((b) => b.id === id)?.name || "";
  // "A x B": split into brands, unless the whole thing is already one brand's name (some brands have " x " in their name)
  const splitBrands = (v) => (sameBrand(brands, v) ? [v] : v.split(/,|\s+x\s+/i)).map((t) => t.trim()).filter(Boolean);
  const shown = (r, f) => f.kind === "morebrands" ? (r.extra_brand_ids || []).map(brandName).filter(Boolean).join(", ") : f.kind === "brand" ? [r.brands?.name || brandName(r.brand_id), ...(r.extra_brand_ids || []).map(brandName)].filter(Boolean).join(" x ") : f.kind === "molds" ? (r.molds || []).join(", ") : f.kind === "release" ? showDate(r) : r[f.key] ?? "";
  // what to write to the database for what was typed; null = leave it as it was
  async function patchFor(f, text) {
    const v = text.trim();
    if (f.kind === "release") { const p = readDate(v); if (!p) setStatus(`Didn't understand the date “${v}”. Try 2024, May 2024 or May 3, 2024.`, true); return p; }
    if (f.kind === "molds") return { molds: v.split(",").map((s) => s.trim()).filter(Boolean) };
    if (f.kind === "morebrands") {   // collab: one or more brands, separated by commas (or " x ")
      const names = splitBrands(v);
      const fresh = names.filter((n) => !sameBrand(brands, n));
      if (fresh.length && !confirm(`${fresh.map((n) => `“${n}”`).join(", ")} ${fresh.length === 1 ? "isn't a brand" : "aren't brands"} yet. Add ${fresh.length === 1 ? "it as a new brand" : "them as new brands"}?`)) return null;
      const ids = [];
      for (const n of names) { const id = await brandIdFor(n); if (!ids.includes(id)) ids.push(id); }
      return { extra_brand_ids: ids };
    }
    if (f.kind === "brand") {
      if (!v) { setStatus("Every entry needs a brand.", true); return null; }
      const names = splitBrands(v), fresh = names.filter((n) => !sameBrand(brands, n));   // "Wiggly FB x Woob" = brand Wiggly FB, collab Woob
      if (fresh.length && !confirm(`${fresh.map((n) => `“${n}”`).join(", ")} ${fresh.length === 1 ? "isn't a brand" : "aren't brands"} yet. Add ${fresh.length === 1 ? "it as a new brand" : "them as new brands"}?`)) return null;
      const ids = [];
      for (const n of names) { const id = await brandIdFor(n); if (!ids.includes(id)) ids.push(id); }
      return { brand_id: ids[0], extra_brand_ids: ids.slice(1) };
    }
    if (f.key === "name" && !v) { setStatus("Every entry needs a name.", true); return null; }
    if (f.key === "mold_code") return { mold_code: v.toLowerCase().replace(/[^a-z0-9.]/g, "").slice(0, 8) || null };
    return { [f.key]: v || null };
  }

  /* ---------- saving ---------- */
  async function update(table, ids, patch) {
    const { data, error } = await sb.from(table).update(patch).in("id", ids).select(table === "brands" ? "*" : SELECT);
    if (error) throw error;
    if (!data?.length) throw { code: "42501", message: "not allowed" };
    if (table === tab) data.forEach((row) => { const n = list.rows.findIndex((r) => r.id === row.id); if (n >= 0) { list.rows[n] = row; refill(row); } });
    return data;
  }
  const pick = (row, patch) => Object.fromEntries(Object.keys(patch).map((k) => [k, row[k] ?? null]));
  const later = (job) => (queue = queue.then(job).catch((err) => setStatus("Couldn't save: " + friendly(err), true)));
  function done(text, entry) {
    history.push(entry);
    setStatus(text + " ");
    document.getElementById("status").insertAdjacentHTML("beforeend", `<button type="button" class="ad-link" data-q-undo>Undo</button>`);
  }
  function refill(row) {   // put the saved values back in the boxes (the site tidies some, like capitals), without losing your place
    const el = document.querySelector(`.me-q[data-id="${row.id}"]`);
    if (!el) return;
    defs().forEach((f) => { const i = el.querySelector(`[data-q="${f.key}"]`); if (i && i !== document.activeElement) i.value = shown(row, f); });
    el.querySelectorAll("[data-slot]").forEach((l) => paintThumb(l, row));
  }
  function save(input) {
    const el = input.closest(".me-q"), table = tab, f = defs().find((d) => d.key === input.dataset.q), text = input.value, id = list.rows[el.dataset.i]?.id;
    later(async () => {
      const row = list.rows.find((r) => r.id === id);
      if (!row || text.trim() === String(shown(row, f)).trim()) return;
      const patch = await patchFor(f, text);
      if (!patch) { input.value = shown(row, f); return; }
      const before = pick(row, patch);
      setStatus("Saving…");
      await update(table, [id], patch);
      input.value = shown(list.rows.find((r) => r.id === id) || row, f);
      el.classList.add("saved"); setTimeout(() => el.classList.remove("saved"), 900);
      done("Saved ✓", { table, rows: [[id, before]] });
    });
  }
  function undo() {
    const last = history.pop();
    if (!last) return;
    later(async () => {
      setStatus("Undoing…");
      for (const [id, before] of last.rows) await update(last.table, [id], before);
      if (last.table === tab) renderList();
      setStatus("Undone ✓");
    });
  }

  /* ---------- photos: click a little picture, or drop one on a row ---------- */
  const slotKey = (n) => (n === 2 ? "image_path_2" : "image_path");
  function paintThumb(label, row) {
    const n = +label.dataset.slot, url = row[slotKey(n)];
    label.querySelector("span").innerHTML = url ? `<img src="${esc(url)}" alt="" loading="lazy">` : n === 2 ? "2" : "+";
  }
  function putPhoto(id, slot, file) {
    const table = tab;
    later(async () => {
      const row = list.rows.find((r) => r.id === id);
      if (!row || tab !== table) return;
      setStatus("Preparing photo…");
      const p = await preparePhoto(file);
      const path = `${table}/${row.slug}${slot === 2 ? "-2" : ""}-${Date.now().toString(36)}.${p.ext}`;
      const { error } = await sb.storage.from(BUCKET).upload(path, p.blob, { contentType: p.blob.type, cacheControl: "31536000" });
      if (error) throw error;
      const patch = { [slotKey(slot)]: sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl }, before = pick(row, patch);
      await update(table, [id], patch);   // the old picture is not deleted, so Undo can bring it back
      done("Photo saved ✓", { table, rows: [[id, before]] });
    });
  }

  /* ---------- the list ---------- */
  const options = (f) => f.kind === "brand" || f.kind === "morebrands" ? brands.map((b) => b.name) : [...new Set(list.rows.flatMap((r) => f.kind === "molds" ? r.molds || [] : [r[f.key]]).filter(Boolean).map(String))].sort().slice(0, 200);
  const SUGGEST = ["brand_id", "extra_brand_ids", "color", "size", "molds", "material", "duro", "shape", "made_in", "graphic", "drop_title"];
  const box = (f, r) => `<input class="me-q-in" data-q="${f.key}" value="${esc(shown(r, f))}" placeholder="${esc(f.label)}" aria-label="${esc(f.label)}" autocomplete="off"${SUGGEST.includes(f.key) ? ` list="q-${f.key}"` : ""}>`;
  const thumb = (r, n) => `<label class="me-q-thumb${n === 2 ? " two" : ""}" data-slot="${n}" title="${n === 2 ? "Second photo (top ply)" : "Photo"}"><span>${r[slotKey(n)] ? `<img src="${esc(r[slotKey(n)])}" alt="" loading="lazy">` : n === 2 ? "2" : "+"}</span><input type="file" accept="image/*" hidden></label>`;
  const more = (r) => `<div class="me-q-more">${rest().map((f) => `<label class="${f.kind === "textarea" ? "wide" : ""}"><span>${esc(f.label)}</span>${f.kind === "textarea" ? `<textarea class="me-q-in" data-q="${f.key}" rows="3">${esc(r[f.key] ?? "")}</textarea>` : box(f, r)}</label>`).join("")}</div>`;
  const line = (r, i) => `<div class="me-q${sel.has(r.id) ? " picked" : ""}${r.hidden ? " is-hidden" : ""}" data-i="${i}" data-id="${r.id}">
    <div class="me-q-row">${thumb(r, 1)}${thumb(r, 2)}${main().map((f) => box(f, r)).join("")}<button type="button" class="ad-link" data-q-more>${open.has(r.id) ? "Less" : "More"}</button><button type="button" class="ad-link" data-q-open title="Full page">Open</button><button type="button" class="ad-link" data-q-hide title="${r.hidden ? "Show it on the museum again" : "Keep it, but take it off the museum"}">${r.hidden ? "Show" : "Hide"}</button></div>
    ${open.has(r.id) ? more(r) : ""}</div>`;
  window.quickList = function () {
    const cols = main().map((f) => (f.key === "name" ? "minmax(160px,2.4fr)" : f.key === "brand_id" || f.key === "extra_brand_ids" ? "minmax(110px,1.4fr)" : "minmax(76px,1fr)")).join(" ");
    return `<div class="me-q-wrap"><div class="me-q-list${selMode ? " choosing" : ""}" style="--cols:${cols}">
      <div class="me-q-head"><span></span><span></span>${main().map((f) => `<span>${esc(f.label)}</span>`).join("")}<span></span><span></span><span></span></div>
      ${list.rows.map(line).join("") || `<p class="me-empty">Nothing here yet.</p>`}
      ${defs().filter((f) => SUGGEST.includes(f.key)).map((f) => `<datalist id="q-${f.key}">${options(f).map((v) => `<option value="${esc(v)}">`).join("")}</datalist>`).join("")}
    </div></div>`;
  };

  /* ---------- one value on many entries (Select mode) ---------- */
  window.quickSetControls = () => `<select id="me-setf" aria-label="What to change">${defs().filter((f) => !["name", "morebrands", "textarea"].includes(f.kind) && f.key !== "name").map((f) => `<option value="${f.key}">${esc(f.label)}</option>`).join("")}</select> <input id="me-setv" placeholder="New value" aria-label="New value"> <button class="ad-btn ad-btn-dark" data-q-set>Set for all</button> <button class="ad-btn" data-q-hidesel>Hide / show</button>`;
  function setMany() {
    const ids = [...sel], table = tab, f = defs().find((d) => d.key === document.getElementById("me-setf").value), text = document.getElementById("me-setv").value.trim();
    if (!ids.length) return setStatus("Select some entries first.", true);
    if (!text) return setStatus("Type the new value first.", true);
    later(async () => {
      const patch = await patchFor(f, text);
      if (!patch) return;
      const rows = list.rows.filter((r) => ids.includes(r.id));
      if (!confirm(`Set ${f.label} to “${text}” on ${rows.length} ${rows.length === 1 ? "entry" : "entries"}?`)) return;
      const before = rows.map((r) => [r.id, pick(r, patch)]);
      setStatus("Saving…");
      await update(table, rows.map((r) => r.id), patch);
      if (view === "images") renderList();
      done(`${f.label} set on ${rows.length} ✓`, { table, rows: before });
    });
  }

  /* ---------- hide: it stays in the editor, visitors don't see it ---------- */
  function hide(ids) {
    const table = tab;
    if (!ids.length) return setStatus("Select some entries first.", true);
    later(async () => {
      const rows = list.rows.filter((r) => ids.includes(r.id)), to = !rows.every((r) => r.hidden);
      if (rows.length > 1 && !confirm(`${to ? "Hide" : "Show"} ${rows.length} entries?`)) return;
      const before = rows.map((r) => [r.id, { hidden: !!r.hidden }]);
      setStatus("Saving…");
      await update(table, rows.map((r) => r.id), { hidden: to });
      renderList();
      done(`${to ? "Hidden" : "Showing"}${rows.length > 1 ? " " + rows.length : ""} ✓`, { table, rows: before });
    });
  }

  /* ---------- events ---------- */
  // after " x " (or a comma) in a brand box, the suggestions offer the next brand: "Wiggly FB x Wo…" → "Wiggly FB x Woob"
  document.addEventListener("input", (e) => {
    const el = e.target.closest?.("[data-q='brand_id'],[data-q='extra_brand_ids']"); if (!el) return;
    const dl = document.getElementById(el.getAttribute("list")); if (!dl) return;
    const m = el.value.match(/^(.*(?:\s+x\s+|,\s*))([^,]*)$/i);
    const pre = m ? m[1] : "", part = (m ? m[2] : el.value).trim().toLowerCase();
    const names = brands.map((b) => b.name).filter((n) => !part || n.toLowerCase().includes(part)).slice(0, 80);
    dl.innerHTML = names.map((n) => `<option value="${esc(pre + n)}">`).join("");
  });
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.matches(".me-q [data-q]")) return save(t);
    const label = t.closest(".me-q-thumb");
    if (label && t.files?.[0]) { putPhoto(list.rows[label.closest(".me-q").dataset.i].id, +label.dataset.slot, t.files[0]); t.value = ""; }
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-q-undo]")) return undo();
    if (e.target.closest("[data-q-set]")) return setMany();
    if (e.target.closest("[data-q-hidesel]")) return hide([...sel]);
    if (selMode) return;
    const el = e.target.closest(".me-q");
    if (!el) return;
    const r = list.rows[el.dataset.i];
    if (e.target.closest("[data-q-more]")) {
      const was = open.delete(r.id); if (!was) open.add(r.id);
      el.querySelector(".me-q-more")?.remove();
      if (!was) el.insertAdjacentHTML("beforeend", more(r));
      e.target.textContent = was ? "More" : "Less";
    } else if (e.target.closest("[data-q-hide]")) {
      hide([r.id]);
    } else if (e.target.closest("[data-q-open]")) {
      listY = window.scrollY; fromReview = false; editing = { ...r }; photo = null; photo2 = null; drop2 = false; renderForm();
    }
  });
  document.addEventListener("keydown", (e) => {   // Enter saves and drops to the same box on the next row
    const t = e.target;
    if (e.key !== "Enter" || !t.matches?.(".me-q-row [data-q]")) return;
    e.preventDefault();
    const next = t.closest(".me-q").nextElementSibling?.querySelector(`[data-q="${t.dataset.q}"]`);
    next ? next.focus() : t.blur();
  });
  const files = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  const unmark = () => document.querySelectorAll(".me-q.over").forEach((x) => x.classList.remove("over"));
  document.addEventListener("dragover", (e) => { if (!files(e) || !document.querySelector(".me-q-list")) return; e.preventDefault(); unmark(); e.target.closest?.(".me-q")?.classList.add("over"); });
  document.addEventListener("drop", (e) => {
    if (!files(e) || !document.querySelector(".me-q-list")) return;
    e.preventDefault(); unmark();
    const el = e.target.closest?.(".me-q"), file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"));
    if (!el || !file) return;
    const r = list.rows[el.dataset.i], on = e.target.closest(".me-q-thumb");
    const slot = on ? +on.dataset.slot : !r.image_path ? 1 : !r.image_path_2 ? 2 : 0;
    if (!slot) return setStatus("That entry has both photos. Drop onto the little picture you want to replace.", true);
    putPhoto(r.id, slot, file);
  });
})();
