# -*- coding: utf-8 -*-
"""場所の定義。今の判定スクリプトと管理表ツールを「読むだけ」で使うための入口。

アプリは .claude/skills/deal-screening と tools の中身を書き換えない。
"""
import os
import sys

APP_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(APP_DIR)
SKILL = os.path.join(REPO, ".claude", "skills", "deal-screening")
SCRIPTS = os.path.join(SKILL, "scripts")
RUBRIC = os.path.join(SKILL, "references", "rubric.md")
TOOLS = os.path.join(REPO, "tools")

for _p in (SCRIPTS, TOOLS):
    if _p not in sys.path:
        sys.path.append(_p)


def data_dir():
    """実案件のデータを置く場所（リポジトリには入れない）。"""
    d = os.environ.get("SOURCING_DATA_DIR") or os.path.join(APP_DIR, "data")
    os.makedirs(d, exist_ok=True)
    return d


def db_path():
    return os.path.join(data_dir(), "sourcing.db")


def safe_name(name):
    """アップロードされたファイルの名前から、フォルダの区切りや制御文字を取り除く。"""
    base = os.path.basename(str(name).replace("\\", "/"))
    base = "".join(ch for ch in base if ch.isprintable() and ch not in '/\\:*?"<>|').strip().lstrip(".")
    return base[:150] or "file"


def files_dir(deal_no):
    d = os.path.join(data_dir(), "files", f"No.{int(deal_no):03d}")
    os.makedirs(d, exist_ok=True)
    return d
