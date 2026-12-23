#!/usr/bin/env python3
"""Weekly look through brand shops for items the museum does not have yet.

Writes finds.json, the list shown on finds.html (staging) for Ryan to check. Nothing is ever added to the
museum from here. Run by .github/workflows/brand-scan.yml.

  python3 scripts/brand_scan.py path/to/finds.json [path/to/finds-skip.json]

The shops to look at are listed in scripts/brand_shops.json. Items already in the list stay there (so
something that sells out is not forgotten) until the museum has it or it is in the skip file.
"""
import datetime, functools, html, json, pathlib, re, sys, time, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOPS = json.loads((ROOT / "scripts" / "brand_shops.json").read_text())
cfg = (ROOT / "moms-config.js").read_text()
API = re.search(r'url:\s*"([^"]+)"', cfg).group(1)
KEY = re.search(r'key:\s*"([^"]+)"', cfg).group(1)  # the public key: only what any visitor may read
TABLES = ["decks", "wheels", "trucks", "obstacles", "misc"]
TODAY = datetime.date.today().isoformat()

STOP = set("the a an of x and fingerboard fingerboards finger board deck decks mm complete edition real wear "
           "no tool wheels wheel trucks truck pack v with for pro".split())
ACCESSORY = re.compile(r"\btape\b|riptape|bushing|spacer|sticker|poster|gift|grab bag|mystery|\btool\b|screw|washer|"
                       r"hardware|pivot|\bgrip|b-stock|random|surprise|make it a|mousepad|neon sign|board ?cork|"
                       r"nut driver|insurance|shipping|kingpin|bearing kit|assembly service", re.I)
WEAR = re.compile(r"shirt|\btee\b|hoodie|hoody|\bhat\b|beanie|\bcap\b|sock|jacket|sweat|long sleeve|\btank\b|"
                  r"keychain|patch|\bbag\b|\bpin\b", re.I)
OBSTACLE = re.compile(r"ramp|ledge|\brail\b|bench|\bbank\b|stair|quarter|pipe|\bbox\b|funbox|manny|curb|table|"
                      r"\brack\b|barrier|kicker|slappy|hydrant|cone|volcano|obstacle|corral|hubba", re.I)


def get(url, tries=3):
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (museum catalogue check)"})
            return urllib.request.urlopen(req, timeout=60).read().decode("utf-8", "replace")
        except Exception:
            if attempt == tries - 1:
                raise
            time.sleep(5 * (attempt + 1))


def museum(table):
    rows, offset = [], 0
    while True:
        req = urllib.request.Request(f"{API}/rest/v1/{table}?select=*&order=id&limit=1000&offset={offset}",
                                     headers={"apikey": KEY, "Authorization": "Bearer " + KEY})
        page = json.load(urllib.request.urlopen(req, timeout=60))
        rows += page
        offset += 1000
        if len(page) < 1000:
            return rows


@functools.lru_cache(maxsize=None)  # the same museum names are read for every shop item
def words(text, extra=frozenset()):
    found = re.findall(r"[a-z0-9=]+", (text or "").lower().replace("'", "").replace("’", ""))
    return {w for w in found if w not in STOP and w not in extra and not re.fullmatch(r"\d+(mm)?", w)}


def shop_name(row):
    """The shop's longer name, kept when the museum name was shortened (no brand, mold or size in names)."""
    return (row.get("attributes") or {}).get("shop_name") or ""


def newer(listed, released):
    """True when the shop listed it more than four months after the museum's item came out (a new run)."""
    if not listed or not released:
        return False
    return (datetime.date.fromisoformat(listed[:10]) - datetime.date.fromisoformat(released[:10])).days > 120


def section(title, kind, usual):
    if ACCESSORY.search(title):  # tape, stickers and other accessories live under misc
        return "misc"
    if WEAR.search(f"{title} {kind}"):
        return "misc"
    if not re.search("deck", title, re.I) and OBSTACLE.search(f"{title} {kind}"):
        return "obstacles"
    if re.search("wheel", f"{title} {kind}", re.I):
        return "wheels"
    if re.search("truck|trux", f"{title} {kind}", re.I):
        return "trucks"
    if re.search("deck|fingerboard|complete|board|foard|popsicle|cruiser", f"{title} {kind}", re.I):
        return "decks"
    return usual


# A shop sells other people's things too, so the brand comes from the item's name; the shop is only the fallback.
MAKERS = [(r"daytona records", "Daytona Records"), (r"duck deck|ducky tape", "Duck Decks"), (r"\bdynamic\b", "Dynamic"),
          (r"blistered", "Blistered"), (r"dudeguy|dude guy", "Dude Guy"), (r"holywood", "Holywood"), (r"\bfbs\b", "FBS"),
          (r"riptape", "Riptape"), (r"harrier", "Harrier"), (r"moon grip", "Moon"), (r"gorigrip", "Gorigrip"),
          (r"\bzeg\b", "Zegheads"), (r"\bwera\b", "Wera"), (r"super bushings", "Super Bushings"), (r"static deck", "Static"),
          (r"^loft\b", "Loft"), (r"anywhere side bag", "Anywhere"), (r"^cowply deck", "Cowply"),
          (r"^(mystery deck - )?berlinwood", "Berlinwood"), (r"\+?blackriver\+? (fingerboard|organic|trucks)|mystery deck - blackriver", "Blackriver"),
          (r"joycult", "Joycult")]
PARTNERS = [(r"flat ?face", "Flatface"), (r"blackriver", "Blackriver"), (r"joycult", "Joycult"), (r"santa cruz", "Santa Cruz"),
            (r"independent", "Independent"), (r"letter store", "Letter Store"), (r"brooskie", "Brooskie"), (r"cowply", "Cowply"),
            (r"stoned obstacles", "Stoned Obstacles"), (r"foard x w0rm", "Foard"), (r"dr\. ?m x", "Dr. M's"),
            (r"\bmob\b", "MOB")]
HOME = {"FlatFace shop": "Flatface"}


def brand_of(title, shop):
    """(brand, [brands it was made with])"""
    low = title.lower()
    brand = next((name for pattern, name in MAKERS if re.search(pattern, low)), HOME.get(shop, shop))
    return brand, [name for pattern, name in PARTNERS if re.search(pattern, low) and name != brand]


# --- reading each kind of shop: every reader returns {title, url, imgs, date, kind}

SPLIT = re.compile(r"colou?r|colorway|graphic|deck ?#|board ?#|deck choice|bag ?#|shape", re.I)


def shopify(shop):
    """One entry for every colour, graphic, shape or numbered board. Sizes and concaves that are only a
    choice on the same board are listed on that entry instead (a shop can ask to split more or less)."""
    for page in range(1, 41):
        products = json.loads(get(f"https://{shop['domain']}/products.json?limit=250&page={page}"))["products"]
        for p in products:
            names = [o["name"] for o in p.get("options", [])]
            more = [] if WEAR.search(p["title"]) else shop.get("split", [])
            split = [i for i, n in enumerate(names)
                     if (SPLIT.search(n) or n.lower() in more)
                     and n.lower() not in shop.get("keep", []) and "grip" not in n.lower()]
            groups = {}
            for v in p.get("variants", []):
                values = [v.get(f"option{i + 1}") or "" for i in range(len(names))]
                groups.setdefault(tuple(values[i] for i in split), []).append((v, values))
            images = [i["src"] for i in p["images"]]
            url = f"https://{shop['domain']}/products/{p['handle']}"
            for key, variants in groups.items():
                value = " / ".join(k for k in key if k)
                also = sorted({x for _, values in variants for i, x in enumerate(values)
                               if i not in split and x and x != "Default Title"})
                picture = next((v["featured_image"]["src"] for v, _ in variants if v.get("featured_image")), None)
                one = len(groups) == 1
                yield {"shared": not one and not picture,  # the photo is of the whole listing, not this one
                       "title": p["title"] if one else f"{p['title']} - {value}",
                       "url": url if one else f"{url}?variant={variants[0][0]['id']}",
                       "imgs": [picture] if picture else images, "date": (p.get("published_at") or "")[:10],
                       "kind": p.get("product_type") or "", "value": "" if one else value,
                       "also": ", ".join(also[:12])}
        if len(products) < 250:
            return


def bigcartel(shop):
    data = json.loads(get(f"https://{shop['domain']}/products.json?limit=250", tries=2))
    for p in data:
        yield {"title": p["name"], "url": f"https://{shop['domain']}{p['url']}",
               "imgs": [i["url"] for i in p.get("images", [])], "date": (p.get("created_at") or "")[:10], "kind": ""}


def shopware(shop):
    """A Shopware category page (the Blackriver shop)."""
    seen = set()
    for page in range(1, 25):
        text = get(f"{shop['page']}?p={page}")
        new = 0
        for block in re.split(r'class="card product-box', text)[1:]:
            link = re.search(r'href="(https://[^"?#]+)"[^>]*title="([^"]*)"', block)
            if not link or link.group(1) in seen:
                continue
            seen.add(link.group(1))
            new += 1
            image = re.search(r'(https://[^" ,]+/(?:media|thumbnail)/[^" ,]+)', block)
            yield {"title": html.unescape(link.group(2)), "url": link.group(1),
                   "imgs": [html.unescape(image.group(1))] if image else [], "date": "", "kind": ""}
        if not new:
            return


READERS = {"shopify": shopify, "bigcartel": bigcartel, "shopware": shopware}


def main():
    out_path = pathlib.Path(sys.argv[1])
    skip_path = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else None
    skip = set(json.loads(skip_path.read_text())) if skip_path and skip_path.exists() else set()
    old = json.loads(out_path.read_text()) if out_path.exists() else []

    brands = {b["id"]: b["name"] for b in museum("brands")}
    rows = [row for table in TABLES for row in museum(table)]
    in_museum = {}  # product link name -> museum items that record it
    for row in rows:
        attributes = row.get("attributes") or {}
        links = set(re.findall(r'/products?/([^"/?#\s]+)', json.dumps(attributes)))
        if attributes.get("handle"):
            links.add(attributes["handle"])
        for link in links:
            in_museum.setdefault(link, []).append(row)
    drm = {i for i, name in brands.items() if re.search(r"^dr\.", name, re.I)}
    numbers = {n for row in rows if row["brand_id"] in drm for n in re.findall(r"\b\d{3,4}\b", row["name"])}

    items = {o["url"]: o for o in old}
    cut = {o["from"] for o in old if o.get("from")}  # group photos already split into one entry per board
    problems = []
    for shop in SHOPS:
        try:
            found = list(READERS[shop["type"]](shop))
        except Exception as error:  # a shop that is closed or down keeps what we already had
            problems.append(f"{shop['label']}: {error}")
            continue
        print(f"{shop['label']}: {len(found)} listed")
        for p in found:
            if p["date"] and p["date"] < shop.get("since", ""):
                continue
            if p["url"] in cut:
                items.pop(p["url"], None)
                continue
            before = items.get(p["url"], {})
            items[p["url"]] = {
                "shop": shop["label"], "title": p["title"].strip(), "url": p["url"],
                "img": p["imgs"][0] if p["imgs"] else before.get("img"), "date": p["date"] or before.get("date", ""),
                "section": section(p["title"], p["kind"], shop.get("usual", "other")), "src": "on sale shop",
                "found": before.get("found", TODAY), "value": p.get("value", ""), "also": p.get("also", ""), "shared": p.get("shared", False),
            }
            if before.get("fixed"):  # type or picture corrected by hand: keep it
                items[p["url"]].update({k: before[k] for k in ("img", "section", "shared", "fixed", "brand", "with", "brand_fixed") if k in before})

    # compare everything with the museum as it is today
    shops = {s["label"]: s for s in SHOPS}
    out = []
    for url, item in items.items():
        handle = re.sub(r".*/", "", url.split("?")[0].split("#")[0].rstrip("/"))
        value = item.get("value") or ""
        if url in skip:
            continue
        if handle in in_museum:
            if not value:
                continue
            wanted = words(value)
            if any(wanted <= words(f"{r['name']} {shop_name(r)} {r.get('color') or ''} {r.get('size') or ''}") for r in in_museum[handle]):
                continue
        # Dr. M's numbers every board, so the number says whether the museum has it
        if item["shop"].startswith("Dr.") and re.fullmatch(r"\d{3,4}", value) and value in numbers:
            continue
        shop = shops.get(item["shop"], {})
        pattern = shop.get("compare")  # which museum brands this shop sells; none means any of them
        ids = {i for i, name in brands.items() if not pattern or re.search(pattern, name, re.I)}
        extra = frozenset(words(shop.get("label", "")) | set(shop.get("ignore", [])))
        mine = words(item["title"], extra)
        best, like, have = 0, None, False
        for row in rows:
            if row["brand_id"] not in ids and not ids.intersection(row.get("extra_brand_ids") or []):
                continue
            name = words(row["name"], extra)
            both = name | words(row.get("color"), extra)
            listed = words(shop_name(row), extra) or name
            score = max(len(mine & t) / max(1, len(mine | t)) for t in (name, both, listed))
            if score > best:
                best, like = score, row["name"] + (f" / {row['color']}" if row.get("color") else "")
            # same name and not a clearly newer release (shops reuse names for new runs)
            if score >= 0.999 and not (shop.get("reruns") and newer(item.get("date"), row.get("release_date"))):
                have = True
        if not item.get("brand_fixed"):  # corrected by hand
            item["brand"], item["with"] = brand_of(item["title"], item["shop"])
        item.pop("have", None)
        item["like"] = like if best >= 0.6 else None
        if have:
            item["have"] = True
        item.setdefault("found", TODAY)
        out.append(item)

    seen, unique = set(), []
    for item in sorted(out, key=lambda o: (o["shop"] == "FlatFace shop", o["url"])):
        title = " ".join(sorted(re.findall(r"[a-z0-9.#]+", item["title"].lower())))
        keys = {title} | ({item["img"].split("?")[0].rsplit("/", 1)[-1]} if item.get("img") and item.get("value") == "" else set())
        if keys & seen:
            continue
        seen |= keys
        unique.append(item)
    out = unique
    out.sort(key=lambda o: (o["shop"], o["section"], o.get("date") or ""), reverse=False)
    out_path.write_text(json.dumps(out, indent=0, ensure_ascii=False) + "\n")
    print(f"{len(out)} in the list, {sum(o['found'] == TODAY for o in out)} first seen today")
    for problem in problems:
        print("could not read", problem)


if __name__ == "__main__":
    main()
