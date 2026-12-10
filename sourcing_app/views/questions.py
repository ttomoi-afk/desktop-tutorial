# -*- coding: utf-8 -*-
"""質問リスト。全案件の質問を横断して見る。行を選ぶと、その案件が開く。"""
import pandas as pd
import streamlit as st

import ui
from core import deals as D
from core.choices import Q_CATEGORIES, Q_OPEN, Q_PRIORITY, Q_STATUS

store = ui.store()
deals = {d["no"]: d for d in D.list_deals(store)}
st.title("質問リスト")

rows = []
for no, items in sorted(D.all_questions(store).items()):
    d = deals.get(no)
    if not d:
        continue
    for it in items:
        rows.append({"案件No": no, "企業名": d.get("name") or "", "仲介会社": d.get("broker") or "",
                     "Q#": it.get("q"), "分類": it.get("category") or "", "質問": it.get("question") or "",
                     "優先度": it.get("priority") or "", "状態": it.get("status") or "",
                     "聞いた日": it.get("asked_at") or "", "回答": it.get("answer") or "",
                     "関連項目": it.get("related") or ""})
if not rows:
    st.info("質問はまだありません。")
    st.stop()
df = pd.DataFrame(rows)
is_open = df["状態"].isin(Q_OPEN)

c = st.columns(4)
c[0].metric("質問の数", len(df))
c[1].metric("未解決", int(is_open.sum()))
c[2].metric("うち必須", int((is_open & (df["優先度"] == "必須")).sum()))
c[3].metric("回答待ち", int((df["状態"] == "回答待ち").sum()))

with st.container(border=True):
    c1, c2, c3, c4 = st.columns([2, 2, 2, 2])
    only_open = c1.toggle("未解決だけ", value=True, key="ql_open")
    f_status = c2.multiselect("状態", Q_STATUS, key="ql_status", placeholder="すべて")
    f_pri = c3.multiselect("優先度", Q_PRIORITY, key="ql_pri", placeholder="すべて")
    f_cat = c4.multiselect("分類", Q_CATEGORIES, key="ql_cat", placeholder="すべて")
    c1, c2 = st.columns([2, 4])
    f_broker = c1.multiselect("仲介会社", sorted(b for b in set(df["仲介会社"]) if b), key="ql_broker", placeholder="すべて")
    word = c2.text_input("検索", placeholder="企業名・質問・回答", key="ql_word")

view = df
if only_open:
    view = view[view["状態"].isin(Q_OPEN)]
for col, vals in (("状態", f_status), ("優先度", f_pri), ("分類", f_cat), ("仲介会社", f_broker)):
    if vals:
        view = view[view[col].isin(vals)]
for w in word.split():
    view = view[(view["企業名"] + " " + view["質問"] + " " + view["回答"]).str.contains(w, case=False, regex=False)]
view = view.assign(_p=view["優先度"].map({"必須": 0, "重要": 1, "確認": 2}).fillna(3)) \
           .sort_values(["案件No", "_p", "Q#"], ascending=[False, True, True]).drop(columns="_p").reset_index(drop=True)

st.caption(f"{len(view)}件を表示（全{len(df)}件）。行の左端をクリックすると、その案件が開きます。")
event = st.dataframe(view, hide_index=True, width="stretch", height=min(640, 38 * (len(view) + 1) + 4),
                     on_select="rerun", selection_mode="single-row", key="ql_table", placeholder="",
                     column_config={"案件No": st.column_config.NumberColumn(width=60),
                                    "Q#": st.column_config.NumberColumn(width=45),
                                    "企業名": st.column_config.TextColumn(width=200),
                                    "質問": st.column_config.TextColumn(width=420),
                                    "回答": st.column_config.TextColumn(width=260)})
picked = event.selection.rows if event and event.selection else []
if picked:
    ui.open_deal(int(view.iloc[picked[0]]["案件No"]))
st.download_button("この一覧をCSVで保存", view.to_csv(index=False).encode("utf-8-sig"),
                   file_name="質問リスト.csv", mime="text/csv")
