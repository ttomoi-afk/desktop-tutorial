# -*- coding: utf-8 -*-
"""AI読み取りのテスト。実際のAIは呼ばず、模擬の応答で前後の処理を確かめる。"""
import io
import json
from types import SimpleNamespace

import pytest
from PIL import Image

from core import extract, pdfprep, scoring


def _pdf(pages=3, size=(600, 800)):
    ims = [Image.new("RGB", size, (250, 250, 250 - i)) for i in range(pages)]
    buf = io.BytesIO()
    ims[0].save(buf, "PDF", save_all=True, append_images=ims[1:])
    return buf.getvalue()


RESULT = {
    "company_name": "架空テスト清掃株式会社", "business": "ビル清掃。", "industry": "ビルメン・清掃・警備・廃棄物",
    "sector": "重点②AI・DXで伸ばせる業種", "location": "東京都千代田区", "prefecture": "東京都",
    "area_note": "拠点はすべて都内", "broker": "架空仲介株式会社", "broker_contact": "山田様",
    "intent_deadline": "", "price_note": "応相談",
    "figures": [{"key": "sales", "value": 620.0, "basis": "p10 損益計算書"},
                {"key": "ebitda", "value": 70.0, "basis": "p11 調整後"},
                {"key": "book_net_cash", "value": 80.0, "basis": "p12"},
                {"key": "avg_wc", "value": 45.0, "basis": "p12 3期平均"},
                {"key": "ppe", "value": 20.0, "basis": "p12"},
                {"key": "top_customer_pct", "value": 12.0, "basis": "p20"}],
    "series": [{"key": "ebitda_3y", "values": [55.0, 62.0, 70.0], "basis": "p11"},
               {"key": "gross_margin_3y", "values": [32.0, 33.5, 34.0], "basis": "p10"}],
    "qualitative": [{"item": "1-1", "grade": "◯", "reason": "清掃業", "check": ""},
                    {"item": "9", "grade": "－", "reason": "記載なし", "check": "売却理由を確認"}],
    "growth": {"grade": "△〜◯", "reason": "ロールアップ"},
    "questions": [{"category": "価格・バリュエーション", "question": "希望価格を教えてください。",
                   "purpose": "価格の判定", "related": "5 / 1-2", "priority": "必須"}],
    "other_questions": ["洗剤の仕入先は。"], "memo": "①業績…", "concerns": ["価格が未提示"],
    "discrepancies": [],
}


class FakeStream:
    def __init__(self, msg):
        self.msg = msg

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def get_final_message(self):
        return self.msg


class FakeClient:
    def __init__(self, msg):
        self.calls = []
        outer = self

        class _M:
            def stream(self, **kw):
                outer.calls.append(kw)
                return FakeStream(msg)
        self.beta = SimpleNamespace(messages=_M())


def _msg(text, stop="end_turn"):
    return SimpleNamespace(stop_reason=stop, model="m", usage=SimpleNamespace(input_tokens=1, output_tokens=2),
                           content=[SimpleNamespace(type="thinking", thinking=""),
                                    SimpleNamespace(type="text", text=text)])


def test_schema_is_strict():
    def walk(s):
        if s.get("type") == "object":
            assert s["additionalProperties"] is False
            assert set(s["required"]) == set(s["properties"])
            for v in s["properties"].values():
                walk(v)
        elif s.get("type") == "array":
            walk(s["items"])
    walk(extract.SCHEMA)


def test_run_sends_pdf_and_parses():
    client = FakeClient(_msg(json.dumps(RESULT, ensure_ascii=False)))
    res = extract.run([("im.pdf", _pdf())], hint="NNでは約80", client=client)
    kw = client.calls[0]
    assert kw["fallbacks"] == "default" and kw["betas"] == [extract.FALLBACK_BETA]
    assert kw["output_config"]["format"]["schema"] is extract.SCHEMA
    assert "thinking" not in kw and "temperature" not in kw
    content = kw["messages"][0]["content"]
    assert content[0]["type"] == "document" and content[0]["source"]["media_type"] == "application/pdf"
    assert "\n" not in content[0]["source"]["data"]
    assert content[-1]["type"] == "text" and "NNでは約80" in content[-1]["text"]
    assert "ルーブリック" in kw["system"] and "Must" in kw["system"]
    assert res["company_name"] == "架空テスト清掃株式会社" and res["_usage"]["input"] == 1


def test_refusal_and_cutoff_are_reported():
    with pytest.raises(extract.ExtractError):
        extract.run([("im.pdf", _pdf())], client=FakeClient(_msg("", stop="refusal")))
    with pytest.raises(extract.ExtractError):
        extract.run([("im.pdf", _pdf())], client=FakeClient(_msg('{"a":', stop="max_tokens")))
    with pytest.raises(extract.ExtractError):
        extract.run([("memo.xlsx", b"x")], client=FakeClient(_msg("{}")))


def test_draft_keeps_missing_numbers_missing():
    d = extract.to_draft(RESULT)
    assert d["deal"]["price"] is None                      # 価格は未提示のまま（0にしない）
    assert d["deal"]["ebitda"] == 70.0 and d["deal"]["net_cash"] == 80.0
    assert d["inputs"]["ebitda_3y"] == [55.0, 62.0, 70.0] and d["inputs"]["prefecture"] == "東京都"
    assert d["qual"]["9"][0] == "－" and d["checks"]["9"] == "売却理由を確認"
    from core import deals as D
    deal = D.blank_deal(1)
    deal.update(d["deal"])
    deal["inputs"] = d["inputs"]
    res = scoring.evaluate(D.scoring_inputs(deal), d["qual"])
    assert res["grades"]["5"] == "－" and res["grades"]["2"] == "◯" and res["grades"]["エリア"] == "◯"


def test_available_needs_credentials(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_AUTH_TOKEN", raising=False)
    ok, why = extract.available()
    assert not ok and why
    monkeypatch.setenv("ANTHROPIC_API_KEY", "x")
    assert extract.available()[0]


def test_pdf_is_shrunk_only_when_too_large():
    pdf = _pdf(pages=4, size=(1200, 1600))
    same, note = pdfprep.prepare(pdf)
    assert same is pdf and note == ""
    small, note = pdfprep.prepare(pdf, max_bytes=len(pdf) - 1)
    assert len(small) < len(pdf) and pdfprep.page_count(small) == 4 and "縮め" in note
    with pytest.raises(pdfprep.TooLarge):
        pdfprep.prepare(pdf, max_bytes=100)


def test_reassess_applies_only_what_changed():
    from core import deals as D, sample
    from core.store import Store
    import tempfile, os
    store = Store(os.path.join(tempfile.mkdtemp(), "t.db"))
    sample.load(store)
    deal = D.get_deal(store, 2)
    items = D.get_questions(store, 2)
    with pytest.raises(extract.ExtractError):                 # 回答が無ければ呼ばない
        extract.reassess(deal, items, client=FakeClient(_msg("{}")))
    items[0]["answer"] = "一時的な修繕費が原因で、今期は戻る見込みとのこと。"
    proposal = {"changes": [{"item": "9", "grade": "△〜◯", "reason": "Q1の回答で理由が具体化"}],
                "figures": [{"key": "equity_price", "value": 300.0, "basis": "Q1"}], "series": [],
                "comment": "価格が下がった。", "followups": []}
    client = FakeClient(_msg(json.dumps(proposal, ensure_ascii=False)))
    res = extract.reassess(deal, items, client=client)
    sent = client.calls[0]["messages"][0]["content"][0]["text"]
    assert "一時的な修繕費" in sent and "今の評価" in sent
    assert client.calls[0]["output_config"]["format"]["schema"] is extract.REASSESS_SCHEMA
    new = extract.apply_reassess(deal, res)
    assert deal["price"] == 450.0 and deal["grades"]["9"] == "△"          # 元は変えない
    assert new["price"] == 300.0 and new["grades"]["9"] == "△〜◯"
    assert new["grades"]["4"] == deal["grades"]["4"]                       # 触れていない項目はそのまま
    assert new["mult"]["m1"] < deal["mult"]["m1"]                          # 価格が下がれば倍率も下がる
    labels = [c["field"] for c in D.diff(deal, new)]
    assert "譲渡価格" in labels and "評価 9" in labels
