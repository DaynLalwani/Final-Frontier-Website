import fitz

doc = fitz.open("websitedesign.pdf")
for i in (6, 7, 8):
    page = doc[i]
    print("==== PAGE", i + 1, "====")
    for di, d in enumerate(page.get_drawings()):
        r = d["rect"]
        fill = d.get("fill")
        if fill == (1, 1, 1) or (fill and fill[0] > 0.7 and r.width < 1800):
            print(
                f"  #{di} rect=({r.x0:.1f},{r.y0:.1f},{r.x1:.1f},{r.y1:.1f}) {r.width:.0f}x{r.height:.0f} items={len(d['items'])} fill={fill} width={d.get('width')} close={d.get('closePath')}"
            )
            if len(d["items"]) <= 12:
                for it in d["items"]:
                    pts = []
                    for p in it[1:]:
                        if hasattr(p, "x"):
                            pts.append(f"({p.x:.1f},{p.y:.1f})")
                    print("    ", it[0], " ".join(pts))
    print(" images:")
    for img in page.get_images(full=True):
        print(" ", img)
    print(" xobjects / contents length", len(page.read_contents() or b""))
