#!/usr/bin/env python3
"""Turn drawn frames into one animated picture for the site: the Library's loading picture or the 404 picture.

    python3 tools/make-anim.py FRAMES OUT [--fps 10] [--width 256]

FRAMES  a folder of PNG frames of one size (used in name order: 01.png, 02.png, ...), or one GIF, animated WebP
        or APNG
OUT     the name to write, without extension, for example assets/img/loading

Writes OUT.webp (animated, loops for ever, smooth see-through edges, one download) and OUT-still.png (the first
frame, which visitors whose device asks for less motion see instead). The frames are scaled to --width pixels wide,
the height in proportion: draw them at least twice the size the page shows them (the loading picture is shown
128 x 128, the 404 picture 240 x 180). --fps sets the speed of PNG frames; a GIF or WebP keeps its own timing.
Warns when the result is over 200 KB: it loads while the visitor waits, so a heavy picture slows the very wait it
is meant to fill. Needs Pillow (python3 -m pip install pillow)."""
import argparse, os, sys

try:
    from PIL import Image, ImageSequence, features
except ImportError:
    sys.exit("make-anim.py needs Pillow: python3 -m pip install pillow")

LIMIT_KB = 200


def frames_from(src):
    """(frames as RGBA pictures, durations in ms or None for PNG frames)"""
    if os.path.isdir(src):
        names = sorted(n for n in os.listdir(src) if n.lower().endswith(".png"))
        if not names:
            sys.exit("no .png frames in " + src)
        return [Image.open(os.path.join(src, n)).convert("RGBA") for n in names], None
    if not os.path.isfile(src):
        sys.exit("no such folder or file: " + src)
    try:
        im = Image.open(src)
    except OSError:
        sys.exit("not a picture Pillow can read: " + src)
    frames, durations = [], []
    for fr in ImageSequence.Iterator(im):
        frames.append(fr.convert("RGBA"))
        durations.append(fr.info.get("duration") or 100)    # 0 or missing: 100 ms, as browsers show it
    return frames, durations


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("frames", help="a folder of PNG frames, or a GIF / animated WebP / APNG")
    ap.add_argument("out", help="the name to write, without extension (for example assets/img/loading)")
    ap.add_argument("--fps", type=float, default=10.0, help="frames per second for PNG frames (default 10)")
    ap.add_argument("--width", type=int, default=256, help="width in pixels of the result (default 256)")
    a = ap.parse_args()
    if a.fps <= 0 or a.width <= 0:
        sys.exit("--fps and --width must be more than 0")
    if not features.check("webp"):
        sys.exit("this Pillow cannot write WebP pictures")
    out = a.out
    for ext in (".webp", ".png"):
        if out.lower().endswith(ext):
            out = out[: -len(ext)]
    frames, durations = frames_from(a.frames)
    w0, h0 = frames[0].size
    if any(f.size != (w0, h0) for f in frames):
        sys.exit("all frames must have the same size (the first one is %dx%d)" % (w0, h0))
    h = max(1, round(h0 * a.width / w0))
    if (w0, h0) != (a.width, h):
        frames = [f.resize((a.width, h), Image.LANCZOS) for f in frames]
    if durations is None:
        durations = [round(1000 / a.fps)] * len(frames)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    webp, still = out + ".webp", out + "-still.png"
    try:
        frames[0].save(webp, save_all=True, append_images=frames[1:], duration=durations, loop=0,
                       lossless=True, method=6)
    except (OSError, ValueError) as e:
        sys.exit("could not write %s: %s" % (webp, e))
    frames[0].save(still, optimize=True)
    kb = os.path.getsize(webp) / 1024
    print("%s: %d frames, %dx%d px, %.0f KB" % (webp, len(frames), a.width, h, kb))
    if kb > LIMIT_KB:
        print("  over %d KB: fewer frames, a smaller --width or fewer colours would make it lighter" % LIMIT_KB)
    print("%s: the still frame, %.0f KB" % (still, os.path.getsize(still) / 1024))


if __name__ == "__main__":
    main()
