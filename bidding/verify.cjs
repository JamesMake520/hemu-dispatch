const {spawn}=require('node:child_process'),assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const url='http://127.0.0.1:18739'
let child,b
async function start(){
 child=spawn(process.execPath,['server.cjs','--test-db'],{windowsHide:true})
 child.stderr.pipe(process.stderr)
 await new Promise((resolve,reject)=>{child.stdout.once('data',resolve);child.once('exit',()=>reject(Error('启动失败')))})
}
async function post(action,data){
 return fetch(url+'/api/'+action,{method:'POST',headers:{Origin:url,'Content-Type':'application/json'},body:JSON.stringify(data)})
}
async function run(){
 await start()
 const state=async()=>await (await fetch(url+'/api/state')).json()
 await post('reset',await state())
 b=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
 const p=await b.newPage()
 p.setDefaultTimeout(4000)
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')console.error(m.text())})
 await p.goto(url+'/#bid')
 await p.waitForSelector('#submitBid:enabled')
 const data=await p.evaluate(()=>({batch:batch.id,revision,input:inputData()}))
 for(const patch of [{price:'12.11'},{price:'12.105'},{cash:'10'},{sec:'0'},{count:'3'}]){
 assert.equal((await post('bid',{...data,input:{...data.input,...patch}})).status,422)
 }
 const n=(await state()).rows.length
 await p.fill('#price','12.10')
 await p.click('#submitBid')
 await p.waitForFunction(()=>document.querySelector('#count').value==='1')
 const current=await state()
 assert.equal(current.rows.length,n+1);assert.equal(current.rows[0].profit,'3157.20')
 const same={batch:current.batch,input:current.params,revision:current.revision}
 assert.deepEqual((await Promise.all([post('bid',same),post('bid',same)])).map(x=>x.status).sort(),[200,409])
 await new Promise(resolve=>{child.once('exit',resolve);child.kill()})
 await start()
 assert.equal((await state()).rows.length,n+2)
 await p.reload()
 await p.waitForFunction(()=>document.querySelector('#count').value==='2')
 await p.click('#submitBid')
 await p.waitForFunction(()=>document.querySelector('#count').value==='3')
 assert.ok(await p.isDisabled('#submitBid'))
 await post('reset',await state());await p.reload()
 await p.waitForSelector('#platform:enabled')
 await p.selectOption('#platform','牧原')
 await p.click('#submitBid')
 await p.waitForFunction(()=>document.querySelector('#sec').value==='90')
 console.log('PASS MySQL validation, Edge, reload, duplicate conflict, restart, 3 bids, extension')
 await post('reset',await state())
 const other=async()=>await (await fetch(url+'/api/state?batch=ZY-1224-002')).json()
 const otherRevision=(await other()).revision
 await p.goto(url+'/')
 await p.click('a[href="#market"]')
 await p.click('#content [onclick*="ZY-1224-001"]')
 await p.fill('[name=price]','12.10')
 await p.click('text=进入智能竞价')
 await p.waitForSelector('#submitBid:enabled')
 assert.equal(await p.inputValue('#price'),'12.10')
 await p.fill('#price','12.11')
 assert.ok(await p.isDisabled('#submitBid'))
 await p.fill('#price','12.10')
 await p.click('#submitBid')
 await p.click('#nextStep')
 await p.fill('#dp-cap','250')
 await p.click('text=确认分配并复盘')
 for(const [key,value] of Object.entries({actual:'17500',final:'12.75',extra:'3550'}))
   await p.fill('[name='+key+']',value)
 await p.click('text=确认结算')
 await p.waitForSelector('[name=actual]:disabled')
 await p.reload()
 await p.waitForSelector('[name=actual]:disabled')
 const record=(await state()).records[0]
 assert.equal(Number(record.profit),1775)
 assert.equal(Number(record.expected),3157.20)
 assert.equal((await other()).revision,otherRevision)
 if(process.env.HEMU_PREVIEW){
   for(const width of [1440,390]){
     await p.setViewportSize({width,height:960})
     for(const id of ['home','market','calc','bid','dispatch','review']){
       await p.click('a[href="#'+id+'"]')
       await p.waitForSelector('a.active[href="#'+id+'"]')
       const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
       if(overflow) console.warn(id,width,overflow)
       await p.screenshot({path:process.env.TEMP+'/hemu-'+width+id+'.png'})
     }
   }
 }
 assert.deepEqual(errors,[])
 console.log('PASS six pages, batch isolation, settlement and reload')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{child?.kill();await b?.close()})
