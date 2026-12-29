'use strict';

// 输入为表单原始字符串。先校验精度再转整数，避免先转浮点造成静默舍入。
function evaluateQuote(input) {
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const p = ['天邦','牧原','正大','新希望','德康'].includes(src.platform) ? src.platform : '';
  const t = p === '天邦', d = t ? 2 : 4;
  function scaled(key, digits, low, high) {
    const value = src[key];
    if (typeof value !== 'string' || value.length > 24 || !/^\d+(?:\.\d+)?$/.test(value)) return null;
    const [whole, frac = ''] = value.split('.');
    if (frac.length > digits) return null;
    const n = BigInt(whole + frac.padEnd(digits, '0'));
    return n < low || n > high ? null : n;
  }
  const count = scaled('count',0,0n,99999n), seconds = scaled('sec',0,0n,86400n);
  const n = scaled('n',0,1n,10000n), kg = scaled('kg',2,1n,100000n);
  const sell = scaled('sell',4,1n,10000000n), loss = scaled('loss',2,0n,9999n);
  const fee = scaled('fee',2,0n,100000000000n), cash = scaled('cash',2,0n,100000000000n);
  const min = scaled('min',2,0n,100000000000n), price = scaled('price',4,1n,100000000n);
  const s = Number(seconds), c = Number(count), raw = price === null ? '' : src.price;
  if (!p || [count,seconds,n,kg,sell,loss,fee,cash,min,price].includes(null)) {
    return {valid:false,p,t,s,c,d,raw,w:0,income:0,base:0,max:0,buy:0,profit:0,margin:0,next:s,
      why:'请检查平台、参数范围和精度，报价须为正数且最多四位小数'};
  }

  // 重量按 0.01 kg、损耗按万分比、单价按 0.0001 元计，乘积单位为 10^-10 元。
  const weight = n * kg, cent = 100000000n;
  const gross = weight * (10000n - loss) * sell, net = gross - fee * cent;
  const spent = weight * price * 10000n, earned = net - spent, extra = earned - min * cent;
  const budget = cash * cent, allowed = net - min * cent;
  const cap = budget < allowed ? budget : allowed;
  const unit = weight * (t ? 1000000n : 10000n);
  // BigInt 除法向零截断；负的非整数商还需向下取整。
  const limit = cap / unit - (cap < 0n && cap % unit !== 0n ? 1n : 0n);
  const yuan = amount => Number(amount) / 1e10;
  const fmt = amount => (Number((amount + cent/2n) / cent) / 100)
    .toLocaleString('zh-CN', {minimumFractionDigits:2, maximumFractionDigits:2});
  const next = s + (s > 0 && p === '牧原' && s <= 30 ? 60 :
    s > 0 && ['正大','新希望'].includes(p) && s <= 300 ? 300 : 0);
  const why = t && price % 100n !== 0n ? '天邦仅接受整分报价，请修改小数位' :
    !s ? '本轮已截止' :
    t && c >= 3 ? '本轮 3 次报价已用完' :
    spent > budget ? '资金不足，超出预算 ' + fmt(spent-budget) + ' 元' :
    extra < 0n ? '利润不足，低于底线 ' + fmt(-extra) + ' 元' :
    p === '德康' ? '请人工核对标段底价与延时规则，暂不自动放行' : '';
  return {valid:true,p,t,s,c,d,raw,w:Number(weight)/100,income:yuan(gross),base:yuan(net),
    max:Number(limit)/(10**d),buy:yuan(spent),profit:yuan(earned),margin:yuan(extra),next,why};
}
if (typeof module !== 'undefined' && module.exports) module.exports = evaluateQuote;
