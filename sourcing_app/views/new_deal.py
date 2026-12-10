# -*- coding: utf-8 -*-
"""案件登録。概要書をAIに読ませ（または手入力で）、内容を確認・修正してから登録する。"""
import os
import uuid

import pandas as pd
import streamlit as st

import forms
import ui
from core import deals as D
from core import extract, paths, pdfprep, scoring
from core.choices import QUALITATIVE, QUANT, Q_CATEGORIES, Q_PRIORITY, item_label

MAX_TOTAL = 22 * 1024 * 1024
store = ui.store()
st.title("案件登録")

nd = st.session_state.get("nd")

# ── 1. 資料を選ぶ ────────────────────────────────────────
if nd is None:
    st.write("概要書（IM・ノンネームシート）を選んでください。AIが数字と定性項目の下書きを作り、次の画面で確認・修正できます。")
    files = st.file_uploader("概要書（PDF・画像）", type=["pdf", "png", "jpg", "jpeg"],
                             accept_multiple_files=True, key="nd_files")
    hint = st.text_area("AIへの補足（任意）", key="nd_hint", height=80,
                        placeholder="例：仲介の方から口頭で聞いた希望価格は3億円。メールでの流入日は12/8。")
    ok, why = extract.available()
    if not ok:
        st.warning(why + " それまでは手入力で登録できます。")
    c1, c2, _ = st.columns([1.2, 1.2, 4])
    go_ai = c1.button("AIで読み取る", type="primary", disabled=not (ok and files), icon=":material/auto_awesome:")
    go_manual = c2.button("手入力で登録する", icon=":material/edit:")

    if go_ai:
        try:
            payload, notes = [], []
            with st.spinner("AIが概要書を読んでいます（1〜3分ほどかかります）…", show_time=True):
                for f in files:
                    data = f.getvalue()
                    if f.name.lower().endswith(".pdf"):
                        data, note = pdfprep.prepare(data)
                        if note:
                            notes.append(f"{f.name}：{note}")
                    payload.append((f.name, data))
                if sum(len(d) for _, d in payload) > MAX_TOTAL:
                    raise extract.ExtractError("資料の合計が大きすぎます（合計22MBまで）。ファイルを減らして読み取ってください。")
                draft = extract.to_draft(extract.run(payload, hint))
            st.session_state["nd"] = {"id": uuid.uuid4().hex[:8], "draft": draft, "notes": notes, "ai": True,
                                      "files": [(f.name, f.getvalue()) for f in files]}
            st.rerun()
        except (extract.ExtractError, pdfprep.TooLarge) as e:
            st.error(str(e))
    if go_manual:
        st.session_state["nd"] = {"id": uuid.uuid4().hex[:8], "ai": False, "notes": [],
                                  "draft": {"deal": {}, "inputs": {}, "basis": {}, "qual": {}, "checks": {},
                                            "questions": [], "concerns": [], "discrepancies": [],
                                            "other_questions": [], "usage": {}},
                                  "files": [(f.name, f.getvalue()) for f in (files or [])]}
        st.rerun()
    st.stop()

# ── 2. 内容を確認して登録する ────────────────────────────
draft, key = nd["draft"], f"nd{nd['id']}"
if nd["ai"]:
    st.success("AIが読み取りました。内容を確かめて、違うところを直してから登録してください。", icon=":material/auto_awesome:")
for n in nd["notes"]:
    st.info(n)
if draft["discrepancies"]:
    st.warning("**資料の中で食い違っている数字**\n\n" + "\n".join(f"- {x}" for x in draft["discrepancies"]))
if draft["concerns"]:
    with st.expander("AIが挙げた主な懸念", expanded=True):
        st.markdown("\n".join(f"- {x}" for x in draft["concerns"]))

deal = D.blank_deal(D.next_no(store))
deal.update({k: v for k, v in draft["deal"].items() if v not in (None, "")})
deal["inputs"] = dict(draft["inputs"])
deal["inflow_date"] = deal.get("inflow_date") or D.today()
for n, (g, why) in draft["qual"].items():
    deal["grades"][n], deal["reasons"][n] = g, why
deal["checks"] = dict(draft["checks"])

st.subheader("基本情報")
c1, _ = st.columns([1, 5])
deal["no"] = int(c1.number_input("案件No", min_value=1, value=deal["no"], step=1, key=f"{key}:no",
                                 help="案件管理表と同じ番号にそろえます。"))
deal = forms.basic_fields(deal, key)

st.subheader("数字")
deal = forms.number_fields(deal, key, draft["basis"])
with st.expander("評価の計算に使う数字（3期の推移・BSの内訳・依存度・所在）", expanded=True):
    deal, errors = forms.detail_number_fields(deal, key, draft["basis"])

st.subheader("定性6項目（AIの下書き。人が確定します）")
deal = forms.grade_rows(deal, key, QUALITATIVE)
deal = forms.growth_fields(deal, key)

# 数字で決まる7項目と総合判定は、今の判定スクリプトがその場で計算する
qual = {n: [deal["grades"][n], deal["reasons"].get(n, "")] for n in QUALITATIVE}
res = scoring.evaluate(D.scoring_inputs(deal), qual)
st.subheader("判定（数字と定性項目から自動で計算）")
with st.container(border=True):
    m = res["multiples"] or {}
    c = st.columns(5)
    c[0].metric("AI総合判定", res["letter"] or "－")
    c[1].metric("達成率", ui.pct(res["rate"]))
    c[2].metric("倍率①（EV／EBITDA）", ui.times(m.get("m1")))
    c[3].metric("倍率②（承継コスト込み）", ui.times(m.get("m2")))
    c[4].metric("評価が付いた項目", f"{res['judged']}／13")
    st.caption(res["verdict"])
    st.dataframe(pd.DataFrame([{"項目": item_label(n), "評価": res["grades"][n], "根拠": res["reasons"][n]}
                               for n in QUANT]), hide_index=True, width="stretch")

st.subheader("進み具合・メモ")
deal = forms.progress_fields(deal, key)

st.subheader("仲介会社への質問")
q0 = pd.DataFrame(draft["questions"] or [], columns=["category", "question", "purpose", "related", "priority"])
q0 = q0.rename(columns={"category": "分類", "question": "質問（このまま読める文）", "purpose": "何を確かめたいか",
                        "related": "関連項目", "priority": "優先度"})
qdf = st.data_editor(q0, num_rows="dynamic", hide_index=True, width="stretch", key=f"{key}:questions",
                     placeholder="",
                     column_config={
                         "分類": st.column_config.SelectboxColumn(options=Q_CATEGORIES, width=150),
                         "質問（このまま読める文）": st.column_config.TextColumn(width=420),
                         "優先度": st.column_config.SelectboxColumn(options=Q_PRIORITY, width=80),
                         "関連項目": st.column_config.TextColumn(width=90),
                         "何を確かめたいか": st.column_config.TextColumn(width=220)})
if draft["other_questions"]:
    with st.expander("商材・サービスについての、そのほかの質問（質問リストには入れていません）"):
        st.markdown("\n".join(f"- {x}" for x in draft["other_questions"]))

st.divider()
exists = D.get_deal(store, deal["no"]) is not None
if exists:
    st.error(f"No.{deal['no']} はすでに登録されています。別の番号にするか、案件詳細から直してください。")
if not deal["name"].strip():
    st.warning("企業名を入れてください。")
c1, c2, _ = st.columns([1.2, 1.8, 3.4])
if c1.button("この内容で登録する", type="primary", disabled=exists or bool(errors) or not deal["name"].strip()):
    deal = D.recalc_from_numbers(deal)
    stamp = D.now()
    for name, data in nd["files"]:
        safe = paths.safe_name(name)
        with open(os.path.join(paths.files_dir(deal["no"]), safe), "wb") as f:
            f.write(data)
        deal["files"].append({"name": safe, "size": len(data), "at": stamp, "by": ui.user_name()})
    D.save_deal(store, deal, ui.user_name(), note="AIの読み取りから登録" if nd["ai"] else "手入力で登録")
    items = []
    for _, r in qdf.fillna("").iterrows():
        it = D.blank_question(0)
        it.update(category=r["分類"], question=r["質問（このまま読める文）"], purpose=r["何を確かめたいか"],
                  related=r["関連項目"], priority=r["優先度"] or "重要")
        items.append(it)
    D.save_questions(store, deal["no"], items, ui.user_name())
    st.session_state.pop("nd", None)
    ui.open_deal(deal["no"])
if c2.button("やり直す（この下書きを捨てる）"):
    st.session_state.pop("nd", None)
    st.rerun()
