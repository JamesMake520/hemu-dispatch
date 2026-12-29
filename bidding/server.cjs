const http=require('node:http'),fs=require('node:fs'),path=require('node:path')
const quote=require('./rules.js')
const pool=require('mysql2/promise').createPool({...require(path.join(process.env.LOCALAPPDATA,'HemuBidMySQL/db.json')),connectionLimit:4})
const test=process.argv.includes('--test-db'),port=test?18737:18736,host='127.0.0.1:'+port
const sql=s=>test?s.replaceAll('bid_session','qa_bid_session').replaceAll('bid_record','qa_bid_record'):s
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8').replace(/^\uFEFF/,'')
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})}
const keys='platform count sec n kg sell loss fee cash min price'.split(' ')
const remaining=(deadline,now)=>String(Math.max(0,Math.ceil((deadline-now)/1000)))
async function transact(action,data){
 const db=await pool.getConnection()
 try{
  await db.beginTransaction()
  const [[current]]=await db.query(sql('SELECT * FROM bid_session WHERE id=1 FOR UPDATE'))
  let {revision,round_no,params,deadline_ms}=current
  const now=Date.now()
  if(action!=='state'){
   if(data?.revision!==revision)fail(409,'当前轮次已更新，请刷新页面')
   if(action==='reset'){round_no++;params=null;deadline_ms=null}
   else{
    const input=Object.fromEntries(keys.map(k=>[k,data.input?.[k]]))
    if(Object.values(input).some(v=>typeof v!=='string'||v.length>32))fail(400,'参数格式错误')
    if(params){
     if(params.platform!==input.platform||params.count!==input.count)fail(409,'平台或次数已变更，请开启新一轮')
     input.sec=deadline_ms?remaining(deadline_ms,now):params.sec
    }
    const x=quote(input)
    if(!x.valid)fail(422,'参数超出范围或精度错误')
    if(action==='bid'){
     if(x.why)fail(422,x.why)
     await db.execute(sql('INSERT INTO bid_record(round_no,platform,attempt,price,limit_price,profit,before_sec,after_sec,params) VALUES (?,?,?,?,?,?,?,?,?)'),[round_no,x.p,x.c+1,x.raw,x.max.toFixed(4),x.profit.toFixed(2),x.s,x.next,JSON.stringify(input)])
     input.count=String(x.c+1);input.sec=String(x.next)
     if(deadline_ms)deadline_ms+=(x.next-x.s)*1000
    }else if(action==='start'){
     if(deadline_ms||!x.s)fail(422,'倒计时已开始或本轮已截止')
     deadline_ms=now+x.s*1000
    }else if(action==='pause'){deadline_ms=null}
    params=input
   }
   await db.execute(sql('UPDATE bid_session SET revision=?,round_no=?,params=?,deadline_ms=? WHERE id=1'),[++revision,round_no,params?JSON.stringify(params):null,deadline_ms])
  }
  const [rows]=await db.query(sql('SELECT id,round_no,platform,attempt,price,profit,before_sec,after_sec,created_at FROM bid_record ORDER BY id DESC'))
  await db.commit()
  if(deadline_ms)params.sec=remaining(deadline_ms,Date.now())
  return {revision,round_no,params,deadline_ms,rows}
 }catch(e){await db.rollback();throw e}finally{db.release()}
}
const server=http.createServer(async(req,res)=>{
 const send=(code,obj)=>{res.writeHead(code,{'Content-Type':'application/json;charset=utf-8'});res.end(JSON.stringify(obj))}
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Frame-Options','DENY')
 try{
  if(req.headers.host!==host)fail(403,'仅限本机访问')
  if(req.method==='GET'&&['/','/rules.js','/client.js'].includes(req.url)){
   res.setHeader('Content-Type',req.url==='/'?'text/html;charset=utf-8':'text/javascript;charset=utf-8')
   return res.end(read(req.url==='/'?'index.html':req.url.slice(1)))
  }
  if(req.url==='/api/state'&&req.method==='GET')return send(200,await transact('state'))
  if(req.method!=='POST'||!/^\/api\/(bid|start|pause|reset)$/.test(req.url))fail(404,'未找到接口')
  if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')fail(403,'无效请求来源')
  let body=''
  req.setEncoding('utf8')
  for await(const chunk of req){body+=chunk;if(body.length>8192)fail(413,'请求过长')}
  let data
  try{data=JSON.parse(body)}catch{fail(400,'无效 JSON')}
  send(200,await transact(req.url.slice(5),data))
 }catch(e){if(!e.status)console.error(e.code||e.message);send(e.status||500,{error:e.status?e.message:'数据库操作异常，请刷新后核对记录'})}
})
async function init(){
 for(const s of read('schema.sql').split(';'))if(s.trim())await pool.query(sql(s))
 server.listen(port,'127.0.0.1',()=>console.log('http://'+host))
}
init().catch(e=>{console.error(e.code||e.message);process.exit(1)})
