# -*- coding: utf-8 -*-
"""概要書をAI（Claude API）に読ませて、登録画面の下書きを作る。

AIがするのは「数字の抜き出し」「定性6項目の下書き」「質問の下書き」まで。
数字で決まる7項目と総合判定は、AIではなく今の判定スクリプトが計算する。
"""
import base64
import json
import os

from . import paths
from .choices import (GRADES, INDUSTRIES, QUALITATIVE, Q_CATEGORIES, Q_PRIORITY, SECTORS,
                      UNKNOWN)

MODEL = os.environ.get("SOURCING_AI_MODEL", "claude-opus-5-5")
MAX_TOKENS = 32000
FALLBACK_BETA = "server-side-fallback-2026-07-01"

FIG_KEYS = ["equity_price", "sales", "ebitda", "book_net_cash", "avg_wc", "cash", "debt",
            "ppe", "inventory", "top_customer_pct", "top_supplier_pct", "deal_cost"]
SERIES_KEYS = ["sales_3y", "ebitda_3y", "gross_margin_3y"]
IMAGE_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
               ".gif": "image/gif", ".webp": "image/webp"}


class ExtractError(Exception):
    """利用者にそのまま見せられる文面で理由を持つ。"""


def _obj(props):
    return {"type": "object", "properties": props, "required": list(props),
            "additionalProperties": False}


_S = {"type": "string"}
SCHEMA = _obj({
    "company_name": _S, "business": _S,
    "industry": {"type": "string", "enum": INDUSTRIES},
    "sector": {"type": "string", "enum": SECTORS},
    "location": _S, "prefecture": _S, "area_note": _S,
    "broker": _S, "broker_contact": _S, "intent_deadline": _S, "price_note": _S,
    "figures": {"type": "array", "items": _obj({
        "key": {"type": "string", "enum": FIG_KEYS}, "value": {"type": "number"}, "basis": _S})},
    "series": {"type": "array", "items": _obj({
        "key": {"type": "string", "enum": SERIES_KEYS},
        "values": {"type": "array", "items": {"type": "number"}}, "basis": _S})},
    "qualitative": {"type": "array", "items": _obj({
        "item": {"type": "string", "enum": QUALITATIVE},
        "grade": {"type": "string", "enum": GRADES}, "reason": _S, "check": _S})},
    "growth": _obj({"grade": {"type": "string", "enum": GRADES}, "reason": _S}),
    "questions": {"type": "array", "items": _obj({
        "category": {"type": "string", "enum": Q_CATEGORIES}, "question": _S, "purpose": _S,
        "related": _S, "priority": {"type": "string", "enum": Q_PRIORITY}})},
    "other_questions": {"type": "array", "items": _S},
    "memo": _S,
    "concerns": {"type": "array", "items": _S},
    "discrepancies": {"type": "array", "items": _S},
})

RULES = """あなたは、Team Energy（中小企業を買収・承継するファンド）のソーシング担当の初期検討を手伝います。
渡された企業概要書（IM・ノンネームシート等）を最後まで読み、決められた形のJSONで返してください。
返した内容は担当者が画面で確認して直します。分からないことを推測で埋めないことが最も大切です。

# 数字の抜き出し（figures・series）
- 金額はすべて百万円・小数1桁に換算する（概要書が千円表記なら1000で割る）。比率・粗利率は％の数値。
- △・▲はマイナス。合計行と合うことを確かめる。
- 概要書に書かれていない・計算できない項目は figures に入れない。0 は「ゼロという事実」のときだけ入れる。
- basis には、どのページのどの表から取ったか、計算したなら式を、1〜2文で書く。
- equity_price：希望譲渡価格（株式価値）。幅や条件は price_note に書く。未提示なら入れない。
- ebitda：直近期の実態EBITDA（役員報酬・私的経費などの調整後）。調整後が無ければ営業利益＋減価償却で出し、basis に「調整前」と書く。
  後任の役員の報酬を引いていない、決算期のずれがある、といった注意点も basis に書く。
- sales：直近期の売上。税込表示なら税抜に直し、basis にその旨を書く。
- book_net_cash：現預金 − 有利子負債（借入・役員借入）。保険積立金・貸付金は含めない。cash と debt も別々に入れる。
- avg_wc：（売上債権 − 貸倒引当金 ＋ 棚卸 − 仕入債務）を各期で出し、その平均。期の数が足りなければある期だけで出し basis に書く。
- ppe：有形固定資産。inventory：棚卸資産。譲渡前に切り離す資産は除く。
- top_customer_pct／top_supplier_pct：上位1社の売上比率／仕入・外注比率（％）。
- deal_cost：仲介手数料の試算が概要書にあるときだけ、仲介手数料＋DD費用（概算20）を入れる。
- series は古い期から順に3期分。sales_3y、ebitda_3y（実態）、gross_margin_3y（％）。
  清掃・警備・介護のように現場の人件費が販管費に入っている場合は、現場の人件費と外注費を原価とみなした粗利率を出し、basis に書く。
- prefecture：事業の所在（売上の過半、不明なら拠点数の過半）の都道府県。本社の登記地ではない。area_note に根拠を書く。

# 定性6項目（qualitative）
- 下のルーブリックの定義に当てて、1-1・4・8-1・8-2・9・12 の6項目すべてに評価を付ける。
- 評価は ◯／△〜◯／△／×〜△／×／－ のどれか。概要書から判断できないときは － にする。
- reason は必ず1行で、概要書の記述に紐づける。長い説明や確かめたい点は check に書く。
- 数字で決まる項目（1-2・1-3・2・3・5・11・エリア）と総合判定は付けない（別の仕組みが計算する）。

# 業種
- industry は具体的な業種、sector は投資方針の区分。主業が保育・児童発達支援なら sector は「NG業種8カテゴリ」。

# 成長性（growth）
- TEが持ったあとに売上・利益を伸ばす余地があるかの参考評価。reason には「伸ばし方」と「伸びを止めるもの」を書く。

# 質問（questions）
- 仲介の担当者に口頭でそのまま読める丁寧な文にする。1件＝1つの論点。
- 「－」や「△」以下が付いた項目、資料の中の数字の食い違いから作る。数字の食い違いは必ず質問にする。
- priority：必須＝これが無いと評価が付かない／重要＝回答で評価が動く／確認＝リスクの念押し。
- related は動く評価項目の番号（例「5 / 1-2」。どれにも紐づかなければ「－」）。
- 商材・サービスそのものについての質問は、重要なもの2〜4件だけ questions に入れ、残りは other_questions に入れる。
- 全部で10件前後にする。

# そのほか
- business：事業内容を3〜5文で。何を、誰に、どう売っているか。規模の数字も入れる。
- memo：初期検討メモ。①業績 ②顧客・取引先 ③BS ④体制 ⑤条件・日程 の順に、数字を入れて書く。
- concerns：主な懸念を3〜5点、短い文で。
- discrepancies：資料の中で食い違っている数字。無ければ空。
- intent_deadline：意向表明の期限（YYYY/MM/DD）。記載が無ければ空文字。
- 言葉はやさしい日本語で。専門用語を並べない。
"""


def system_prompt():
    with open(paths.RUBRIC, encoding="utf-8") as f:
        rubric = f.read()
    return RULES + "\n\n# ルーブリック（評価の基準。これが唯一の正）\n\n" + rubric


def available():
    """AIを呼べる設定があるか。(可否, 理由)"""
    if os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN"):
        return True, ""
    return False, "AI（Claude API）の接続が未設定です。管理者が ANTHROPIC_API_KEY を設定すると使えます。"


def build_content(files, hint=""):
    """files = [(ファイル名, 中身のbytes)] → APIに渡す content ブロック。"""
    blocks = []
    for name, data in files:
        ext = os.path.splitext(name)[1].lower()
        b64 = base64.standard_b64encode(data).decode("ascii")
        if ext == ".pdf":
            blocks.append({"type": "document",
                           "source": {"type": "base64", "media_type": "application/pdf", "data": b64}})
        elif ext in IMAGE_TYPES:
            blocks.append({"type": "image",
                           "source": {"type": "base64", "media_type": IMAGE_TYPES[ext], "data": b64}})
        else:
            raise ExtractError(f"{name}：AIで読めるのはPDFと画像（PNG・JPEG）です。")
    if not blocks:
        raise ExtractError("読み取るファイルがありません。")
    text = "この資料を読み、決められた形で返してください。"
    if hint:
        text += "\n\n担当者からの補足：" + hint
    blocks.append({"type": "text", "text": text})
    return blocks


def _call(system, content, schema, client=None):
    """AIを1回呼んで、スキーマどおりの dict を返す。失敗は ExtractError。"""
    import anthropic
    client = client or anthropic.Anthropic()
    try:
        with client.beta.messages.stream(
            model=MODEL,
            max_tokens=MAX_TOKENS,
            betas=[FALLBACK_BETA],
            fallbacks="default",
            system=system,
            output_config={"effort": "high", "format": {"type": "json_schema", "schema": schema}},
            messages=[{"role": "user", "content": content}],
        ) as stream:
            msg = stream.get_final_message()
    except anthropic.BadRequestError as e:
        raise ExtractError(f"AIが資料を受け取れませんでした（大きすぎる、または読めない形式）。詳細：{e.message}")
    except anthropic.AuthenticationError:
        raise ExtractError("AIの接続情報（APIキー）が正しくありません。管理者に確認してください。")
    except anthropic.PermissionDeniedError:
        raise ExtractError("このAPIキーには、このモデルを使う権限がありません。")
    except anthropic.RateLimitError:
        raise ExtractError("AIが混み合っています。数分おいてもう一度試してください。")
    except anthropic.APIStatusError as e:
        raise ExtractError(f"AI側でエラーが起きました（{e.status_code}）。少し待って試してください。")
    except anthropic.APIConnectionError:
        raise ExtractError("AIに接続できませんでした。ネットワークを確認してください。")

    if msg.stop_reason == "refusal":
        raise ExtractError("AIがこの依頼を断りました。手入力で進めてください。")
    if msg.stop_reason == "max_tokens":
        raise ExtractError("AIの出力が途中で切れました。もう一度試すか、手入力で進めてください。")
    text = next((b.text for b in msg.content if b.type == "text"), None)
    if not text:
        raise ExtractError("AIから結果が返りませんでした。もう一度試してください。")
    try:
        result = json.loads(text)
    except json.JSONDecodeError:
        raise ExtractError("AIの結果を読み取れませんでした。もう一度試してください。")
    usage = getattr(msg, "usage", None)
    result["_usage"] = {"input": getattr(usage, "input_tokens", None),
                        "output": getattr(usage, "output_tokens", None),
                        "model": getattr(msg, "model", MODEL)}
    return result


def run(files, hint="", client=None):
    """概要書を読ませて、スキーマどおりの dict を返す。失敗は ExtractError。"""
    return _call(system_prompt(), build_content(files, hint), SCHEMA, client)


# ── 回答を踏まえた見直し ─────────────────────────────────
REASSESS_SCHEMA = _obj({
    "changes": {"type": "array", "items": _obj({
        "item": {"type": "string", "enum": QUALITATIVE},
        "grade": {"type": "string", "enum": GRADES}, "reason": _S})},
    "figures": {"type": "array", "items": _obj({
        "key": {"type": "string", "enum": FIG_KEYS}, "value": {"type": "number"}, "basis": _S})},
    "series": {"type": "array", "items": _obj({
        "key": {"type": "string", "enum": SERIES_KEYS},
        "values": {"type": "array", "items": {"type": "number"}}, "basis": _S})},
    "comment": _S,
    "followups": {"type": "array", "items": _S},
})

REASSESS_RULES = """あなたは、Team Energy のソーシング担当の初期検討を手伝います。
仲介会社から質問への回答が届きました。今の評価・数字と、質問と回答を渡すので、
回答で新しく分かったことだけを反映した「見直し案」を、決められた形のJSONで返してください。
担当者が画面で確認してから反映します。

- changes：定性6項目（1-1・4・8-1・8-2・9・12）のうち、回答によって評価か根拠が変わるものだけを入れる。
  変わらない項目は入れない。reason は1行で、どの回答に基づくかが分かるように書く。
- figures・series：回答で数字が分かった・変わったものだけを入れる（百万円・小数1桁、比率は％）。
  basis に、どの質問（Q番号）の回答に基づくかを書く。回答に無い数字を推測で入れない。
- 数字で決まる項目（1-2・1-3・2・3・5・11・エリア）と総合判定は付けない（別の仕組みが計算する）。
- comment：見直しの要点を2〜4文で。評価が良くなる点・悪くなる点・まだ分からない点。
- followups：回答が足りない、または回答で新しく出てきた疑問があれば、仲介にそのまま読める文で。無ければ空。
- 言葉はやさしい日本語で。
"""


def reassess_prompt(deal, items):
    """見直しを頼むときにAIへ渡す文面（今の評価・数字・質問と回答）。"""
    from . import deals as D
    lines = [f"# 案件\n{deal.get('name', '')}\n事業内容：{deal.get('business', '')}", "", "# 今の数字（百万円）"]
    for k in D.NUM_FIELDS:
        lines.append(f"- {D.LABELS[k]}：{'未確認' if deal.get(k) is None else deal[k]}")
    for k, v in (deal.get("inputs") or {}).items():
        if k in D.INPUT_LABELS and v not in (None, "", []):
            lines.append(f"- {D.INPUT_LABELS[k]}：{v}")
    lines += ["", "# 今の評価"]
    for n, g in (deal.get("grades") or {}).items():
        why = (deal.get("reasons") or {}).get(n, "")
        lines.append(f"- {n}：{g}　{why}")
    lines += ["", "# 質問と回答"]
    for it in items:
        ans = (it.get("answer") or "").strip()
        lines.append(f"Q{it.get('q')}（{it.get('category', '')}／関連 {it.get('related', '') or '－'}／状態 {it.get('status', '')}）"
                     f"\n質問：{it.get('question', '')}\n回答：{ans or '（まだ回答なし）'}")
    return "\n".join(lines)


def reassess(deal, items, client=None):
    """質問への回答を踏まえた見直し案を作る。回答が1件も無ければ ExtractError。"""
    if not any((it.get("answer") or "").strip() for it in items):
        raise ExtractError("回答が入っている質問がありません。先に回答を入力して保存してください。")
    with open(paths.RUBRIC, encoding="utf-8") as f:
        rubric = f.read()
    system = REASSESS_RULES + "\n\n# ルーブリック（評価の基準。これが唯一の正）\n\n" + rubric
    return _call(system, [{"type": "text", "text": reassess_prompt(deal, items)}], REASSESS_SCHEMA, client)


FIG_TO_DEAL = {"equity_price": "price", "ebitda": "ebitda", "sales": "sales",
               "book_net_cash": "net_cash", "avg_wc": "wc"}


def apply_reassess(deal, result):
    """見直し案を案件に当てた写しを返す（保存はしない）。数字が動けば定量項目も付け直す。"""
    import copy
    from . import deals as D
    d = copy.deepcopy(deal)
    d.setdefault("inputs", {}), d.setdefault("reasons", {})
    for f in result.get("figures", []):
        if f["key"] in FIG_TO_DEAL:
            d[FIG_TO_DEAL[f["key"]]] = f["value"]
        else:
            d["inputs"][f["key"]] = f["value"]
    for s in result.get("series", []):
        if s.get("values"):
            d["inputs"][s["key"]] = s["values"]
    for c in result.get("changes", []):
        d["grades"][c["item"]] = c["grade"]
        d["reasons"][c["item"]] = c.get("reason", "")
    if result.get("figures") or result.get("series"):
        return D.recalc_from_numbers(d)
    return D.refresh(d)


def to_draft(result):
    """AIの結果 → 登録画面の下書き（案件の形にそろえる）。"""
    fig = {f["key"]: f["value"] for f in result.get("figures", [])}
    basis = {f["key"]: f.get("basis", "") for f in result.get("figures", [])}
    inputs = {k: fig[k] for k in ("cash", "debt", "ppe", "inventory", "top_customer_pct",
                                  "top_supplier_pct", "deal_cost") if k in fig}
    for s in result.get("series", []):
        if s.get("values"):
            inputs[s["key"]] = s["values"]
            basis[s["key"]] = s.get("basis", "")
    for k in ("prefecture", "area_note", "price_note"):
        if result.get(k):
            inputs[k] = result[k]
    qual, checks = {}, {}
    for q in result.get("qualitative", []):
        qual[q["item"]] = [q.get("grade") or UNKNOWN, q.get("reason", "")]
        if q.get("check"):
            checks[q["item"]] = q["check"]
    growth = result.get("growth") or {}
    questions = [{"category": q["category"], "question": q["question"], "purpose": q.get("purpose", ""),
                  "related": q.get("related", ""), "priority": q.get("priority", "重要"),
                  "status": "未質問"} for q in result.get("questions", [])]
    return {
        "deal": {
            "name": result.get("company_name", ""), "business": result.get("business", ""),
            "industry": result.get("industry", ""), "sector": result.get("sector", ""),
            "location": result.get("location", ""), "broker": result.get("broker", ""),
            "broker_contact": result.get("broker_contact", ""),
            "intent_deadline": result.get("intent_deadline", ""), "memo": result.get("memo", ""),
            "growth": growth.get("grade", ""), "growth_reason": growth.get("reason", ""),
            "price": fig.get("equity_price"), "ebitda": fig.get("ebitda"), "sales": fig.get("sales"),
            "net_cash": fig.get("book_net_cash"), "wc": fig.get("avg_wc"),
        },
        "inputs": inputs, "basis": basis, "qual": qual, "checks": checks, "questions": questions,
        "concerns": result.get("concerns", []), "discrepancies": result.get("discrepancies", []),
        "other_questions": result.get("other_questions", []), "usage": result.get("_usage", {}),
    }
