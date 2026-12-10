# -*- coding: utf-8 -*-
"""データの置き場所。1件＝1つのJSON文書として持つ小さな保管庫。

試作ではSQLiteのファイルに置く。Google Cloud に載せるときは、同じ4つの操作
（get / list / put / delete）をFirestoreで実装した保管庫に差し替える。
"""
import json
import sqlite3
import threading
from contextlib import contextmanager


class Conflict(Exception):
    """読んだあとに、ほかの人が同じ文書を書き換えていた。"""


class Store:
    def __init__(self, path):
        self.path = path
        self._lock = threading.Lock()
        with self._conn() as c:
            c.execute("CREATE TABLE IF NOT EXISTS docs ("
                      "coll TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, "
                      "body TEXT NOT NULL, PRIMARY KEY (coll, id))")

    @contextmanager
    def _conn(self):
        c = sqlite3.connect(self.path, timeout=15)
        try:
            yield c
            c.commit()
        finally:
            c.close()

    @staticmethod
    def _load(row):
        d = json.loads(row[1])
        d["_rev"] = row[0]
        return d

    def get(self, coll, doc_id):
        with self._conn() as c:
            row = c.execute("SELECT rev, body FROM docs WHERE coll=? AND id=?",
                            (coll, str(doc_id))).fetchone()
        return self._load(row) if row else None

    def list(self, coll):
        with self._conn() as c:
            rows = c.execute("SELECT rev, body FROM docs WHERE coll=? ORDER BY id",
                             (coll,)).fetchall()
        return [self._load(r) for r in rows]

    def put(self, coll, doc_id, doc, expect_rev=None):
        """保存して新しい版番号を返す。expect_rev を渡すと、版が進んでいたら Conflict。"""
        body = json.dumps({k: v for k, v in doc.items() if k != "_rev"},
                          ensure_ascii=False, sort_keys=True)
        with self._lock, self._conn() as c:
            row = c.execute("SELECT rev FROM docs WHERE coll=? AND id=?",
                            (coll, str(doc_id))).fetchone()
            cur = row[0] if row else 0
            if expect_rev is not None and expect_rev != cur:
                raise Conflict(f"{coll}/{doc_id}: 版 {expect_rev} を読んだが今は {cur}")
            c.execute("INSERT INTO docs (coll, id, rev, body) VALUES (?,?,?,?) "
                      "ON CONFLICT(coll, id) DO UPDATE SET rev=excluded.rev, body=excluded.body",
                      (coll, str(doc_id), cur + 1, body))
        return cur + 1

    def delete(self, coll, doc_id):
        with self._lock, self._conn() as c:
            c.execute("DELETE FROM docs WHERE coll=? AND id=?", (coll, str(doc_id)))

    def count(self, coll):
        with self._conn() as c:
            return c.execute("SELECT COUNT(*) FROM docs WHERE coll=?", (coll,)).fetchone()[0]
