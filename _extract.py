import fitz

doc = fitz.open("websitedesign.pdf")
for i, page in enumerate(doc):
    print("==== PAGE", i + 1, "====")
    drawings = page.get_drawings()
    for d in drawings:
        r = d["rect"]
        w, h = r.width, r.height
        items = d["items"]
        if w > 1900 and h > 1000:
            continue
        if len(items) > 40:
            continue
        kinds = "".join(it[0] for it in items)
        print(
            f"  rect=({r.x0:.1f},{r.y0:.1f},{r.x1:.1f},{r.y1:.1f}) {w:.0f}x{h:.0f} items={len(items)} kinds={kinds[:24]} fill={d.get('fill')} color={d.get('color')}"
        )
        if "c" in kinds or (w > 30 and h > 30):
            for it in items:
                pts = []
                for p in it[1:]:
                    if hasattr(p, "x"):
                        pts.append(f"({p.x:.1f},{p.y:.1f})")
                print("   ", it[0], " ".join(pts))
    for b in page.get_text("dict")["blocks"]:
        if b.get("type") == 1:
            print("  IMG", [round(x, 1) for x in b["bbox"]])
        elif b.get("type") == 0:
            for line in b.get("lines", []):
                t = "".join(s["text"] for s in line["spans"])
                bb = line["bbox"]
                sz = line["spans"][0]["size"]
                if t.strip():
                    print(f"  TXT {sz:.0f} ({bb[0]:.0f},{bb[1]:.0f},{bb[2]:.0f},{bb[3]:.0f}) {t[:70]}")
