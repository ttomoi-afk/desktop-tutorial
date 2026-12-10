# -*- coding: utf-8 -*-
"""AIに送る前のPDFの下ごしらえ。大きすぎるPDF（画像だけの概要書など）を縮める。"""
import io

MAX_BYTES = 22 * 1024 * 1024      # 1回の送信は32MBまで。base64で約1.33倍になるので22MBを上限にする
MAX_PAGES = 600
STEPS = [(110, 55), (90, 45), (75, 40), (60, 35)]     # (解像度dpi, JPEG画質) を順に試す


class TooLarge(Exception):
    pass


def page_count(pdf_bytes):
    import pypdfium2 as pdfium
    pdf = pdfium.PdfDocument(pdf_bytes)
    try:
        return len(pdf)
    finally:
        pdf.close()


def _rebuild(pdf_bytes, dpi, quality):
    """各ページを画像にして、JPEGをそのまま埋め込んだPDFを作り直す。"""
    import pypdfium2 as pdfium
    pdf = pdfium.PdfDocument(pdf_bytes)
    objs = [b"", b""]                         # 1=Catalog, 2=Pages（あとで埋める）
    pages = []

    def add(b):
        objs.append(b)
        return len(objs)

    try:
        for i in range(len(pdf)):
            page = pdf[i]
            pw, ph = page.get_size()          # ポイント（1/72インチ）
            im = page.render(scale=dpi / 72).to_pil().convert("RGB")
            buf = io.BytesIO()
            im.save(buf, "JPEG", quality=quality, optimize=True)
            data = buf.getvalue()
            iw, ih = im.size
            img = add(b"<< /Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceRGB "
                      b"/BitsPerComponent 8 /Filter /DCTDecode /Length %d >>\nstream\n" % (iw, ih, len(data))
                      + data + b"\nendstream")
            cs = b"q %.2f 0 0 %.2f 0 0 cm /Im0 Do Q" % (pw, ph)
            cont = add(b"<< /Length %d >>\nstream\n" % len(cs) + cs + b"\nendstream")
            pages.append(add(b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %.2f %.2f] "
                             b"/Resources << /XObject << /Im0 %d 0 R >> >> /Contents %d 0 R >>"
                             % (pw, ph, img, cont)))
    finally:
        pdf.close()
    objs[0] = b"<< /Type /Catalog /Pages 2 0 R >>"
    objs[1] = (b"<< /Type /Pages /Kids [" + b" ".join(b"%d 0 R" % p for p in pages)
               + b"] /Count %d >>" % len(pages))
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offs = []
    for i, o in enumerate(objs, 1):
        offs.append(out.tell())
        out.write(b"%d 0 obj\n" % i + o + b"\nendobj\n")
    xref = out.tell()
    out.write(b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1))
    for o in offs:
        out.write(b"%010d 00000 n \n" % o)
    out.write(b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref))
    return out.getvalue()


def prepare(pdf_bytes, max_bytes=MAX_BYTES):
    """送れる大きさのPDFと、何をしたかの一言を返す。どうしても収まらなければ TooLarge。"""
    n = page_count(pdf_bytes)
    if n > MAX_PAGES:
        raise TooLarge(f"{n}ページあります。AIに一度に渡せるのは{MAX_PAGES}ページまでです。")
    if len(pdf_bytes) <= max_bytes:
        return pdf_bytes, ""
    for dpi, q in STEPS:
        small = _rebuild(pdf_bytes, dpi, q)
        if len(small) <= max_bytes:
            return small, (f"ファイルが大きいので縮めてから読みました"
                           f"（{len(pdf_bytes) / 1e6:.0f}MB → {len(small) / 1e6:.1f}MB、{n}ページ）。")
    raise TooLarge(f"縮めても{max_bytes / 1e6:.0f}MBに収まりませんでした（{n}ページ）。分割して登録してください。")
