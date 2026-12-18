import fitz
doc = fitz.open("websitedesign.pdf")
page = doc[0]
fonts = page.get_fonts(full=True)
print(fonts)
# extract
for i, f in enumerate(doc.get_page_fonts(0)):
    print("font", f)
seen = set()
for i in range(len(doc)):
    for f in doc.get_page_fonts(i):
        xref = f[0]
        name = f[3]
        if xref in seen:
            continue
        seen.add(xref)
        print("extract", xref, name, f)
        try:
            info, buf, ext, more = doc.extract_font(xref)
            print("  extracted", info, ext, len(buf) if buf else 0)
            if buf and len(buf) > 1000:
                open(f"font_{name}.{ext or 'bin'}", "wb").write(buf)
                print("  wrote", name, ext)
        except Exception as e:
            print("  err", e)
