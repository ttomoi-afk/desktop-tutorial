#!/usr/bin/env python3
"""index.html と CSS/JS/画像/動画/JSON を1つのHTMLに束ねる(プレビュー配布用)。
使い方: python3 teamenergy/tools/build-single.py 出力パス [ページ名=index.html] [リンク置換 例: sourcing.html=https://...]
"""
import base64, json, mimetypes, re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / 'dist' / 'teamenergy-preview.html')
page = sys.argv[2] if len(sys.argv) > 2 else 'index.html'
links = dict(a.split('=', 1) for a in sys.argv[3:])
out.parent.mkdir(parents=True, exist_ok=True)

def data_uri(rel):
    p = ROOT / rel
    mime = mimetypes.guess_type(p.name)[0] or 'application/octet-stream'
    return f"data:{mime};base64,{base64.b64encode(p.read_bytes()).decode()}"

html = (ROOT / page).read_text()
html = re.sub(r'\s*<source src="[^"]+\.webm" type="video/webm">', '', html)  # バンドルは mp4 だけ(容量)
css = (ROOT / 'assets/style.css').read_text()
js = (ROOT / 'assets/main.js').read_text()

# JSON は fetch できないので JS に埋め込む
news = json.load(open(ROOT / 'data/news.json'))
stories = json.load(open(ROOT / 'data/stories.json'))
for st in stories:
    if st.get('image') and (ROOT / st['image']).exists():
        st['image'] = data_uri(st['image'])
    if st.get('url') in links:
        st['url'] = links[st['url']]
js = js.replace(
    "function loadJSON(path, cb) {\n    fetch(path).then(function (r) { return r.json(); }).then(cb).catch(function () { cb([]); });\n  }",
    "var INLINE = { 'data/news.json': " + json.dumps(news, ensure_ascii=False) + ", 'data/stories.json': " + json.dumps(stories, ensure_ascii=False) + " };\n"
    "  function loadJSON(path, cb) { cb(INLINE[path] || []); }")
assert 'INLINE' in js, 'loadJSON の置換に失敗'

# 外部ファイルの参照を埋め込みに置換
for rel in sorted(set(re.findall(r'(?:src|href|poster)="((?:\.\./)?assets/[^"]+)"', html)), key=len, reverse=True):
    html = html.replace(f'"{rel}"', f'"{data_uri(rel.replace("../", ""))}"')
html = html.replace('<link rel="stylesheet" href="' + data_uri('assets/style.css') + '">', '<style>\n' + css + '\n</style>')
html = html.replace('<script src="' + data_uri('assets/main.js') + '"></script>', '<script>\n' + js + '\n</script>')
# その他の assets/*.js もインラインにする(Artifact では data: の script が読めない)
for rel in re.findall(r'<script src="(?:\.\./)?(assets/[^"]+\.js)"></script>', (ROOT / page).read_text()):
    if rel == 'assets/main.js':
        continue
    html = html.replace('<script src="' + data_uri(rel) + '"></script>', '<script>\n' + (ROOT / rel).read_text() + '\n</script>')
html = html.replace('<a href="./">', '<a href="#">')
# ページ間リンクを公開URLへ(指定がなければ無効化)
for target in ['index.html', 'sourcing.html', 'story.html', 'message.html', 'challenge.html', 'careers.html', 'cases/teshikaga.html', '../index.html', '../sourcing.html', '../story.html', '../message.html', '../challenge.html', '../careers.html']:
    repl = links.get(target, links.get(target.replace('../', ''), '#'))  # 下層ページの ../ 付きリンクも同じ指定で置換
    html = re.sub(r'href="' + re.escape(target) + r'(#[^"]*)?"', lambda m: 'href="' + (repl + (m.group(1) or '') if repl != '#' else (m.group(1) or '#')) + '"', html)
titles = {'index.html': 'Team Energy', 'sourcing.html': 'Team Energy For Intermediaries', 'cases/teshikaga.html': 'Teshikaga Challenge Case', 'story.html': 'Team Energy Story', 'message.html': 'Team Energy Message', 'challenge.html': 'Team Energy Challenge', 'careers.html': 'Team Energy Careers', 'proto/hero.html': 'Hero Prototype'}
html = re.sub(r'<title>.*?</title>', '<title>' + titles.get(page, 'Team Energy') + '</title>', html)

# Artifact 用に <head>/<body> の骨組みを外し、本文だけにする
head = re.search(r'<head>(.*?)</head>', html, re.S).group(1)
body = re.search(r'<body[^>]*>(.*?)</body>', html, re.S).group(1)
keep = [l for l in head.splitlines() if re.search(r'<title>|<link rel="(preconnect|stylesheet)"|<style>|</style>', l) or not l.strip().startswith('<meta')]
# <style>...</style> は複数行なので head 全体から meta 行と favicon だけ落とす
head_clean = '\n'.join(l for l in head.splitlines() if not re.match(r'\s*<meta', l) and 'rel="icon"' not in l)
body_class = re.search(r'<body([^>]*)>', html).group(1)
if 'subpage' in body_class:
    css_fix = '<style>.header{mix-blend-mode:normal}</style>'
    body = css_fix + body
# <body> を外すと class が消えるので、スクリプトで付け直す(例: 採用ページの配色は body.careers に掛かっている)
classes = re.search(r'class="([^"]*)"', body_class)
if classes and classes.group(1).split():
    # 先に空の要素を1つ置く(これで必ず <body> ができてからスクリプトが走る)
    body = '<span hidden></span><script>document.body.classList.add(' + ', '.join(json.dumps(c) for c in classes.group(1).split()) + ');</script>\n' + body
# 完全な HTML 文書として書き出す(Artifact の公開ツールは <!DOCTYPE html> から始まる文書を求める)
search = {
    'index.html': 'Team Energy株式会社のコーポレートサイトのトップページのプレビュー。グループの考え方、事業領域、ポートフォリオ、経営陣、ニュースを縦にスクロールして読む。白地に明朝体、マグマ色のアクセントと動画のヒーロー。会社概要、企業サイト、ホームページ。',
    'message.html': 'Team Energy株式会社の代表メッセージのページのプレビュー。経営者候補に向けた代表の文章を読む。白地に明朝体の読み物のページ。CEOメッセージ、トップメッセージ。',
    'sourcing.html': 'Team Energy株式会社のM&Aのページのプレビュー。仲介会社や事業者に向けて事業承継・M&Aの考え方と相談窓口を案内する。白地に明朝体、罫線で区切ったセクション。M&A窓口、事業承継。',
    'cases/teshikaga.html': '北海道弟子屈町での取り組みを紹介する事例ページのプレビュー。写真と年表で経緯をたどる。写真のヒーローと罫線の年表。導入事例、地域連携。',
}
head_clean = re.sub(r'(<title>.*?</title>)', lambda m: m.group(1) + ('\n<meta name="claude:search" content="' + search[page] + '">' if page in search else ''), head_clean, count=1)
doc = ('<!DOCTYPE html>\n<html lang="ja">\n<head>\n<meta charset="utf-8">\n'
       '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
       + head_clean + '\n</head>\n<body>\n' + body + '\n</body>\n</html>\n')
out.write_text(doc)
print(out, f'{out.stat().st_size/1024/1024:.1f} MB')
