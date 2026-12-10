# ソーシング管理（試作）

概要書（IM）の初期検討から、案件の一覧・質問リストまでを1つの画面で扱うための試作アプリです。

- **今の案件管理表（Googleスプレッドシート）はそのまま使い続けます。** アプリは表を読むだけで、表には何も書き込みません。
- 判定は、今の初期検討で使っている判定スクリプト（`.claude/skills/deal-screening/scripts/`）と
  評価基準（`references/rubric.md`）を**そのまま呼び出します**。アプリの中に基準の写しは持ちません。
- `tools/` と `.claude/skills/` の中身は、このアプリからは書き換えません。

## できること

| 画面 | 内容 |
|---|---|
| 案件一覧 | 並び替え（流入順・AI判定順・業種別・売上規模）、絞り込み、検索。行を選ぶと詳細が開く |
| 案件登録 | 概要書（PDF・画像）をAIが読み、数字・定性6項目・質問の下書きを作る。人が確認・修正して登録。手入力でも登録できる |
| 案件詳細 | 概要／数字・評価（13項目＋担当外の項目）／質問（送付文面・回答・状態）／所要資金／資料／変更履歴 |
| 質問リスト | 全案件の質問を横断して見る |
| 設定 | 案件管理表（Excel形式で書き出したもの）の取り込み、判定の基準（見るだけ）、AI・ログインの状態、データの控え |

AIがするのは「数字の抜き出し・定性6項目の下書き・質問の下書き・回答を踏まえた見直し案」までです。
数字で決まる7項目（1-2・1-3・2・3・5・11・エリア）と総合判定は、判定スクリプトが計算します。

## 自分のPCで試す

```bash
cd sourcing_app
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
SOURCING_DEV_LOGIN=1 streamlit run app.py
```

`SOURCING_DEV_LOGIN=1` は、ログインなしで試すための設定です（自分のPCで試すときだけ使います）。
この設定もGoogleログインの設定も無いときは、誰も入れない状態で止まります。

最初は「設定 → データ → 架空の案件を入れる」で、動きを確かめるための架空の5件を入れられます。
本物を見るときは「設定 → 案件管理表の取り込み」で、スプレッドシートを Excel 形式でダウンロードしたファイルを選びます
（取り込むと架空の案件は消えます）。

### AIの読み取りを使う

Claude API の接続が要ります（Claude Console のアカウント。claude.ai とは別で、使った分だけ料金がかかります）。

```bash
ant auth login          # または ANTHROPIC_API_KEY を設定する
```

サーバーに置いて動かすときは APIキー（`ANTHROPIC_API_KEY`）を使います。キーはリポジトリに入れません。
使うモデルは `SOURCING_AI_MODEL` で変えられます。

## 設定（環境変数）

| 名前 | 内容 |
|---|---|
| `SOURCING_DATA_DIR` | データ（案件・質問・履歴・資料）の置き場所。既定は `sourcing_app/data/`（リポジトリには入りません） |
| `SOURCING_ALLOWED_DOMAINS` | ログインを通す会社のドメイン（カンマ区切り） |
| `SOURCING_ALLOWED_EMAILS` | 個別に通すメールアドレス（社外のメンバー用。カンマ区切り） |
| `SOURCING_ADMINS` | 取り込み・データの控えができる人（空なら全員） |
| `SOURCING_DEV_LOGIN` | `1` でログインなしの試し運用 |
| `ANTHROPIC_API_KEY` | AIの接続 |

### Googleログイン

`sourcing_app/.streamlit/secrets.toml`（リポジトリには入れません）に、Google Cloud で発行した
OAuth クライアントの情報を書きます。

```toml
[auth]
redirect_uri = "https://（アプリのURL）/oauth2callback"
cookie_secret = "（長いランダムな文字列）"
client_id = "（クライアントID）"
client_secret = "（クライアントシークレット）"
server_metadata_url = "https://accounts.google.com/.well-known/openid-configuration"
```

ログインできるのは、`SOURCING_ALLOWED_DOMAINS` のドメインのアカウントと、`SOURCING_ALLOWED_EMAILS` に
書いたアドレスだけです（どちらも空なら誰も通しません）。

## テスト

```bash
cd sourcing_app && python -m pytest tests -q
```

テストは架空のデータだけを使います。AIは模擬の応答で確かめています（実際のAIは呼びません）。

## まだ無いもの

- Googleドライブの案件フォルダへの自動保存（今はアプリの保存場所に置く）
- Google Cloud に載せるための保管庫（今は1つのファイルに保存。Cloud Run では再起動で消えるので、Firestore などへの切り替えが要る）
- Excel・Word の概要書のAI読み取り（今はPDFと画像）
- アプリで登録した案件を案件管理表へ貼るためのブロックの書き出し
- 基準値を画面から変える機能（今は見るだけ）

## 守ること

- 実案件のデータ（`data/`）と接続情報（`.streamlit/secrets.toml`）はリポジトリに入れない
- コード・テスト・コミットメッセージに実在の社名を書かない
