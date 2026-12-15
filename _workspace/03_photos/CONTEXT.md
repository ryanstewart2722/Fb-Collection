# 03_photos - clean cut-outs everywhere

One job: every picture in the museum and in collections is a clean cut-out of one item.

## Inputs
- Reference (every run): `../_shared/rules.md`
- Reference (every run): `../../photo.js` (cut-out in the browser, and the museum editor's Recut button)
- Reference (every run): `../../scripts/recut_worker.py` (the automatic re-cut job)
- Reference (every run): `../../.github/workflows/recut.yml` (runs it about every 10 minutes)

Do NOT load: `Images/` as a whole (thousands of files); open only the pictures being worked on.

## Process
1. Collection photos are re-cut automatically by the recut job; it commits results to `user-cuts/`.
2. Museum photos: use the Recut button in the museum editor, compare Now and Recut, keep the cleaner one.
3. Group photos: split into one upright board per picture. If the automatic cut isn't clean after one try, ask Ryan for his own transparent PNG.
4. Never replace a hand-made cut-out, and never touch a board that already looks fine.

## Outputs
- Clean pictures, in the museum database or `../../user-cuts/`.

## Check
Claude looks at every cut-out (not a sample) before saying it's done; anything weird gets redone or shown to Ryan.
