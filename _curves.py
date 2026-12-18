import fitz

doc = fitz.open("websitedesign.pdf")

def points_of(items):
    pts = []
    for it in items:
        for p in it[1:]:
            if hasattr(p, "x"):
                pts.append((round(p.x, 1), round(p.y, 1)))
    # unique consecutive
    out = []
    for p in pts:
        if not out or abs(out[-1][0] - p[0]) > 0.4 or abs(out[-1][1] - p[1]) > 0.4:
            out.append(p)
    return out

page = doc[6]
d = page.get_drawings()[4]
pts = points_of(d["items"])
print("PAGE7 curve points", len(pts))
for p in pts:
    print(f"{p[0]},{p[1]}")

print("---PAGE8 a---")
page = doc[7]
d = page.get_drawings()[4]
pts = points_of(d["items"])
print("count", len(pts))
for p in pts:
    print(f"{p[0]},{p[1]}")
print("---PAGE8 b---")
d = page.get_drawings()[5]
pts = points_of(d["items"])
print("count", len(pts))
for p in pts:
    print(f"{p[0]},{p[1]}")
