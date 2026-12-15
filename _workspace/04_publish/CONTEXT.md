# 04_publish - change a page, check, go live

One job: make a site change, check it locally, put it live, and check it live.

## Inputs
- Working (this run): the page files being changed (root `*.html`, `*.js`, `*.css`)
- Reference (every run): `../_shared/rules.md`
- Reference (every run): `../../scripts/stamp_assets.py` (adds version stamps so browsers load the new files)
- Reference (every run): `../../.claude/launch.json` (local preview on port 8123)

Do NOT load: `Images/`, `p/`, `u/`, `og/`, `user-cuts/` (thousands of generated files).

## Process
1. Plan in plain English and get Ryan's OK. Risky or unsure changes go to the `staging` branch first.
2. Edit the files, then run `python3 scripts/stamp_assets.py` from the project root.
3. Refresh the preview copy: `rsync -a --exclude .git --exclude node_modules --exclude staging --exclude Images --exclude models ./ /private/tmp/fb-preview/`, then check http://localhost:8123 at desktop 1440 and phone 375.
4. Commit, pull with rebase (the recut and share-picture jobs commit often), push `main`.
5. Wait for the GitHub Pages build to finish (`gh api repos/ryanstewart2722/Fb-Collection/pages/builds/latest`). Right after a publish, GitHub can briefly hand out empty files: wait, then hard-refresh.
6. Check the live page in the browser pane, signed in as Ryan for admin pages.

## Outputs
- The change, live on museumofminiskateboards.org.

## Check
Claude checks the live page (layout, no console errors, the `?v=` stamp changed) and gives Ryan the link. Ryan has the last word.
