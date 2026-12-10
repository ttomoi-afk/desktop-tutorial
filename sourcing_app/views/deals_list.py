# -*- coding: utf-8 -*-
"""案件一覧。並べ替え・絞り込みをして、行を選ぶと案件詳細が開く。"""
import pandas as pd
import streamlit as st

import ui
from core import deals as D
from core.choices import INDUSTRIES, STATUS

CLOSED = {"見送り", "先方都合で終了"}
SORTS = ["流入順（新しい順）", "AI判定順（A→C）", "業種別", "売上規模（大きい順）", "No順"]

store = ui.store()
deals = D.list_deals(store)
qs = D.all_questions(store)

st.title("案件一覧")
if not deals:
    st.info("まだ案件がありません。「案件登録」から概要書を登録するか、「設定」で案件管理表を取り込んでください。")
    st.stop()

rows = []
for d in deals:
    v, m = d.get("verdict") or {}, d.get("mult") or {}
    letter, tomoi = v.get("letter") or "", d.get("tomoi") or ""
    rows.append({
        "No": d["no"], "企業名": d.get("name") or "", "業種": d.get("industry") or "",
        "AI判定": letter, "達成率": None if v.get("rate") is None else round(v["rate"] * 100),
        "友井判定": tomoi, "判定の差": "あり" if letter and tomoi and letter != tomoi else "",
        "ステータス": d.get("status") or "", "譲渡価格": d.get("price"), "EBITDA": d.get("ebitda"),
        "倍率①": m.get("m1"), "売上": d.get("sales"),
        "未解決の質問": D.open_count(qs.get(d["no"], [])),
        "流入日": d.get("inflow_date") or "", "仲介会社": d.get("broker") or "",
        "次アクション": d.get("next_action") or "", "_text": " ".join(str(d.get(k) or "") for k in
                                                                ("name", "business", "broker", "location", "memo")),
    })
df = pd.DataFrame(rows)

active = df[~df["ステータス"].isin(CLOSED)]
c = st.columns(6)
c[0].metric("案件数", len(df))
c[1].metric("進行中", len(active))
for col, letter in zip(c[2:5], "ABC"):
    col.metric(f"AI判定 {letter}", int((df["AI判定"] == letter).sum()))
c[5].metric("未解決の質問", int(df["未解決の質問"].sum()))

with st.container(border=True):
    c1, c2, c3 = st.columns([3, 2, 2])
    word = c1.text_input("検索", placeholder="企業名・事業内容・仲介会社・所在地・メモ", key="list_word")
    sort = c2.selectbox("並び順", SORTS, key="list_sort")
    hide_closed = c3.toggle("見送り・終了を除く", value=False, key="list_hide_closed")
    c1, c2, c3, c4 = st.columns(4)
    f_letter = c1.multiselect("AI判定", ["A", "B", "C"], key="list_letter", placeholder="すべて")
    f_status = c2.multiselect("ステータス", [s for s in STATUS if s in set(df["ステータス"])], key="list_status", placeholder="すべて")
    f_ind = c3.multiselect("業種", [i for i in INDUSTRIES if i in set(df["業種"])], key="list_ind", placeholder="すべて")
    f_broker = c4.multiselect("仲介会社", sorted(b for b in set(df["仲介会社"]) if b), key="list_broker", placeholder="すべて")

view = df
if word.strip():
    for w in word.split():
        view = view[view["_text"].str.contains(w, case=False, regex=False)]
if hide_closed:
    view = view[~view["ステータス"].isin(CLOSED)]
if f_letter:
    view = view[view["AI判定"].isin(f_letter)]
if f_status:
    view = view[view["ステータス"].isin(f_status)]
if f_ind:
    view = view[view["業種"].isin(f_ind)]
if f_broker:
    view = view[view["仲介会社"].isin(f_broker)]

rank = view["AI判定"].map({"A": 0, "B": 1, "C": 2}).fillna(3)
if sort == SORTS[0]:
    view = view.sort_values(["流入日", "No"], ascending=[False, False])
elif sort == SORTS[1]:
    view = view.assign(_r=rank).sort_values(["_r", "達成率", "No"], ascending=[True, False, False])
elif sort == SORTS[2]:
    view = view.assign(_r=rank, _i=view["業種"].replace("", "～")).sort_values(
        ["_i", "_r", "達成率"], ascending=[True, True, False])
elif sort == SORTS[3]:
    view = view.sort_values(["売上", "No"], ascending=[False, True], na_position="last")
else:
    view = view.sort_values("No")
view = view.drop(columns=[c for c in ("_text", "_r", "_i") if c in view.columns]).reset_index(drop=True)

st.caption(f"{len(view)}件を表示（全{len(df)}件）。行の左端をクリックすると、その案件が開きます。")
shown = view.style.format({"譲渡価格": "{:,.0f}", "EBITDA": "{:,.0f}", "売上": "{:,.0f}", "倍率①": "{:.1f}",
                           "達成率": "{:.0f}%"}, na_rep="－")
event = st.dataframe(
    shown, hide_index=True, width="stretch", height=min(640, 38 * (len(view) + 1) + 4),
    on_select="rerun", selection_mode="single-row", key="list_table", placeholder="－",
    column_config={
        "No": st.column_config.NumberColumn(width=50),
        "企業名": st.column_config.TextColumn(width=230),
        "達成率": st.column_config.NumberColumn(width=70),
        "AI判定": st.column_config.TextColumn(width=60),
        "友井判定": st.column_config.TextColumn(width=70),
        "判定の差": st.column_config.TextColumn(width=70, help="AI判定と友井判定が違う案件に「あり」が付きます。"),
        "譲渡価格": st.column_config.NumberColumn(help="百万円"),
        "EBITDA": st.column_config.NumberColumn(help="実態EBITDA（百万円）"),
        "倍率①": st.column_config.NumberColumn(help="TE定義のEV／EBITDA（承継コスト込みは詳細に）"),
        "売上": st.column_config.NumberColumn(help="百万円"),
        "未解決の質問": st.column_config.NumberColumn(width=90),
    })
picked = event.selection.rows if event and event.selection else []
if picked:
    ui.open_deal(int(view.iloc[picked[0]]["No"]))

st.download_button("この一覧をCSVで保存", view.to_csv(index=False).encode("utf-8-sig"),
                   file_name="案件一覧.csv", mime="text/csv")
