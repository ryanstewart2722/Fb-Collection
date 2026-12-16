#!/usr/bin/env python3
"""Turns Ryan's numbered loading-animation frames (1.svg, 2.svg, ... or any names ending in the frame number) into the two files the loader uses:

  loader/first.svg   frame 1 on its own, small, so the drawing shows right away
  loader/frames.svg  every frame in one file, one <g> per frame, played like a flipbook by loader.js

The numbers in the drawings are rounded to whole points (invisible at this size) so the files are much smaller.

Run:  python3 -I scripts/build_loader.py "/path/to/frames folder" [--then 1,2]
      --then plays those frames again at the end of the loop, in that order (Ryan, 2026-12-16: the nollie loop is
      frames 1-25, then 1, then 2: 27 frames)
"""
import pathlib, re, sys

HERE = pathlib.Path(__file__).resolve().parent.parent
OUT = HERE / "loader"


def tidy(svg):
    # no rounding: Illustrator writes numbers run together (".2.7-.4"), and rounding those breaks the drawing
    svg = re.sub(r"<\?xml.*?\?>|<!--.*?-->", "", svg, flags=re.S)
    svg = re.sub(r"\s+", " ", svg)
    return svg.strip()


def num(p):
    m = re.search(r"(\d+)$", p.stem)   # 1.svg, nollie-heel-grind_traced_01.svg
    return int(m.group(1)) if m else None


def main():
    src = pathlib.Path(sys.argv[1])
    frames = sorted((p for p in src.glob("*.svg") if num(p) is not None), key=num)
    if not frames:
        raise SystemExit("no numbered .svg frames in " + str(src))
    OUT.mkdir(exist_ok=True)
    parts, box = [], None
    for p in frames:
        s = tidy(p.read_text())
        m = re.search(r'viewBox="([^"]+)"', s)
        box = box or m.group(1)
        inner = re.sub(r"^.*?<svg[^>]*>|</svg>\s*$", "", s)
        w0, w = float(box.split()[2]), float(m.group(1).split()[2])
        if abs(w - w0) > 0.01:   # a frame saved on a different canvas size: scale it to match frame 1
            inner = f'<g transform="scale({w0 / w:.6f})">{inner}</g>'
            print(f"  {p.name}: canvas {w:g} -> {w0:g}, scaled")
        parts.append(inner)
    if "--then" in sys.argv:
        extra = [int(n) for n in sys.argv[sys.argv.index("--then") + 1].split(",")]
        parts += [parts[n - 1] for n in extra]
        print(f"  then frames {extra} again at the end: {len(parts)} frames")
    head = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}" fill="black">'
    (OUT / "first.svg").write_text(head + parts[0] + "</svg>\n")
    groups = "".join(f'<g{" " if i else " "}style="display:{"inline" if i == 0 else "none"}">{g}</g>' for i, g in enumerate(parts))
    (OUT / "frames.svg").write_text(head + groups + "</svg>\n")
    print(f"{len(parts)} frames -> loader/frames.svg ({(OUT / 'frames.svg').stat().st_size // 1024} KB), loader/first.svg ({(OUT / 'first.svg').stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
