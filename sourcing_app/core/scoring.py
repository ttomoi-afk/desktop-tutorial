# -*- coding: utf-8 -*-
"""判定。計算は今の score.py / cash_need.py をそのまま呼ぶ（ここで基準を持たない）。"""
from . import paths  # noqa: F401
from .choices import ORDER, QUANT, UNKNOWN

import score
import cash_need

NUM_KEYS = ["equity_price", "sales", "ebitda", "book_net_cash", "avg_wc", "cash", "debt",
            "ppe", "inventory", "top_customer_pct", "top_supplier_pct", "deal_cost",
            "debt_financing"]
SERIES_KEYS = ["sales_3y", "ebitda_3y", "gross_margin_3y"]


def clean_inputs(inputs):
    """未確認（None・空）のキーを落とす。0 は「ゼロという事実」なので残す。"""
    out = {}
    for k, v in (inputs or {}).items():
        if v is None or v == "" or v == []:
            continue
        out[k] = v
    return out


def verdict_of(grades):
    """{項目: 評価} → 総合判定。"""
    pts, n, rate, verdict = score.total(grades)
    letter = verdict[0] if verdict[:1] in ("A", "B", "C") else ""
    return {"points": pts, "judged": n, "rate": rate, "verdict": verdict, "letter": letter}


def multiples(inputs):
    """①②と簿価ベースの倍率。価格・EBITDA・NetCash・運転資金がそろわなければ None。"""
    d = clean_inputs(inputs)
    ev = score.ev_calc(d)
    if not ev:
        return None
    real_nc, enterprise, cost, m1, m2 = ev
    return {"real_net_cash": real_nc, "ev": enterprise, "deal_cost": cost,
            "m1": m1, "m2": m2, "book": score.book_multiple(d)}


def evaluate(inputs, qualitative=None, manual_quant=None):
    """数字（inputs）と定性6項目から13項目の評価と総合判定を出す。

    qualitative  = {項目: [評価, 根拠]}   AIの下書きを人が直したもの
    manual_quant = {項目: 評価}           数字が足りず計算できない項目を人が付けた場合
    """
    d = clean_inputs(inputs)
    quant = score.judge(d)
    grades, reasons = {}, {}
    for no in ORDER:
        if no in QUANT:
            g, why = quant.get(no, (UNKNOWN, ""))
            if g == UNKNOWN and manual_quant and manual_quant.get(no) not in (None, "", UNKNOWN):
                g, why = manual_quant[no], (why + "（手入力）").strip()
            grades[no], reasons[no] = g, why
        else:
            v = (qualitative or {}).get(no)
            if isinstance(v, (list, tuple)) and v:
                grades[no] = v[0] or UNKNOWN
                reasons[no] = v[1] if len(v) > 1 else ""
            elif isinstance(v, str) and v:
                grades[no], reasons[no] = v, ""
            else:
                grades[no], reasons[no] = UNKNOWN, ""
    out = verdict_of(grades)
    out.update({"grades": grades, "reasons": reasons, "multiples": multiples(d)})
    return out


def is_firm(grade, reason):
    """計算結果を評価としてそのまま使ってよいか。未確認の数字が残る下限値は参考にとどめる。"""
    return grade != UNKNOWN and "未確認" not in (reason or "")


def cash_ladder(inputs):
    """所要資金のはしご（譲渡日に用意する額・ネット所要資金）。価格が無ければ None。"""
    d = clean_inputs(inputs)
    if "equity_price" not in d:
        return None
    rows, led = cash_need.build(d)
    return {"rows": rows, "summary": led}


def thresholds():
    """設定画面に見せる今の基準値（読むだけ）。"""
    return {
        "買収予算（百万円）": score.BUDGET,
        "資金負担の区切り（予算に占める割合）": score.RATIO_CUTS,
        "売上の目安（百万円）": [score.SALES_MIN, score.SALES_MAX],
        "Must項目": sorted(score.MUST),
        "首都圏": score.SHUTOKEN,
        "関西": score.KANSAI,
        "仲介手数料の最低額（百万円）": cash_need.DEFAULT_BROKER_MIN,
    }
