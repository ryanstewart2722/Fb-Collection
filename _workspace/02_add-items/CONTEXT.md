# 02_add-items - put items into the museum

One job: get items into the museum database with full, correct details, through the Review tab.

## Inputs
- Working (this run): the items Ryan approved (a staging find, a shop link, his own photos, or a list he gives)
- Reference (every run): `../_shared/rules.md`
- Reference (every run): `../../museum-admin.html` (the museum editor: its Review tab is where pending items wait)

Do NOT load: the scanner, the photo scripts, or the generated folders `p/`, `u/`, `og/`.

## Process
1. Insert each item as a pending submission, filed under Ryan's account so the person who found it isn't credited, unless the rules say it goes in directly (Dr. M from Dr. M's shop).
2. Fill in name, brand, mold, size, colour, material, release date. Colour and date first. Look items up if the name is only a sales title.
3. Check for duplicates by looking at the board, not the name.
4. Photos follow `../03_photos/`.

## Outputs
- Pending rows in the Review tab of the museum editor (or museum rows, for the direct exception).

## Check
Ryan approves or declines each one in the Review tab. Claude reports how many went in, and lists anything unsure.
