# -*- coding: utf-8 -*-
"""試し用の架空の案件（実在の会社・案件ではない）。画面の確認とテストに使う。"""
from . import deals as D

SAMPLES = [
    dict(no=1, name="サンプル清掃サービス株式会社（架空）", business="オフィスビルの日常清掃・定期清掃の一括受託。契約150件、得意先80社。",
         industry="ビルメン・清掃・警備・廃棄物", sector="重点②AI・DXで伸ばせる業種",
         price=300.0, ebitda=70.0, sales=620.0, net_cash=80.0, wc=45.0,
         status="トップ面談", tomoi="A", inflow_date="2026/11/05", broker="サンプル仲介A株式会社",
         broker_contact="山田様", location="東京都千代田区", next_action="トップ面談の日程調整",
         memo="架空のサンプル。3期連続黒字で、価格は目線の範囲内。", growth="△〜◯",
         growth_reason="同業のロールアップとDXでの省人化。採用難が制約。",
         inputs=dict(ebitda_3y=[55.0, 62.0, 70.0], gross_margin_3y=[32.0, 33.5, 34.0], ppe=20.0,
                     inventory=1.0, top_customer_pct=12.0, prefecture="東京都", cash=120.0, debt=40.0),
         qual={"1-1": ["◯", "重点業種②の清掃業に直接該当"], "4": ["△〜◯", "需要は残るが人手不足で競争構造が変わる"],
               "8-1": ["◯", "長期契約が売上の8割"], "8-2": ["◯", "建物の維持に必須"],
               "9": ["△", "後継者不在と記載。裏付けは未確認"], "12": ["△〜◯", "現場責任者に機能が分散"]},
         questions=[("価格・バリュエーション", "希望価格の根拠を教えてください。", "価格の判定", "5", "必須", "回答済", "純資産＋営業権3年分とのこと。"),
                    ("人材・組織", "現場責任者の方は譲渡後も続けていただけますか。", "引継ぎ", "12", "重要", "回答待ち", "")]),
    dict(no=2, name="サンプル介護株式会社（架空）", business="デイサービス5事業所と訪問介護。利用者約400名。",
         industry="介護・福祉", sector="重点①シニア",
         price=450.0, ebitda=60.0, sales=540.0, net_cash=30.0, wc=50.0,
         status="追加情報待ち", tomoi="B", inflow_date="2026/11/12", broker="サンプル仲介B株式会社",
         broker_contact="佐藤様", location="大阪府堺市", next_action="稼働率の月次推移を照会",
         memo="架空のサンプル。価格がやや高い。", growth="△",
         growth_reason="稼働率の改善余地はあるが人員の確保が制約。",
         inputs=dict(ebitda_3y=[58.0, 66.0, 60.0], gross_margin_3y=[31.0, 30.5, 29.0], ppe=140.0,
                     inventory=0.0, top_customer_pct=3.0, prefecture="大阪府", cash=90.0, debt=60.0),
         qual={"1-1": ["◯", "重点業種①シニアに直接該当"], "4": ["◯", "高齢者人口は10年後も増加"],
               "8-1": ["△〜◯", "継続利用が中心だが契約の縛りは弱い"], "8-2": ["◯", "生活必需"],
               "9": ["△", "理由は一般的で裏付け不足"], "12": ["△", "管理者の採用が課題"]},
         questions=[("財務・実態損益", "直近期に利益が下がった理由を教えてください。", "安定黒字か", "2", "必須", "未質問", ""),
                    ("事業モデル・市場", "事業所ごとの稼働率の推移をいただけますか。", "継続性", "8-1", "重要", "未質問", ""),
                    ("法務・許認可", "行政からの指導の履歴はありますか。", "隠れたリスク", "9", "確認", "未質問", "")]),
    dict(no=3, name="サンプル設備保守株式会社（架空）", business="空調・電気設備の保守点検。保守契約600件。",
         industry="建設・工事", sector="重点③エネルギー関連",
         price=250.0, ebitda=85.0, sales=480.0, net_cash=110.0, wc=40.0,
         status="初期検討中", tomoi="", inflow_date="2026/12/01", broker="サンプル仲介A株式会社",
         broker_contact="山田様", location="神奈川県横浜市", next_action="概要書の数字を確認",
         memo="架空のサンプル。", growth="◯", growth_reason="保守契約の積み上げと省エネ改修への展開。",
         inputs=dict(ebitda_3y=[70.0, 78.0, 85.0], gross_margin_3y=[38.0, 39.0, 40.0], ppe=30.0,
                     inventory=5.0, top_customer_pct=8.0, prefecture="神奈川県", cash=150.0, debt=40.0),
         qual={"1-1": ["◯", "重点業種③の設備保守に直接該当"], "4": ["◯", "法定点検の需要"],
               "8-1": ["◯", "保守契約が売上の7割超"], "8-2": ["◯", "法定需要"],
               "9": ["◯", "高齢・後継者不在で業績と整合"], "12": ["△〜◯", "有資格者が複数在籍"]},
         questions=[]),
    dict(no=4, name="サンプル飲食株式会社（架空）", business="居酒屋8店舗を運営。",
         industry="美容・生活サービス", sector="NG業種8カテゴリ",
         price=200.0, ebitda=20.0, sales=700.0, net_cash=-50.0, wc=10.0,
         status="見送り", tomoi="C", inflow_date="2026/10/20", broker="サンプル仲介C株式会社",
         broker_contact="鈴木様", location="福岡県福岡市", pass_reason="NG業種（飲食）。",
         memo="架空のサンプル。", growth="×〜△", growth_reason="流行と立地に左右される。",
         inputs=dict(ebitda_3y=[35.0, -5.0, 20.0], gross_margin_3y=[68.0, 66.0, 67.0], ppe=180.0,
                     inventory=6.0, top_customer_pct=1.0, prefecture="福岡県", cash=30.0, debt=80.0),
         qual={"1-1": ["×", "NG業種❶（飲食）"], "4": ["△", "横ばい"], "8-1": ["×", "来店ごとの売上"],
               "8-2": ["×", "嗜好・流行・立地に左右される"], "9": ["×〜△", "動機が不明確"], "12": ["△", "店長に依存"]},
         questions=[]),
    dict(no=5, name="サンプル物流株式会社（架空）", business="倉庫の運営と企業向けの配送（3PL）。",
         industry="卸売・商社・物流", sector="重点②AI・DXで伸ばせる業種",
         price=None, ebitda=120.0, sales=1500.0, net_cash=None, wc=None,
         status="初期検討中", tomoi="", inflow_date="2026/12/08", broker="サンプル仲介B株式会社",
         broker_contact="佐藤様", location="埼玉県川口市", next_action="希望価格を照会",
         memo="架空のサンプル。価格が未提示。", growth="△〜◯", growth_reason="倉庫の自動化と荷主の拡大。",
         inputs=dict(ebitda_3y=[100.0, 110.0, 120.0], gross_margin_3y=[22.0, 23.0, 24.0],
                     top_customer_pct=28.0, prefecture="埼玉県"),
         qual={"1-1": ["◯", "重点業種②の倉庫業（3PL）"], "4": ["△〜◯", "需要は残る"],
               "8-1": ["△〜◯", "年間契約が中心"], "8-2": ["△〜◯", "定番の業務"],
               "9": ["△", "裏付け不足"], "12": ["△", "社長の営業依存"]},
         questions=[("価格・バリュエーション", "希望価格の目線を教えてください。", "価格の判定", "5", "必須", "未質問", "")]),
]


def load(store, user="サンプル"):
    """架空の案件を入れる。同じNoがすでにあれば上書きしない。戻りは入れた件数。"""
    n = 0
    for s in SAMPLES:
        if D.get_deal(store, s["no"]) is not None:
            continue
        d = D.blank_deal(s["no"])
        for k, v in s.items():
            if k not in ("qual", "questions"):
                d[k] = v
        d["source"] = "sample"
        d["grades"].update({k: v[0] for k, v in s["qual"].items()})
        d["reasons"].update({k: v[1] for k, v in s["qual"].items()})
        d = D.recalc_from_numbers(d)
        D.save_deal(store, d, user, note="サンプルを登録")
        items = []
        for i, (cat, q, purpose, rel, pri, st, ans) in enumerate(s["questions"], 1):
            it = D.blank_question(i)
            it.update(category=cat, question=q, purpose=purpose, related=rel, priority=pri,
                      status=st, answer=ans)
            items.append(it)
        D.save_questions(store, s["no"], items, user)
        n += 1
    return n


def count(store):
    return sum(1 for d in store.list(D.DEALS) if d.get("source") == "sample")


def clear(store):
    """架空の案件と、その質問・履歴を消す。戻りは消した案件の数。"""
    nos = [d["no"] for d in store.list(D.DEALS) if d.get("source") == "sample"]
    for no in nos:
        key = f"{int(no):05d}"
        store.delete(D.DEALS, key)
        store.delete(D.QUESTIONS, key)
    for h in store.list(D.HISTORY):
        if h.get("no") in nos:
            store.delete(D.HISTORY, h["id"])
    return len(nos)
