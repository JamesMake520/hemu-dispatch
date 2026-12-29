'use strict'
const http = require('node:http'), fs = require('node:fs'), path = require('node:path')
const quote = require('./rules.js')
const batches = require('./catalog.js')
const {fail, shipment, settlement} = require('./workflow.cjs')
const pool = require('mysql2/promise').createPool({
  ...require(path.join(process.env.LOCALAPPDATA, 'HemuBidMySQL/db.json')),
  connectionLimit: 4
})
const test = process.argv.includes('--test-db')
const port = test ? 18739 : 18738, host = '127.0.0.1:' + port
// SQL 只接受静态语句，用户提供的所有值都由预处理语句绑定。
const sql = s => test ? s.replace(/\bhemu_/g, 'qa_hemu_') : s
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/^\uFEFF/, '')
const keys = 'platform count sec n kg sell loss fee cash min price'.split(' ')
const remaining = (deadline, now) => String(Math.max(0, Math.ceil((deadline - now) / 1000)))
const json = value => value == null ? null : JSON.stringify(value)

async function change(db, state, batch, action, raw) {
  const id = batch.id, round = state.round_no, now = Date.now()
  if (action === 'reset') {
    Object.assign(state, {round_no:round+1, params:null, deadline_ms:null, last_quote:null, ship:null, status:'open'})
    return
  }
  if (state.status === 'settled') fail(422, '本轮已结算，请开启新一轮')
  if (action === 'settle') {
    const x = settlement(state.last_quote, state.ship, raw)
    await db.execute(sql(`INSERT INTO hemu_settlement
      (batch_id,round_no,n,actual,final_price,extra,profit,expected) VALUES (?,?,?,?,?,?,?,?)`),
      [id, round, x.n, x.actual, x.final, x.extra, x.profit, x.expected])
    state.status = 'settled'
    return
  }
  if (state.ship) fail(422, '本轮已申报，请前往结算或开启新一轮')
  if (action === 'dispatch') {
    const plan = shipment(state.last_quote, raw)
    await db.execute(sql('INSERT INTO hemu_shipment(batch_id,round_no,shipment) VALUES (?,?,?)'),
      [id, round, json(plan)])
    if (state.deadline_ms) state.params.sec = remaining(state.deadline_ms, now)
    Object.assign(state, {ship:plan, deadline_ms:null, status:'dispatch'})
    return
  }

  const input = Object.fromEntries(keys.map(k => [k, raw?.[k]]))
  if (Object.values(input).some(v => typeof v !== 'string' || v.length > 24)) fail(400, '参数格式错误')
  if (state.params) {
    if (state.params.platform !== input.platform || state.params.count !== input.count) {
      fail(409, '平台或次数已变更，请开启新一轮')
    }
    input.sec = state.deadline_ms ? remaining(state.deadline_ms, now) : state.params.sec
  }
  const x = quote(input)
  if (!x.valid) fail(422, x.why)
  if (Number(input.n) > batch.n) fail(422, '采购数量超过本批可购量')
  if (action === 'bid') {
    if (x.why) fail(422, x.why)
    if (x.c >= 99999) fail(422, '本轮报价次数已达上限')
    await db.execute(sql(`INSERT INTO hemu_bid_log
      (batch_id,round_no,platform,attempt,price,limit_price,profit,before_sec,after_sec,params)
      VALUES (?,?,?,?,?,?,?,?,?,?)`),
      [id, round, x.p, x.c+1, x.raw, x.max.toFixed(4), x.profit.toFixed(2), x.s, x.next, json(input)])
    state.last_quote = {...input}
    state.status = 'bid'
    input.count = String(x.c + 1)
    input.sec = String(x.next)
    if (state.deadline_ms) state.deadline_ms += (x.next - x.s) * 1000
  } else if (action === 'start') {
    if (state.deadline_ms || !x.s) fail(422, '倒计时已开始或本轮已截止')
    state.deadline_ms = now + x.s * 1000
  } else if (action === 'pause') {
    if (!state.deadline_ms) fail(422, '倒计时尚未开始')
    state.deadline_ms = null
  }
  state.params = input
}

async function transact(action, data) {
  const id = data?.batch ?? batches[0].id
  const batch = batches.find(b => b.id === id)
  if (!batch) fail(404, '找不到采购批次')
  const db = await pool.getConnection()
  try {
    await db.beginTransaction()
    const [[state]] = await db.execute(sql('SELECT * FROM hemu_batch WHERE batch_id=? FOR UPDATE'), [id])
    if (action !== 'state') {
      if (data?.revision !== state.revision) fail(409, '当前轮次已更新，请刷新页面')
      await change(db, state, batch, action, data.input)
      await db.execute(sql(`UPDATE hemu_batch SET revision=?,round_no=?,params=?,deadline_ms=?,
        last_quote=?,ship=?,status=? WHERE batch_id=?`),
        [++state.revision, state.round_no, json(state.params), state.deadline_ms,
         json(state.last_quote), json(state.ship), state.status, id])
    }
    const [rows] = await db.execute(sql(`SELECT id,round_no,platform,attempt,price,limit_price,profit,
      before_sec,after_sec,created_at FROM hemu_bid_log WHERE batch_id=? ORDER BY id DESC`), [id])
    const [records] = await db.execute(sql(`SELECT round_no,n,actual,final_price AS final,extra,profit,expected,
      created_at FROM hemu_settlement WHERE batch_id=? ORDER BY round_no DESC`), [id])
    const [all] = await db.query(sql('SELECT batch_id,status,last_quote,ship FROM hemu_batch ORDER BY batch_id'))
    await db.commit()
    for (const r of records) for (const key of ['actual','final','extra','profit','expected']) r[key] = Number(r[key])
    const summary = all.map(r => ({id:r.batch_id, status:r.status, n:Number(r.last_quote?.n || 0), shipped:r.ship?.n || 0}))
    const {revision, round_no, params, deadline_ms, last_quote:lock, ship, status} = state
    if (deadline_ms) params.sec = remaining(deadline_ms, Date.now())
    return {batch:id, revision, round_no, params, deadline_ms, rows, lock, ship, records, summary, status}
  } catch (e) {
    await db.rollback()
    throw e
  } finally {
    db.release()
  }
}

const assets = new Set(['index.html','rules.js','client.js','app.js','pages.js','app.css','catalog.js'])
const server = http.createServer(async (req, res) => {
  const send = (code, obj) => {
    res.writeHead(code, {'Content-Type':'application/json;charset=utf-8'})
    res.end(JSON.stringify(obj))
  }
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Frame-Options','DENY')
  try {
    if (req.headers.host !== host) fail(403, '仅限本机访问')
    const url = new URL(req.url, 'http://' + host)
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
    if (req.method === 'GET' && assets.has(file)) {
      const type = file.endsWith('.html') ? 'html' : file.endsWith('.css') ? 'css' : 'javascript'
      res.setHeader('Content-Type','text/' + type + ';charset=utf-8')
      return res.end(read(file))
    }
    if (url.pathname === '/api/state' && req.method === 'GET') {
      return send(200, await transact('state', {batch:url.searchParams.get('batch')}))
    }
    if (req.method !== 'POST' || !/^\/api\/(bid|start|pause|reset|dispatch|settle)$/.test(url.pathname)) {
      fail(404, '未找到接口')
    }
    if (req.headers.origin !== 'http://' + host || req.headers['content-type']?.split(';')[0] !== 'application/json') {
      fail(403, '无效请求来源')
    }
    let body = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      body += chunk
      if (body.length > 8192) fail(413, '请求过长')
    }
    let data
    try { data = JSON.parse(body) } catch { fail(400, '无效 JSON') }
    send(200, await transact(url.pathname.slice(5), data))
  } catch (e) {
    if (!e.status) console.error(e.code || e.message)
    send(e.status || 500, {error:e.status ? e.message : '数据库操作异常，请刷新后核对记录'})
  }
})
async function init() {
  for (const s of read('schema.sql').split(';')) if (s.trim()) await pool.query(sql(s))
  for (const {id} of batches) await pool.execute(sql('INSERT IGNORE INTO hemu_batch(batch_id) VALUES (?)'), [id])
  server.listen(port, '127.0.0.1', () => console.log('http://' + host))
}
init().catch(e => {console.error(e.code || e.message); process.exit(1)})
