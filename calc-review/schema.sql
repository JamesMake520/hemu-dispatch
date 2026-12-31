-- =============================================================
-- 生猪智能调运AI系统 · 数据模型（王诗雨负责 4.1~4.4）
-- 四表：lot 出栏批次 / plan 测算方案 / offer 申报明细 / outcome 结算实绩
-- 存储约定（需求 4.2）：
--   金额单位：分（INTEGER）
--   重量单位：克（INTEGER）
--   单价单位：0.0001 元/kg（INTEGER，即 12.10 元/kg = 121000）
--   比例单位：万分之一（bp，75% = 7500）
-- 所有已建记录字段均为必填；文本长度由应用层校验。
-- =============================================================

PRAGMA foreign_keys = ON;

-- D1 出栏批次
CREATE TABLE IF NOT EXISTS lot (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    day       TEXT    NOT NULL CHECK (length(day) = 10),          -- YYYY-MM-DD
    platform  TEXT    NOT NULL CHECK (length(platform) <= 8),     -- 八个平台之一
    region    TEXT    NOT NULL CHECK (trim(region) <> '' AND length(region) <= 32),
    breed     TEXT    NOT NULL CHECK (trim(breed) <> '' AND length(breed) <= 32),
    heads     INTEGER NOT NULL CHECK (heads BETWEEN 1 AND 10000),
    avg_g     INTEGER NOT NULL CHECK (avg_g BETWEEN 1 AND 1000000),
    buy_u     INTEGER NOT NULL CHECK (buy_u BETWEEN 100 AND 10000000),
    -- 天邦按分报价：单价必须是 0.01 元/kg 的整数倍，即 buy_u 能被 100 整除
    CHECK (platform <> '天邦' OR buy_u % 100 = 0)
);

-- D2 测算方案（一个 lot 可产生多个 plan）
CREATE TABLE IF NOT EXISTS plan (
    id             TEXT    PRIMARY KEY,                          -- DY-递增数字
    lot_id         INTEGER NOT NULL,
    plant          TEXT    NOT NULL CHECK (length(plant) <= 64),
    base_u         INTEGER NOT NULL CHECK (base_u BETWEEN 1 AND 10000000),
    yield_bp       INTEGER NOT NULL CHECK (yield_bp BETWEEN 1 AND 10000),
    grade_bp       INTEGER NOT NULL CHECK (grade_bp > 0),
    factor_bp      INTEGER NOT NULL CHECK (factor_bp > 0),
    deduction_u    INTEGER NOT NULL CHECK (deduction_u >= 0),
    loss_bp        INTEGER NOT NULL CHECK (loss_bp BETWEEN 0 AND 9999),
    freight_c      INTEGER NOT NULL CHECK (freight_c >= 0),
    funds_c        INTEGER NOT NULL CHECK (funds_c >= 0),
    min_c          INTEGER NOT NULL CHECK (min_c >= 0),
    created_at     TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (lot_id) REFERENCES lot(id) ON DELETE RESTRICT
);

-- D3 申报明细（一个 plan 可对应多条 offer）
CREATE TABLE IF NOT EXISTS offer (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id   TEXT    NOT NULL,
    price_u   INTEGER NOT NULL CHECK (price_u BETWEEN 1 AND 10000000),
    heads     INTEGER NOT NULL CHECK (heads > 0),
    seq       INTEGER NOT NULL CHECK (seq > 0),
    UNIQUE (plan_id, seq),
    FOREIGN KEY (plan_id) REFERENCES plan(id) ON DELETE CASCADE
);

-- D4 结算实绩（每个 plan 最多一条；未结算不建行）
CREATE TABLE IF NOT EXISTS outcome (
    plan_id      TEXT    PRIMARY KEY,
    actual_g     INTEGER NOT NULL CHECK (actual_g BETWEEN 1 AND 10000000000),
    actual_u     INTEGER NOT NULL CHECK (actual_u BETWEEN 1 AND 1000000000),
    settled_at   TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (plan_id) REFERENCES plan(id) ON DELETE CASCADE
);

-- 常用查询索引
CREATE INDEX IF NOT EXISTS idx_plan_lot    ON plan(lot_id);
CREATE INDEX IF NOT EXISTS idx_offer_plan  ON offer(plan_id);
CREATE INDEX IF NOT EXISTS idx_outcome_plan ON outcome(plan_id);
