'use strict'
const fs = require('node:fs'), path = require('node:path');
const src = path.resolve(__dirname, './rules.js');
const evaluate = require(src);
const code = fs.readFileSync(src, 'utf8').split(/\r?\n/).slice(38,40).join('\n');
if (!code.includes('const next =') || !code.includes('includes(p)')) throw Error('源码位置已改变，请重新核实判定');
const sample = {count:'0',n:'150',kg:'120',sell:'12.73',loss:'2',fee:'3600',cash:'230000',min:'3000',price:'12.10'};
const cases = [
  ['W01','牧原',30,'真','未执行',90,''],
  ['W02','牧原',31,'假','假',31,''],
  ['W03','正大',300,'假','真',600,''],
  ['W04','正大',301,'假','假',301,''],
  ['W05','新希望',1,'假','真',301,''],
  ['W06','牧原',0,'假','假',0,'本轮已截止'],
  ['W07','天邦',30,'假','假',30,'']
];
const rows = cases.map(([id,platform,s,a,b,next,why])=>{
  const input = {...sample,platform,sec:String(s)};
  const result = evaluate(input);
  const pass = result.valid && result.next===next && result.why===why;
  return {id,input,a,b,expected:{next,why},actual:{next:result.next,why:result.why,valid:result.valid},pass};
});
const text = [
 '# 自动延时白盒测试记录','',
 '测试对象为独立竞价版金鸣起竞价/rules.js 第 39–40 行的 evaluateQuote(input) 余秒计算表达式。直接加载原始模块，不改业务代码，不连接数据库。','',
 '```js',code,'```','',
 '覆盖标准为判定覆盖。判定 A 检查牧原是否处于 1 至 30 秒的延时区间。只有 A 为假才执行判定 B，检查正大或新希望是否处于 1 至 300 秒区间。每个判定的真、假各至少取一次。路径列通过代码和输入推导，实际结果列来自原函数返回值。','',
 '基准车 150 头，均重 120 kg，预计结算价 12.73 元/kg，损耗率 2%，运杂费 3,600 元，资金 23 万元，最低利润 3,000 元，报价 12.10 元/kg，本人已报 0 次。仅改变平台和余秒。','',
 '|编号|平台|输入余秒|A|B|预期余秒及状态|实际余秒及状态|结论|','|---|---|---:|---|---|---|---|---|',
 ...rows.map(r=>[r.id,r.input.platform,r.input.sec,r.a,r.b,r.expected.next+' 秒，'+(r.expected.why||'允许报价'),r.actual.next+' 秒，'+(r.actual.why||'允许报价'),r.pass?'通过':'失败'].join('|')).map(r=>'|'+r+'|'),'',
 '共 '+rows.length+' 例，'+rows.filter(r=>r.pass).length+' 例通过。W01、W02、W03 覆盖两个判定的四个结果，W04 至 W07 补测超窗、另一平台、截止及不延时场景。结果仅适用于余秒表达式，不代表全部分支、接口并发或界面计时均已覆盖。','',
 '运行版本 '+process.version+'。复现时在本目录执行 `node white.cjs`。'
];
fs.writeFileSync(path.join(__dirname,'测试记录.md'),text.join('\n'),'utf8');
fs.writeFileSync(path.join(__dirname,'实测.json'),JSON.stringify({code,rows},null,2),'utf8');
console.log(text.slice(12).join('\n'));
if(rows.some(r=>!r.pass))process.exitCode=1;
