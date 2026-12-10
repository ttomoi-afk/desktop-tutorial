# -*- coding: utf-8 -*-
"""案件の入力欄。登録画面と詳細画面で同じものを使う。

どの関数も、渡された案件（写し）を画面の入力で書き換えて返す。保存はしない。
key は画面ごとの接頭辞。保存して版が進むと接頭辞が変わり、入力欄は保存済みの値で作り直される。
"""
import streamlit as st

import ui
from core import deals as D
from core import scoring
from core.choices import (EXTRA_ITEMS, GRADES, INDUSTRIES, MUST, ORDER, QUANT, SECTORS, STATUS,
                          TOMOI, UNKNOWN, grades_for, item_label)


def basic_fields(deal, key):
    """基本情報（社名・業種・仲介・所在地・日付）。"""
    c1, c2, c3 = st.columns([3, 2, 2])
    deal["name"] = c1.text_input("企業名", deal.get("name") or "", key=f"{key}:name")
    with c2:
        deal["industry"] = ui.pick("業種", [""] + INDUSTRIES, deal.get("industry") or "", f"{key}:industry")
    with c3:
        deal["sector"] = ui.pick("業種区分", [""] + SECTORS, deal.get("sector") or "", f"{key}:sector")
    c1, c2, c3, c4 = st.columns([2, 2, 2, 2])
    deal["broker"] = c1.text_input("仲介会社", deal.get("broker") or "", key=f"{key}:broker",
                                   help="仲介会社管理シートの正式名称で入れます。")
    deal["broker_contact"] = c2.text_input("仲介担当者", deal.get("broker_contact") or "", key=f"{key}:contact")
    deal["location"] = c3.text_input("所在地", deal.get("location") or "", key=f"{key}:location")
    deal["inflow_date"] = c4.text_input("流入日", deal.get("inflow_date") or "", key=f"{key}:inflow",
                                        placeholder="2026/12/10")
    deal["business"] = st.text_area("事業内容", deal.get("business") or "", key=f"{key}:business", height=110)
    return deal


def progress_fields(deal, key):
    """進み具合（ステータス・友井判定・次アクション・期限・メモ）。"""
    c1, c2, c3, c4 = st.columns([2, 1, 2, 2])
    with c1:
        deal["status"] = ui.pick("ステータス", STATUS, deal.get("status") or "初期検討中", f"{key}:status")
    with c2:
        deal["tomoi"] = ui.pick("友井判定", TOMOI, deal.get("tomoi") or "", f"{key}:tomoi",
                                help="友井さんが手で付ける判定です。AIの判定とは別に持ちます。")
    deal["due"] = c3.text_input("期限", deal.get("due") or "", key=f"{key}:due", placeholder="2026/12/20")
    deal["intent_deadline"] = c4.text_input("意向表明期限", deal.get("intent_deadline") or "",
                                            key=f"{key}:intent", placeholder="2026/12/25")
    deal["next_action"] = st.text_input("次アクション", deal.get("next_action") or "", key=f"{key}:next")
    deal["memo"] = st.text_area("初期検討メモ", deal.get("memo") or "", key=f"{key}:memo", height=150)
    c1, c2 = st.columns(2)
    deal["pass_reason"] = c1.text_input("見送り理由", deal.get("pass_reason") or "", key=f"{key}:pass")
    deal["remarks"] = c2.text_input("備考", deal.get("remarks") or "", key=f"{key}:remarks")
    return deal


def growth_fields(deal, key):
    c1, c2 = st.columns([1, 5])
    with c1:
        deal["growth"] = ui.pick("成長性（AI）", [""] + GRADES, deal.get("growth") or "", f"{key}:growth",
                                 help="総合判定には入らない参考の評価です。")
    deal["growth_reason"] = c2.text_input("成長性の根拠", deal.get("growth_reason") or "", key=f"{key}:growth_why")
    return deal


def _number(col, label, value, key, basis=None, help=None):
    v = col.number_input(label, value=None if value is None else float(value), step=1.0, format="%.1f",
                         key=key, placeholder="未確認", help=help)
    if basis:
        col.caption(basis)
    return v


def number_fields(deal, key, basis=None):
    """主な数字5つ（百万円）。空欄は「未確認」で、0 とは別に扱う。"""
    basis = basis or {}
    st.caption("金額は百万円。分からない数字は空欄のままにします（0 を入れると「ゼロ」として計算されます）。")
    cols = st.columns(5)
    for col, (k, bkey, help_) in zip(cols, [
            ("price", "equity_price", "希望譲渡価格（株式価値）"),
            ("ebitda", "ebitda", "直近期の実態EBITDA（調整後）"),
            ("sales", "sales", "直近期の売上（税抜）"),
            ("net_cash", "book_net_cash", "現預金 − 有利子負債"),
            ("wc", "avg_wc", "売上債権＋棚卸−仕入債務 の3期平均")]):
        deal[k] = _number(col, D.LABELS[k], deal.get(k), f"{key}:{k}", basis.get(bkey), help_)
    return deal


def detail_number_fields(deal, key, basis=None):
    """評価の計算に使う細かい数字（3期の推移・BSの内訳・依存度・所在）。"""
    basis = basis or {}
    inputs = dict(deal.get("inputs") or {})
    errors = []
    c = st.columns(3)
    for col, k, ph in zip(c, D.INPUT_SERIES, ["980, 1105, 1240", "72, 88, 95", "34.2, 33.0, 31.5"]):
        txt = col.text_input(D.INPUT_LABELS[k], ui.series_text(inputs.get(k)), key=f"{key}:{k}",
                             placeholder=ph, help="古い期から順に、カンマで区切って入れます。")
        if basis.get(k):
            col.caption(basis[k])
        try:
            vals = ui.parse_series(txt)
        except ValueError:
            errors.append(f"{D.INPUT_LABELS[k]}：数字として読めません（例 {ph}）")
            vals = inputs.get(k)
        if vals is None:
            inputs.pop(k, None)
        else:
            inputs[k] = vals
    for row in (D.INPUT_NUMS[:4], D.INPUT_NUMS[4:]):
        cols = st.columns(4)
        for col, k in zip(cols, row):
            v = _number(col, D.INPUT_LABELS[k], inputs.get(k), f"{key}:{k}", basis.get(k))
            if v is None:
                inputs.pop(k, None)
            else:
                inputs[k] = v
    c1, c2, c3 = st.columns([1, 2, 2])
    with c1:
        pref = ui.pick("事業の所在（都道府県）", [""] + ui.PREFS, inputs.get("prefecture") or "", f"{key}:pref",
                       help="売上の過半がある都道府県。本社の登記地ではありません。")
    area = c2.text_input("所在の根拠", inputs.get("area_note") or "", key=f"{key}:area_note")
    pnote = c3.text_input("価格の条件", inputs.get("price_note") or "", key=f"{key}:price_note")
    for k, v in (("prefecture", pref), ("area_note", area), ("price_note", pnote)):
        if v:
            inputs[k] = v
        else:
            inputs.pop(k, None)
    deal["inputs"] = inputs
    for e in errors:
        st.error(e)
    return deal, errors


def grade_rows(deal, key, items, computed=None):
    """評価・根拠・確認事項の入力欄。computed があれば、数字からの計算結果を横に出す。"""
    grades = dict(deal.get("grades") or {})
    reasons = dict(deal.get("reasons") or {})
    checks = dict(deal.get("checks") or {})
    for n in items:
        c1, c2, c3, c4 = st.columns([3, 1.3, 4, 3], vertical_alignment="bottom")
        c1.markdown(f"**{item_label(n)}**" + ("　:red-badge[Must]" if n in MUST else ""))
        with c2:
            grades[n] = ui.pick("評価", grades_for(n), grades.get(n) or UNKNOWN, f"{key}:g:{n}",
                                label_visibility="collapsed")
        reasons[n] = c3.text_input("根拠", reasons.get(n) or "", key=f"{key}:r:{n}",
                                   label_visibility="collapsed", placeholder="根拠（1行）")
        checks[n] = c4.text_input("確認事項", checks.get(n) or "", key=f"{key}:c:{n}",
                                  label_visibility="collapsed", placeholder="確認事項")
        if computed and n in QUANT:
            g, why = computed["grades"].get(n, UNKNOWN), computed["reasons"].get(n, "")
            if g == UNKNOWN:
                c1.caption(f"数字が足りず計算できません（{why}）")
            elif g != grades[n] and scoring.is_firm(g, why):
                c1.caption(f":orange[数字から計算すると {g}]　{why}")
            elif g != grades[n]:
                c1.caption(f"参考：今ある数字だけで計算すると {g}（未確認の数字があるため下限値）")
    deal["grades"], deal["reasons"], deal["checks"] = grades, reasons, {k: v for k, v in checks.items() if v}
    return deal


def extra_rows(deal, key, user):
    """友井さんの担当外の項目（ほかのメンバーが入力する）。"""
    extra = dict(deal.get("extra") or {})
    for no, name in EXTRA_ITEMS:
        cur = dict(extra.get(no) or {})
        c1, c2, c3 = st.columns([2, 1.3, 6], vertical_alignment="bottom")
        c1.markdown(f"**No.{no} {name}**" if not name.startswith("No.") else f"**{name}**")
        with c2:
            g = ui.pick("評価", [""] + GRADES, cur.get("grade") or "", f"{key}:x:{no}", label_visibility="collapsed")
        note = c3.text_input("コメント", cur.get("note") or "", key=f"{key}:xn:{no}",
                             label_visibility="collapsed", placeholder="コメント")
        if g != (cur.get("grade") or "") or note != (cur.get("note") or ""):
            cur.update({"grade": g, "note": note, "by": user, "at": D.now()})
        if cur.get("grade") or cur.get("note"):
            extra[no] = cur
        else:
            extra.pop(no, None)
    deal["extra"] = extra
    return deal
