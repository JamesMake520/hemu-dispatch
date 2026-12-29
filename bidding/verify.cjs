const {spawn}=require('node:child_process'),assert=require('node:assert/strict')
const {chromium}=require('../prototype/node_modules/playwright-core')
const url='http://127.0.0.1:18737'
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
 p.on('pageerror',e=>console.log(e.message))
 await p.goto(url)
 await p.waitForSelector('#submitBid:enabled')
 const data=await p.evaluate(()=>({revision,input:inputData()}))
 for(const patch of [{price:'12.11'},{price:'12.105'},{cash:'10'},{sec:'0'},{count:'3'}]){
 assert.equal((await post('bid',{...data,input:{...data.input,...patch}})).status,422)
 }
 const n=(await state()).rows.length
 await p.fill('#price','12.10')
 await p.click('#submitBid')
 await p.waitForFunction(()=>document.querySelector('#count').value==='1')
 const current=await state()
 assert.equal(current.rows.length,n+1);assert.equal(current.rows[0].profit,'3157.20')
 const same={input:current.params,revision:current.revision}
 assert.deepEqual((await Promise.all([post('bid',same),post('bid',same)])).map(x=>x.status).sort(),[200,409])
 await new Promise(resolve=>{child.once('exit',resolve);child.kill()})
 await start()
 assert.equal((await state()).rows.length,n+2)
 await p.reload()
 await p.waitForFunction(()=>document.querySelector('#count').value==='2')
 await p.click('#submitBid')
 await p.waitForFunction(()=>document.querySelector('#count').value==='3')
 assert.ok(await p.isDisabled('#submitBid'))
 await p.click('text=新一轮')
 await p.waitForSelector('#platform:enabled')
 await p.selectOption('#platform','牧原')
 await p.click('#submitBid')
 await p.waitForFunction(()=>document.querySelector('#sec').value==='90')
 console.log('PASS MySQL validation, Edge, reload, duplicate conflict, restart, 3 bids, extension')
 await p.goto('http://127.0.0.1:18736')
 await p.waitForSelector('#submitBid:enabled')
 await p.screenshot({path:'MySQL版.png',fullPage:true})
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{child?.kill();await b?.close()})
