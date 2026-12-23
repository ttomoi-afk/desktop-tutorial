#!/bin/bash
# PVの下ごしらえ: 書体（Google Fonts）、公式ロゴ、マグマ動画の静止画を .cache に用意する
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p .cache/fonts .cache/magma
python3 - <<'PY'
import re, json, pathlib, subprocess, urllib.request
c = pathlib.Path('.cache')
url = 'https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@500;600&family=Jost:wght@400;600'
if len(list((c/'fonts').glob('*.ttf'))) < 4:
    css = subprocess.run(['curl', '-fsS', '-A', 'Mozilla/5.0', url], capture_output=True, text=True, check=True).stdout
    for b in re.findall(r'@font-face \{(.*?)\}', css, re.S):
        fam = re.search(r"font-family: '([^']+)'", b)[1].replace(' ', ''); w = re.search(r'font-weight: (\d+)', b)[1]
        subprocess.run(['curl', '-fsS', '-o', str(c/'fonts'/f'{fam}-{w}.ttf'), re.search(r'url\((\S+?)\)', b)[1]], check=True)
mark = pathlib.Path('../../assets/logo-mark.svg').read_text()
full = re.search(r'<symbol id="te-logo"[^>]*>(.*?)</symbol>', pathlib.Path('../../index.html').read_text(), re.S)[1]
# 同じページに2つ置くので、clipPath の id を分ける
full = re.sub(r'clip-(\d+)', r'full-\1', full)
(c/'logo.js').write_text(f'window.LOGO_MARK={json.dumps(mark)};window.LOGO_FULL={json.dumps(full)};')
PY
[ "$(ls .cache/magma | wc -l)" -ge 127 ] || ffmpeg -v error -y -ss 1 -i ../../assets/movie/magma-pc.mp4 -frames:v 127 -vf "scale=1920:1080:flags=lanczos" -q:v 2 .cache/magma/%03d.jpg
echo "準備 OK"
