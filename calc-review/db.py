# -*- coding: utf-8 -*-
"""
SQLite 数据访问层（王诗雨负责 4.1~4.4）
- 四表独立校验，外键约束开启
- 金额/重量/单价按整数存储，不做浮点落库
- 方案编号 DY-递增，保存时重新执行核算并生成不重复编号
- 结算实绩按 plan_id 唯一，更新不新增第二条
"""

from __future__ import annotations
import os
import sqlite3
from contextlib import contextmanager
from typing import Optional

DB_PATH = os.environ.get("PIG_DB_PATH", os.path.join(os.path.dirname(__file__), "pig.db"))
SCHEMA_PATH = os.path.join(os.path.dirname(__file__), "schema.sql")


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


@contextmanager
def db_session():
    conn = get_conn()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    """按 schema.sql 建表（幂等）。"""
    with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
        sql = f.read()
    with db_session() as conn:
        conn.executescript(sql)


def next_plan_id(conn: sqlite3.Connection) -> str:
    """生成 DY-001、DY-002... 不重复编号。"""
    row = conn.execute("SELECT COUNT(*) AS n FROM plan").fetchone()
    return f"DY-{row['n'] + 1:03d}"


def insert_lot(conn: sqlite3.Connection, lot: dict) -> int:
    cur = conn.execute(
        """INSERT INTO lot(day, platform, region, breed, heads, avg_g, buy_u)
           VALUES(:day,:platform,:region,:breed,:heads,:avg_g,:buy_u)""",
        lot,
    )
    return cur.lastrowid


def insert_plan(conn: sqlite3.Connection, plan: dict) -> str:
    """
    保存待复盘方案。plan 中 id 可留空，由本函数生成。
    保存前调用方应已重新执行核算（P5.1 复用 P2 规则）。
    """
    if not plan.get("id"):
        plan["id"] = next_plan_id(conn)
    conn.execute(
        """INSERT INTO plan(id, lot_id, plant, base_u, yield_bp, grade_bp,
                            factor_bp, deduction_u, loss_bp, freight_c,
                            funds_c, min_c)
           VALUES(:id,:lot_id,:plant,:base_u,:yield_bp,:grade_bp,
                  :factor_bp,:deduction_u,:loss_bp,:freight_c,
                  :funds_c,:min_c)""",
        plan,
    )
    return plan["id"]


def get_plan(conn: sqlite3.Connection, plan_id: str) -> Optional[sqlite3.Row]:
    return conn.execute("SELECT * FROM plan WHERE id = ?", (plan_id,)).fetchone()


def get_lot(conn: sqlite3.Connection, lot_id: int) -> Optional[sqlite3.Row]:
    return conn.execute("SELECT * FROM lot WHERE id = ?", (lot_id,)).fetchone()


def list_plans(conn: sqlite3.Connection) -> list[sqlite3.Row]:
    return conn.execute(
        """SELECT p.*, l.day, l.platform, l.region, l.breed, l.heads,
                  l.avg_g, l.buy_u
           FROM plan p JOIN lot l ON p.lot_id = l.id
           ORDER BY p.id"""
    ).fetchall()


def upsert_outcome(conn: sqlite3.Connection, plan_id: str, actual_g: int, actual_u: int) -> None:
    """
    登记/更新结算实绩。每方案最多一条：
    已存在则更新（不新增第二条），不存在则插入。
    """
    exists = conn.execute(
        "SELECT 1 FROM outcome WHERE plan_id = ?", (plan_id,)
    ).fetchone()
    if exists:
        conn.execute(
            """UPDATE outcome SET actual_g = ?, actual_u = ?,
                                  settled_at = datetime('now','localtime')
               WHERE plan_id = ?""",
            (actual_g, actual_u, plan_id),
        )
    else:
        conn.execute(
            "INSERT INTO outcome(plan_id, actual_g, actual_u) VALUES(?,?,?)",
            (plan_id, actual_g, actual_u),
        )


def get_outcome(conn: sqlite3.Connection, plan_id: str) -> Optional[sqlite3.Row]:
    return conn.execute(
        "SELECT * FROM outcome WHERE plan_id = ?", (plan_id,)
    ).fetchone()
