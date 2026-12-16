# Museum of Mini Skateboards: start here

The Museum of Mini Skateboards (museumofminiskateboards.org): an archive of fingerboard decks, trucks, wheels, obstacles and misc items, plus people's own collections. Owner: Ryan, a designer, not an engineer: plain English, plan first, ask before removing anything.

**This folder is the live website.** GitHub Pages serves it from the `main` branch, and four scheduled jobs expect files exactly where they are. Never move or rename site files. Working notes live in `_workspace/`, which the live site never shows.

## Where things live

| What | Where |
|---|---|
| Pages (one HTML + one JS each) | root: `index.html` museum, `item.html` product, `board.html`, `brands.html`, `featured.html`, `about.html`, `submit.html`, `profile.html`, `collection.html`, `users.html`, `account.html`, `signin.html`, `privacy.html` |
| Admin screens | `museum-admin.html` (museum editor), `organize.html` (collection editor), `admin.html` |
| Shared header, menu, footer | `site.js`, `style.css` |
| Database connection (public key) | `moms-config.js` (Supabase, live project) |
| In-browser photo cut-out | `photo.js`, model in `models/` |
| Product pictures | `Images/museum/<type>/` |
| Generated pages, do not hand-edit | `p/` products, `u/` users, `i/` collection items, `b/` brands, `og/` share pictures, `decks/` `trucks/` `wheels/` `obstacles/` `misc/` type pages |
| Scripts | `scripts/` |
| Scheduled jobs | `.github/workflows/` |
| Test site (staging) | branch `staging`, staging.museumofminiskateboards.org (password) |

## Where to go for a task

| Task | Read |
|---|---|
| Find new items from brand shops | `_workspace/01_brand-scan/CONTEXT.md` |
| Add or fix museum items | `_workspace/02_add-items/CONTEXT.md` |
| Cut out or fix photos | `_workspace/03_photos/CONTEXT.md` |
| Change a page and put it live | `_workspace/04_publish/CONTEXT.md` |
| House rules for every task | `_workspace/_shared/rules.md` |
| What each part is for | `_workspace/CONTEXT.md` |

## Preview

`.claude/launch.json` → `fbarchive` on http://localhost:8123. It serves a copy in `/private/tmp/fb-preview`: refresh the copy first (see `_workspace/04_publish/CONTEXT.md`).
