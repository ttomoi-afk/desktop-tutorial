# -*- coding: utf-8 -*-
"""選択肢と評価項目。正は今の仕組み（score.py・build_pipeline.py・questions.py）で、ここは引くだけ。"""
from . import paths  # noqa: F401  (sys.path を通す)

import score
import build_pipeline as bp
from questions import Q_CATEGORIES, Q_PRIORITY, Q_STATUS

UNKNOWN = score.UNKNOWN
GRADES = list(score.GRADES) + [UNKNOWN]          # ◯ △〜◯ △ ×〜△ × －
AREA_GRADES = ["◯", "△", UNKNOWN]                # エリアに × は付けない
ORDER = list(score.ORDER)                        # 青塗り12項目＋エリア
LABELS = dict(score.LABELS)
QUALITATIVE = list(score.QUALITATIVE)            # AIが下書きして人が確定する6項目
QUANT = [n for n in ORDER if n not in QUALITATIVE]   # 数字で決まる7項目
MUST = set(score.MUST)

STATUS = list(bp.STATUS)
INDUSTRIES = list(bp.INDUSTRIES)
SECTORS = list(bp.SECTORS)
TOMOI = ["", "A", "B", "C"]
Q_CATEGORIES = list(Q_CATEGORIES)
Q_PRIORITY = list(Q_PRIORITY)
Q_STATUS = list(Q_STATUS)
Q_OPEN = {"未質問", "回答待ち", "追加確認が必要"}     # 未解決として数える状態

# 友井さんの担当外（ほかのメンバーが入力する項目）
EXTRA_ITEMS = [("6", "投資リターン"), ("7", "事業計画"), ("10", "競合差別性"),
               ("13", "No.13"), ("14", "No.14"), ("15", "No.15")]


def grades_for(no):
    return AREA_GRADES if no == "エリア" else GRADES


def item_label(no):
    star = "★" if no in MUST else ""
    return f"{star}{no} {LABELS.get(no, '')}"
