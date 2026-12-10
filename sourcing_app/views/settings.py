# -*- coding: utf-8 -*-
"""設定。案件管理表の取り込み、判定の基準（見るだけ）、AI・ログインの状態、データの控え。"""
import json

import pandas as pd
import streamlit as st

import ui
from core import auth, extract, importer, paths, sample, scoring
from core import deals as D
from core.choices import INDUSTRIES, SECTORS, STATUS

store = ui.store()
user = ui.user()
admin = auth.is_admin(user)
st.title("設定")

tab_imp, tab_rule, tab_conn, tab_data = st.tabs(["案件管理表の取り込み", "判定の基準", "AI・ログイン", "データ"])

with tab_imp:
    st.markdown("今の**案件管理表（Googleスプレッドシート）はそのまま**使い続けます。このアプリは表を**読むだけ**で、"
                "スプレッドシートには何も書き込みません。")
    st.markdown("1. スプレッドシートで「ファイル → ダウンロード → Microsoft Excel（.xlsx）」\n"
                "2. そのファイルを下で選ぶ\n3. 件数を確かめて「取り込む」")
    st.caption("何度取り込んでも大丈夫です。表にある項目は表の値で上書きし、アプリだけにある項目"
               "（根拠・細かい数字・担当外の評価・資料・履歴）は残します。")
    if not admin:
        st.info("取り込みは管理者だけができます。")
    else:
        up = st.file_uploader("案件管理表（.xlsx）", type=["xlsx"], key="imp_file")
        if up:
            try:
                with st.spinner("表を読んでいます…"):
                    parsed = importer.read_workbook(up)
                    plan = importer.plan(store, parsed)
            except Exception as e:                      # 壊れたファイル・別物のファイル
                st.error(f"このファイルは読めませんでした（{type(e).__name__}）。Excel形式でダウンロードしたものか確かめてください。")
                parsed = None
            if parsed:
                for w in parsed["warnings"]:
                    st.warning(w)
                nq = sum(len(v) for v in parsed["questions"].values())
                c = st.columns(5)
                c[0].metric("表の案件", len(parsed["deals"]))
                c[1].metric("新しく入る", len(plan["new"]))
                c[2].metric("上書きされる", len(plan["updated"]))
                c[3].metric("変わらない", len(plan["same"]))
                c[4].metric("表の質問", nq)
                if plan["updated"]:
                    st.caption("上書きされる案件No：" + "・".join(map(str, plan["updated"][:60])))
                ns = sample.count(store)
                if ns:
                    st.warning(f"試し用の架空の案件が{ns}件入っています。取り込むと、先に架空の案件を消します。")
                if nq:
                    st.caption("質問は、表にある案件の分を表の内容で置き換えます。")
                if st.button("取り込む", type="primary", disabled=not parsed["deals"], key="imp_go"):
                    with st.spinner("取り込んでいます…"):
                        res = importer.apply(store, parsed, user["name"])
                    st.success(f"取り込みました。新規 {res['new']}件、上書き {res['updated']}件、"
                               f"変更なし {res['same']}件、質問 {res['questions']}件。")

with tab_rule:
    st.markdown("判定は、今の初期検討で使っている**判定スクリプトと評価基準（ルーブリック）をそのまま**呼び出しています。"
                "この画面からは変えられません（変えるときは基準そのものを直します）。")
    th = scoring.thresholds()
    st.dataframe(pd.DataFrame([{"項目": k, "今の値": "、".join(map(str, v)) if isinstance(v, (list, tuple)) else str(v)}
                               for k, v in th.items()]), hide_index=True, width="stretch")
    with st.expander("評価基準（ルーブリック）の全文"):
        with open(paths.RUBRIC, encoding="utf-8") as f:
            st.markdown(f.read())
    with st.expander("選択肢（ステータス・業種・業種区分）"):
        st.markdown("**ステータス**　" + "／".join(STATUS))
        st.markdown("**業種**　" + "／".join(INDUSTRIES))
        st.markdown("**業種区分**　" + "／".join(SECTORS))

with tab_conn:
    ok, why = extract.available()
    st.subheader("AI（概要書の読み取り）")
    if ok:
        st.success(f"つながっています。使うモデル：{extract.MODEL}")
    else:
        st.warning(why)
    st.caption("AIがするのは、数字の抜き出し・定性6項目の下書き・質問の下書きまでです。"
               "数字で決まる7項目と総合判定は、判定スクリプトが計算します。")
    st.subheader("ログイン")
    cfg = auth.config()
    if user["mode"] == "google":
        st.success(f"Googleアカウントでログイン中：{user['email']}")
    else:
        st.warning("ログインなしの試し運用です。社外から見える場所には置かないでください。")
    st.markdown(f"- 通す会社のドメイン：{'、'.join(cfg['domains']) or '（未設定）'}\n"
                f"- 個別に通すアドレス：{len(cfg['emails'])}件\n"
                f"- 管理者：{'、'.join(cfg['admins']) or '（未設定＝全員）'}")
    st.subheader("Googleドライブ")
    st.caption("案件フォルダへの自動保存は、まだつないでいません（次の段階）。資料はこのアプリの保存場所に置かれます。")

with tab_data:
    nd, nq, nh = store.count(D.DEALS), sum(len(v) for v in D.all_questions(store).values()), store.count(D.HISTORY)
    c = st.columns(3)
    c[0].metric("案件", nd)
    c[1].metric("質問", nq)
    c[2].metric("変更の記録", nh)
    st.caption(f"保存場所：{paths.data_dir()}")
    if admin:
        dump = {coll: store.list(coll) for coll in (D.DEALS, D.QUESTIONS, D.HISTORY)}
        st.download_button("全データの控えを保存（JSON）", json.dumps(dump, ensure_ascii=False, indent=1).encode("utf-8"),
                           file_name=f"sourcing_backup_{D.today().replace('/', '')}.json", mime="application/json")
        st.subheader("試し用の架空の案件")
        ns = sample.count(store)
        st.caption("画面の動きを確かめるための架空の5件です（実在の会社ではありません）。"
                   + (f"　いま{ns}件入っています。" if ns else ""))
        c1, c2, _ = st.columns([1.3, 1.3, 4])
        if c1.button("架空の案件を入れる", disabled=nd > 0, key="smp_in",
                     help="案件が1件も無いときだけ入れられます。"):
            sample.load(store, user["name"])
            st.rerun()
        if c2.button("架空の案件を消す", disabled=ns == 0, key="smp_out"):
            sample.clear(store)
            st.rerun()
