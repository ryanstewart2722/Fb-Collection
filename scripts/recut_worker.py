#!/usr/bin/env python3
"""High-quality re-cuts of people's collection photos.

When someone adds a photo, their browser makes a quick cut-out so it shows straight away, and saves a
cropped copy of the original. This script (run every few minutes by .github/workflows/recut.yml) takes
those originals, cuts them out again with a much stronger model (BiRefNet), frames them like the museum's
own photos, and saves them in user-cuts/. The collection page then shows the better version.

  python3 scripts/recut_worker.py plan   # is there anything to do? (no extra packages needed)
  python3 scripts/recut_worker.py run    # do the work

It only ever sees what any visitor can see: approved items in public collections.
"""
import hashlib, io, json, os, pathlib, re, sys, urllib.parse, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "user-cuts"
INDEX = OUT / "index.json"
MAX_GONE = 10                                             # most cuts ever removed in one run because their item vanished
LIMIT = int(os.environ.get("RECUT_LIMIT", "40"))          # photos per run
VERSION = 2                                               # bump to re-cut everything again (2: boards are straightened)
SMALL = ("wheels", "trucks", "misc")                              # small parts, often a tiny thing in a big photo
VERSION_OF = {"wheels": 4, "trucks": 3}                   # 3: found in the frame, cut from a close-up, sized like the museum's
ver = lambda section: VERSION_OF.get(section, VERSION)
cfg = (ROOT / "moms-config.js").read_text()
URL = re.search(r'url:\s*"([^"]+)"', cfg).group(1)
KEY = re.search(r'key:\s*"([^"]+)"', cfg).group(1)       # the public key: only what any visitor may read
HEAD = {"apikey": KEY, "Authorization": "Bearer " + KEY}


def http(url, data=None, headers=None):
    req = urllib.request.Request(url, data=data, headers={**HEAD, **(headers or {})})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def visible_items():
    rows = []
    while True:                                                      # the database hands out at most 1000 rows at a time, so read it page by page
        q = f"select=id,section,source_path,image_path&image_path=not.is.null&status=eq.approved&order=id.asc&limit=1000&offset={len(rows)}"
        page = json.loads(http(f"{URL}/rest/v1/collection_items?{q}"))
        rows += page
        if len(page) < 1000:
            break
    for r in rows:                                                   # a photo saved without a separate original is cut from the photo itself
        r["source_path"] = r["source_path"] or r["image_path"]
    return rows


def fetch_source(path, db=None):
    base, head = db or (URL, {})
    if re.match(r"https?://", path):
        return http(path, headers={"apikey": "", "Authorization": ""})
    signed = json.loads(http(f"{base}/storage/v1/object/sign/uploads/{urllib.parse.quote(path)}",
                             data=json.dumps({"expiresIn": 600}).encode(), headers={"Content-Type": "application/json", **head}))
    return http(f"{base}/storage/v1{signed['signedURL']}", headers=head)


# ---- Recut requests from the editor's Recut button (the real site and the staging copy) ----
# The editor saves a request in recut_jobs; this cuts that photo with the strong model and publishes
# user-cuts/jobs/<id>.webp and <id>.json. The editor shows it beside the old photo; nothing changes until someone picks "Use it".
JOBS = pathlib.Path(os.environ["RECUT_JOBS_DIR"]) if os.environ.get("RECUT_JOBS_DIR") else OUT / "jobs"   # a different folder only when testing
STAGING_DB = ("https://cbtzvkalhyfxhvdsdvxc.supabase.co", "sb_publishable_7wbr94j_YaqHV0hd-AhRPw_9NeYYUhw")   # staging's public key, like the real one above
JOB_LIMIT = 20


def waiting_jobs():
    out = []
    for base, key in ((URL, KEY), STAGING_DB):
        head = {"apikey": key, "Authorization": "Bearer " + key}
        try:
            rows = json.loads(http(f"{base}/rest/v1/recut_jobs?select=id,section,src&status=eq.waiting&order=created_at.asc&limit=100", headers=head))
        except Exception as e:                                       # e.g. the table isn't there yet
            print(f"::warning::recut requests from {base}: {e}")
            continue
        for r in rows:
            if re.fullmatch(r"[0-9a-f-]{36}", r["id"]) and not (JOBS / f"{r['id']}.json").exists():
                r["db"] = (base, head); out.append(r)
    return out


def cut_job(data, section, sess):
    """A recut request: the original photo is cut like any new photo. A photo that is already cut out is put on a
    plain backdrop first (white, or dark grey for a light object), so the model cuts it again from scratch."""
    import numpy as np
    from PIL import Image, ImageOps
    raw = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
    if raw.mode in ("RGBA", "LA", "PA") or "transparency" in raw.info:
        rgba = raw.convert("RGBA"); a = np.asarray(rgba.getchannel("A"))
        if (a < 250).mean() > 0.02:
            rgb = np.asarray(rgba.convert("RGB")).astype(np.float32)[a > 200]
            light = len(rgb) and float((rgb @ np.array([0.299, 0.587, 0.114])).mean()) > 200
            bg = Image.new("RGB", rgba.size, (58, 58, 58) if light else (255, 255, 255)); bg.paste(rgba, (0, 0), rgba)
            pad = max(rgba.size) // 12                                 # a little room around it, like a photo
            room = Image.new("RGB", (rgba.width + 2 * pad, rgba.height + 2 * pad), (58, 58, 58) if light else (255, 255, 255)); room.paste(bg, (pad, pad))
            buf = io.BytesIO(); room.save(buf, "PNG"); data = buf.getvalue()
    return cut(data, section, sess)


def traced_cut(data, section, big):
    """The careful cut: find the thing, take a close-up of it at full size, cut that with the big model as a whole and
    again in overlapping pieces, so the outline is followed closely all the way round (the whole pass keeps the shape, the pieces sharpen the edge)."""
    import numpy as np
    from PIL import Image, ImageOps
    from scipy import ndimage as ndi
    raw = ImageOps.exif_transpose(Image.open(io.BytesIO(flat_if_cut(data))))
    im = raw.convert("RGB"); wk = im.copy(); wk.thumbnail((1600, 1600))
    first = main_object(wk, big, 0.1 if section in SMALL else 0.25)
    if first is None:
        return None
    ys, xs = np.where(first); k = im.width / wk.width
    x0, x1, y0, y1 = xs.min() * k, (xs.max() + 1) * k, ys.min() * k, (ys.max() + 1) * k
    m = 0.08 * max(x1 - x0, y1 - y0)
    close = im.crop((int(max(0, x0 - m)), int(max(0, y0 - m)), int(min(im.width, x1 + m)), int(min(im.height, y1 + m))))
    if max(close.size) > 2400:
        close.thumbnail((2400, 2400))
    W, H = close.size
    def prob(img):
        from rembg import remove
        return np.asarray(remove(img, session=big, only_mask=True)).astype(np.float32) / 255
    whole = np.asarray(Image.fromarray((prob(close) * 255).astype("uint8")).resize((W, H), Image.BILINEAR)).astype(np.float32) / 255
    parts = np.zeros((H, W), np.float32); seen = np.zeros((H, W), np.float32)
    long_ = H >= W; L = H if long_ else W; n = 2 if L < 1.8 * (W if long_ else H) else 3
    step = L / n; ov = step * 0.3
    for i in range(n):
        a, b = int(max(0, i * step - ov)), int(min(L, (i + 1) * step + ov))
        box = (0, a, W, b) if long_ else (a, 0, b, H)
        piece = close.crop(box); pm = prob(piece)
        pm = np.asarray(Image.fromarray((pm * 255).astype("uint8")).resize(piece.size, Image.BILINEAR)).astype(np.float32) / 255
        if long_: parts[a:b] += pm; seen[a:b] += 1
        else: parts[:, a:b] += pm; seen[:, a:b] += 1
    parts /= np.maximum(seen, 1)
    sure = np.abs(whole - 0.5) > 0.35                                 # the whole-picture pass decides where it is sure; the close-up pieces only settle the edges
    keep = np.where(sure, whole > 0.5, np.maximum(parts, whole) > 0.5)
    lab, cnt = ndi.label(keep)
    if not cnt:
        return None
    sizes = ndi.sum(keep, lab, range(1, cnt + 1))
    keep = ndi.binary_fill_holes(np.isin(lab, [i + 1 for i, v in enumerate(sizes) if v >= sizes.max() * (0.1 if section in SMALL else 0.25)]))
    return finish(close, keep, section, soft=0.6)


def big_session():
    """The big model, set up to use as little memory as it can (with the usual settings it needs about 18 GB; GitHub's computers have 16)."""
    import onnxruntime as ort
    from rembg.sessions.birefnet_general import BiRefNetSessionGeneral
    o = ort.SessionOptions()
    o.enable_cpu_mem_arena = False
    o.enable_mem_pattern = False
    o.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    o.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC
    return BiRefNetSessionGeneral("birefnet-general", o, ["CPUExecutionProvider"])


def flat_if_cut(data):
    """An already cut-out picture goes on a plain backdrop (white, or dark grey for a light object), with a little room round it."""
    import numpy as np
    from PIL import Image, ImageOps
    raw = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
    if not (raw.mode in ("RGBA", "LA", "PA") or "transparency" in raw.info):
        return data
    rgba = raw.convert("RGBA"); a = np.asarray(rgba.getchannel("A"))
    if (a < 250).mean() <= 0.02:
        return data
    rgb = np.asarray(rgba.convert("RGB")).astype(np.float32)[a > 200]
    col = (58, 58, 58) if len(rgb) and float((rgb @ np.array([0.299, 0.587, 0.114])).mean()) > 200 else (255, 255, 255)
    pad = max(rgba.size) // 12
    room = Image.new("RGB", (rgba.width + 2 * pad, rgba.height + 2 * pad), col); room.paste(rgba, (pad, pad), rgba)
    buf = io.BytesIO(); room.save(buf, "PNG"); return buf.getvalue()


WORK = pathlib.Path(os.environ.get("RUNNER_TEMP", "/tmp")) / "recut-jobs"


def run_jobs():
    """Each request gets two cut-outs: "strong" (the same one a new photo gets) and "traced" (the big model, close up).
    They run as two separate steps so only one model is in memory at a time (the big one needs about 11 GB; GitHub's computers have 16)."""
    import subprocess
    todo = waiting_jobs()[:JOB_LIMIT]
    if not todo:
        return
    JOBS.mkdir(parents=True, exist_ok=True); WORK.mkdir(parents=True, exist_ok=True)
    plan_ = []
    for j in todo:
        try:
            (WORK / f"{j['id']}.src").write_bytes(fetch_source(j["src"], j["db"]))
            plan_.append({"id": j["id"], "section": j["section"]})
        except Exception as e:
            print(f"::warning::recut request {j['id']}: {e}")
            (JOBS / f"{j['id']}.json").write_text(json.dumps({"ok": False, "why": "couldn't read the photo"}) + "\n")
    (WORK / "list.json").write_text(json.dumps(plan_))
    for step in ("jobs-strong", "jobs-traced"):
        try:
            subprocess.run([sys.executable, __file__, step], timeout=20 * 60, check=False)
        except Exception as e:
            print(f"::warning::{step}: {e}")
    done = 0
    for j in plan_:
        res = {"ok": False}; qs = {}
        for kind, name in (("strong", f"{j['id']}.webp"), ("traced", f"{j['id']}-traced.webp")):
            q = WORK / f"{j['id']}-{kind}.q"
            if (JOBS / name).exists() and q.exists():
                res["ok"] = True; res["file" if kind == "strong" else "traced"] = f"user-cuts/jobs/{name}"; qs[kind] = float(q.read_text())
        if not res["ok"]:
            res["why"] = "no clear subject"
        else:
            done += 1
            res["q"] = qs
            firm = j["section"] in ("decks", "setups")
            # pick the best one for the editor to show first: a whole outline (no chunk missing) wins, then the traced one
            order = sorted(qs, key=lambda k: (-(qs[k] >= MIN_SOLID) if firm else 0, k != "traced", -qs[k]))
            res["best"] = order[0] if order else None
        (JOBS / f"{j['id']}.json").write_text(json.dumps(res) + "\n")
    print(f"recut requests done: {done}")


def jobs_step(step):
    """One of the two steps above, in its own process: cut every waiting photo with one model and save the results."""
    from rembg import new_session
    plan_ = json.loads((WORK / "list.json").read_text())
    sess = new_session("birefnet-general-lite", providers=["CPUExecutionProvider"]) if step == "jobs-strong" else big_session()
    for j in plan_:
        try:
            data = (WORK / f"{j['id']}.src").read_bytes()
            img = cut_job(data, j["section"], sess) if step == "jobs-strong" else traced_cut(data, j["section"], sess)
            if img is not None:
                kind = "strong" if step == "jobs-strong" else "traced"
                img.save(JOBS / (f"{j['id']}.webp" if kind == "strong" else f"{j['id']}-traced.webp"), "WEBP", quality=94, method=6)
                (WORK / f"{j['id']}-{kind}.q").write_text(str(solidity(img)))
        except Exception as e:
            print(f"::warning::{step} {j['id']}: {e}")


def load_index():
    return json.loads(INDEX.read_text()) if INDEX.exists() else {}


def plan():
    items = {i["id"]: i for i in visible_items()}
    index = load_index()
    todo = [i for i in items.values() if index.get(i["id"], {}).get("src") != i["source_path"] or index[i["id"]].get("v") != ver(i["section"])]
    gone = [k for k in index if k not in items]                      # their item is no longer in the list we read
    stale = [k for k, v in index.items() if k in items and v.get("src") != items[k]["source_path"]]
    if len(gone) > MAX_GONE:                                         # SAFETY: a short or failed read of the list must never wipe people's cuts. Real removals are a handful at a time.
        print(f"::warning::{len(gone)} cuts lost their item - that looks like a bad read, so none were removed")
    else:
        stale += gone
    return items, index, todo, stale


def tilt(keep):
    """Degrees the object's long axis leans from upright (+ = top leans left, like a backslash). 0 for round objects."""
    import numpy as np
    ys, xs = np.nonzero(keep[::2, ::2])
    if len(xs) < 50:
        return 0.0
    cov = np.cov(np.vstack([xs - xs.mean(), ys - ys.mean()]))
    w, v = np.linalg.eigh(cov)
    if w[1] < w[0] * 1.8:                                            # not clearly longer one way: leave it alone
        return 0.0
    vx, vy = v[:, 1]
    a = float(np.degrees(np.arctan2(vx, vy)))
    return a - 180 if a > 90 else a + 180 if a < -90 else a          # the smaller turn, so the nose stays the way it was shot


MIN_SOLID = 0.88                                                     # boards/setups: a cut this "dented" has lost part of the board


def solidity(img):
    """Cut-out area / area of its convex hull (1 = a clean solid shape). A board that was split in two or chewed away scores low."""
    import numpy as np
    from scipy.spatial import ConvexHull
    a = np.asarray(img.getchannel("A").resize((img.width // 4, img.height // 4)))[...] > 128
    ys, xs = np.nonzero(a)
    if len(xs) < 20:
        return 0.0
    try:
        return round(float(a.sum() / ConvexHull(np.column_stack([xs, ys])).volume), 3)
    except Exception:
        return 1.0


def main_object(img, sess, share):
    """Rembg on a picture -> boolean mask of the main thing(s): every blob at least `share` of the biggest one, holes filled."""
    import numpy as np
    from scipy import ndimage as ndi
    from rembg import remove
    a = np.asarray(remove(img, session=sess))[..., 3].astype(np.float32) / 255
    lab, n = ndi.label(a > 0.5)
    if not n:
        return None
    sizes = ndi.sum(a > 0.5, lab, range(1, n + 1)); big = sizes.max()
    return ndi.binary_fill_holes(np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= big * share]))


def cut(data, section, sess):
    """Original photo -> museum-style cut-out (PIL image), or None if no clear subject."""
    import numpy as np
    from PIL import Image, ImageOps
    from scipy import ndimage as ndi
    raw = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
    small = section in SMALL
    done = False
    if raw.mode in ("RGBA", "LA", "PA") or "transparency" in raw.info:   # already cut out: there is no background to remove
        rgba = raw.convert("RGBA")
        if (np.asarray(rgba.getchannel("A")) < 250).mean() > 0.02:
            wk = rgba.copy(); wk.thumbnail((1600, 1600))
            keep = np.asarray(wk.getchannel("A")) > 128                  # keep its own see-through gaps (a cart, a rail); don't fill them
            im = rgba.convert("RGB"); done = True
            if not keep.any():
                return None
    if not done:
        im = raw.convert("RGB")
        wk = im.copy(); wk.thumbnail((1600, 1600))                      # the outline does not need every pixel
        keep = main_object(wk, sess, 0.1 if small else 0.25)
        if keep is None:
            return None
        frac = keep.sum() / keep.size
        if frac < (0.0015 if small else 0.03) or frac > (0.6 if small else 0.92):
            return None
        if small and frac < 0.35:                                       # a little thing in a big photo: take a close-up around it and cut that
            ys, xs = np.where(keep); sx = im.width / wk.width
            x0, x1, y0, y1 = xs.min() * sx, (xs.max() + 1) * sx, ys.min() * sx, (ys.max() + 1) * sx
            m = 0.35 * max(x1 - x0, y1 - y0)
            box = (int(max(0, x0 - m)), int(max(0, y0 - m)), int(min(im.width, x1 + m)), int(min(im.height, y1 + m)))
            close = im.crop(box); wk2 = close.copy(); wk2.thumbnail((1600, 1600))
            k2 = main_object(wk2, sess, 0.1)
            if k2 is not None and 0.02 < k2.sum() / k2.size < 0.85:     # otherwise stay with the first cut
                im, keep = close, k2
    if small and keep.mean() > 0.04:                                 # the "thing" is really a mat or plate that the parts sit on: keep only what stands out from it
        ys0, xs0 = np.where(keep)
        box_fill = keep.sum() / ((ys0.max() - ys0.min() + 1) * (xs0.max() - xs0.min() + 1))
        if box_fill > 0.88:
            rgb = np.asarray(im.resize((keep.shape[1], keep.shape[0]))).astype(np.float32)
            base = np.median(rgb[keep], axis=0)
            diff = np.sqrt(((rgb - base) ** 2).sum(axis=2)) > 85
            inner = ndi.binary_opening(diff & ndi.binary_erosion(keep, iterations=max(3, keep.shape[0] // 80)), iterations=2)
            inner = ndi.binary_closing(inner, iterations=max(2, keep.shape[0] // 100))
            lab2, n2 = ndi.label(inner)
            if n2:
                sz = ndi.sum(inner, lab2, range(1, n2 + 1))
                k3 = ndi.binary_fill_holes(np.isin(lab2, [i + 1 for i, v in enumerate(sz) if v >= sz.max() * 0.15]))
                k3 = ndi.binary_dilation(k3, iterations=max(2, keep.shape[0] // 150))
                if 0.0005 < k3.mean() < keep.mean() * 0.5:
                    keep = k3
    return finish(im, keep, section)


def finish(im, keep, section, soft=1.0):
    """Outline (boolean mask, any size) + photo -> museum-style cut-out: smooth edge, trimmed, upright, framed."""
    import numpy as np
    from PIL import Image
    from scipy import ndimage as ndi
    ys, xs = np.where(keep); oh = ys.max() - ys.min() + 1
    sig = max(1.2 * soft, oh * 0.0035 * soft)                        # a whisker: removes stair-steps, keeps the board's real shape (wheels included)
    s = ndi.gaussian_filter(keep.astype(np.float32), sig)
    t = np.clip((s - 0.5) / 0.10, 0, 1); alpha_w = t * t * (3 - 2 * t)   # crisp, anti-aliased edge
    alpha = Image.fromarray((alpha_w * 255).astype("uint8")).resize(im.size, Image.BICUBIC)
    c = im.convert("RGBA"); c.putalpha(alpha)
    c = c.crop(alpha.getbbox())                                      # trim to the thing itself...
    if section in ("decks", "setups"):                               # ...stand it upright if it was photographed at an angle...
        ang = tilt(keep)
        if abs(ang) > 2.5:
            c = c.rotate(-ang, resample=Image.BICUBIC, expand=True)
            c = c.crop(c.getchannel("A").getbbox())
    tall = section in ("decks", "setups") and c.height > c.width * 1.4
    W, H, fill = (530, 1200, 0.96) if tall else (800, 800, {"trucks": 1.0, "wheels": 0.68}.get(section, 0.9))   # trucks span the frame and wheels fill about two thirds, like the museum's own photos
    k = min(W / c.width, H / c.height) * fill
    c = c.resize((max(1, round(c.width * k)), max(1, round(c.height * k))), Image.LANCZOS)   # ...and shrink last
    o = Image.new("RGBA", (W, H), (0, 0, 0, 0)); o.paste(c, ((W - c.width) // 2, (H - c.height) // 2), c)
    return o


# ---- small finished copies of each photo's first cut ("quick" cut), trimmed to the thing itself, so pages never have to measure them ----
TIGHT = OUT / "tight"
TIGHT_INDEX = OUT / "tight.json"          # {"quick": {item id: {src, file, w, h}}, "sizes": {re-cut file: [w, h]}}
TIGHT_H = 600                             # tall enough for sharp pictures on big screens (they show about 145px tall)
TIGHT_LIMIT = int(os.environ.get("TIGHT_LIMIT", "400"))


def load_tight():
    t = json.loads(TIGHT_INDEX.read_text()) if TIGHT_INDEX.exists() else {}
    t.setdefault("quick", {}); t.setdefault("sizes", {})
    return t


def tight_todo(items, t):
    todo = [i for i in items.values() if i.get("image_path") and t["quick"].get(i["id"], {}).get("src") != i["image_path"]]
    gone = [k for k in t["quick"] if k not in items]
    stale = [k for k, v in t["quick"].items() if k in items and v.get("src") != items[k].get("image_path")]
    if len(gone) <= MAX_GONE:                                        # same safety as the re-cuts: never wipe on a bad read
        stale += gone
    return todo, stale


def make_tight(data):
    """First-cut photo -> same picture trimmed to the thing itself (PIL image), or None if it is not a cut-out."""
    import numpy as np
    from PIL import Image, ImageOps
    im = Image.open(io.BytesIO(data))
    if getattr(im, "is_animated", False):
        return None
    im = ImageOps.exif_transpose(im).convert("RGBA")
    a = np.asarray(im.getchannel("A"))
    if (a < 250).mean() < 0.02:                                      # no see-through background: not a cut-out
        return None
    ys, xs = np.nonzero(a > 20)
    if not len(xs):
        return None
    im = im.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    if im.height > TIGHT_H:
        k = TIGHT_H / im.height
        im = im.resize((max(1, round(im.width * k)), TIGHT_H), Image.LANCZOS)
    return im


def run_tight(items):
    from PIL import Image
    t = load_tight(); q = t["quick"]
    TIGHT.mkdir(parents=True, exist_ok=True)
    todo, stale = tight_todo(items, t)
    for k in stale:
        f = ROOT / q[k].get("file", "")
        if q[k].get("file") and f.is_file():
            f.unlink()
        del q[k]
    made = 0
    for it in todo[:TIGHT_LIMIT]:
        entry = {"src": it["image_path"]}
        try:
            img = make_tight(fetch_source(it["image_path"]))
            if img is None:
                entry["skip"] = "not a cut-out"
            else:
                name = f"user-cuts/tight/{it['id']}-{hashlib.sha1(it['image_path'].encode()).hexdigest()[:8]}.webp"
                old = q.get(it["id"], {}).get("file")
                if old and old != name and (ROOT / old).is_file():
                    (ROOT / old).unlink()
                img.save(ROOT / name, "WEBP", quality=92, method=6)
                entry.update(file=name, w=img.width, h=img.height)
                made += 1
        except Exception as e:                                       # one bad photo must not stop the rest
            print(f"::warning::tight {it['id']}: {e}")
            continue
        q[it["id"]] = entry
    index = load_index()                                              # sizes of the re-cut files too, so every picture can reserve its exact space
    keep = {e["file"] for e in index.values() if e.get("file")}
    t["sizes"] = {f: v for f, v in t["sizes"].items() if f in keep}
    for f in keep:
        if f not in t["sizes"] and (ROOT / f).is_file():
            try:
                with Image.open(ROOT / f) as im:
                    t["sizes"][f] = [im.width, im.height]
            except Exception:
                pass
    TIGHT_INDEX.write_text(json.dumps(t, indent=0, sort_keys=True) + "\n")
    print(f"trimmed copies: made {made}, removed {len(stale)}, still waiting {max(0, len(todo) - TIGHT_LIMIT)}")


def run():
    items, index, todo, stale = plan()
    OUT.mkdir(exist_ok=True)
    for k in stale:                                                  # removed, made private, or photo replaced
        f = ROOT / index[k].get("file", "")
        if index[k].get("file") and f.is_file():
            f.unlink()
        del index[k]
    done = 0
    run_jobs()                                                       # people waiting in the editor go first
    if todo:
        from rembg import new_session
        sess = new_session("birefnet-general-lite", providers=["CPUExecutionProvider"])
        for it in todo[:LIMIT]:
            V = ver(it["section"]); entry = {"src": it["source_path"], "v": V}
            try:
                img = cut(fetch_source(it["source_path"]), it["section"], sess)
                if img is not None:
                    name = f"user-cuts/{it['id']}-{hashlib.sha1(it['source_path'].encode()).hexdigest()[:8]}-v{V}.webp"
                    old = index.get(it["id"], {}).get("file")
                    if old and old != name and (ROOT / old).is_file():
                        (ROOT / old).unlink()
                    img.save(ROOT / name, "WEBP", quality=92, method=6)
                    entry["file"] = name
                    q = solidity(img)
                    entry["q"] = q
                    if it["section"] in ("decks", "setups") and q < MIN_SOLID:
                        entry["bad"] = "failed the quality check"   # the file is kept, but the page keeps showing the quick cut
                    done += 1
                else:
                    entry["skip"] = "no clear subject"
            except Exception as e:                                   # one bad photo must not stop the rest
                print(f"::warning::{it['id']}: {e}")
                continue
            index[it["id"]] = entry
    # entries without a file (or marked bad) are remembered so they are not retried; the page keeps the quick cut for them
    INDEX.write_text(json.dumps(index, indent=0, sort_keys=True) + "\n")
    print(f"re-cut {done}, removed {len(stale)}, still waiting {max(0, len(todo) - LIMIT)}")
    run_tight(items)


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "plan"
    if mode == "plan":
        items, _, todo, stale = plan()
        t_todo, t_stale = tight_todo(items, load_tight())
        jobs = waiting_jobs()
        print(f"{len(jobs)} recut request(s); {len(todo)} photo(s) to re-cut, {len(stale)} old one(s) to remove; {len(t_todo)} trimmed copy(ies) to make, {len(t_stale)} to remove")
        if os.environ.get("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"], "a") as f:
                f.write(f"work={'yes' if (jobs or todo or stale or t_todo or t_stale) else 'no'}\ncut={'yes' if (jobs or todo or t_todo) else 'no'}\n")
    elif mode in ("jobs-strong", "jobs-traced"):                   # run by run_jobs, one model per process
        jobs_step(mode)
    elif mode == "tight":                                            # by hand: only the trimmed copies
        run_tight({i["id"]: i for i in visible_items()})
    else:
        run()
