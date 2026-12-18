from PIL import Image
import collections

for name in ("rocket.png", "para.png"):
    im = Image.open(name)
    print(name, im.mode, im.size)
    if im.mode != "RGBA":
        im = im.convert("RGBA")
    w, h = im.size
    px = im.load()
    # find non-near-black bounds
    minx, miny, maxx, maxy = w, h, 0, 0
    colors = collections.Counter()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 10:
                continue
            if r < 12 and g < 12 and b < 12:
                continue
            if x < minx: minx = x
            if y < miny: miny = y
            if x > maxx: maxx = x
            if y > maxy: maxy = y
            colors[(r // 16, g // 16, b // 16)] += 1
    print(" content", minx, miny, maxx, maxy)
    print(" top colors", colors.most_common(8))
