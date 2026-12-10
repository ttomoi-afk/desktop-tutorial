# -*- coding: utf-8 -*-
"""ソーシング管理（試作）。起動：streamlit run app.py"""
import streamlit as st

from core import auth

st.set_page_config(page_title="ソーシング管理", page_icon=":material/handshake:", layout="wide")

st.html("<style>.block-container{padding-top:2.6rem;padding-bottom:3rem} h1{font-size:2rem !important;"
        "padding-top:.4rem !important}</style>")

user = auth.require_user()
st.session_state["user"] = user

pages = [
    st.Page("views/deals_list.py", title="案件一覧", icon=":material/table_rows:", default=True),
    st.Page("views/new_deal.py", title="案件登録", icon=":material/upload_file:"),
    st.Page("views/detail.py", title="案件詳細", icon=":material/description:"),
    st.Page("views/questions.py", title="質問リスト", icon=":material/forum:"),
    st.Page("views/settings.py", title="設定", icon=":material/settings:"),
]
nav = st.navigation(pages)

with st.sidebar:
    st.caption(f"ログイン中：{user['name']}")
    if user["mode"] == "google":
        if st.button("ログアウト"):
            st.logout()
    else:
        st.caption("試し運用（ログインなし）")

nav.run()
