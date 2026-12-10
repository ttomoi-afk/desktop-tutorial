# -*- coding: utf-8 -*-
"""案件・質問・変更履歴の読み書き。"""
import copy
from datetime import datetime

from . import scoring
from .choices import ORDER, EXTRA_ITEMS, Q_OPEN, UNKNOWN

DEALS, QUESTIONS, HISTORY = "deals", "questions", "history"

# 画面と履歴に出す名前（キー → 日本語）
LABELS = {
    "name": "企業名", "business": "事業内容", "industry": "業種", "sector": "業種区分",
    "price": "譲渡価格", "ebitda": "実態EBITDA", "sales": "売上",
    "net_cash": "簿価NetCash", "wc": "平均必要運転資金",
    "tomoi": "友井判定", "status": "ステータス", "next_action": "次アクション",
    "due": "期限", "intent_deadline": "意向表明期限", "memo": "初期検討メモ",
    "pass_reason": "見送り理由", "inflow_date": "流入日", "broker": "仲介会社",
    "broker_contact": "仲介担当者", "location": "所在地", "docs_note": "資料保管先／IM",
    "remarks": "備考", "growth": "成長性（AI）", "growth_reason": "成長性の根拠",
}
NUM_FIELDS = ["price", "ebitda", "sales", "net_cash", "wc"]
# 評価の計算に使う細かい数字（deal["inputs"] に入る。キーは判定スクリプトと同じ）
INPUT_LABELS = {
    "cash": "現預金", "debt": "有利子負債", "ppe": "有形固定資産", "inventory": "棚卸資産",
    "top_customer_pct": "上位1社の売上比率（％）", "top_supplier_pct": "上位1社の仕入・外注比率（％）",
    "deal_cost": "承継コスト", "debt_financing": "買収借入",
    "sales_3y": "売上（3期）", "ebitda_3y": "実態EBITDA（3期）", "gross_margin_3y": "粗利率（3期・％）",
    "prefecture": "事業の所在（都道府県）", "area_note": "所在の根拠", "price_note": "価格の条件",
}
INPUT_NUMS = ["cash", "debt", "ppe", "inventory", "top_customer_pct", "top_supplier_pct",
              "deal_cost", "debt_financing"]
INPUT_SERIES = ["sales_3y", "ebitda_3y", "gross_margin_3y"]
TEXT_FIELDS = [k for k in LABELS if k not in NUM_FIELDS]


def now():
    return datetime.now().strftime("%Y/%m/%d %H:%M")


def today():
    return datetime.now().strftime("%Y/%m/%d")


def blank_deal(no):
    d = {k: "" for k in TEXT_FIELDS}
    d.update({k: None for k in NUM_FIELDS})
    d.update({"no": int(no), "grades": {n: UNKNOWN for n in ORDER}, "reasons": {}, "checks": {},
              "inputs": {}, "extra": {}, "files": [], "source": "app", "status": "初期検討中"})
    return d


def scoring_inputs(deal):
    """判定スクリプトに渡す形（deal.json と同じキー）にそろえる。"""
    d = dict(deal.get("inputs") or {})
    for src, dst in (("price", "equity_price"), ("ebitda", "ebitda"), ("sales", "sales"),
                     ("net_cash", "book_net_cash"), ("wc", "avg_wc")):
        if deal.get(src) is not None:
            d[dst] = deal[src]
    return scoring.clean_inputs(d)


def refresh(deal):
    """総合判定と倍率を計算し直して deal に載せる（保存の直前に必ず通す）。"""
    grades = {n: (deal.get("grades") or {}).get(n) or UNKNOWN for n in ORDER}
    deal["grades"] = grades
    deal["verdict"] = scoring.verdict_of(grades)
    deal["mult"] = scoring.multiples(scoring_inputs(deal))
    return deal


def recalc_from_numbers(deal):
    """数字で決まる7項目を数字から付け直す。計算できない項目は今の評価を残す。"""
    qual = {n: [(deal.get("grades") or {}).get(n, UNKNOWN), (deal.get("reasons") or {}).get(n, "")]
            for n in ORDER}
    res = scoring.evaluate(scoring_inputs(deal), qualitative=qual,
                           manual_quant=deal.get("grades") or {})
    deal["grades"] = res["grades"]
    reasons = dict(deal.get("reasons") or {})
    for n, why in res["reasons"].items():
        if why:
            reasons[n] = why
    deal["reasons"] = reasons
    return refresh(deal)


def _flat(deal):
    out = {}
    for k, label in LABELS.items():
        out[label] = deal.get(k)
    for k, label in INPUT_LABELS.items():
        out[label] = (deal.get("inputs") or {}).get(k)
    for n in ORDER:
        out[f"評価 {n}"] = (deal.get("grades") or {}).get(n)
        out[f"根拠 {n}"] = (deal.get("reasons") or {}).get(n)
        out[f"確認事項 {n}"] = (deal.get("checks") or {}).get(n)
    for no, name in EXTRA_ITEMS:
        e = (deal.get("extra") or {}).get(no) or {}
        out[f"担当外 No.{no} 評価"] = e.get("grade")
        out[f"担当外 No.{no} コメント"] = e.get("note")
    return out


def _same(a, b):
    if a in (None, "", []) and b in (None, "", []):
        return True
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(a - b) < 1e-9
    return a == b


def diff(old, new):
    fo, fn = _flat(old or {}), _flat(new)
    return [{"field": k, "old": fo.get(k), "new": fn.get(k)}
            for k in fn if not _same(fo.get(k), fn.get(k))]


def list_deals(store):
    return sorted(store.list(DEALS), key=lambda d: d["no"])


def get_deal(store, no):
    return store.get(DEALS, f"{int(no):05d}")


def next_no(store):
    nos = [d["no"] for d in store.list(DEALS)]
    return (max(nos) + 1) if nos else 1


def save_deal(store, deal, user, note=""):
    """保存する。変わった項目があれば履歴を1件残す。戻りは変わった項目の一覧。"""
    deal = refresh(copy.deepcopy(deal))
    key = f"{int(deal['no']):05d}"
    old = store.get(DEALS, key)
    changes = diff(old, deal)
    stamp = now()
    if old is None:
        deal["created_at"] = stamp
    deal["updated_at"], deal["updated_by"] = stamp, user
    rev = store.put(DEALS, key, deal, expect_rev=deal.get("_rev"))
    if changes:
        hid = f"{key}-{datetime.now().strftime('%Y%m%d%H%M%S%f')}"
        store.put(HISTORY, hid, {"id": hid, "no": deal["no"], "at": stamp, "by": user,
                                 "note": note or ("新規登録" if old is None else ""),
                                 "changes": changes})
    deal["_rev"] = rev
    return deal, changes


def history(store, no):
    rows = [h for h in store.list(HISTORY) if h["no"] == int(no)]
    return sorted(rows, key=lambda h: (h["at"], h.get("id", "")), reverse=True)   # 同じ分の中でも新しい順


# ── 質問 ────────────────────────────────────────────────
Q_FIELDS = ["q", "category", "question", "purpose", "related", "priority",
            "asked_at", "answer", "answered_at", "moved", "status"]


def blank_question(q):
    d = {k: "" for k in Q_FIELDS}
    d.update({"q": int(q), "status": "未質問", "priority": "重要"})
    return d


def get_questions(store, no):
    doc = store.get(QUESTIONS, f"{int(no):05d}")
    return (doc or {}).get("items", [])


def save_questions(store, no, items, user, expect_rev=None):
    kept = [it for it in items if (it.get("question") or "").strip()]
    items = []
    for i, it in enumerate(kept, 1):
        row = blank_question(i)
        row.update({k: ("" if v is None else v) for k, v in it.items() if k in Q_FIELDS and k != "q"})
        row["status"] = row["status"] or "未質問"
        items.append(row)
    store.put(QUESTIONS, f"{int(no):05d}",
              {"no": int(no), "items": items, "updated_at": now(), "updated_by": user},
              expect_rev=expect_rev)
    return items


def open_count(items):
    return sum(1 for it in items if it.get("status") in Q_OPEN)


def all_questions(store):
    """{案件No: [質問…]}"""
    return {doc["no"]: doc.get("items", []) for doc in store.list(QUESTIONS)}


def send_text(deal, items):
    """仲介に送る文面（未質問・追加確認が必要のものだけ）。"""
    todo = [it for it in items if it.get("status") in ("未質問", "追加確認が必要")]
    order = {"必須": 0, "重要": 1, "確認": 2}
    todo.sort(key=lambda it: (order.get(it.get("priority"), 9), it.get("q", 0)))
    lines = [f"{deal.get('name', '')} の件、以下の点をご教示ください。", ""]
    for i, it in enumerate(todo, 1):
        lines.append(f"{i}. {it['question']}")
    return "\n".join(lines)
