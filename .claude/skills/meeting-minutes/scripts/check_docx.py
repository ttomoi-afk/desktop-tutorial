#!/usr/bin/env python3
"""できた議事録の .docx を開けるか確かめ、元の Markdown と見出し・文字が揃っているかを数える。
  python3 -I check_docx.py 議事録.md 議事録.docx
Markdown の見出し（# ## ###）がすべて Word の見出しスタイルで入り、本文の文字数が
Markdown（記号を除く）とおおむね一致すれば OK を出す。合わなければ理由を出して終了コード1。
"""
import re
import sys
import zipfile
from xml.etree import ElementTree as ET

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def docx_paras(path):
    with zipfile.ZipFile(path) as z:
        if z.testzip() is not None:
            raise SystemExit("NG: zip が壊れている")
        root = ET.fromstring(z.read("word/document.xml"))
    out = []
    for p in root.iter(W + "p"):
        st = p.find(f"{W}pPr/{W}pStyle")
        style = st.get(W + "val") if st is not None else ""
        text = "".join(t.text or "" for t in p.iter(W + "t"))
        out.append((style, text))
    return out


def main():
    md, docx = sys.argv[1], sys.argv[2]
    lines = open(md, encoding="utf-8").read().splitlines()
    heads = [re.sub(r"^#+ ", "", l).replace("**", "") for l in lines if re.match(r"^#{1,3} ", l)]
    paras = docx_paras(docx)
    styled = [t for s, t in paras if s in ("Title", "Heading1", "Heading2")]
    missing = [h for h in heads if h not in styled]

    def strip(s):
        return re.sub(r"[\s|*#\-・:]|^\d+\.", "", s)
    md_chars = sum(len(strip(re.sub(r"^\s*(\d+\.|[-・])\s", "", l))) for l in lines if l.strip() and not re.match(r"^\|\s*:?-+", l) and l != "---")
    dx_chars = sum(len(strip(t)) for _, t in paras)
    ratio = dx_chars / md_chars if md_chars else 0
    print(f"段落 {len(paras)} / 見出し {len(styled)}（Markdown {len(heads)}）/ 文字数 Word {dx_chars}・Markdown {md_chars}（{ratio:.0%}）")
    ok = not missing and 0.95 <= ratio <= 1.05
    if missing:
        print("見出しが Word に入っていない:", missing[:5])
    if not 0.95 <= ratio <= 1.05:
        print("文字数が合わない（変換で落ちた行がある可能性）")
    print("OK" if ok else "NG")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
