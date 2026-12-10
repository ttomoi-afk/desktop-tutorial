# -*- coding: utf-8 -*-
"""ログイン。会社のGoogleアカウント＋個別に許可した外部メンバーだけを通す。

設定（環境変数）
  SOURCING_ALLOWED_DOMAINS  通す会社のドメイン（カンマ区切り。例 example.co.jp）
  SOURCING_ALLOWED_EMAILS   個別に通すメールアドレス（カンマ区切り。外部メンバー用）
  SOURCING_ADMINS           取り込み・データ管理ができる人（カンマ区切り。空なら全員）
  SOURCING_DEV_LOGIN=1      ログインなしの試し運用（自分のPCで試すときだけ）
  SOURCING_DEV_USER         試し運用のときの名前
Googleログインそのものの設定は .streamlit/secrets.toml の [auth]（README参照）。
"""
import os


def _list(name):
    return [v.strip().lower() for v in os.environ.get(name, "").split(",") if v.strip()]


def config():
    return {"domains": _list("SOURCING_ALLOWED_DOMAINS"), "emails": _list("SOURCING_ALLOWED_EMAILS"),
            "admins": _list("SOURCING_ADMINS"), "dev": os.environ.get("SOURCING_DEV_LOGIN") == "1"}


def allowed(email, domains, emails):
    """このメールアドレスを通してよいか。ドメインは完全一致で見る（後ろ一致では通さない）。"""
    e = (email or "").strip().lower()
    if e.count("@") != 1:
        return False
    if e in emails:
        return True
    return e.split("@")[1] in domains


def is_admin(user, cfg=None):
    cfg = cfg or config()
    if user.get("mode") == "dev" or not cfg["admins"]:
        return True
    return (user.get("email") or "").lower() in cfg["admins"]


def google_configured():
    import streamlit as st
    try:
        return "auth" in st.secrets
    except Exception:
        return False


def require_user():
    """ログイン済みの利用者を返す。通せないときは案内を出して止める。"""
    import streamlit as st
    cfg = config()
    if google_configured():
        if not st.user.is_logged_in:
            st.title("ソーシング管理")
            st.write("会社のGoogleアカウントでログインしてください。")
            if st.button("Googleでログイン", type="primary"):
                st.login()
            st.stop()
        email = (st.user.get("email") or "").lower()
        verified = st.user.get("email_verified", True)
        if not verified or not allowed(email, cfg["domains"], cfg["emails"]):
            st.title("ソーシング管理")
            st.error(f"{email or 'このアカウント'} には利用の許可がありません。管理者に連絡してください。")
            if st.button("ログアウト"):
                st.logout()
            st.stop()
        return {"name": st.user.get("name") or email, "email": email, "mode": "google"}
    if cfg["dev"]:
        name = os.environ.get("SOURCING_DEV_USER") or st.session_state.get("dev_user_name") or ""
        if not name:
            st.title("ソーシング管理（試し運用）")
            st.info("ログインなしの試し運用です。変更履歴に残す名前を入れてください。")
            typed = st.text_input("お名前")
            if st.button("はじめる", type="primary") and typed.strip():
                st.session_state["dev_user_name"] = typed.strip()
                st.rerun()
            st.stop()
        return {"name": name, "email": "", "mode": "dev"}
    st.title("ソーシング管理")
    st.error("ログインの設定がまだ済んでいません。管理者が設定を終えるまで使えません（README参照）。")
    st.stop()
