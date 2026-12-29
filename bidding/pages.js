'use strict'

// 筛选状态仅用于浏览，实际采购批次通过 choose 交给统一工作台。
const overview = { area: '', period: 7, query: '' }
const businessStates = { open: '待测算', bid: '已报价', dispatch: '已申报', settled: '已结算' }
const destinations = ['呼和浩特 · 城南屠宰场', '包头 · 东河屠宰场', '赤峰 · 松山屠宰场']
const formatHeads = n => Number(n).toLocaleString('zh-CN')
const escapeValue = text => String(text).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
const countHeads = list => list.reduce((total, b) => total + b.n, 0)
const weightedPrice = list => list.reduce((sum, b) => sum + b.n*b.kg*b.price, 0) /
  list.reduce((sum, b) => sum + b.n*b.kg, 0)
const regionNames = () => [...new Set(batches.map(b => b.area))]
const regionBatches = area => batches.filter(b => !area || b.area === area)
const currentSummary = () => data.summary.find(r => r.id === batch.id)
const pair = (k,v) => `<div class="value-row"><span>${k}</span><b>${v}</b></div>`
const nextButton = (title,action,disabled=false) =>
  `<button type="button" class="primary" onclick="${action}" ${disabled?'disabled':''}>${title} ${icon('ArrowRight')}</button>`

function metrics(items) {
  return '<div class="kpi-row">'+items.map(([name,value,note,ic]) =>
    `<article class="metric"><span>${name}</span><strong>${value}</strong><small>${note}</small>${icon(ic)}</article>`
  ).join('')+'</div>'
}

function trendPlot(avg) {
  // 原型行情为模拟序列。最后一点始终和当前筛选结果的加权均价一致。
  const points = [-.18,-.21,-.13,-.15,-.09,-.12,-.1,-.14,-.08,-.11,-.02,-.04,.03,0]
    .slice(-overview.period).map(n => +(avg+n).toFixed(2))
  const low = Math.floor((Math.min(...points)-.01)*10)/10
  const x = i => 53 + i*508/(points.length-1)
  const y = p => 181-(p-low)*395
  const coords = points.map((v,i) => x(i)+','+y(v)).join(' ')
  return `<svg viewBox="0 0 600 215" role="img" aria-label="近${points.length}天模拟均价，最新 ${fmt(avg)} 元每公斤">
    <defs><linearGradient id="price-fill" x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="#5866f8" stop-opacity=".24"/><stop offset="1" stop-color="#5866f8" stop-opacity=".01"/>
    </linearGradient></defs>
    ${[0,1,2,3,4].map(i=>`<path d="M53 ${181-i*39.5}H561" stroke="#dde4f5" stroke-dasharray="4 4"/>
      <text x="0" y="${185-i*39.5}">${(low+i/10).toFixed(2)}</text>`).join('')}
    <polygon points="53,181 ${coords} 561,181" fill="url(#price-fill)"/>
    <polyline points="${coords}" fill="none" stroke="#5664ec" stroke-width="3" stroke-linejoin="round"/>
    ${points.map((v,i)=>`<circle cx="${x(i)}" cy="${y(v)}" r="4.3" stroke="#5664ec" stroke-width="2.5" fill="#fff">
      <title>12/${25-points.length+i}　${fmt(v)} 元/kg</title></circle>
      ${points.length===7 || i%2 ? `<text text-anchor="middle" x="${x(i)}" y="207">12/${25-points.length+i}</text>` : ''}`).join('')}
    <text class="last-price" text-anchor="middle" x="561" y="${y(points.at(-1))-15}">${fmt(avg)}</text>
  </svg>`
}

function statusPill(key) {
  return `<span class="tag state-${key}">${businessStates[key]}</span>`
}

function batchRows(list) {
  return list.map(b => {
    const status = data.summary.find(s=>s.id===b.id)?.status || 'open'
    return `<tr><td>${b.id}</td><td><b>${b.farm}</b></td><td>${b.area}</td><td>${b.n}</td>
      <td>${b.kg}</td><td><b>${fmt(b.price)}</b></td><td>${statusPill(status)}</td>
      <td><button class="to-calc" onclick="choose('${b.id}')">利润测算 ${icon('ChevronRight')}</button></td></tr>`
  }).join('') || '<tr><td colspan="8" class="nothing">没有匹配的批次，请更换地区或搜索词。</td></tr>'
}

function searchMarket() {
  overview.query = $('market-query').value
  const term = overview.query.trim().toLowerCase()
  const list = regionBatches(overview.area).filter(b=>(b.id+' '+b.farm).toLowerCase().includes(term))
  $('batch-body').innerHTML = batchRows(list)
  $('batch-count').textContent = list.length+' 批'
}

function setRegion(area,view) {
  overview.area=area
  overview.query=''
  renderPage(view)
}

function batchesTable(list,market) {
  return `<section class="panel">
    <h2>采购批次 <small id="batch-count">${list.length} 批</small>
      ${market ? '<input id="market-query" type="search" aria-label="搜索供应商或批次号" placeholder="搜索供应商或批次号" oninput="searchMarket()">'
       : `<button class="to-calc" onclick="overview.query='';go('market')">全部批次 ${icon('ArrowRight')}</button>`}
    </h2>
    <div class="scroll"><table><thead><tr>
      <th>批次编号</th><th>供应商</th><th>地区</th><th>供应量（头）</th><th>均重（kg）</th><th>报价（元/kg）</th><th>状态</th><th>操作</th>
    </tr></thead><tbody id="batch-body">${batchRows(market?list:list.slice(0,4))}</tbody></table></div>
  </section>`
}

function homePage() {
  const list=regionBatches(overview.area), avg=weightedPrice(list)
  const counts=regionNames().map(area=>[area,countHeads(regionBatches(area))])
  const all=countHeads(batches)
  const pending=data.summary.filter(r=>list.some(b=>b.id===r.id)).reduce((s,r)=>s+Number(r.n)-Number(r.shipped),0)
  const x=evaluateQuote(draft)
  const palette=['#505eec','#21baa4','#ffb451']
  let total=0
  const stops=counts.map(([,n],i)=>{
    const offset=total
    total+=n
    return palette[i]+' '+100*offset/all+'% '+100*total/all+'%'
  }).join(',')
  return metrics([
    ['样本供应量（头）',formatHeads(countHeads(list)),`${overview.area||'全部地区'} · ${list.length} 批`,'Boxes'],
    ['加权均价（元/kg）',fmt(avg),'较上日下降 0.03 元/kg','ChartSpline'],
    ['当前批次预计利润',x.valid?'¥ '+fmt(x.profit):'参数待核对',batch.id,'Wallet'],
    ['未分配数量（头）',formatHeads(pending),'已报价数量减已分配数量','Truck']
  ])+`<div class="overview-grid">
    <section class="panel trend-panel">
      <h2>采购价格走势 <small>元/kg</small>
        <span class="period">${[7,14].map(d=>`<button aria-pressed="${d===overview.period}" onclick="overview.period=${d};renderPage('home')">近${d}天</button>`).join('')}</span>
      </h2>
      <div class="trend">${trendPlot(avg)}</div>
      <small>${overview.area||'全部地区'}　按采购重量加权，历史走势为模拟数据。</small>
    </section>
    <section class="panel supply-panel">
      <h2>地区供应分布<button class="to-calc" onclick="setRegion('','home')">全部地区</button></h2>
      <div class="distribution">
        <div class="region-ring" style="background:conic-gradient(${stops})"><div><b>${formatHeads(all)}</b><small>总供应量 / 头</small></div></div>
        <div class="region-list">${counts.map(([area,n],i)=>`<button aria-pressed="${area===overview.area}" onclick="setRegion('${area}','home')">
          <span><i style="background:${palette[i]}"></i>${area}</span><b>${formatHeads(n)}</b><small>${(n/all*100).toFixed(1)}%</small>
        </button>`).join('')}</div>
      </div>
      <small>点击地区名称即可联动筛选供应量、价格与批次。</small>
    </section>
  </div>`+batchesTable(list,false)
}

function marketPage() {
  return `<div class="markets">${['',...regionNames()].map((area,i)=>{
    const list=regionBatches(area), prices=list.map(b=>b.price)
    return `<button class="market-choice" aria-pressed="${area===overview.area}" onclick="setRegion('${area}','market')">
      <span>${area||'全部地区'}<small>${list.length} 批</small></span>
      <strong>${fmt(weightedPrice(list))} <small>元/kg</small></strong>
      <div class="progress"><i style="width:${100*countHeads(list)/countHeads(batches)}%"></i></div>
      <span><small>${formatHeads(countHeads(list))} 头</small><small>最低 ${fmt(Math.min(...prices))} 元/kg</small></span>
    </button>`
  }).join('')}</div>`+batchesTable(regionBatches(overview.area),true)
}

function batchInfo() {
  return `<section class="panel batch-strip">
    <b>${batch.farm}</b><small>${batch.area}　${batch.id}</small>
    ${statusPill(currentSummary()?.status||'open')}
    <button class="to-calc" onclick="go('market')">${icon('ArrowLeftRight')} 切换批次</button>
  </section>`
}
function numericField(name,title,value,{min=0,max=1e9,step=.01,id='biz-'+name,disabled=false}={}) {
  return `<label>${title}<input id="${id}" type="number" name="${name}" min="${min}" max="${max}" step="${step}" value="${escapeValue(value)}" required ${disabled?'disabled':''}></label>`
}
function moneyLine(label,value) { return pair(label,'¥ '+fmt(value)) }
function calcPage() {
  const inputs=[
    ['n','采购数量 / 头',{min:1,max:batch.n,step:1}],
    ['kg','平均重量 / kg',{min:.01,max:1000}],
    ['price','采购单价 / 元每 kg',{min:.0001,max:10000,step:.0001}],
    ['sell','预计结算价 / 元每 kg',{min:.0001,max:1000,step:.0001}],
    ['loss','运输损耗率 / %',{max:99.99}],
    ['fee','运杂费 / 元'],
    ['min','最低利润 / 元'],
    ['cash','可用资金 / 元']
  ]
  return batchInfo()+`<div class="biz-grid">
    <section class="panel">
      <h2>采购与运输参数 <small>${draft.platform}</small></h2>
      <form id="calc-form" class="fields" oninput="updateCalc(event.target)" onsubmit="return false">
        ${inputs.map(([k,title,opts])=>numericField(k,title,draft[k],opts)).join('')}
      </form>
      <p class="rule">本批供应上限 ${batch.n} 头。预计收入按扣除损耗后的重量计算，采购货款按出场重量计算。</p>
    </section>
    <section class="panel outcome" id="calc-out" aria-live="polite"></section>
  </div>`
}

function updateCalc(el) {
  if(el){
    draft[el.name]=el.value
    saveDraft()
  }
  const x=evaluateQuote(draft)
  const valid=x.valid && $('calc-form').checkValidity()
  const hint=+draft.n>batch.n?'采购数量超过本批供应上限。':x.why||'请确认参数取值范围和小数位。'
  $('calc-out').innerHTML='<h2>整车测算</h2>'+(!valid?`<div class="notice bad">${hint}</div>`:`
    <div class="spot ${x.margin<0?'negative':''}"><span>预计净利润 / 元</span><strong>¥ ${fmt(x.profit)}</strong></div>
    ${pair('预计到厂重量',fmt(x.w*(1-Number(draft.loss)/100))+' kg')}
    ${moneyLine('预计收入',x.income)}${moneyLine('采购货款',x.buy)}${moneyLine('运输及其他费用',Number(draft.fee))}
    ${pair('最高可报单价',x.max>0?'¥ '+x.max.toFixed(x.d)+' / kg':'无可行价')}
    <div class="notice ${x.why?'bad':''}">${x.why||'每公斤加价一分，整车利润将减少 '+fmt(x.w*.01)+' 元。'}</div>
  `)+nextButton('进入智能竞价',"go('bid')",!valid)
}

function dispatchPage() {
  const old=data.ship
  return batchInfo()+`<section class="panel">
    <h2>接收计划 <small>${old?'已确认':data.lock?'使用最近一次有效报价':'采购前预演'}</small></h2>
    <form id="ship-form" class="fields three-fields" oninput="planPreview()" onsubmit="return false">
      <label>接收单位<select id="dp-site" ${old?'disabled':''}>${destinations.map(s=>`<option ${s===old?.destination?'selected':''}>${s}</option>`).join('')}</select></label>
      ${numericField('capacity','可接收容量 / 头',old?.capacity??130,{id:'dp-cap',max:100000,step:1,disabled:!!old})}
      ${numericField('offer','本批申报价 / 元每 kg',old?.price??12.72,{id:'dp-price',min:.01,max:999,disabled:!!old})}
    </form>
  </section><div id="plan-out" aria-live="polite"></div>`
}

function allocation(capacity,price) {
  const rows=[
    {id:'乙 · 示范批次',price:12.65,n:100,color:'#1dbba0'},
    {id:batch.id,price,n:Number(data.lock?.n??batch.n),color:'#5761eb',own:true},
    {id:'甲 · 示范批次',price:12.8,n:150,color:'#f0ab44'}
  ].sort((a,b)=>a.price-b.price)
  let left=capacity
  for(const row of rows){
    row.got=Math.min(left,row.n)
    left-=row.got
  }
  return {rows,left,own:rows.find(r=>r.own)}
}

async function planPreview(confirmPlan=false) {
  const out=$('plan-out')
  if(!$('ship-form').checkValidity()){
    out.innerHTML='<div class="notice bad">容量请输入 0 至 100000 的整数，申报价请输入 0.01 至 999 的金额，最多两位小数。</div>'
    return
  }
  const capacity=Number($('dp-cap').value),price=Number($('dp-price').value),destination=$('dp-site').value
  const {rows,left,own}=allocation(capacity,price)
  if(confirmPlan && !data.ship && data.lock && own.got){
    await send('dispatch',{capacity,price,destination})
    return
  }
  const info=own.got===0?'本批暂未分配到容量。':own.got<own.n?'本批剩余 '+(own.n-own.got)+' 头未分配。':'本批可全部接收。'
  out.innerHTML=metrics([
    ['本批分配（头）',own.got,'本批申请 '+own.n+' 头','Truck'],
    ['申请总量（头）',countHeads(rows),'含两个示范批次','Boxes'],
    ['已分配（头）',capacity-left,'按申报价从低到高分配','ClipboardCheck'],
    ['剩余容量（头）',left,'计划容量 '+capacity+' 头','ChartSpline']
  ])+`<section class="panel">
    <h2>容量分配 <small>同价按申报先后排序</small></h2>
    <div class="progress allocation">${rows.filter(r=>r.got).map(r=>`<i style="background:${r.color};width:${100*r.got/capacity}%"></i>`).join('')}</div>
    <div class="scroll"><table><thead><tr><th>申报批次</th><th>报价（元/kg）</th><th>申请（头）</th><th>分配（头）</th><th>未分配（头）</th><th>状态</th></tr></thead>
      <tbody>${rows.map(r=>`<tr class="${r.own?'own-row':''}"><td><i class="dot" style="background:${r.color}"></i>${r.id}${r.own?' · 本批':''}</td>
        <td>${r.price.toFixed(2)}</td><td>${r.n}</td><td><b>${r.got}</b></td><td>${r.n-r.got}</td>
        <td>${!r.got?'等待分配':r.got<r.n?'部分分配':'全部分配'}</td></tr>`).join('')}</tbody>
    </table></div>
    <div class="biz-footer"><small>${data.lock?info+' '+(data.ship?'已保存本次分配。':'确认后，本轮分配不可更改。'):'当前按批次供应量预演，请先在智能竞价确认报价。'}</small>
      ${!data.lock?nextButton('前往智能竞价',"go('bid')"):data.ship?nextButton('查看结算复盘',"go('review')"):nextButton('确认分配并复盘','planPreview(true)',!own.got)}
    </div>
  </section>`
}


function reviewPage() {
  const {lock:x,ship,records,round_no}=data
  const done=records.find(r=>r.round_no===round_no)
  const history=`<section class="panel"><h2>批次结算记录 <small>共 ${records.length} 条</small></h2>
    <div class="scroll"><table><thead><tr><th>轮次</th><th>头数</th><th>到厂净重（kg）</th><th>单价（元/kg）</th><th>费用（元）</th><th>预估利润（元）</th><th>实际利润（元）</th></tr></thead>
    <tbody>${records.map(r=>`<tr><td>第 ${r.round_no} 轮</td><td>${r.n}</td><td>${fmt(r.actual)}</td><td>${r.final}</td><td>${fmt(r.extra)}</td><td>${fmt(r.expected)}</td><td><b>${fmt(r.profit)}</b></td></tr>`).join('')||'<tr><td class="nothing" colspan="7">本批暂无结算记录</td></tr>'}</tbody></table></div></section>`
  if(!ship) return batchInfo()+`<section class="panel"><h2>到厂结算</h2>
    <div class="biz-footer"><small>请先确认采购报价并完成调运分配，系统将按分配头数计算成本。</small>
    ${x?nextButton('前往调运申报',"go('dispatch')"):nextButton('前往智能竞价',"go('bid')")}</div></section>`+history
  return batchInfo()+`<div class="biz-grid"><section class="panel">
    <h2>到厂验收 <small>${ship.destination} · ${ship.n} 头</small></h2>
    <form id="settle-form" class="fields" oninput="reviewPreview()" onsubmit="return false">
      ${numericField('actual','实际到厂净重 / kg',done?.actual??(ship.n*x.kg*(1-x.loss/100)).toFixed(2),{min:.01,max:1e7,disabled:!!done})}
      ${numericField('final','实际销售价 / 元每 kg',done?.final??x.sell,{min:.0001,max:10000,step:.0001,disabled:!!done})}
      ${numericField('extra','实际运杂费 / 元',done?.extra??(x.fee*ship.n/x.n).toFixed(2),{disabled:!!done})}
    </form>
    <p class="rule">${done?'本轮已结算，以下为已确认的采购数据。':'默认按预计值填入，请按实际验收单修改。预计运杂费按已分配头数占比分摊。'}</p>
    ${pair('采购价',x.price+' 元/kg')}${pair('出场重量',fmt(ship.n*x.kg)+' kg')}${moneyLine('采购货款',ship.n*x.kg*x.price)}
  </section><section class="panel outcome" id="review-out" aria-live="polite"></section></div>`+history
}

async function reviewPreview(save=false) {
  const output=$('review-out')
  if(!$('settle-form').checkValidity()){
    output.innerHTML='<div class="notice bad">净重和单价必须大于零，运杂费不能为负。单价最多四位小数，其余最多两位。</div>'
    return
  }
  const {lock:x,ship,records,round_no}=data
  const done=records.find(r=>r.round_no===round_no)
  const [actual,final,extra]=['actual','final','extra'].map(k=>Number($('biz-'+k).value))
  if(save&&!done){
    await send('settle',{actual,final,extra})
    return
  }
  const arrival=ship.n*x.kg*(1-x.loss/100), fee=x.fee*ship.n/x.n, cost=ship.n*x.kg*x.price
  const profit=done?.profit??(actual*final-cost-extra), expected=done?.expected??(arrival*x.sell-cost-fee)
  output.innerHTML=`<h2>利润复盘 <small>第 ${round_no} 轮</small></h2>
    <div class="spot ${profit<0?'negative':''}"><span>${done?'已结算利润':'结算预览'} / 元</span><strong>¥ ${fmt(profit)}</strong></div>
    ${moneyLine('预计利润',expected)}${moneyLine('利润偏差',profit-expected)}
    ${moneyLine('重量变动影响',(actual-arrival)*x.sell)}${moneyLine('售价变动影响',(final-x.sell)*actual)}${moneyLine('费用变动影响',fee-extra)}
    ${done?nextButton('开启新一轮','resetDemo()'):nextButton('确认结算','reviewPreview(true)')}`
}

function renderPage(page) {
  $('content').innerHTML=({home:homePage,market:marketPage,calc:calcPage,dispatch:dispatchPage,review:reviewPage})[page]()
  if(page==='market'){
    $('market-query').value=overview.query
    searchMarket()
  }
  if(page==='calc') updateCalc()
  if(page==='dispatch') planPreview()
  if(page==='review' && data.ship) reviewPreview()
}
