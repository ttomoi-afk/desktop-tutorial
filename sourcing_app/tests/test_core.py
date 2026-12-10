# -*- coding: utf-8 -*-
"""保管庫・判定・取り込みのテスト。データはすべて架空。"""
import pytest
from openpyxl import Workbook

from core import deals as D
from core import importer, sample, scoring
from core.choices import ORDER, UNKNOWN
from core.store import Conflict, Store


@pytest.fixture
def store(tmp_path):
    return Store(str(tmp_path / "t.db"))


def test_store_roundtrip_and_conflict(store):
    assert store.get("deals", "1") is None
    r1 = store.put("deals", "1", {"a": 1})
    doc = store.get("deals", "1")
    assert doc["a"] == 1 and doc["_rev"] == r1 == 1
    r2 = store.put("deals", "1", {"a": 2}, expect_rev=1)
    assert r2 == 2
    with pytest.raises(Conflict):
        store.put("deals", "1", {"a": 3}, expect_rev=1)      # 古い版で上書きしようとした
    assert store.get("deals", "1")["a"] == 2
    store.delete("deals", "1")
    assert store.count("deals") == 0


def test_evaluate_matches_script_rules():
    inputs = dict(equity_price=300.0, ebitda=70.0, sales=620.0, book_net_cash=80.0, avg_wc=45.0,
                  ebitda_3y=[55.0, 62.0, 70.0], gross_margin_3y=[32.0, 33.5, 34.0], ppe=20.0,
                  inventory=1.0, top_customer_pct=12.0, prefecture="東京都", cash=120.0, debt=40.0)
    qual = {"1-1": ["◯", ""], "4": ["◯", ""], "8-1": ["◯", ""], "8-2": ["◯", ""],
            "9": ["◯", ""], "12": ["◯", ""]}
    res = scoring.evaluate(inputs, qual)
    assert set(res["grades"]) == set(ORDER)
    assert res["grades"]["2"] == "◯"            # 3期連続黒字で増加
    assert res["grades"]["3"] == "◯"            # 粗利率が3期とも30%以上
    assert res["grades"]["11"] == "△〜◯"        # 上位1社12%
    assert res["grades"]["エリア"] == "◯"        # 東京
    m = res["multiples"]
    assert m["real_net_cash"] == pytest.approx(35.0)
    assert m["ev"] == pytest.approx(265.0)
    assert m["m1"] == pytest.approx(265.0 / 70.0)
    assert res["letter"] in ("A", "B")


def test_must_x_forces_c():
    grades = {n: "◯" for n in ORDER}
    grades["1-1"] = "×"
    assert scoring.verdict_of(grades)["letter"] == "C"


def test_missing_numbers_stay_unknown_not_zero():
    res = scoring.evaluate({"ebitda": 50.0, "sales": 400.0}, {})
    assert res["grades"]["5"] == UNKNOWN        # 価格が無いので判定しない
    assert res["multiples"] is None


def test_save_deal_records_history(store):
    d = D.blank_deal(7)
    d.update(name="架空テスト株式会社", status="初期検討中")
    d, changes = D.save_deal(store, d, "tester")
    assert changes and D.history(store, 7)[0]["note"] == "新規登録"
    d["status"] = "トップ面談"
    d["grades"]["1-1"] = "◯"
    d, changes = D.save_deal(store, d, "tester")
    fields = {c["field"] for c in changes}
    assert fields == {"ステータス", "評価 1-1"}
    d2, changes = D.save_deal(store, D.get_deal(store, 7), "tester")
    assert changes == []                         # 変更が無ければ履歴は増えない
    assert len(D.history(store, 7)) == 2
    assert D.next_no(store) == 8


def test_questions_and_send_text(store):
    D.save_deal(store, dict(D.blank_deal(1), name="架空A"), "t")
    items = [dict(D.blank_question(1), question="確認の質問です。", priority="確認"),
             dict(D.blank_question(2), question="必須の質問です。", priority="必須"),
             dict(D.blank_question(3), question="済んだ質問です。", status="回答済"),
             dict(D.blank_question(4), question="   ")]            # 空の質問は捨てる
    saved = D.save_questions(store, 1, items, "t")
    assert [it["q"] for it in saved] == [1, 2, 3]
    assert D.open_count(saved) == 2
    text = D.send_text(D.get_deal(store, 1), saved)
    assert text.index("必須の質問") < text.index("確認の質問")     # 必須が先
    assert "済んだ質問" not in text


def _workbook(path, rows, questions):
    wb = Workbook()
    ws = wb.active
    ws.title = "案件管理"
    heads = ["No", "企業名", "事業内容", "業種", "譲渡価格", "実態EBITDA", "EV/EBITDA\nマルチプル", "売上",
             "★\n1-1", "1-2", "★\n1-3", "★\n2", "3", "4", "★\n5", "8-1", "8-2", "9", "11", "12", "エリア",
             "AI総合判定", "友井判定", "達成率", "ステータス", "次アクション", "流入日", "仲介会社",
             "簿価NetCash", "平均必要\n運転資金", "業種区分"]
    ws.cell(1, 1, "案件管理表")
    for c, h in enumerate(heads, 1):
        ws.cell(7, c, h)
    for r, row in enumerate(rows, 8):
        for c, v in enumerate(row, 1):
            ws.cell(r, c, v)
    wq = wb.create_sheet("質問リスト")
    qh = ["案件\nNo", "企業名", "Q#", "分類", "質問（このまま読める文）", "何を確かめたいか", "関連\n項目",
          "優先度", "回答", "状態"]
    for c, h in enumerate(qh, 1):
        wq.cell(3, c, h)
    for r, row in enumerate(questions, 4):
        for c, v in enumerate(row, 1):
            wq.cell(r, c, v)
    wb.save(path)


def test_import_is_header_based_and_idempotent(store, tmp_path):
    from datetime import datetime
    p = str(tmp_path / "sheet.xlsx")
    g = ["◯", "△", "◯", "◯", "◯", "△〜◯", "△", "◯", "◯", "△", "△〜◯", "△", "◯"]
    rows = [[1, "架空A株式会社", "清掃", "ビルメン・清掃・警備・廃棄物", 300, 70, None, 620, *g,
             None, "A", None, "トップ面談", "面談調整", datetime(2026, 11, 5), "架空仲介", 80, 45,
             "重点②AI・DXで伸ばせる業種"],
            [2, "架空B株式会社", "介護", "介護・福祉", "－", 60, None, 540, *g,
             None, None, None, "初期検討中", "", "2026/11/12", "架空仲介", None, None, "重点①シニア"],
            [3, "【記入例】見本株式会社", "見本", "製造", 100, 20, None, 300, *g,
             None, None, None, "未着手", "", None, "", None, None, "その他"],
            [None, None]]
    qs = [[1, None, 1, "価格・バリュエーション", "価格の根拠は。", "価格", "5", "必須", "", "未質問"],
          [1, None, 2, "人材・組織", "責任者は続けますか。", "引継ぎ", "12", "重要", "はい", "回答済"],
          [9, None, 1, "資料請求", "無い案件の質問。", "", "－", "確認", "", "未質問"]]
    _workbook(p, rows, qs)

    parsed = importer.read_workbook(p)
    assert [d["no"] for d in parsed["deals"]] == [1, 2]      # 記入例の行（No.3）は入れない
    assert any("記入例" in w for w in parsed["warnings"])
    assert set(parsed["questions"]) == {1}                   # 管理表に無い案件の質問は読まない
    a, b = parsed["deals"]
    assert a["price"] == 300.0 and a["inflow_date"] == "2026/11/05" and a["grades"]["1-1"] == "◯"
    assert b["price"] is None                     # 「－」は数字にしない（0にもしない）
    assert a["sector"].startswith("重点②")

    assert importer.plan(store, parsed) == {"new": [1, 2], "updated": [], "same": []}
    c1 = importer.apply(store, parsed, "t")
    assert c1 == {"new": 2, "updated": 0, "same": 0, "questions": 2, "samples_removed": 0}   # 無い案件の質問は入れない
    assert D.get_deal(store, 1)["verdict"]["letter"] in ("A", "B")
    assert D.get_deal(store, 1)["mult"]["m1"] == pytest.approx((300 - 35) / 70)

    # アプリだけの項目を足してから、同じ表をもう一度取り込んでも消えない・増えない
    d = D.get_deal(store, 1)
    d["reasons"]["1-1"] = "アプリで書いた根拠"
    d["extra"]["6"] = {"grade": "◯", "note": "IRR確認済み"}
    D.save_deal(store, d, "t")
    c2 = importer.apply(store, importer.read_workbook(p), "t")
    assert c2["new"] == 0 and c2["updated"] == 0 and c2["same"] == 2
    d = D.get_deal(store, 1)
    assert d["reasons"]["1-1"] == "アプリで書いた根拠" and d["extra"]["6"]["grade"] == "◯"


def test_import_reports_missing_sheet(tmp_path):
    wb = Workbook()
    p = str(tmp_path / "x.xlsx")
    wb.save(p)
    parsed = importer.read_workbook(p)
    assert parsed["deals"] == [] and parsed["warnings"]


def test_sample_loads_once(store):
    assert sample.load(store) == len(sample.SAMPLES)
    assert sample.load(store) == 0
    d = D.get_deal(store, 4)
    assert d["verdict"]["letter"] == "C"          # NG業種
    assert D.get_deal(store, 5)["grades"]["5"] == UNKNOWN   # 価格未提示


def test_login_allowlist_is_exact():
    from core import auth
    doms, mails = ["example.co.jp"], ["guest@partner.example.com"]
    assert auth.allowed("Taro@Example.co.jp", doms, mails)
    assert auth.allowed("guest@partner.example.com", doms, mails)
    assert not auth.allowed("taro@evil-example.co.jp", doms, mails)
    assert not auth.allowed("taro@example.co.jp.evil.com", doms, mails)
    assert not auth.allowed("other@partner.example.com", doms, mails)
    assert not auth.allowed("", doms, mails) and not auth.allowed("a@b@example.co.jp", doms, mails)
    assert not auth.allowed("taro@example.co.jp", [], [])                 # 許可が空なら誰も通さない
    assert auth.is_admin({"mode": "google", "email": "a@x.jp"}, {"admins": []})
    assert not auth.is_admin({"mode": "google", "email": "a@x.jp"}, {"admins": ["b@x.jp"]})


def test_import_replaces_sample_deals(tmp_path):
    from core import sample, importer, deals as D
    from core.store import Store
    store = Store(str(tmp_path / "t.db"))
    assert sample.load(store) == 5 and sample.count(store) == 5
    parsed = {"deals": [dict(D.blank_deal(2), name="取込テスト（架空）", source="sheet")],
              "questions": {}, "warnings": []}
    assert importer.plan(store, parsed)["new"] == [2]
    res = importer.apply(store, parsed, "テスト")
    assert res["samples_removed"] == 5 and res["new"] == 1
    assert [d["no"] for d in D.list_deals(store)] == [2]
    d = D.get_deal(store, 2)
    assert d["name"] == "取込テスト（架空）" and d["inputs"] == {} and D.get_questions(store, 2) == []
    assert all(h["no"] == 2 for h in store.list(D.HISTORY))


def test_history_records_detail_numbers(tmp_path):
    from core import deals as D
    from core.store import Store
    store = Store(str(tmp_path / "t.db"))
    d = D.blank_deal(1); d["name"] = "履歴テスト（架空）"
    d, _ = D.save_deal(store, d, "A")
    d["inputs"] = {"ebitda_3y": [1.0, 2.0, 3.0], "prefecture": "東京都"}
    d["reasons"]["9"] = "後継者不在"
    d, ch = D.save_deal(store, d, "B")
    assert {c["field"] for c in ch} >= {"実態EBITDA（3期）", "事業の所在（都道府県）", "根拠 9"}


def test_uploaded_file_names_are_made_safe():
    from core import paths
    assert paths.safe_name("../../etc/passwd") == "passwd"
    assert paths.safe_name("..") == "file" and paths.safe_name("") == "file"
    assert paths.safe_name("C:\\Users\\a\\概要書.pdf") == "概要書.pdf"
    assert paths.safe_name("_企業概要書_Y社__養殖業.pdf") == "_企業概要書_Y社__養殖業.pdf"
    assert "/" not in paths.safe_name("a/b\x00c.pdf") and "\x00" not in paths.safe_name("a\x00.pdf")


def test_questions_conflict_is_detected(tmp_path):
    import pytest
    from core import deals as D
    from core.store import Store, Conflict
    store = Store(str(tmp_path / "t.db"))
    q = dict(D.blank_question(1), question="質問A")
    D.save_questions(store, 1, [q], "A", expect_rev=0)
    rev = store.get(D.QUESTIONS, "00001")["_rev"]
    D.save_questions(store, 1, [q, dict(D.blank_question(2), question="質問B")], "B", expect_rev=rev)
    with pytest.raises(Conflict):                         # Aさんが古い版のまま保存しようとした
        D.save_questions(store, 1, [q], "A", expect_rev=rev)
    assert len(D.get_questions(store, 1)) == 2
