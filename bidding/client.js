const icons=['<svg class="i" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>','<svg class="i" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></svg>','<svg class="i" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M16 7h6v6"/><path d="m22 7-8.5 8.5-5-5L2 17"/></svg>','<svg class="i" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z"/><path d="M21.21 15.89A10 10 0 1 1 8 2.83"/></svg>']
const $=id=>document.getElementById(id),q=s=>document.querySelector(s),fmt=n=>n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
const fields=[['count','已报价次数',0],['sec','剩余秒数',30],['n','采购数量 / 头',150],['kg','均重 / kg',120],['sell','结算价 / 元每 kg',12.73],['loss','损耗率 / %',2],['fee','运杂费 / 元',3600],['cash','可用资金 / 元',230000],['min','利润底线 / 元',3000]]
for(const [id,title,val] of fields)q('.fields').insertAdjacentHTML('beforeend','<label>'+title+'<input type="number" step="any" id="'+id+'" value="'+val+'"></label>')
const num=id=>Number($(id).value)
let historyRows=[],timer=null,deadline,revision=null,busy=false
const inputData=()=>Object.fromEntries('platform count sec n kg sell loss fee cash min price'.split(' ').map(k=>[k,$(k).value]))
function evaluateBid(){return evaluateQuote(inputData())}
function tickToggle(){request(timer?'pause':'start')}
function commit(){sync();if(!evaluateBid().why)request('bid')}
function resetDemo(){request('reset')}
function applyState(data){
 stop()
 revision=data.revision
 $('params').reset();$('price').value='12.08'
 if(data.params)for(const [k,v] of Object.entries(data.params))$(k).value=v
 $('platform').disabled=!!data.params
 $('count').readOnly=$('sec').readOnly=!!data.params
 if(data.deadline_ms>Date.now()){
  deadline=data.deadline_ms;timer=setInterval(sync,200);$('clock').textContent='暂停倒计时'
 }
 $('connection').textContent='MySQL 已连接 · 第 '+data.round_no+' 轮'
 historyRows=data.rows.map(r=>[new Date(r.created_at).toLocaleString('zh-CN'),r.round_no,r.platform,r.attempt,Number(r.price).toFixed(r.platform==='天邦'?2:4),r.profit,r.before_sec+' → '+r.after_sec])
 showLog()
}
async function request(action){
 if(busy||revision===null&&action!=='state')return
 busy=true
 const body=JSON.stringify({revision,input:inputData()})
 document.querySelector('main').inert=true
 try{
  const res=await fetch('/api/'+action,action==='state'?{}:{method:'POST',headers:{'Content-Type':'application/json'},body})
  const data=await res.json()
  if(!res.ok)throw Error(data.error)
  applyState(data)
  $('status').textContent=action==='bid'?'本次报价已保存至 MySQL':action==='reset'?'已开启新一轮，历史记录保留':''
 }catch(e){
  $('status').textContent=e.message+'。请刷新页面核对最新记录。'
  $('connection').textContent='操作未完成 · 请刷新'
 }finally{busy=false;document.querySelector('main').inert=false;update()}
}

function chart(x){
const a=q('.plot'),v=+x.raw,floor=+$('min').value,range=Math.max(.04,Math.min(.15,Math.abs(v-x.max)+.02)),left=Math.max(0,v-range),right=v+range
const profit=n=>x.base-n*x.w,Y=n=>21+(profit(left)-n)/(profit(left)-profit(right))*126,X=n=>70+(n-left)/(right-left)*482
let s='<defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="var(--accent)" stop-opacity=".22"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".015"/></linearGradient></defs>'
for(let i=0;i<=4;i++){
const n=left+i*(right-left)/4,y=Y(profit(n))
s+='<path d="M70 '+y+'H552" stroke="var(--line)" stroke-dasharray="4 4"/><g fill="var(--muted)" font-size="12"><text x="62" y="'+(y+4)+'" text-anchor="end">'+Math.round(profit(n)).toLocaleString()+'</text><text x="'+X(n)+'" y="174" text-anchor="middle">'+n.toFixed(2)+'</text></g>'}
s+='<path d="M70 21L552 147H70Z" fill="url(#fade)"/><path d="M70 21L552 147" stroke="var(--accent)" stroke-width="3"/>'
if(Y(floor)>=18&&Y(floor)<=151)s+='<path d="M70 '+Y(floor)+'H552" stroke="var(--bad)" stroke-dasharray="6 4" stroke-width="1.6"/>'
s+='<path d="M'+X(v)+' 21V147" stroke="var(--muted)" stroke-dasharray="3 3"/><circle cx="'+X(v)+'" cy="'+Y(x.profit)+'" r="6" stroke="var(--card)" stroke-width="2" fill="var(--accent)"/><text x="'+(X(v)+10)+'" y="'+(Y(x.profit)-14)+'" fill="var(--text)" font-size="14" font-weight="bold">¥ '+fmt(x.profit)+'</text>'
a.innerHTML=x.valid?s:''
q('.legend').innerHTML='<span style="color:var(--bad)">┄ 利润底线 ¥ '+fmt(floor)+'</span><span>每加 0.01 元/kg，利润减少 ¥ '+fmt(x.w*.01)+'</span>'
}
function update(){
const x=evaluateBid(),cash=+$('cash').value
q('.stats').innerHTML=[['最高可报价',x.max>0?'¥ '+x.max.toFixed(x.d):'无可行价',x.p+' · 元/kg'],['预计净利润','¥ '+fmt(x.profit),'扣除损耗及运费'],['利润余量',(x.margin>0?'+':'')+fmt(x.margin),'相对利润底线 · 元'],['资金占用',cash?(100*x.buy/cash).toFixed(1)+'%':'无资金','预算 ¥ '+cash.toLocaleString()]].map(([t,v,l],i)=>'<div class="metric"><span>'+t+'</span><strong'+(i===2&&x.margin<0?' style="color:var(--bad)"':'')+'>'+(x.valid?v:'—')+'</strong><small>'+l+'</small>'+icons[i]+'</div>').join('')
q('.rule').textContent={天邦:'半暗标 · 限 3 次，按分报价，不延时。',牧原:'明标 · 剩余 1–30 秒时出价延长 60 秒。',德康:'明标 · 需人工核对底价与延时规则。'}[x.p]||'明标 · 剩余 1–300 秒时出价延长 300 秒。'
$('time').textContent=String(Math.floor(x.s/60)).padStart(2,'0')+':'+String(x.s%60).padStart(2,'0')
q('.notice').className='notice'+(x.why?' bad':'')
q('.notice').textContent=x.why||((x.max-Number(x.raw))<.009999?'已接近限价 · 再加一分将超限':'允许出价 · 还可加 '+(x.max-Number(x.raw)).toFixed(x.d)+' 元/kg')
q('.summary').innerHTML=[['采购货款','¥ '+fmt(x.buy)],['预计到厂收入','¥ '+fmt(x.income)],['出价后余时',x.why?'—':x.next+' 秒']].map(([k,v])=>'<div>'+k+'<b>'+(x.valid?v:'—')+'</b></div>').join('')
q('.primary').disabled=!!x.why||busy||revision===null;chart(x)
const {valid,w,income,base}=x
$('formula').textContent=valid?'总重 '+fmt(w)+' kg，预计收入 '+fmt(income)+' 元。利润限价 '+((base-num('min'))/w).toFixed(5)+' 元/kg，资金限价 '+(num('cash')/w).toFixed(5)+' 元/kg。':'请先完善输入。'
}
function stop(){clearInterval(timer);timer=null;$('clock').textContent='开始倒计时'}
function sync(){if(timer){$('sec').value=Math.max(0,Math.ceil((deadline-Date.now())/1000));if(!num('sec'))stop();update()}}
function stepBid(n){const a=num('price');if(!Number.isFinite(a))return;$('price').value=Math.max(.0001,a+n*.01).toFixed(Math.round(a*10000)%100?4:2);update()}
function setMax(){const x=evaluateBid();if(x.valid&&x.max>0)$('price').value=x.max.toFixed(x.d);update()}
function showLog(){$('logs').innerHTML='';for(const r of historyRows){const tr=$('logs').insertRow();for(const v of r)tr.insertCell().textContent=v}if(!historyRows.length)$('logs').innerHTML='<tr><td colspan="7" class="center sub">暂无记录，确认模拟出价后将显示在这里。</td></tr>'}
function downloadLog(){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff时间,轮次,平台,次数,报价,利润,余秒变化\n'+historyRows.map(r=>r.join(',')).join('\n')],{type:'text/csv'}));a.download='金鸣起-模拟报价记录.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500)}
document.addEventListener('input',e=>{if(['platform','sec'].includes(e.target.id))stop();if(e.target.id==='platform')$('count').value=0;$('status').textContent='';update()})
request('state')