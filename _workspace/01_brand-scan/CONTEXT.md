# 01_brand-scan - find new items in shops

One job: find items in brand shops that the museum doesn't have yet, and show them to Ryan on the staging site. Nothing enters the museum from here.

## Inputs
- Reference (every run): `../_shared/rules.md`
- Reference (every run): `../../scripts/brand_shops.json` (the shop list; add a shop here)
- Reference (every run): `../../scripts/brand_scan.py` (the scanner)
- Reference (every run): `../../.github/workflows/brand-scan.yml` (runs it every day at 15:00 UTC)

Do NOT load: the page code, `Images/`, `p/`, `og/` or other jobs' notes.

## Process
1. The daily job runs `python3 scripts/brand_scan.py staging/finds.json staging/finds-skip.json` and saves the list on the `staging` branch.
2. On request, run the same command from the project root to scan now.
3. Shops that have closed (w0rm, Jazzclub 2001) post on Instagram instead: Ryan signs in to Instagram in the browser pane himself, then Claude reads the posts there.
4. Set each find's brand from the item itself, not the shop (see the rules).
5. Cut each find to one upright board per picture before it is shown.

## Outputs
- The finds list on the staging site: staging.museumofminiskateboards.org/finds.html (password).

## Check
Ryan looks at the finds on staging and says which to add. Only then does a find become a `../02_add-items/` job. Exception: Dr. M items from Dr. M's own shop go straight in.
