# -*- coding: utf-8 -*-
"""画面で共通に使う小さな部品。"""
import streamlit as st

from core import paths
from core.store import Store

PREFS = ["北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県", "茨城県", "栃木県", "群馬県",
         "埼玉県", "千葉県", "東京都", "神奈川県", "新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県",
         "岐阜県", "静岡県", "愛知県", "三重県", "滋賀県", "京都府", "大阪府", "兵庫県", "奈良県", "和歌山県",
         "鳥取県", "島根県", "岡山県", "広島県", "山口県", "徳島県", "香川県", "愛媛県", "高知県", "福岡県",
         "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県"]
LETTER_COLOR = {"A": "green", "B": "orange", "C": "red"}


@st.cache_resource
def _store(path):
    return Store(path)


def store():
    return _store(paths.db_path())


def user():
    return st.session_state.get("user") or {"name": "（名前なし）", "email": "", "mode": "dev"}


def user_name():
    return user()["name"]


def num(v, digits=1):
    if v is None or v == "":
        return "－"
    return f"{v:,.{digits}f}"


def times(v):
    return "－" if v is None else f"{v:.1f}倍"


def pct(rate):
    return "－" if rate is None else f"{rate * 100:.0f}%"


def letter_badge(letter, prefix="AI判定"):
    """A／B／C の色付きの札（マークダウン）。"""
    if not letter:
        return f":gray-badge[{prefix} －]"
    return f":{LETTER_COLOR.get(letter, 'gray')}-badge[{prefix} {letter}]"


def open_deal(no):
    st.session_state["deal_no"] = int(no)
    st.session_state.pop("detail_pick", None)
    st.switch_page("views/detail.py")


def pick(label, options, value, key, **kw):
    """選択肢に無い値（取り込んだ古い値など）が入っていても、そのまま選べるようにする。"""
    opts = list(options)
    if value not in opts:
        opts = [value] + opts
    kw.setdefault("format_func", lambda v: v if v != "" else "（未設定）")
    return st.selectbox(label, opts, index=opts.index(value), key=key, **kw)


def show(v):
    """履歴や見直し案の表に出すときの値の見せ方。"""
    if v is None or v == "":
        return ""
    if isinstance(v, (list, tuple)):
        return " → ".join(f"{x:g}" if isinstance(x, (int, float)) else str(x) for x in v)
    if isinstance(v, float):
        return f"{v:g}"
    return str(v)


def series_text(vals):
    return "" if not vals else ", ".join(f"{v:g}" for v in vals)


def parse_series(text):
    """「55, 62, 70」→ [55.0, 62.0, 70.0]。空なら None。読めなければ ValueError。"""
    t = (text or "").replace("、", ",").replace("，", ",").replace("→", ",").replace("▲", "-").replace("△", "-")
    parts = [p.strip() for p in t.replace(" ", ",").replace("　", ",").split(",") if p.strip()]
    if not parts:
        return None
    return [float(p) for p in parts]
