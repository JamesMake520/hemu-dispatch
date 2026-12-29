function flowData(){
 const b=state.batch
 state.flows??={}
 return state.flows[b.id]??={n:b.n,kg:b.kg,buy:b.price,sell:12.5,loss:1,fee:2950,min:2000,cash:300000,history:[]}
}
function flowMath(x){
 const weight=x.kg*x.n, arrival=weight*(1-x.loss/100), income=arrival*x.sell, spend=weight*x.buy
 const profit=income-spend-x.fee, line=(income-x.fee-x.min)/weight, funds=x.cash/weight
 const limit=Math.floor(Math.min(line,funds)*100+0.000001)/100
 return {weight,arrival,income,spend,profit,line,funds,limit}
}
function flowChange(el){
 if(!el.checkValidity()){el.reportValidity();document.getElementById('flowresult').style.visibility='hidden';return}
 const x=flowData()
 x[el.name]=+el.value
 save()
 document.getElementById('flowresult').style.visibility=[...document.querySelectorAll('.fx input')].every(e=>e.checkValidity())?'visible':'hidden'
 document.getElementById('flowresult').innerHTML=flowResult(document.querySelector('.fx').dataset.page,x)
}
function flowStep(n){
 const x=flowData()
 x.buy=Math.max(0.01,Math.min(9999,Math.round(x.buy*100+n)/100))
 save();render()
}
function flowAccept(){
 const x=flowData(),m=flowMath(x)
 if(x.buy>m.limit)return toast('当前报价超出限价')
 if(x.lock&&!confirm('更新已保存的采购方案？原结算记录将保留在历史列表中。'))return
 if(state.ship?.id===state.batch.id)state.ship=null
 x.reviewCount=null
 x.lock={...x,history:undefined,lock:undefined,records:undefined}
 x.actual=+m.arrival.toFixed(2);x.final=x.sell;x.extra=x.fee
 x.history.unshift([x.buy,m.profit])
 state.confirmed=state.batch.id
 save();go('dispatch')
}
function flowPart(x){
 const n=state.ship?.id===state.batch.id?Math.min(state.ship.n,x.lock.n):x.reviewCount||x.lock.n
 const part={...x.lock,n,fee:x.lock.fee*n/x.lock.n}
 return part
}
function flowSettle(){
 const x=flowData()
 x.records??=[]
 x.records.unshift([x.actual,x.final,x.extra,x.actual*x.final-x.extra-flowMath(flowPart(x)).spend,flowMath(flowPart(x)).profit])
 save();render();toast('已保存本次结算记录')
}
function flowRow(label,value){return '<div class="fxrow"><span>'+label+'</span><strong>'+value+'</strong></div>'}
function flowResult(page,x){
 const fmt=v=>'¥ '+money(v),m=flowMath(x),row=flowRow
 const metric=(txt,val,ok)=>'<div class="fxmetric '+(ok?'':'fxbad')+'">'+txt+'<div>'+val+'</div></div>'
 if(page==='review'){
 const z=flowMath(flowPart(x)),net=x.actual*x.final-z.spend-x.extra
 return '<h3>盈亏对照</h3>'+metric('实际净利润（元）',fmt(net),net>=0)+row('预计净利润',fmt(z.profit))+row('重量差异影响',fmt((x.actual-z.arrival)*x.lock.sell))+row('售价差异影响',fmt((x.final-x.lock.sell)*x.actual))+row('费用差异影响',fmt(x.lock.fee-x.extra))+row('实际与预计差额',fmt(net-z.profit))+'<button class="primary" onclick="flowSettle()">保存结算记录</button>'
 }
 const ok=x.buy<=m.limit
 const line=m.limit>0?fmt(m.limit)+' / kg':'无可行报价'
 if(page==='calc')return '<h3>测算结果</h3>'+metric('预计净利润（元）',fmt(m.profit),ok)+row('预计到厂重量',money(m.arrival)+' kg')+row('销售收入',fmt(m.income))+row('采购货款',fmt(m.spend))+row('运输及其他费用',fmt(x.fee))+row('最高可报单价',line)+'<button class="primary" onclick="go(\'bid\')">进入智能竞价　→</button>'
 const step=Math.round((m.limit-x.buy)*100)
 return '<h3>报价评估</h3>'+metric(ok?'最高可报单价':'超出限价 · '+(m.funds<m.line?'可用资金不足':'利润低于底线'),line,ok)+row('预计利润',fmt(m.profit))+row('利润底线',fmt(x.min))+row('采购货款 / 可用资金',fmt(m.spend)+' / '+fmt(x.cash))+row('限制因素',m.funds<m.line?'可用资金':'最低利润')+'<p class="fxhint">'+(ok?step===0?'已达到限价，请勿继续加价。':'最多还能加价 '+step+' 次，每次 0.01 元/kg。':'请下调报价或返回测算页调整参数。')+'</p><button class="primary" onclick="flowAccept()" '+(ok?'':'disabled')+'>确认采购方案并申报　→</button>'
}
function flow(page){
 const b=state.batch,x=flowData(),m=flowMath(x)
 const field=(k,name,u,min=0,max=99999999,step=.01)=>`<label>${name}<span><input type="number" name="${k}" value="${x[k]}" min="${min}" max="${max}" step="${step}" required oninput="flowChange(this)">${u}</span></label>`
 const css=`<style>
 .fx{font-size:14px;color:#223d37}.fx h3{font-size:17px;margin:0 0 20px}.fx .fxhead,.fxrow,.fxsteps{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
 .fx .fxhead{margin-bottom:18px;padding:17px 22px}.fxhead b{margin-right:18px}.fxrow{padding:14px 0;border-bottom:1px solid #edf1ef;color:#60716b}.fxrow strong{font-variant-numeric:tabular-nums;color:#233831}
 .fx label{display:block;color:#576861;font-size:13px}.fx label span{display:flex;align-items:center;gap:6px;white-space:nowrap;padding:0 12px;border:1px solid #dfe7e3;border-radius:8px;margin-top:9px;font-size:12px;color:#80918b}
 .fx label span:focus-within{border-color:#139e73}.fx input{outline:none;background:none;border:0;width:100%;min-width:0;padding:12px 0;font-size:16px;color:#223d37}.fx input:invalid{color:#b73c2f}
 .fxmetric{padding:22px;background:#e9f7f0;color:#087650;border-radius:12px}.fxmetric div{font-size:clamp(23px,2.3vw,34px);font-weight:650;margin-top:8px;font-variant-numeric:tabular-nums}
 .fxbad{background:#fff1ed;color:#ba4324}.fx button.primary{justify-content:center;margin-top:20px;width:100%;padding:13px}.fx button:disabled{opacity:.45;cursor:not-allowed}
 .fxhint{line-height:1.8;font-size:13px;background:#f5f8f7;padding:12px 16px;border-radius:8px;color:#596f67;margin:16px 0 0}
 .fxsteps{justify-content:center;flex-wrap:nowrap;margin:35px 0}.fxsteps input{text-align:center;font-size:31px;font-weight:bold;max-width:180px}.fxsteps button{border:1px solid #d7e4df;border-radius:9px;padding:12px;color:#107652;background:white;white-space:nowrap}
 .fx .fxlink{color:#087650;background:none;border:0;padding:3px}.fx .fxfields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,max(145px,42%)),1fr));gap:20px}
 </style>`
 const head=css+`<div class="fx" data-page="${page}"><div class="panel fxhead"><div><b>${b.farm}</b><span class="muted">${b.area}　·　${b.id}</span></div><button class="fxlink" onclick="go('market')">切换批次 ⇄</button></div>`
 if(page==='review'&&!x.lock)return head+`<div class="panel" style="text-align:center;padding:56px"><h3>当前批次没有采购方案</h3><p class="muted">确认报价后，系统会保存当时的测算结果，供到厂结算时核对。</p><button class="primary" style="width:auto" onclick="go('bid')">前往智能竞价 →</button></div></div>`
 let left='',bottom=''
 if(page==='calc'){
 left='<h3>采购与运输参数</h3><div class="fxfields">'+field('n','采购数量','头',1,b.n,1)+field('kg','平均重量','kg/头',.01,999)+field('buy','采购单价','元/kg',.01,9999)+field('sell','预计售价','元/kg',.01,9999)+field('loss','运输损耗率','%',0,99)+field('fee','运输及其他费用','元')+field('min','最低净利润','元')+field('cash','采购可用资金','元')+'</div><p class="fxhint">预计到厂重量按采购总重扣除运输损耗。净利润为销售收入减去采购货款和各项费用。</p>'
 }else if(page==='bid'){
 left=`<h3>模拟竞价</h3><div style="text-align:center;margin-top:30px" class="muted">当前报价（元/kg）</div><div class="fxsteps"><button onclick="flowStep(-1)">− 0.01</button><input aria-label="报价" type="number" min="0.01" max="9999" step=".01" name="buy" value="${Number(x.buy).toFixed(2)}" required oninput="flowChange(this)"><button onclick="flowStep(1)">＋ 0.01</button></div>${flowRow('采购规模',x.n+' 头 × '+x.kg+' kg')}${flowRow('每加价 0.01 元/kg，利润减少','¥ '+money(m.weight*.01))}<p class="fxhint">根据利润底线和资金上限分别计算最高报价，取较低值并向下保留两位小数。模拟操作不会向外部平台下单。</p><br><button class="fxlink" onclick="go('calc')">← 返回调整测算参数</button>`
 if(x.history.length)bottom='<h3>已确认方案</h3>'+x.history.map(a=>flowRow('报价 '+money(a[0])+' 元/kg','预计利润 ¥ '+money(a[1]))).join('')
 }else{
 const part=flowPart(x),z=flowMath(part)
 if(x.reviewCount!==part.n){
  x.reviewCount=part.n;x.actual=+z.arrival.toFixed(2);x.extra=+part.fee.toFixed(2);save()
 }
 left='<h3>到厂实绩登记</h3>'+flowRow('确认采购',x.lock.n+' 头 · '+money(x.lock.buy)+' 元/kg')+flowRow('本次结算（按头数分摊费用）',part.n+' 头')+flowRow('预计到厂重量',money(z.arrival)+' kg')+'<br><div style="display:grid;gap:18px">'+field('actual','实际到厂净重','kg',.01)+field('final','实际销售单价','元/kg',.01,9999)+field('extra','实际运输及其他费用','元')+'</div>'
 if(x.records?.length)bottom='<h3>结算记录 · 最新在前</h3>'+x.records.map(a=>flowRow(money(a[0])+' kg × '+money(a[1])+' 元/kg · 费用 '+money(a[2])+' 元','净利润 ¥ '+money(a[3])+'　差额 ¥ '+money(a[3]-a[4]))).join('')
 }
 return head+'<div class="grid2"><div class="panel">'+left+'</div><div class="panel" id="flowresult">'+flowResult(page,x)+'</div></div>'+(bottom?'<div class="panel" style="margin-top:18px">'+bottom+'</div>':'')+'</div>'
}
