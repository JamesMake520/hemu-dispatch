function routePlan(capacity, price) {
  const b = state.batch;
  const rows = [
    {id:'乙 · 示范批次', price:12.65, n:100},
    {id:b.id, price, n:+b.n, own:true},
    {id:'甲 · 示范批次', price:12.80, n:150}
  ].sort((a,b)=>a.price-b.price);
  let left=capacity;
  for (const row of rows) {
    row.got=Math.min(row.n,left);
    left-=row.got;
  }
  return {rows,left,own:rows.find(r=>r.own),total:250+Number(b.n)};
}
function dispatch() {
  const b=state.batch, old=state.ship?.id===b.id?state.ship:null;
  const capacity=old?.capacity??130, price=old?.price??12.72;
  const purchased=state.confirmed===b.id;
  return `<style>
  .dp-wrap{display:grid;gap:18px;color:#203b33}
  .dp-wrap h3{font-size:17px;margin:0;font-weight:650}
  .dp-head,.dp-actions{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
  .dp-wrap small{font-weight:400;font-size:13px}
  .dp-tag{font-size:12px;padding:5px 10px;background:#e6f6ee;color:#077655;border-radius:6px;white-space:nowrap}
  .dp-form{display:grid;grid-template-columns:1.3fr 1fr 1fr;gap:20px;margin-top:22px}
  .dp-form label{font-size:13px;color:#547065}
  .dp-form input,.dp-form select{display:block;width:100%;box-sizing:border-box;font-size:15px;height:42px;background:white;color:#203b33;border:1px solid #dce5df;border-radius:8px;padding:0 12px;margin-top:9px}
  .dp-metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:22px 0}
  .dp-metrics div{background:#f5f8f7;padding:15px 18px;border-radius:10px;font-size:13px}
  .dp-metrics strong{font-size:25px;display:block;margin-top:6px;font-weight:600;font-variant-numeric:tabular-nums}
  .dp-bar{height:8px;background:#edf2f0;border-radius:8px;display:flex;overflow:hidden;gap:2px}
  .dp-caption{margin:10px 0 22px;font-size:13px;line-height:1.7}
  .dp-actions{margin-top:20px}
  .dp-actions .muted{max-width:65%;font-size:13px}
  .dp-wrap button:disabled{opacity:.55;cursor:not-allowed}
  .dp-wrap table{width:100%;white-space:nowrap}
  .dp-dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:8px}
  @media(max-width:800px){.dp-form{grid-template-columns:1fr}.dp-metrics{grid-template-columns:repeat(2,1fr)}.dp-wrap,.dp-wrap .panel{min-width:0}.dp-actions .muted{max-width:none}}
  </style><div class="dp-wrap">
  <section class="panel">
    <div class="dp-head"><h3>接收计划</h3><span class="dp-tag">${b.farm} · ${b.id} · ${purchased?'已采购':'采购前预演'}</span></div>
    <div class="dp-form" oninput="refreshRoute()">
      <label>接收单位<select id="dp-site">${['呼和浩特 · 城南屠宰场','包头 · 东河屠宰场','赤峰 · 松山屠宰场'].map(x=>`<option ${old?.destination===x?'selected':''}>${x}</option>`).join('')}</select></label>
      <label>可接收容量（头）<input type="number" id="dp-cap" min="0" max="100000" step="1" required value="${capacity}"></label>
      <label>本批申报价（元/kg）<input type="number" id="dp-price" min="0.01" max="999" step="0.01" required value="${price.toFixed(2)}"></label>
    </div>
  </section>
  <section class="panel">
    <div class="dp-head"><h3>容量分配</h3><small class="muted">申报价从低到高 · 同价按申报先后</small></div>
    <div id="dp-output" aria-live="polite">${routeOutput(capacity,price,old?.destination??'呼和浩特 · 城南屠宰场')}</div>
  </section></div>`;
}
function routeOutput(capacity,price,destination) {
  const {rows,left,own,total}=routePlan(capacity,price);
  const purchased=state.confirmed===state.batch.id;
  const old=state.ship;
  const done=purchased&&old?.id===state.batch.id&&old.price===price&&old.capacity===capacity&&old.destination===destination&&old.n===own.got;
  const color=r=>r.own?'#0b956c':r.price===12.65?'#7a9bc2':'#dbad62';
  const note=own.got===0?'容量已被占用或为零，请调整接收计划。':own.got<own.n?`本批可调运 ${own.got} 头，剩余 ${own.n-own.got} 头待安排。`:'本批可全部接收。';
  return `<div class="dp-metrics">${[['申请总量',total],['已分配',capacity-left],['剩余容量',left],['本批分配',own.got]].map(([k,n],i)=>`<div>${k}<strong class="${i===3?'green':''}">${n} <small>头</small></strong></div>`).join('')}</div>
  <div class="dp-bar">${rows.filter(r=>r.got).map(r=>`<i style="background:${color(r)};width:${r.got/capacity*100}%"></i>`).join('')}</div>
  <div class="dp-caption muted">接收容量使用率 ${capacity?(100-100*left/capacity).toFixed(1)+'%':'—'}　·　${note}</div>
  <div style="overflow-x:auto"><table><thead><tr><th>申报批次</th><th>申报价（元/kg）</th><th>申请（头）</th><th>分配（头）</th><th>待安排（头）</th><th>状态</th></tr></thead>
  <tbody>${rows.map(r=>`<tr style="${r.own?'background:#f1fbf6':''}"><td><span class="dp-dot" style="background:${color(r)}"></span>${r.id}${r.own?' · 本批':''}</td><td>${r.price.toFixed(2)}</td><td>${r.n}</td><td><b>${r.got}</b></td><td>${r.n-r.got}</td><td><span class="dp-tag" style="${!r.got?'background:#eef1f3;color:#687682':r.got<r.n?'background:#fff4df;color:#a5690c':''}">${!r.got?'等待分配':r.got<r.n?'部分分配':'全部分配'}</span></td></tr>`).join('')}</tbody></table></div>
  <div class="dp-actions"><span class="muted">${done?'已保存模拟申报记录。':!purchased?'当前仅供试算，请先在智能竞价中确认采购。':'仅保存本批模拟结果，不向接收单位发送申报。'}</span>
  ${purchased?`<button class="primary" ${own.got?'':'disabled'} onclick="refreshRoute(true)">${done?'查看结算复盘':'确认分配并复盘'} →</button>`:`<button class="primary" onclick="go('bid')">前往智能竞价 →</button>`}</div>`;
}
function refreshRoute(commit=false) {
  const cap=document.getElementById('dp-cap'), offer=document.getElementById('dp-price');
  const out=document.getElementById('dp-output'), destination=document.getElementById('dp-site').value;
  if(!cap.validity.valid||!offer.validity.valid) {
    out.innerHTML='<p class="red">容量请输入 0 至 100000 的整数，申报价请输入 0.01 至 999 之间的金额，最多两位小数。</p>';
    return;
  }
  const capacity=cap.valueAsNumber, price=offer.valueAsNumber;
  out.innerHTML=routeOutput(capacity,price,destination);
  if(commit&&state.confirmed===state.batch.id) {
    const n=routePlan(capacity,price).own.got;
    if(!n)return;
    state.ship={id:state.batch.id,n,capacity,price,destination};
    save();go('review');toast('本批已模拟分配 '+n+' 头');
  }
}
