// About page: the left navigation, and editing the page's text and links from the page itself (admins only).
// Text lives in the table site_text (key -> html). The page ships with starting text; a saved version replaces it.
(function () {
  const sb = supabase.createClient(MOMS.url, MOMS.key, { auth: { persistSession: true, detectSessionInUrl: false } });
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const blocks = $$("[data-key]");

  /* ---------- Cleaning: only paragraphs, line breaks, links, bold and italic are kept ---------- */
  const OK_HREF = /^(https?:|mailto:|\/|#)/i;
  function clean(html) {
    const t = document.createElement("template");
    t.innerHTML = html;
    const walk = (node) => {
      [...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) return;
        if (n.nodeType !== 1) { n.remove(); return; }
        walk(n);
        const tag = n.tagName;
        if (tag === "DIV") { const p = document.createElement("p"); p.append(...n.childNodes); n.replaceWith(p); return; }
        if (["P", "BR", "A", "STRONG", "B", "EM", "I"].includes(tag)) {
          const href = tag === "A" ? (n.getAttribute("href") || "").trim() : null;
          [...n.attributes].forEach((a) => n.removeAttribute(a.name));
          if (tag === "A") n.setAttribute("href", OK_HREF.test(href) ? href : "");
          return;
        }
        n.replaceWith(...n.childNodes);   // anything else: keep its words, drop the tag
      });
    };
    walk(t.content);
    // words typed straight into the box (not inside a paragraph) get their own paragraph
    const out = document.createElement("div");
    let loose = null;
    [...t.content.childNodes].forEach((n) => {
      if (n.nodeType === 1 && n.tagName === "P") { loose = null; out.appendChild(n); return; }
      if (n.nodeType === 3 && !n.textContent.trim() && !loose) return;
      if (!loose) { loose = document.createElement("p"); out.appendChild(loose); }
      loose.appendChild(n);
    });
    $$("p", out).forEach((p) => { if (!p.textContent.trim() && !p.querySelector("br, a")) p.remove(); });
    return out.innerHTML;
  }

  // links: outside links open in a new tab; a link without an address shows as plain text
  function dressLinks(root) {
    $$("a", root).forEach((a) => {
      const href = (a.getAttribute("href") || "").trim();
      a.classList.toggle("ab-nolink", !href);
      if (/^https?:/i.test(href) && !href.includes(location.host)) { a.target = "_blank"; a.rel = "noopener"; }
      else { a.removeAttribute("target"); a.removeAttribute("rel"); }
      if (!href) a.tabIndex = -1; else a.removeAttribute("tabindex");
    });
  }
  const undress = (html) => clean(html);   // the cleaner drops target/rel/class again before saving

  /* ---------- Load the saved text ---------- */
  async function load() {
    const { data, error } = await sb.from("site_text").select("key,html").in("key", blocks.map((b) => b.dataset.key));
    if (error) { console.warn("site text:", error.message); return; }
    const byKey = Object.fromEntries((data || []).map((r) => [r.key, r.html]));
    blocks.forEach((b) => { if (byKey[b.dataset.key] != null) b.innerHTML = clean(byKey[b.dataset.key]); });
    blocks.forEach(dressLinks);
    if (typeof measureNight === "function") { measureNight(); markNight(); }
  }
  blocks.forEach(dressLinks);
  load().catch((e) => console.warn(e));

  /* ---------- Left navigation: smooth jump, and the section in view is black ---------- */
  const navLinks = $$(".ab-nav a");
  const sections = navLinks.map((a) => document.getElementById(a.dataset.to));
  navLinks.forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    const s = document.getElementById(a.dataset.to);
    s.scrollIntoView({ behavior: "smooth", block: "start" });
    history.replaceState(null, "", "#" + a.dataset.to);
  }));
  function markNav() {
    const line = window.innerHeight * 0.4;
    let cur = sections[0];
    sections.forEach((s) => { if (s.getBoundingClientRect().top <= line) cur = s; });
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = sections[sections.length - 1];
    navLinks.forEach((a) => a.classList.toggle("on", a.dataset.to === cur.id));
    markNight();
  }

  // The page fades to black for Tips and back to white for Contact. Both switches happen at the exact
  // middle of the empty space between two sections (measured at the middle of the window), so the fade
  // in and the fade out feel the same.
  const contentEdge = (sec, end) => {
    const r = [...sec.querySelectorAll("img, p, .ab-h, .ab-caps")]
      .map((e) => e.getBoundingClientRect()).filter((b) => b.height > 0)
      .map((b) => (end ? b.bottom : b.top) + window.scrollY);
    return r.length ? (end ? Math.max(...r) : Math.min(...r)) : 0;
  };
  let darkFrom = 0, darkTo = 0;
  function measureNight() {
    const [a, t, c] = ["about", "tips", "contact"].map((id) => document.getElementById(id));
    if (!a || !t || !c) return;
    darkFrom = (contentEdge(a, true) + contentEdge(t, false)) / 2;
    darkTo = (contentEdge(t, true) + contentEdge(c, false)) / 2;
  }
  function markNight() {
    const mid = window.scrollY + window.innerHeight / 2;
    document.body.classList.toggle("ab-night", darkTo > darkFrom && mid >= darkFrom && mid < darkTo);
  }
  measureNight();
  window.addEventListener("load", () => { measureNight(); markNight(); });
  window.addEventListener("resize", measureNight);
  window.addEventListener("scroll", markNav, { passive: true });
  window.addEventListener("resize", markNav);
  markNav();

  /* ---------- Editing (admins and moderators) ---------- */
  // On (Ryan, 2026-12-13). Set to false to hide to bring the "Edit page" button back for admins.
  const EDITING_ON = true;
  const editBar = $(".ab-edit"), tools = $(".ab-tools"), msg = $(".ab-msg"), pop = $(".ab-pop"), popUrl = $(".ab-pop-url");
  let editing = false, before = {}, me = null, popLink = null;
  const say = (t, bad) => { msg.textContent = t || ""; msg.classList.toggle("bad", !!bad); };
  const dirty = () => editing && blocks.some((b) => clean(b.innerHTML) !== before[b.dataset.key]);

  (async () => {
    const { data: { session } } = await sb.auth.getSession();
    if (!EDITING_ON || !session) return;
    me = session.user.id;
    const { data: prof } = await sb.from("profiles").select("role").eq("id", me).maybeSingle();
    if (prof?.role === "admin" || prof?.role === "moderator") {
      editBar.hidden = false;
      // Opened from the museum editor's "About page" tab: start editing straight away
      if (new URLSearchParams(location.search).get("edit") === "1") { history.replaceState(null, "", location.pathname + location.hash); startEdit(true); }
    }
  })().catch(() => {});

  let fromEditor = false;
  const backBtn = $(".ab-back");
  function startEdit(fromMuseumEditor) {
    editing = true;
    before = Object.fromEntries(blocks.map((b) => [b.dataset.key, clean(b.innerHTML)]));
    try { document.execCommand("defaultParagraphSeparator", false, "p"); } catch { /* older browsers */ }
    blocks.forEach((b) => { b.contentEditable = "true"; b.spellcheck = true; });
    document.body.classList.add("ab-editing");
    editBar.hidden = true; tools.hidden = false;
    say("Click any text to type. Click an underlined word to change its link, or select words and press Link. Press Save when done.");
    fromEditor = fromEditor || !!fromMuseumEditor;
    backBtn.hidden = !fromEditor;
  }
  function stopEdit() {
    editing = false;
    blocks.forEach((b) => b.removeAttribute("contenteditable"));
    document.body.classList.remove("ab-editing");
    tools.hidden = true; editBar.hidden = false; closePop();
  }
  function cancelEdit() {
    if (dirty() && !confirm("Throw away your changes?")) return;
    blocks.forEach((b) => { b.innerHTML = before[b.dataset.key]; dressLinks(b); });
    stopEdit();
  }
  async function saveEdit() {
    closePop();
    const rows = blocks.map((b) => ({ key: b.dataset.key, html: undress(b.innerHTML), updated_by: me, updated_at: new Date().toISOString() }))
      .filter((r) => r.html !== before[r.key]);
    if (!rows.length) { stopEdit(); return; }
    const btn = $('[data-ab="save"]'); btn.disabled = true; say("Saving…");
    const { error } = await sb.from("site_text").upsert(rows, { onConflict: "key" });
    btn.disabled = false;
    if (error) { say("Couldn't save: " + error.message, true); return; }
    blocks.forEach((b) => { b.innerHTML = clean(b.innerHTML); dressLinks(b); });
    stopEdit();
    say("");
    flash("Saved. The page is updated for everyone.");
  }
  function flash(t) {
    const n = document.createElement("div"); n.className = "ab-edit"; n.style.bottom = "56px";
    n.innerHTML = '<span class="ab-msg"></span>'; n.firstChild.textContent = t;
    document.body.appendChild(n); setTimeout(() => n.remove(), 3500);
  }

  // paste as plain words, so formatting from other places doesn't come along
  blocks.forEach((b) => b.addEventListener("paste", (e) => {
    if (!editing) return;
    e.preventDefault();
    document.execCommand("insertText", false, (e.clipboardData || window.clipboardData).getData("text/plain"));
  }));
  blocks.forEach((b) => b.addEventListener("input", () => { if (editing) say("Not saved yet."); }));

  /* links: click one to change where it goes; select words + Link to make a new one */
  function openPop(a) {
    popLink = a;
    popUrl.value = a.getAttribute("href") || "";
    pop.hidden = false;
    const r = a.getBoundingClientRect();
    const left = Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - pop.offsetWidth - 12);
    pop.style.left = Math.max(window.scrollX + 12, left) + "px";
    pop.style.top = window.scrollY + r.bottom + 8 + "px";
    popUrl.focus(); popUrl.select();
  }
  function closePop() { pop.hidden = true; popLink = null; }
  function applyPop() {
    if (!popLink) return closePop();
    let v = popUrl.value.trim();
    if (v && !OK_HREF.test(v)) v = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? "mailto:" + v : "https://" + v.replace(/^\/+/, "");
    popLink.setAttribute("href", v);
    dressLinks(popLink.parentNode);
    closePop(); say("Not saved yet.");
  }
  function unlink() {
    if (!popLink) return closePop();
    popLink.replaceWith(...popLink.childNodes);
    closePop(); say("Not saved yet.");
  }
  function linkButton() {
    const sel = window.getSelection();
    if (!sel.rangeCount) return say("Select some words first, or click inside a link.", true);
    const node = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentNode);
    const inBlock = node && node.closest("[data-key]");
    if (!inBlock) return say("Select some words in the page text first.", true);
    const existing = node.closest("a");
    if (existing) return openPop(existing);
    if (sel.isCollapsed) return say("Select the words you want to turn into a link.", true);
    const range = sel.getRangeAt(0), a = document.createElement("a");
    a.setAttribute("href", "");
    try { a.appendChild(range.extractContents()); range.insertNode(a); }
    catch { return say("Couldn't make that a link. Try selecting words inside one paragraph.", true); }
    sel.removeAllRanges();
    dressLinks(inBlock);
    openPop(a);
  }

  document.addEventListener("click", (e) => {
    const act = e.target.closest("[data-ab]")?.dataset.ab;
    if (act === "edit") return startEdit();
    if (act === "cancel") return cancelEdit();
    if (act === "save") return saveEdit();
    if (act === "link") return linkButton();
    if (act === "link-ok") return applyPop();
    if (act === "unlink") return unlink();
    if (!editing) return;
    const a = e.target.closest("[data-key] a");
    if (a) { e.preventDefault(); openPop(a); return; }
    if (!pop.hidden && !e.target.closest(".ab-pop")) closePop();
  });
  // the Link button must not take the text selection away
  $('[data-ab="link"]').addEventListener("mousedown", (e) => e.preventDefault());
  popUrl.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); applyPop(); } if (e.key === "Escape") closePop(); });
  window.addEventListener("beforeunload", (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ""; } });
})();
