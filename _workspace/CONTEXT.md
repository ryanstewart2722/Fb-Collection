# Museum workspace: what each part is for

Notes that tell Claude how the museum's repeating jobs work. The site files stay where they are at the project root; this folder only describes the jobs. The live site never shows folders whose names start with `_`.

| Folder | Job | Runs |
|---|---|---|
| `01_brand-scan/` | find new items in brand shops, show them on staging for Ryan to check | every day automatically, plus on request |
| `02_add-items/` | put items into the museum (through Review) and fill in their details | on request |
| `03_photos/` | cut-outs and re-cuts so every picture is clean | automatically every 10 minutes, plus on request |
| `04_publish/` | change a page, check it, put it live, check live | every site change |
| `_shared/rules.md` | house rules every job follows | read first |
| `../_archive/` (project root, not in git) | 78 exact duplicate pictures ("… 2.webp") set aside on 2026-12-15, never deleted | — |
| `_tools/links.py` | checks every link and input path in these notes resolves | `python3 -I _workspace/_tools/links.py _workspace` |

The jobs are not a chain: each one stands alone. A brand-scan find becomes a `02_add-items` job once Ryan says yes.
