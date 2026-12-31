'use strict'
const routes = {
  home:['采购工作台','LayoutDashboard'], market:['市场行情','ChartNoAxesCombined'],
  calc:['利润测算','Calculator'], bid:['智能采购竞价','Gavel'],
  dispatch:['调运申报','Truck'], review:['结算复盘','ClipboardCheck']
}
const icon = name => '<svg class="i icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+(art[name]||'')+'</svg>'
let page, batch, data, draft, revision=null, busy=false, messageTimer
const drafts = new Map()
function toast(text){
  $('toast').textContent=text
  clearTimeout(messageTimer)
  messageTimer=setTimeout(()=>$('toast').textContent='',3400)
}
function initial(b){
  return {platform:'天邦',count:'0',sec:'30',n:String(b.n),kg:String(b.kg),sell:'12.73',
    loss:'2',fee:'3600',cash:String(Math.max(230000,Math.ceil(b.n*b.kg*b.price/10000)*10000)),
    min:'3000',price:b.price.toFixed(2)}
}
function saveDraft(){
  drafts.set(batch.id,{revision,values:{...draft}})
}
function showState(response, dest, selected){
  stop()
  batch=selected
  data=response
  revision=data.revision
  const cache=drafts.get(batch.id)
  draft=cache?.revision===revision ? {...cache.values} : {...initial(batch),...data.params}
  if(data.params){
    for(const key of ['platform','count','sec'])draft[key]=data.params[key]
  }
  page=dest
  document.title=routes[page][0]+' · 禾牧智运'
  q('h1').textContent=routes[page][0]
  $('context').textContent=['home','market'].includes(page)?'生猪智能调运系统　/　模拟数据':
    batch.farm+'　/　'+batch.id+'　/　模拟数据'
  $('connection').className=''
  $('connection').textContent='MySQL 已连接'+(['home','market'].includes(page)?'':' · 第 '+data.round_no+' 轮')
  $('reset').hidden=!['bid','dispatch','review'].includes(page)
  q('.links').innerHTML=Object.entries(routes).map(([id,[label,i]])=>
    '<a href="#'+id+'" '+(page===id?'class="active" aria-current="page"':'')+'>'+icon(i)+label+'</a>').join('')+
    '<a href="http://127.0.0.1:8000" target="_blank" rel="noopener" title="打开王诗雨独立测算复盘服务（FastAPI · 8000端口）">'+icon('ArrowLeftRight')+'测算复盘(独立版)</a>'
  $('content').replaceChildren()
  $('content').hidden=page==='bid'
  $('auction').hidden=page!=='bid'
  if(page==='bid')bidView()
  else renderPage(page)
}
async function send(action,input={},dest=page,selected=batch){
  if(busy)return false
  busy=true
  document.body.inert=true
  const read=action==='state'
  try {
    const response=await fetch('/api/'+action+(read?'?batch='+selected.id:''),read?{}:{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({batch:selected.id,revision,input})
    })
    const result=await response.json()
    if(!response.ok){
      if(response.status===409) drafts.delete(selected.id)
      throw new Error(result.error||'请求失败')
    }
    if(!read)drafts.delete(selected.id)
    if(action==='dispatch')dest='review'
    if(action==='reset')dest='calc'
    showState(result,dest,selected)
    const hash='#'+dest+'/'+selected.id
    if(location.hash!==hash)history.replaceState(null,'',hash)
    if(action==='bid')toast('已保存报价，可继续竞价或进入调运申报')
    if(action==='settle')toast('结算记录已保存')
    if(action==='reset')toast('已开启新一轮，历史记录已保留')
    if(read||action==='dispatch'||action==='reset')window.scrollTo({top:0,behavior:'instant'})
    return true
  } catch(err){
    console.error(err)
    toast(err.message)
    $('connection').textContent='未完成 · 点击刷新'
    $('connection').className='error'
    return false
  } finally {
    busy=false
    document.body.inert=false
    if(page==='bid')update()
  }
}
function go(dest){return send('state',{},dest,batch)}
function choose(id){return send('state',{},'calc',batches.find(x=>x.id===id)||batches[0])}
let incomingParams=(()=>{
  const sp=new URLSearchParams(location.search)
  if(sp.get('from')!=='calc-review')return null
  const o={}
  for(const k of ['platform','n','kg','sell','loss','fee','cash','min','price']){
    const v=sp.get(k);if(v)o[k]=v
  }
  return Object.keys(o).length?o:null
})()
function route(){
  const [dest,id]=location.hash.slice(1).split('/')
  const selected=batches.find(x=>x.id===id)||batch||batches[0]
  return send('state',{},Object.hasOwn(routes,dest)?dest:'home',selected).then(ok=>{
    if(ok&&incomingParams){
      Object.assign(draft,incomingParams)
      saveDraft()
      incomingParams=null
      if(page==='bid')bidView()
      else renderPage(page)
      toast('已从王诗雨测算复盘模块导入采购参数')
    }
    return ok
  })
}
$('connection').onclick=route
addEventListener('hashchange',route)
const art={"LayoutDashboard":"<rect width=\"7\" height=\"9\" x=\"3\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"5\" x=\"14\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"9\" x=\"14\" y=\"12\" rx=\"1\"/><rect width=\"7\" height=\"5\" x=\"3\" y=\"16\" rx=\"1\"/>","ChartNoAxesCombined":"<path d=\"M12 16v5\"/><path d=\"M16 14.639V21\"/><path d=\"M20 10.656V21\"/><path d=\"m22 3-8.646 8.646a.5.5 0 0 1-.708 0L9.354 8.354a.5.5 0 0 0-.707 0L2 15\"/><path d=\"M4 18.463V21\"/><path d=\"M8 14.656V21\"/>","Calculator":"<rect width=\"16\" height=\"20\" x=\"4\" y=\"2\" rx=\"2\"/><line x1=\"8\" x2=\"16\" y1=\"6\" y2=\"6\"/><line x1=\"16\" x2=\"16\" y1=\"14\" y2=\"18\"/><path d=\"M16 10h.01\"/><path d=\"M12 10h.01\"/><path d=\"M8 10h.01\"/><path d=\"M12 14h.01\"/><path d=\"M8 14h.01\"/><path d=\"M12 18h.01\"/><path d=\"M8 18h.01\"/>","Gavel":"<path d=\"m14 13-8.381 8.38a1 1 0 0 1-3.001-3l8.384-8.381\"/><path d=\"m16 16 6-6\"/><path d=\"m21.5 10.5-8-8\"/><path d=\"m8 8 6-6\"/><path d=\"m8.5 7.5 8 8\"/>","Truck":"<path d=\"M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2\"/><path d=\"M15 18H9\"/><path d=\"M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14\"/><circle cx=\"17\" cy=\"18\" r=\"2\"/><circle cx=\"7\" cy=\"18\" r=\"2\"/>","ClipboardCheck":"<rect width=\"8\" height=\"4\" x=\"8\" y=\"2\" rx=\"1\" ry=\"1\"/><path d=\"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2\"/><path d=\"m9 14 2 2 4-4\"/>","Boxes":"<path d=\"M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3z\"/><path d=\"m7 16.5-4.74-2.85\"/><path d=\"m7 16.5 5-3\"/><path d=\"M7 16.5v5.17\"/><path d=\"M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5z\"/><path d=\"m17 16.5-5-3\"/><path d=\"m17 16.5 4.74-2.85\"/><path d=\"M17 16.5v5.17\"/><path d=\"M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0z\"/><path d=\"M12 8 7.26 5.15\"/><path d=\"m12 8 4.74-2.85\"/><path d=\"M12 13.5V8\"/>","ChartSpline":"<path d=\"M3 3v16a2 2 0 0 0 2 2h16\"/><path d=\"M7 16c.5-2 1.5-7 4-7 2 0 2 3 4 3 2.5 0 4.5-5 5-7\"/>","Wallet":"<path d=\"M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1\"/><path d=\"M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4\"/>","ArrowRight":"<path d=\"M5 12h14\"/><path d=\"m12 5 7 7-7 7\"/>","ChevronRight":"<path d=\"m9 18 6-6-6-6\"/>","Settings":"<path d=\"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>","CalendarDays":"<path d=\"M8 2v3\"/><path d=\"M16 2v3\"/><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M3 9h18\"/><path d=\"M8 13h.01\"/><path d=\"M12 13h.01\"/><path d=\"M16 13h.01\"/><path d=\"M8 17h.01\"/><path d=\"M12 17h.01\"/><path d=\"M16 17h.01\"/>","Bell":"<path d=\"M10.268 21a2 2 0 0 0 3.464 0\"/><path d=\"M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326\"/>","ArrowLeftRight":"<path d=\"M8 3 4 7l4 4\"/><path d=\"M4 7h16\"/><path d=\"m16 21 4-4-4-4\"/><path d=\"M20 17H4\"/>"}
route()
