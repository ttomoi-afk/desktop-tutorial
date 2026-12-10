# -*- coding: utf-8 -*-
"""案件管理表（Excel形式で書き出したもの）を読み取って取り込む。

読むだけ。スプレッドシート側には何も書き込まない。列は見出しの名前で探すので、
列の並びが変わっても追従する。
"""
from datetime import date, datetime

from openpyxl import load_workbook

from . import deals as D
from . import sample
from .choices import ORDER, GRADES, UNKNOWN

DEAL_SHEET, Q_SHEET = "案件管理", "質問リスト"
SHEET_MAP = {
    "企業名": "name", "事業内容": "business", "業種": "industry", "業種区分": "sector",
    "譲渡価格": "price", "実態EBITDA": "ebitda", "売上": "sales",
    "簿価NetCash": "net_cash", "平均必要運転資金": "wc",
    "友井判定": "tomoi", "ステータス": "status", "次アクション": "next_action",
    "期限": "due", "意向表明期限": "intent_deadline", "初期検討メモ": "memo",
    "見送り理由": "pass_reason", "流入日": "inflow_date", "仲介会社": "broker",
    "仲介担当者": "broker_contact", "所在地": "location", "資料保管先／IM": "docs_note",
    "備考": "remarks", "成長性（AI）": "growth", "成長性の根拠": "growth_reason",
}
Q_MAP = {
    "分類": "category", "質問（このまま読める文）": "question", "何を確かめたいか": "purpose",
    "関連項目": "related", "優先度": "priority", "聞いた日": "asked_at", "回答": "answer",
    "回答日": "answered_at", "回答で動く評価": "moved", "状態": "status",
}


def _norm(v):
    return str(v).replace("\n", "").replace("★", "").strip()


def _find_head(ws, must, limit=15):
    """must の見出しがすべて載っている行を探し、(行番号, {見出し: 列番号}) を返す。"""
    for r in range(1, limit + 1):
        heads = {}
        for c in ws[r]:
            if c.value is not None:
                heads.setdefault(_norm(c.value), c.column)
        if all(m in heads for m in must):
            return r, heads
    return None, {}


def _text(v):
    if v is None:
        return ""
    if isinstance(v, (datetime, date)):
        return v.strftime("%Y/%m/%d")
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v).strip()


def _num(v):
    if isinstance(v, bool) or v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return float(str(v).replace(",", "").strip())
    except ValueError:
        return None


def read_workbook(src):
    """Excelファイル（パスかアップロードされたファイル）→ {"deals": […], "questions": {No: […]}, "warnings": […]}"""
    wb = load_workbook(src, data_only=True)
    warnings = []
    out = {"deals": [], "questions": {}, "warnings": warnings}

    if DEAL_SHEET not in wb.sheetnames:
        warnings.append(f"「{DEAL_SHEET}」タブが見つかりません。")
        return out
    ws = wb[DEAL_SHEET]
    head_row, heads = _find_head(ws, ["No", "企業名", "ステータス"])
    if not head_row:
        warnings.append(f"「{DEAL_SHEET}」タブの見出し行（No・企業名・ステータス）が見つかりません。")
        return out
    missing = [h for h in list(SHEET_MAP) + ORDER if h not in heads]
    if missing:
        warnings.append("見つからない列（空欄として取り込みます）：" + "、".join(missing))

    skipped = []
    for r in range(head_row + 1, ws.max_row + 1):
        no = _num(ws.cell(r, heads["No"]).value)
        name = _text(ws.cell(r, heads["企業名"]).value)
        if no is None or not name:
            continue
        if "記入例" in name:                       # ひな型の見本の行は案件ではない
            skipped.append(int(no))
            continue
        d = D.blank_deal(int(no))
        d["source"] = "sheet"
        for h, key in SHEET_MAP.items():
            if h not in heads:
                continue
            v = ws.cell(r, heads[h]).value
            d[key] = _num(v) if key in D.NUM_FIELDS else _text(v)
        for n in ORDER:
            g = _text(ws.cell(r, heads[n]).value) if n in heads else ""
            d["grades"][n] = g if g in GRADES else UNKNOWN
        out["deals"].append(d)

    if skipped:
        warnings.append("記入例の行は取り込みません（No." + "・".join(map(str, skipped)) + "）。")
    known = {d["no"] for d in out["deals"]}

    if Q_SHEET in wb.sheetnames:
        wq = wb[Q_SHEET]
        q_row, qh = _find_head(wq, ["案件No", "Q#", "状態"])
        if not q_row:
            warnings.append(f"「{Q_SHEET}」タブの見出し行が見つかりません。質問は取り込みません。")
        else:
            for r in range(q_row + 1, wq.max_row + 1):
                no = _num(wq.cell(r, qh["案件No"]).value)
                if no is None or int(no) not in known:
                    continue
                it = D.blank_question(0)
                for h, key in Q_MAP.items():
                    if h in qh:
                        it[key] = _text(wq.cell(r, qh[h]).value)
                if not it["question"]:
                    continue
                it["status"] = it["status"] or "未質問"
                out["questions"].setdefault(int(no), []).append(it)
    else:
        warnings.append(f"「{Q_SHEET}」タブが無いので、質問は取り込みません。")
    return out


SHEET_KEYS = list(SHEET_MAP.values())


def plan(store, parsed):
    """取り込むと何件が新規・更新・変更なしになるかを数える（まだ書き込まない）。"""
    res = {"new": [], "updated": [], "same": []}
    for d in parsed["deals"]:
        old = D.get_deal(store, d["no"])
        if old is None or old.get("source") == "sample":     # 架空の案件は取り込みの前に消す
            res["new"].append(d["no"])
        elif D.diff(old, _merged(old, d)):
            res["updated"].append(d["no"])
        else:
            res["same"].append(d["no"])
    return res


def _merged(old, sheet):
    """管理表にある項目は管理表の値で上書きし、アプリだけの項目（根拠・数字・担当外・資料）は残す。"""
    m = dict(old)
    for k in SHEET_KEYS:
        m[k] = sheet.get(k)
    m["grades"] = dict(sheet["grades"])
    return m


def apply(store, parsed, user):
    """取り込みを実行する。戻りは {"new": n, "updated": n, "same": n, "questions": n}。"""
    counts = {"new": 0, "updated": 0, "same": 0, "questions": 0, "samples_removed": sample.clear(store)}
    for d in parsed["deals"]:
        old = D.get_deal(store, d["no"])
        if old is None:
            D.save_deal(store, d, user, note="案件管理表から取り込み")
            counts["new"] += 1
        else:
            m = _merged(old, d)
            if D.diff(old, m):
                D.save_deal(store, m, user, note="案件管理表から取り込み")
                counts["updated"] += 1
            else:
                counts["same"] += 1
    for no, items in parsed["questions"].items():
        if D.get_deal(store, no) is None:
            continue
        D.save_questions(store, no, items, user)
        counts["questions"] += len(items)
    return counts
