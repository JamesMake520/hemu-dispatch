# -*- coding: utf-8 -*-
"""
生猪智能调运AI系统 · 王诗雨模块后端
负责：利润测算(UC02)、保存待复盘批次(UC05)、结算复盘与偏差分解(UC06)
技术栈：FastAPI + SQLite（本地可运行，不连真实交易平台、不自动下单）

启动：
    pip install fastapi uvicorn
    python main.py
    浏览器打开 http://127.0.0.1:8000/docs
"""

from __future__ import annotations
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
import os

import calc
import db

app = FastAPI(title="生猪智能调运AI系统-利润测算与结算复盘模块", version="1.0")


# ---------------- 入参模型（金额分/重量克/单价0.0001元） ----------------

class CalcRequest(BaseModel):
    # platform 必须声明在 buy_u 之前，buy_u 校验时才能从 info.data 取到
    platform: str = Field("天邦", description="平台名称")
    heads: int = Field(..., ge=1, le=10000, description="出栏头数")
    avg_g: int = Field(..., ge=1, le=1_000_000, description="均重（克/头）")
    buy_u: int = Field(..., ge=100, le=10_000_000, description="采购单价（0.0001元/kg）")
    freight_c: int = Field(..., ge=0, description="运费（分）")
    funds_c: int = Field(..., ge=0, description="可用资金（分）")
    min_c: int = Field(..., ge=0, description="最低利润（分）")
    base_u: int = Field(..., ge=1, le=10_000_000, description="基准价（0.0001元/kg）")
    yield_bp: int = Field(..., ge=1, le=10000, description="出肉率（万分之一）")
    grade_bp: int = Field(..., gt=0, description="级别系数（万分之一）")
    factor_bp: int = Field(..., gt=0, description="屠宰系数（万分之一）")
    deduction_u: int = Field(..., ge=0, description="品质扣款（0.0001元/kg）")
    loss_bp: int = Field(..., ge=0, le=9999, description="运输损耗率（万分之一）")

    @field_validator("platform")
    @classmethod
    def _check_platform(cls, v: str) -> str:
        if v not in calc.PLATFORM_STEP:
            raise ValueError(f"未知平台：{v}")
        return v

    @field_validator("buy_u")
    @classmethod
    def _check_tianbang(cls, v: int, info):
        platform = info.data.get("platform")
        if platform == "天邦" and v % 100 != 0:
            raise ValueError("天邦采购单价须为0.01元/kg的整数倍（buy_u 能被100整除）")
        return v


class SavePlanRequest(CalcRequest):
    day: str = Field(..., description="业务日期 YYYY-MM-DD")
    region: str = Field(..., min_length=1, max_length=32)
    breed: str = Field(..., min_length=1, max_length=32)
    plant: str = Field(..., min_length=1, max_length=64, description="目标屠宰场代号")


class SettleRequest(BaseModel):
    actual_g: int = Field(..., ge=1, le=10_000_000_000, description="实际到场重量（克）")
    actual_u: int = Field(..., ge=1, le=1_000_000_000, description="实际结算价（0.0001元/kg）")


# ---------------- 工具 ----------------

def _to_calc_input(req: CalcRequest) -> calc.CalcInput:
    return calc.CalcInput(
        heads=req.heads, avg_g=req.avg_g, buy_u=req.buy_u,
        freight_c=req.freight_c, funds_c=req.funds_c, min_c=req.min_c,
        base_u=req.base_u, yield_bp=req.yield_bp, grade_bp=req.grade_bp,
        factor_bp=req.factor_bp, deduction_u=req.deduction_u, loss_bp=req.loss_bp,
    )


# ---------------- 接口 ----------------

@app.on_event("startup")
def _startup():
    db.init_db()


# 静态演示页：只挂 /static，根路径单独返回页面，避免吞掉 /api
_STATIC_DIR = os.path.join(os.path.dirname(__file__), "static")
if os.path.isdir(_STATIC_DIR):
    app.mount("/static", StaticFiles(directory=_STATIC_DIR), name="static")

    @app.get("/")
    def index():
        return FileResponse(os.path.join(_STATIC_DIR, "index.html"))


@app.get("/api/health")
def health():
    return {"status": "ok", "module": "profit-settle", "owner": "王诗雨"}


@app.post("/api/calc")
def calculate(req: CalcRequest):
    """UC02 测算利润与最高采购价。"""
    inp = _to_calc_input(req)
    try:
        detail = calc.calc_profit(inp)
        quote = calc.max_quote_u(inp, req.platform)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    return {
        "input": req.model_dump(),
        "detail": detail,
        "max_quote": {
            "max_u": quote["max_u"],
            "max_yuan": quote["max_yuan"],
            "feasible": quote["feasible"],
            "reason": quote["reason"],
            "next_u": quote.get("next_u"),
            "next_yuan": quote.get("next_yuan"),
            "next_reason": quote.get("next_reason"),
        },
    }


@app.post("/api/plans")
def save_plan(req: SavePlanRequest):
    """UC05 保存为待复盘批次（保存前重新核算，生成不重复编号）。"""
    # 先做一次核算校验，非法输入不入库
    inp = _to_calc_input(req)
    try:
        calc.calc_profit(inp)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    with db.db_session() as conn:
        lot_id = db.insert_lot(conn, {
            "day": req.day, "platform": req.platform, "region": req.region.strip(),
            "breed": req.breed.strip(), "heads": req.heads, "avg_g": req.avg_g,
            "buy_u": req.buy_u,
        })
        plan_id = db.insert_plan(conn, {
            "lot_id": lot_id, "plant": req.plant.strip(),
            "base_u": req.base_u, "yield_bp": req.yield_bp,
            "grade_bp": req.grade_bp, "factor_bp": req.factor_bp,
            "deduction_u": req.deduction_u, "loss_bp": req.loss_bp,
            "freight_c": req.freight_c, "funds_c": req.funds_c, "min_c": req.min_c,
        })
    return {"plan_id": plan_id, "lot_id": lot_id, "saved": True}


@app.get("/api/plans")
def list_plans():
    """读取全部待复盘/已结算批次（刷新后可按编号查回）。"""
    with db.db_session() as conn:
        rows = db.list_plans(conn)
        result = []
        for r in rows:
            item = dict(r)
            out = db.get_outcome(conn, r["id"])
            item["outcome"] = dict(out) if out else None
            result.append(item)
    return {"plans": result}


@app.get("/api/plans/{plan_id}")
def get_plan(plan_id: str):
    with db.db_session() as conn:
        plan = db.get_plan(conn, plan_id)
        if not plan:
            raise HTTPException(status_code=404, detail="批次不存在")
        lot = db.get_lot(conn, plan["lot_id"])
        outcome = db.get_outcome(conn, plan_id)
        return {
            "plan": dict(plan),
            "lot": dict(lot) if lot else None,
            "outcome": dict(outcome) if outcome else None,
        }


@app.post("/api/plans/{plan_id}/settle")
def settle(plan_id: str, req: SettleRequest):
    """UC06 登记结算并分解偏差（更新同一批次，不新增第二条实绩）。"""
    with db.db_session() as conn:
        plan = db.get_plan(conn, plan_id)
        if not plan:
            raise HTTPException(status_code=404, detail="批次不存在")
        lot = db.get_lot(conn, plan["lot_id"])

        # 用保存的快照重新计算预计值（P5.1 复用 P2 规则）
        inp = calc.CalcInput(
            heads=lot["heads"], avg_g=lot["avg_g"], buy_u=lot["buy_u"],
            freight_c=plan["freight_c"], funds_c=plan["funds_c"], min_c=plan["min_c"],
            base_u=plan["base_u"], yield_bp=plan["yield_bp"],
            grade_bp=plan["grade_bp"], factor_bp=plan["factor_bp"],
            deduction_u=plan["deduction_u"], loss_bp=plan["loss_bp"],
        )
        expect = calc.calc_profit(inp)

        deviation = calc.settle_deviation(expect, req.actual_g, req.actual_u)
        if not deviation["consistent"]:
            raise HTTPException(
                status_code=422,
                detail=f"量价差额之和与总差额相差 {deviation['diff_error_yuan']} 元，超过0.01元，请复核批次、单位与舍入顺序",
            )

        db.upsert_outcome(conn, plan_id, req.actual_g, req.actual_u)

    return {
        "plan_id": plan_id,
        "expect": {
            "arrive_g": expect["arrive_g"],
            "settle_u": expect["settle_u"],
            "profit_yuan": expect["profit_yuan"],
        },
        "deviation": deviation,
        "saved": True,
    }
