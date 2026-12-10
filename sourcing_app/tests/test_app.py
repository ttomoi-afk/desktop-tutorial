# -*- coding: utf-8 -*-
"""画面の煙テスト。架空の案件を入れて各画面を開き、例外が出ないことと主な表示を確かめる。"""
import os

import pytest
from streamlit.testing.v1 import AppTest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


@pytest.fixture
def env(tmp_path, monkeypatch):
    monkeypatch.setenv("SOURCING_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("SOURCING_DEV_LOGIN", "1")
    monkeypatch.setenv("SOURCING_DEV_USER", "テスト")
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_AUTH_TOKEN", raising=False)
    monkeypatch.chdir(ROOT)
    from core import paths, sample
    from core.store import Store
    store = Store(paths.db_path())
    sample.load(store)
    return store


def app():
    return AppTest.from_file(os.path.join(ROOT, "app.py"), default_timeout=60)


def test_list_opens(env):
    at = app().run()
    assert not at.exception, at.exception
    assert at.title[0].value == "案件一覧"
    assert {m.label: m.value for m in at.metric}["案件数"] == "5"


def _btn(at, label):
    return next(b for b in at.button if b.label.startswith(label))


def test_detail_edit_saves_with_history(env):
    from core import deals as D
    at = app()
    at.session_state["deal_no"] = 1
    at.run()
    at.switch_page("views/detail.py").run()
    assert not at.exception, at.exception
    assert at.title[0].value.startswith("No.1")
    key = f"d1r{D.get_deal(env, 1)['_rev']}"
    at.text_input(key=f"{key}:next").set_value("意向表明の準備").run()
    assert not at.exception, at.exception
    _btn(at, "変更を保存").click().run()
    assert not at.exception, at.exception
    d = D.get_deal(env, 1)
    assert d["next_action"] == "意向表明の準備"
    h = D.history(env, 1)[0]
    assert h["by"] == "テスト" and [c["field"] for c in h["changes"]] == ["次アクション"]


def test_detail_price_change_realigns_grade(env):
    from core import deals as D
    before = D.get_deal(env, 1)
    at = app()
    at.session_state["deal_no"] = 1
    at.run()
    at.switch_page("views/detail.py").run()
    key = f"d1r{before['_rev']}"
    at.number_input(key=f"{key}:price").set_value(900.0).run()      # 価格を3倍にする
    assert not at.exception, at.exception
    _btn(at, "数字で決まる項目を計算結果にそろえる").click().run()
    _btn(at, "変更を保存").click().run()
    assert not at.exception, at.exception
    after = D.get_deal(env, 1)
    assert after["price"] == 900.0 and after["mult"]["m1"] > before["mult"]["m1"]
    assert after["grades"]["5"] != before["grades"]["5"]
    assert after["grades"]["1-1"] == before["grades"]["1-1"]             # 定性項目は触らない


def test_manual_registration(env):
    from core import deals as D
    at = app().run()
    at.switch_page("views/new_deal.py").run()
    assert not at.exception, at.exception
    assert _btn(at, "AIで読み取る").disabled                              # AIの接続が無い
    _btn(at, "手入力で登録する").click().run()
    assert not at.exception, at.exception
    key = "nd" + at.session_state["nd"]["id"]
    assert at.number_input(key=f"{key}:no").value == 6
    at.text_input(key=f"{key}:name").set_value("手入力テスト株式会社（架空）")
    at.number_input(key=f"{key}:price").set_value(200.0)
    at.number_input(key=f"{key}:ebitda").set_value(50.0)
    at.number_input(key=f"{key}:net_cash").set_value(20.0)
    at.number_input(key=f"{key}:wc").set_value(10.0)
    at.text_input(key=f"{key}:ebitda_3y").set_value("40, 45, 50")
    at.selectbox(key=f"{key}:pref").set_value("大阪府")
    at.selectbox(key=f"{key}:g:1-1").set_value("◯")
    at.run()
    assert not at.exception, at.exception
    _btn(at, "この内容で登録する").click().run()
    assert not at.exception, at.exception
    d = D.get_deal(env, 6)
    assert d["name"] == "手入力テスト株式会社（架空）" and d["price"] == 200.0
    assert d["grades"]["2"] == "◯" and d["grades"]["エリア"] == "◯" and d["grades"]["1-1"] == "◯"
    assert d["grades"]["5"] != "－" and d["grades"]["3"] == "－"          # 粗利率は未入力のまま
    assert d["mult"]["m1"] == pytest.approx((200 - (20 - 10)) / 50)
    assert "nd" not in at.session_state


def test_questions_and_settings_open(env):
    at = app().run()
    at.switch_page("views/questions.py").run()
    assert not at.exception, at.exception
    m = {x.label: x.value for x in at.metric}
    assert m["質問の数"] == "6" and m["未解決"] == "5" and m["うち必須"] == "2"
    at.switch_page("views/settings.py").run()
    assert not at.exception, at.exception
    assert at.title[0].value == "設定"


def test_login_is_required_by_default(env, monkeypatch):
    monkeypatch.delenv("SOURCING_DEV_LOGIN")
    at = app().run()
    assert not at.exception, at.exception
    assert any("ログインの設定" in e.value for e in at.error)
    assert not at.metric and not at.dataframe                            # 中身は何も出さない


def test_ai_reading_flows_into_review_and_registration(env, monkeypatch):
    """AIは模擬の応答。読み取り → 確認画面に下書きが入る → 直して登録、までを通す。"""
    import io
    from PIL import Image
    from core import deals as D, extract
    from test_extract import RESULT
    seen = {}

    def fake_run(files, hint="", client=None):
        seen["files"], seen["hint"] = [(n, len(b)) for n, b in files], hint
        return dict(RESULT, _usage={"input": 1, "output": 2, "model": "m"})

    monkeypatch.setattr(extract, "available", lambda: (True, ""))
    monkeypatch.setattr(extract, "run", fake_run)
    buf = io.BytesIO()
    Image.new("RGB", (300, 400), "white").save(buf, "PDF")

    at = app().run()
    at.switch_page("views/new_deal.py").run()
    at.file_uploader[0].upload("概要書（架空）.pdf", buf.getvalue(), "application/pdf").run()
    at.text_area(key="nd_hint").set_value("NNでは約80").run()
    _btn(at, "AIで読み取る").click().run()
    assert not at.exception, at.exception
    assert seen["files"][0][0] == "概要書（架空）.pdf" and seen["hint"] == "NNでは約80"
    key = "nd" + at.session_state["nd"]["id"]
    assert at.text_input(key=f"{key}:name").value == "架空テスト清掃株式会社"
    assert at.number_input(key=f"{key}:price").value is None             # 価格は未提示のまま
    assert at.number_input(key=f"{key}:ebitda").value == 70.0
    assert at.text_input(key=f"{key}:ebitda_3y").value == "55, 62, 70"
    assert at.selectbox(key=f"{key}:g:9").value == "－"
    assert {m.label: m.value for m in at.metric}["AI総合判定"] in ("A", "B", "C", "－")
    at.number_input(key=f"{key}:price").set_value(250.0)                  # 人が直す
    at.selectbox(key=f"{key}:g:9").set_value("△").run()
    _btn(at, "この内容で登録する").click().run()
    assert not at.exception, at.exception
    d = D.get_deal(env, 6)
    assert d["name"] == "架空テスト清掃株式会社" and d["price"] == 250.0 and d["grades"]["9"] == "△"
    assert d["grades"]["5"] != "－" and d["grades"]["2"] == "◯" and d["checks"]["9"] == "売却理由を確認"
    assert d["basis"]["ebitda"] == "p11 調整後" if "basis" in d else True
    assert [f["name"] for f in d["files"]] == ["概要書（架空）.pdf"]
    from core import paths
    assert os.path.exists(os.path.join(paths.files_dir(6), "概要書（架空）.pdf"))
    qs = D.get_questions(env, 6)
    assert len(qs) == 1 and qs[0]["priority"] == "必須" and qs[0]["status"] == "未質問"
    assert D.history(env, 6)[0]["note"] == "AIの読み取りから登録"


def test_questions_mark_sent_and_reassess(env, monkeypatch):
    from core import deals as D, extract
    monkeypatch.setattr(extract, "available", lambda: (True, ""))
    monkeypatch.setattr(extract, "reassess", lambda deal, items, client=None: {
        "changes": [{"item": "9", "grade": "△〜◯", "reason": "Q1の回答で理由が具体化"}],
        "figures": [], "series": [], "comment": "売却理由の裏付けが取れた。", "followups": ["追加の質問です。"]})
    at = app()
    at.session_state["deal_no"] = 2
    at.run()
    at.switch_page("views/detail.py").run()
    _btn(at, "未質問の3件を").click().run()
    assert not at.exception, at.exception
    qs = D.get_questions(env, 2)
    assert [q["status"] for q in qs] == ["回答待ち"] * 3 and all(q["asked_at"] == D.today() for q in qs)
    qs[0].update(answer="一時的な修繕費が原因とのこと。", status="回答済")
    D.save_questions(env, 2, qs, "テスト")
    at.run()
    _btn(at, "見直し案を作る").click().run()
    assert not at.exception, at.exception
    _btn(at, "この案を反映して保存").click().run()
    assert not at.exception, at.exception
    d = D.get_deal(env, 2)
    assert d["grades"]["9"] == "△〜◯" and d["reasons"]["9"] == "Q1の回答で理由が具体化"
    assert D.history(env, 2)[0]["note"].startswith("回答を踏まえた見直し")


def test_sheet_import_from_settings(env, tmp_path):
    """ひな型と同じ見出しの表を作って取り込み、架空の案件が置き換わることを確かめる。"""
    from openpyxl import Workbook
    from core import deals as D
    wb = Workbook()
    ws = wb.active
    ws.title = "案件管理"
    heads = ["No", "企業名", "ステータス", "業種", "譲渡価格", "実態EBITDA", "簿価NetCash", "平均必要運転資金",
             "★1-1", "5", "友井判定"]
    ws.append(heads)
    ws.append([1, "取込テスト（架空）", "初期検討中", "製造", 300, 60, 50, 20, "◯", "△", "B"])
    wq = wb.create_sheet("質問リスト")
    wq.append(["案件No", "Q#", "分類", "質問（このまま読める文）", "優先度", "状態"])
    wq.append([1, 1, "価格・バリュエーション", "価格の根拠を教えてください。", "必須", "未質問"])
    p = tmp_path / "sheet.xlsx"
    wb.save(p)

    at = app().run()
    at.switch_page("views/settings.py").run()
    at.file_uploader[0].upload("sheet.xlsx", p.read_bytes()).run()
    assert not at.exception, at.exception
    m = {x.label: x.value for x in at.metric}
    assert m["表の案件"] == "1" and m["新しく入る"] == "1" and m["表の質問"] == "1"
    _btn(at, "取り込む").click().run()
    assert not at.exception, at.exception
    assert [d["no"] for d in D.list_deals(env)] == [1]
    d = D.get_deal(env, 1)
    assert d["name"] == "取込テスト（架空）" and d["tomoi"] == "B" and d["grades"]["5"] == "△"
    assert d["verdict"]["letter"] in ("A", "B", "C") and d["mult"]["m1"] == pytest.approx((300 - 30) / 60)
    assert len(D.get_questions(env, 1)) == 1


def test_partial_numbers_do_not_override_sheet_grade(env):
    """表から取り込んだ案件：内訳の数字が無いときの計算（下限値）では、表の評価を上書きしない。"""
    from core import deals as D, scoring
    d = D.blank_deal(9)
    d.update(name="取込済み（架空）", source="sheet", price=1800.0, ebitda=300.0, net_cash=100.0, wc=50.0)
    d["grades"].update({"1-2": "◯", "5": "◯"})                      # 表ではこう付いている
    D.save_deal(env, d, "テスト")
    comp = scoring.evaluate(D.scoring_inputs(D.get_deal(env, 9)), {})
    assert comp["grades"]["1-2"] != "◯" and not scoring.is_firm(comp["grades"]["1-2"], comp["reasons"]["1-2"])
    assert scoring.is_firm(comp["grades"]["5"], comp["reasons"]["5"])
    at = app()
    at.session_state["deal_no"] = 9
    at.run()
    at.switch_page("views/detail.py").run()
    assert not at.exception, at.exception
    key = f"d9r{D.get_deal(env, 9)['_rev']}"
    assert any("参考：今ある数字だけで計算すると" in c.value for c in at.caption)
    at.number_input(key=f"{key}:price").set_value(2400.0).run()        # 価格を上げる → 5 は計算できる
    _btn(at, "数字で決まる項目を計算結果にそろえる").click().run()
    _btn(at, "変更を保存").click().run()
    assert not at.exception, at.exception
    after = D.get_deal(env, 9)
    assert after["grades"]["1-2"] == "◯"                               # 下限値では上書きしない
    assert after["grades"]["5"] == comp["grades"]["5"] or after["grades"]["5"] != "◯"
    assert after["price"] == 2400.0
