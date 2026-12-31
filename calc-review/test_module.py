# -*- coding: utf-8 -*-
"""
王诗雨模块黑盒/边界自测（对应需求表2-4、2-8、T32~T46、T39）
运行：python test_module.py
"""
import os
import sys
import tempfile

# 使用临时数据库，避免污染
_tmp = tempfile.mkdtemp()
os.environ["PIG_DB_PATH"] = os.path.join(_tmp, "test.db")

import calc
import db
from fastapi.testclient import TestClient
from main import app

client = TestClient(app)
db.init_db()

passed = 0
failed = 0


def check(name, cond, extra=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"  [PASS] {name}")
    else:
        failed += 1
        print(f"  [FAIL] {name} {extra}")


def base_input(buy_u=120000, **over):
    """基准车：150头、均重120kg、采购12.00、运费3600、预算23万、最低利润3000。"""
    d = dict(
        heads=150, avg_g=120000, buy_u=buy_u,
        freight_c=360000, funds_c=23000000, min_c=300000,
        base_u=180000, yield_bp=7500, grade_bp=10000, factor_bp=9800,
        deduction_u=5000, loss_bp=200,
    )
    d.update(over)
    return d


print("== UC02 基准车核算 ==")
r = calc.calc_profit(calc.CalcInput(**base_input()))
# 结算价 12.73；到场17640kg；收入224557.20；成本219600；利润4957.20
check("结算价=12.73", r["settle_yuan"] == 12.73, r["settle_yuan"])
check("到场重量=17640kg", r["arrive_kg"] == 17640.0, r["arrive_kg"])
check("收入=224557.20", abs(r["revenue_yuan"] - 224557.20) < 0.005, r["revenue_yuan"])
check("成本=219600.00", abs(r["cost_yuan"] - 219600.00) < 0.005, r["cost_yuan"])
check("利润=4957.20", abs(r["profit_yuan"] - 4957.20) < 0.005, r["profit_yuan"])

print("== 最高限价（天邦） ==")
q = calc.max_quote_u(calc.CalcInput(**base_input()), "天邦")
check("天邦上限=12.10", q["max_yuan"] == 12.10, q["max_yuan"])
check("12.10利润=3157.20", abs(q["detail"]["profit_yuan"] - 3157.20) < 0.005, q["detail"]["profit_yuan"])
check("再高一档12.11利润不足", q["next_reason"] == "利润不足", q["next_reason"])
check("12.11利润=2977.20", abs(q["next_detail"]["profit_yuan"] - 2977.20) < 0.005, q["next_detail"]["profit_yuan"])

print("== T39 边界：151头/119.9kg/预算222488.24，上限12.09 ==")
t39 = base_input(
    heads=151, avg_g=119900, buy_u=120900,
    freight_c=360000, funds_c=22248824, min_c=300000,
)
q39 = calc.max_quote_u(calc.CalcInput(**t39), "天邦")
check("T39上限=12.09", q39["max_yuan"] == 12.09, q39["max_yuan"])

print("== 平台精度：天邦拒绝12.105，牧原保留 ==")
# 天邦 12.105 不是0.01整数倍 -> 接口层拒绝
resp = client.post("/api/calc", json={**base_input(buy_u=121050), "platform": "天邦"})
check("天邦12.105被拒(422)", resp.status_code == 422, resp.status_code)
resp2 = client.post("/api/calc", json={**base_input(buy_u=121050), "platform": "牧原"})
check("牧原12.105可算(200)", resp2.status_code == 200, resp2.status_code)
# 牧原上限 12.1087
qmy = resp2.json()["max_quote"]
check("牧原上限≈12.1087", abs(qmy["max_yuan"] - 12.1087) < 0.0001, qmy["max_yuan"])

print("== UC05 保存批次编号递增 ==")
payload = {
    **base_input(), "platform": "天邦",
    "day": "2026-12-18", "region": "内蒙古", "breed": "杜洛克", "plant": "J01",
}
r1 = client.post("/api/plans", json=payload)
r2 = client.post("/api/plans", json=payload)
check("首次编号DY-001", r1.json()["plan_id"] == "DY-001", r1.json())
check("再次编号DY-002", r2.json()["plan_id"] == "DY-002", r2.json())
# 重读原样
g = client.get("/api/plans/DY-001")
check("刷新可查回且单价一致", g.status_code == 200 and g.json()["plan"]["base_u"] == 180000)

print("== UC06 结算偏差分解 ==")
# 基准车实重17500kg、实价12.65 -> 实际利润1775.00，总差-3182.20
settle = client.post("/api/plans/DY-001/settle", json={
    "actual_g": 17_500_000, "actual_u": 126500
})
check("结算接口200", settle.status_code == 200, settle.text)
d = settle.json()["deviation"]
check("实际利润=1775.00", abs(d["actual_profit_yuan"] - 1775.00) < 0.005, d)
check("总差额=-3182.20", abs(d["total_diff_yuan"] + 3182.20) < 0.01, d)
check("重量影响=-1782.20", abs(d["weight_effect_yuan"] + 1782.20) < 0.01, d)
check("价格影响=-1400.00", abs(d["price_effect_yuan"] + 1400.00) < 0.01, d)
check("两项之和=总差额", d["consistent"])

print("== T46 原值回填差额为0 ==")
# 用预计到场重量与预计结算价回填
g = client.get("/api/plans/DY-002").json()
exp_arrive_g = g["plan"] and None
# 直接用 calc 取预计值
inp = calc.CalcInput(**base_input())
expect = calc.calc_profit(inp)
back = calc.settle_deviation(expect, expect["arrive_g"], expect["settle_u"])
check("原值回填总差=0", abs(back["total_diff_yuan"]) < 0.01 and back["consistent"], back)

print("== 重复结算不新增第二条 ==")
client.post("/api/plans/DY-001/settle", json={"actual_g": 17_500_000, "actual_u": 126500})
with db.db_session() as conn:
    n = conn.execute("SELECT COUNT(*) c FROM outcome WHERE plan_id='DY-001'").fetchone()["c"]
check("outcome仅1条", n == 1, n)

print("== 非法实重拒绝 ==")
bad = client.post("/api/plans/DY-001/settle", json={"actual_g": 0, "actual_u": 126500})
check("实重0被拒(422)", bad.status_code == 422, bad.status_code)

print(f"\n结果：通过 {passed}，失败 {failed}")
sys.exit(1 if failed else 0)
