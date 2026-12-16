#!/usr/bin/env python3
"""Turns Ryan's numbered loading-animation frames (1.svg, 2.svg, ...) into the two files the loader uses:

  loader/first.svg   frame 1 on its own, small, so the drawing shows right away
  loader/frames.svg  every frame in one file, one <g> per frame, played like a flipbook by loader.js

The numbers in the drawings are rounded to whole points (invisible at this size) so the files are much smaller.

Run:  python3 -I scripts/build_loader.py "/path/to/frames folder"
"""
import pathlib, re, sys

HERE = pathlib.Path(__file__).resolve().parent.parent
OUT = HERE / "loader"


def tidy(svg):
    svg = re.sub(r"-?\d+\.\d+", lambda m: str(round(float(m.group()))), svg)   # 351.063 -> 351
    svg = re.sub(r"\s+", " ", svg)
    return svg.strip()


def main():
    src = pathlib.Path(sys.argv[1])
    frames = sorted((p for p in src.glob("*.svg") if p.stem.isdigit()), key=lambda p: int(p.stem))
    if not frames:
        raise SystemExit("no numbered .svg frames in " + str(src))
    OUT.mkdir(exist_ok=True)
    parts, box = [], None
    for p in frames:
        s = tidy(p.read_text())
        m = re.search(r'viewBox="([^"]+)"', s)
        box = box or m.group(1)
        inner = re.sub(r"^.*?<svg[^>]*>|</svg>\s*$", "", s)
        parts.append(inner)
    head = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}" fill="none">'
    (OUT / "first.svg").write_text(head + parts[0] + "</svg>\n")
    groups = "".join(f'<g{" " if i else " "}style="display:{"inline" if i == 0 else "none"}">{g}</g>' for i, g in enumerate(parts))
    (OUT / "frames.svg").write_text(head + groups + "</svg>\n")
    print(f"{len(frames)} frames -> loader/frames.svg ({(OUT / 'frames.svg').stat().st_size // 1024} KB), loader/first.svg ({(OUT / 'first.svg').stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
