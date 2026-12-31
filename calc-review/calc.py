# -*- coding: utf-8 -*-
"""
利润核算与结算偏差分解（王诗雨负责 1.3/1.4/2.2/4.x）

口径（需求 2.1.1、2.1.3）：
- 金额用“分”，重量用“克”，单价用 0.0001 元/kg（即 1 元/kg = 10000）。
- 运输损耗只影响“到场重量”，不再作为费用重复扣减。
- 收入、成本各自按分四舍五入后再比较；利润 = 收入 - 成本。
- 最高可报价：在平台报价步长上，二分查找同时满足
  “整车成本 <= 可用资金”且“收入 - 成本 >= 最低利润”的最后一个合格价。
- 复盘偏差分解：
  重量影响 = (实重 - 预计到场重) * 预计结算价
  价格影响 = 实重 * (实际结算价 - 预计结算价)
  两项之和应等于 实际利润 - 预计利润（误差 <= 0.01 元）。
"""

from __future__ import annotations
from dataclasses import dataclass

# 平台报价步长（元/kg）。天邦按分（0.01），其余平台原型最多保留四位小数。
PLATFORM_STEP = {
    "天邦": 0.01,
    "牧原": 0.0001,
    "温氏": 0.0001,
    "双胞胎": 0.0001,
    "正大": 0.0001,
    "新希望": 0.0001,
    "中粮": 0.0001,
    "德康": 0.0001,
}

# 单价最小单位（0.0001 元/kg）对应的整数步长
STEP_U = {name: int(round(step * 10000)) for name, step in PLATFORM_STEP.items()}


def yuan_to_cents(yuan: float) -> int:
    """元 -> 分（四舍五入到分）。"""
    return int(round(yuan * 100))


def kg_to_g(kg: float) -> int:
    """kg -> 克（四舍五入到克）。"""
    return int(round(kg * 1000))


def u_to_yuan(u: int) -> float:
    """0.0001 元/kg 整数 -> 元/kg。"""
    return u / 10000.0


def round_half_up(x: float) -> int:
    """四舍五入到整数（银行家舍入不用于金额，这里用传统四舍五入）。"""
    import decimal
    return int(decimal.Decimal(str(x)).quantize(decimal.Decimal("1"), rounding=decimal.ROUND_HALF_UP))


@dataclass
class CalcInput:
    heads: int                 # 头数
    avg_g: int                 # 均重（克/头）
    buy_u: int                 # 采购单价（0.0001 元/kg）
    freight_c: int             # 运费（分）
    funds_c: int               # 可用资金（分）
    min_c: int                 # 最低利润（分）
    base_u: int                # 基准价（0.0001 元/kg）
    yield_bp: int              # 出肉率（万分之一）
    grade_bp: int              # 级别系数（万分之一）
    factor_bp: int             # 屠宰系数（万分之一）
    deduction_u: int           # 品质扣款（0.0001 元/kg）
    loss_bp: int               # 运输损耗率（万分之一）


def settlement_price_u(inp: CalcInput) -> int:
    """
    结算价（0.0001 元/kg）：
    结算价 = 基准价 × 出肉率 × 级别系数 × 屠宰系数 - 扣款
    中间按 0.0001 元/kg 精度四舍五入。
    """
    raw = (inp.base_u * inp.yield_bp * inp.grade_bp * inp.factor_bp) / (10000 ** 3)
    # 扣款同精度
    price = round_half_up(raw) - inp.deduction_u
    if price <= 0:
        raise ValueError("扣后结算价必须大于 0")
    return price


def calc_profit(inp: CalcInput) -> dict:
    """
    计算整车收入、成本、利润（均以分返回），并返回重量/单价明细。
    成本 = 出场总重 × 采购单价 + 运费（按分舍入）。
    收入 = 到场重量 × 结算价（按分舍入）。
    """
    # 出场总重（克）
    out_g = inp.heads * inp.avg_g
    # 到场重量：损耗只折重量
    arrive_g = round_half_up(out_g * (10000 - inp.loss_bp) / 10000)

    settle_u = settlement_price_u(inp)

    # 成本：出场重量(kg) × 采购单价(元/kg)，再四舍五入到分
    cost_c = round_half_up((out_g / 1000.0) * (inp.buy_u / 10000.0) * 100) + inp.freight_c
    # 收入：到场重量(kg) × 结算价(元/kg)，四舍五入到分
    revenue_c = round_half_up((arrive_g / 1000.0) * (settle_u / 10000.0) * 100)

    profit_c = revenue_c - cost_c

    return {
        "out_g": out_g,
        "arrive_g": arrive_g,
        "settle_u": settle_u,
        "cost_c": cost_c,
        "revenue_c": revenue_c,
        "profit_c": profit_c,
        "cost_yuan": cost_c / 100,
        "revenue_yuan": revenue_c / 100,
        "profit_yuan": profit_c / 100,
        "settle_yuan": settle_u / 10000,
        "arrive_kg": arrive_g / 1000,
        "out_kg": out_g / 1000,
    }


def _quote_feasible(inp: CalcInput, buy_u: int) -> bool:
    """判断给定采购价是否同时满足资金与利润双约束。"""
    trial = CalcInput(**{**inp.__dict__, "buy_u": buy_u})
    r = calc_profit(trial)
    return r["cost_c"] <= inp.funds_c and r["profit_c"] >= inp.min_c


def max_quote_u(inp: CalcInput, platform: str) -> dict:
    """
    在平台报价步长上二分查找最高合格采购价（0.0001 元/kg）。
    没有合格报价时上限记 0，并说明先失效的约束。
    """
    if platform not in STEP_U:
        raise ValueError(f"未知平台：{platform}")
    step = STEP_U[platform]

    # 单价合理区间：100~10,000,000（0.0001 单位），且天邦需能被 100 整除
    lo, hi = 100, 10_000_000
    if platform == "天邦":
        # 对齐到 0.01 元/kg（100 个 0.0001 单位）
        lo = ((lo + 99) // 100) * 100
        hi = (hi // 100) * 100

    # 先判断最低价是否可行，否则无合格报价
    if not _quote_feasible(inp, lo):
        trial = CalcInput(**{**inp.__dict__, "buy_u": lo})
        r = calc_profit(trial)
        reasons = []
        if r["cost_c"] > inp.funds_c:
            reasons.append("资金不足")
        if r["profit_c"] < inp.min_c:
            reasons.append("利润不足")
        return {
            "max_u": 0,
            "max_yuan": 0.0,
            "feasible": False,
            "reason": "、".join(reasons) or "无合格报价",
            "detail": r,
        }

    # 二分：找最大可行整数价（按步长对齐）
    # 为简化，在 [lo, hi] 上按步长二分
    lo_idx = lo // step
    hi_idx = hi // step
    best_idx = lo_idx
    while lo_idx <= hi_idx:
        mid = (lo_idx + hi_idx) // 2
        price_u = mid * step
        if _quote_feasible(inp, price_u):
            best_idx = mid
            lo_idx = mid + 1
        else:
            hi_idx = mid - 1

    max_u = best_idx * step
    detail = calc_profit(CalcInput(**{**inp.__dict__, "buy_u": max_u}))

    # 再高一档用于界面提示（不满足时给出“利润不足/资金不足”）
    next_u = max_u + step
    next_detail = None
    next_reason = None
    if next_u <= 10_000_000:
        try:
            next_detail = calc_profit(CalcInput(**{**inp.__dict__, "buy_u": next_u}))
            if next_detail["cost_c"] > inp.funds_c:
                next_reason = "资金不足"
            elif next_detail["profit_c"] < inp.min_c:
                next_reason = "利润不足"
        except ValueError:
            next_reason = "结算价异常"

    return {
        "max_u": max_u,
        "max_yuan": max_u / 10000,
        "feasible": True,
        "reason": "",
        "detail": detail,
        "next_u": next_u,
        "next_yuan": next_u / 10000,
        "next_detail": next_detail,
        "next_reason": next_reason,
    }


def settle_deviation(plan_snapshot: dict, actual_g: int, actual_u: int) -> dict:
    """
    结算复盘：固定预计单价换入实重，再固定实重换入实价，分解两项影响。

    plan_snapshot 需包含：
      arrive_g（预计到场重量，克）、settle_u（预计结算价）、
      cost_c（成本，分）、profit_c（预计利润，分）
    actual_g / actual_u 为实际到场重量（克）与实际结算价（0.0001 元/kg）。
    """
    arrive_g = plan_snapshot["arrive_g"]
    settle_u = plan_snapshot["settle_u"]
    cost_c = plan_snapshot["cost_c"]
    expect_profit_c = plan_snapshot["profit_c"]

    # 实际收入与利润
    actual_revenue_c = round_half_up((actual_g / 1000.0) * (actual_u / 10000.0) * 100)
    actual_profit_c = actual_revenue_c - cost_c

    # 第一步：固定预计结算价，换入实重（重量影响）
    weight_revenue_c = round_half_up((actual_g / 1000.0) * (settle_u / 10000.0) * 100)
    weight_effect_c = weight_revenue_c - round_half_up(
        (arrive_g / 1000.0) * (settle_u / 10000.0) * 100
    )

    # 第二步：固定实重，换入实际结算价（价格影响）
    price_effect_c = actual_revenue_c - weight_revenue_c

    total_diff_c = actual_profit_c - expect_profit_c
    decomposed_c = weight_effect_c + price_effect_c

    # 误差（分）。需求允许两项之和与总差额相差 <= 0.01 元 = 1 分。
    diff_error_c = abs(decomposed_c - total_diff_c)

    return {
        "actual_revenue_yuan": actual_revenue_c / 100,
        "actual_profit_yuan": actual_profit_c / 100,
        "expect_profit_yuan": expect_profit_c / 100,
        "total_diff_yuan": total_diff_c / 100,
        "weight_effect_yuan": weight_effect_c / 100,
        "price_effect_yuan": price_effect_c / 100,
        "decomposed_yuan": decomposed_c / 100,
        "diff_error_yuan": diff_error_c / 100,
        "consistent": diff_error_c <= 1,
    }
