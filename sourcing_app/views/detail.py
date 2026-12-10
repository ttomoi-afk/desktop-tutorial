# -*- coding: utf-8 -*-
"""案件詳細。概要／数字・評価／質問／所要資金／資料／履歴。"""
import copy
import os

import pandas as pd
import streamlit as st

import forms
import ui
from core import deals as D
from core import extract, paths, scoring
from core.choices import ORDER, QUANT, Q_CATEGORIES, Q_PRIORITY, Q_STATUS, UNKNOWN
from core.store import Conflict

store = ui.store()
deals = D.list_deals(store)
if not deals:
    st.title("案件詳細")
    st.info("まだ案件がありません。")
    st.stop()

nos = [d["no"] for d in deals]
names = {d["no"]: d.get("name") or "" for d in deals}
if "detail_pick" not in st.session_state:
    want = st.query_params.get("no") or st.session_state.get("deal_no")
    try:
        want = int(want)
    except (TypeError, ValueError):
        want = None
    st.session_state["detail_pick"] = want if want in nos else nos[-1]
no = st.selectbox("案件", nos, key="detail_pick", format_func=lambda n: f"No.{n}　{names[n]}",
                  label_visibility="collapsed")
st.session_state["deal_no"] = no
st.query_params["no"] = str(no)

deal = D.get_deal(store, no)
qdoc = store.get(D.QUESTIONS, f"{no:05d}") or {"items": [], "_rev": 0}
items = qdoc.get("items", [])
user = ui.user_name()
key = f"d{no}r{deal['_rev']}"
work = copy.deepcopy(deal)

# ── 見出し ──────────────────────────────────────────────
v, m = deal.get("verdict") or {}, deal.get("mult") or {}
st.title(f"No.{no}　{deal.get('name') or ''}")
tomoi = deal.get("tomoi") or ""
st.markdown(" ".join([ui.letter_badge(v.get("letter")), ui.letter_badge(tomoi, "友井判定"),
                      f":blue-badge[{deal.get('status') or '－'}]",
                      f":gray-badge[{deal.get('industry') or '業種未設定'}]"])
            + (f"　AIと友井判定が違います" if v.get("letter") and tomoi and v["letter"] != tomoi else ""))
c = st.columns(7)
c[0].metric("達成率", ui.pct(v.get("rate")))
c[1].metric("譲渡価格", ui.num(deal.get("price"), 0))
c[2].metric("実態EBITDA", ui.num(deal.get("ebitda"), 0))
c[3].metric("倍率①", ui.times(m.get("m1")))
c[4].metric("倍率②", ui.times(m.get("m2")))
c[5].metric("売上", ui.num(deal.get("sales"), 0))
c[6].metric("未解決の質問", D.open_count(items))
st.caption(f"金額は百万円。最終更新 {deal.get('updated_at', '')}（{deal.get('updated_by', '')}）")
save_slot = st.container()

tab_sum, tab_eval, tab_q, tab_cash, tab_files, tab_hist = st.tabs(
    ["概要", "数字・評価", f"質問（未解決 {D.open_count(items)}）", "所要資金", "資料", "履歴"], key="detail_tabs")

# ── 概要 ────────────────────────────────────────────────
with tab_sum:
    work = forms.progress_fields(work, key)
    st.divider()
    work = forms.basic_fields(work, key)
    work = forms.growth_fields(work, key)
    work["docs_note"] = st.text_input("資料保管先／IM", work.get("docs_note") or "", key=f"{key}:docs")

# ── 数字・評価 ──────────────────────────────────────────
with tab_eval:
    st.subheader("数字")
    work = forms.number_fields(work, key, deal.get("basis"))
    with st.expander("評価の計算に使う数字（3期の推移・BSの内訳・依存度・所在）",
                     expanded=bool(deal.get("inputs"))):
        work, errors = forms.detail_number_fields(work, key, deal.get("basis"))

    qual = {n: [work["grades"].get(n, UNKNOWN), work["reasons"].get(n, "")] for n in ORDER}
    computed = scoring.evaluate(D.scoring_inputs(work), qual)

    def align(prefix, comp):
        """数字で決まる項目を、計算できたものだけ計算結果にそろえる。"""
        for n in QUANT:
            if scoring.is_firm(comp["grades"].get(n, UNKNOWN), comp["reasons"].get(n, "")):
                st.session_state[f"{prefix}:g:{n}"] = comp["grades"][n]
                st.session_state[f"{prefix}:r:{n}"] = comp["reasons"][n]

    st.subheader("評価（13項目）")
    differs = [n for n in QUANT if computed["grades"].get(n, UNKNOWN) != work["grades"].get(n)
               and scoring.is_firm(computed["grades"].get(n, UNKNOWN), computed["reasons"].get(n, ""))]
    c1, c2 = st.columns([2.6, 4.4], vertical_alignment="center")
    c1.button("数字で決まる項目を計算結果にそろえる", on_click=align, args=(key, computed),
              disabled=not differs, key=f"{key}:align")
    c2.caption("数字を直したあとに押すと、数字で決まる項目（1-2・1-3・2・3・5・11・エリア）のうち、"
               "数字がそろって計算できたものを計算結果に付け直します。"
               + (f"　いま計算結果と違う項目：{'・'.join(differs)}" if differs else "　いまは計算結果と一致しています。"))
    work = forms.grade_rows(work, key, ORDER, computed)
    with st.expander("ほかのメンバーの担当項目（No.6・7・10・13〜15）", expanded=bool(deal.get("extra"))):
        st.caption("総合判定には入りません。担当の方が評価とコメントを残す欄です。")
        work = forms.extra_rows(work, key, user)

# ── 保存（見出しのすぐ下に出す） ────────────────────────
work = D.refresh(work)
changes = D.diff(deal, work)
with save_slot:
    if changes:
        nv = work["verdict"]
        c1, c2 = st.columns([1.2, 6], vertical_alignment="center")
        do_save = c1.button("変更を保存", type="primary", key=f"{key}:save", disabled=bool(errors))
        c2.markdown(f"**未保存の変更 {len(changes)}件**：" + "、".join(ch["field"] for ch in changes[:8])
                    + ("…" if len(changes) > 8 else "")
                    + (f"　→ 保存するとAI判定は **{nv['letter'] or '－'}**（達成率 {ui.pct(nv['rate'])}）"
                       if (nv["letter"], nv["rate"]) != (v.get("letter"), v.get("rate")) else ""))
        if do_save:
            try:
                D.save_deal(store, work, user)
                st.toast("保存しました。")
                st.rerun()
            except Conflict:
                st.error("ほかの人が先にこの案件を保存しました。画面を読み込み直してから、もう一度直してください。")

# ── 質問 ────────────────────────────────────────────────
Q_COLS = {"q": "Q#", "category": "分類", "question": "質問（このまま読める文）", "purpose": "何を確かめたいか",
          "related": "関連項目", "priority": "優先度", "status": "状態", "asked_at": "聞いた日",
          "answer": "回答", "answered_at": "回答日", "moved": "回答で動く評価"}
with tab_q:
    qkey = f"q{no}r{qdoc['_rev']}"
    q0 = pd.DataFrame(items, columns=list(Q_COLS)).rename(columns=Q_COLS)
    st.caption("行を足す・消す・書き換えるができます。回答を入れたら「状態」を直して保存してください。")
    qdf = st.data_editor(
        q0, num_rows="dynamic", hide_index=True, width="stretch", key=f"{qkey}:editor", placeholder="",
        column_config={
            "Q#": st.column_config.NumberColumn(disabled=True, width=50),
            "分類": st.column_config.SelectboxColumn(options=Q_CATEGORIES, width=140),
            "質問（このまま読める文）": st.column_config.TextColumn(width=300),
            "優先度": st.column_config.SelectboxColumn(options=Q_PRIORITY, width=70),
            "状態": st.column_config.SelectboxColumn(options=Q_STATUS, width=120),
            "関連項目": st.column_config.TextColumn(width=80),
            "何を確かめたいか": st.column_config.TextColumn(width=160),
            "回答で動く評価": st.column_config.TextColumn(width=220),
            "聞いた日": st.column_config.TextColumn(width=95), "回答日": st.column_config.TextColumn(width=95),
            "回答": st.column_config.TextColumn(width=260)},
        column_order=["Q#", "優先度", "状態", "分類", "質問（このまま読める文）", "回答", "聞いた日", "回答日",
                      "何を確かめたいか", "関連項目", "回答で動く評価"])

    def edited_items():
        back = {v: k for k, v in Q_COLS.items()}
        out = []
        for _, r in qdf.iterrows():
            it = {back[col]: ("" if pd.isna(val) else val) for col, val in r.items()}
            it.pop("q", None)
            it["status"] = it.get("status") or "未質問"
            it["priority"] = it.get("priority") or "重要"
            out.append(it)
        return out

    new_items = edited_items()
    dirty = [{k: v for k, v in it.items() if k != "q"} for it in items] != \
            [{k: it.get(k, "") for k in D.Q_FIELDS if k != "q"} for it in new_items if it.get("question")]
    c1, c2, _ = st.columns([1.2, 3.6, 2])
    if c1.button("質問を保存", type="primary", disabled=not dirty, key=f"{qkey}:save"):
        try:
            D.save_questions(store, no, new_items, user, expect_rev=qdoc["_rev"])
            st.toast("質問を保存しました。")
            st.rerun()
        except Conflict:
            st.error("ほかの人が先にこの案件の質問を保存しました。画面を読み込み直してから、もう一度直してください。")
    todo = [it for it in new_items if it.get("status") == "未質問" and it.get("question")]
    if c2.button(f"未質問の{len(todo)}件を「回答待ち」にする（聞いた日＝今日）", disabled=not todo, key=f"{qkey}:sent"):
        for it in new_items:
            if it.get("status") == "未質問" and it.get("question"):
                it["status"], it["asked_at"] = "回答待ち", D.today()
        try:
            D.save_questions(store, no, new_items, user, expect_rev=qdoc["_rev"])
            st.rerun()
        except Conflict:
            st.error("ほかの人が先にこの案件の質問を保存しました。画面を読み込み直してください。")

    st.subheader("仲介会社に送る文面")
    text = D.send_text(deal, [it for it in new_items if it.get("question")])
    if any(it.get("status") in ("未質問", "追加確認が必要") for it in new_items if it.get("question")):
        st.code(text, language=None, wrap_lines=True)
        st.caption("まだ聞いていない質問と、追加確認が必要な質問だけを、必須のものから並べています。")
    else:
        st.caption("いま送る質問はありません。")

    st.subheader("回答を踏まえた見直し（AI）")
    ok, why = extract.available()
    answered = sum(1 for it in items if (it.get("answer") or "").strip())
    st.caption(f"回答が入っている質問：{answered}件。AIが回答を読み、評価と数字の見直し案を作ります。反映する前に内容を確認できます。")
    if not ok:
        st.caption(why)
    pkey = f"proposal:{no}"
    if st.button("見直し案を作る", disabled=not (ok and answered) or dirty or bool(changes), key=f"{qkey}:re",
                 help="質問と案件の変更を保存してから押してください。"):
        try:
            with st.spinner("AIが回答を読んでいます…", show_time=True):
                st.session_state[pkey] = extract.reassess(deal, items)
        except extract.ExtractError as e:
            st.error(str(e))
    prop = st.session_state.get(pkey)
    if prop:
        with st.container(border=True):
            st.markdown(f"**見直し案**　{prop.get('comment', '')}")
            proposed = extract.apply_reassess(deal, prop)
            pch = D.diff(deal, proposed)
            if pch:
                st.dataframe(pd.DataFrame([{"項目": ch["field"], "今": ui.show(ch["old"]), "見直し後": ui.show(ch["new"])}
                                           for ch in pch]), hide_index=True, width="stretch")
                pv = proposed["verdict"]
                st.caption(f"反映するとAI判定は {pv['letter'] or '－'}（達成率 {ui.pct(pv['rate'])}）になります。")
            else:
                st.caption("評価・数字の変更はありません。")
            if prop.get("followups"):
                st.markdown("**追加で聞きたいこと**\n" + "\n".join(f"- {x}" for x in prop["followups"]))
            c1, c2, _ = st.columns([1.4, 1.2, 4])
            if c1.button("この案を反映して保存", type="primary", disabled=not pch, key=f"{qkey}:apply"):
                try:
                    D.save_deal(store, proposed, user, note="回答を踏まえた見直し（AI案を確認して反映）")
                    st.session_state.pop(pkey, None)
                    st.rerun()
                except Conflict:
                    st.error("ほかの人が先にこの案件を保存しました。読み込み直してください。")
            if c2.button("案を捨てる", key=f"{qkey}:drop"):
                st.session_state.pop(pkey, None)
                st.rerun()

# ── 所要資金 ────────────────────────────────────────────
with tab_cash:
    ladder = scoring.cash_ladder(D.scoring_inputs(deal))
    if not ladder:
        st.info("譲渡価格が入っていないので、所要資金は計算できません。")
    else:
        led = ladder["summary"]
        c = st.columns(3)
        c[0].metric("譲渡日に用意する額", ui.num(led.get("gross"), 0))
        c[1].metric("ネット所要資金", ui.num(led.get("net"), 0))
        c[2].metric("TE自己資金拠出額", ui.num(led.get("te"), 0))
        st.table(pd.DataFrame([{"項目": lbl, "金額（百万円）": ui.num(val, 0), "メモ": note}
                               for lbl, val, note in ladder["rows"]]).set_index("項目"))
        if led.get("missing"):
            st.warning("未確認の項目があるため、下限の数字です：" + "、".join(led["missing"]))
        for n in led.get("notes") or []:
            st.caption("・" + n)
        st.caption("現預金と有利子負債は「数字・評価」の内訳に入れます。買収借入を入れるとTE自己資金拠出額が下がります。")

# ── 資料 ────────────────────────────────────────────────
with tab_files:
    fdir = paths.files_dir(no)
    names_on_disk = sorted(os.listdir(fdir))
    meta = {f["name"]: f for f in deal.get("files") or []}
    if not names_on_disk:
        st.caption("このアプリに保存された資料はまだありません。")
    for fn in names_on_disk:
        path = os.path.join(fdir, fn)
        c1, c2 = st.columns([5, 1], vertical_alignment="center")
        info = meta.get(fn, {})
        c1.markdown(f"**{fn}**　{os.path.getsize(path) / 1e6:.1f}MB　{info.get('at', '')} {info.get('by', '')}")
        with open(path, "rb") as f:
            c2.download_button("開く／保存", f.read(), file_name=fn, key=f"dl:{no}:{fn}")
    up = st.file_uploader("資料を追加", accept_multiple_files=True, key=f"{key}:up")
    if st.button("追加する", disabled=not up or bool(changes), key=f"{key}:upgo",
                 help="案件の変更を保存してから追加してください。"):
        fresh = D.get_deal(store, no)
        for f in up:
            safe = paths.safe_name(f.name)
            with open(os.path.join(fdir, safe), "wb") as out:
                out.write(f.getvalue())
            fresh["files"] = [x for x in fresh.get("files") or [] if x["name"] != safe]
            fresh["files"].append({"name": safe, "size": f.size, "at": D.now(), "by": user})
        D.save_deal(store, fresh, user, note="資料を追加")
        st.rerun()
    if deal.get("docs_note"):
        st.caption(f"資料保管先／IM：{deal['docs_note']}")
    st.caption("Googleドライブの案件フォルダへの自動保存は、まだつないでいません（次の段階）。")

# ── 履歴 ────────────────────────────────────────────────
with tab_hist:
    hist = D.history(store, no)
    if not hist:
        st.caption("変更の記録はまだありません。")
    rows = [{"日時": h["at"], "変更した人": h["by"], "メモ": h.get("note", ""), "項目": ch["field"],
             "変更前": ui.show(ch["old"]), "変更後": ui.show(ch["new"])} for h in hist for ch in h["changes"]]
    if rows:
        st.dataframe(pd.DataFrame(rows), hide_index=True, width="stretch")
