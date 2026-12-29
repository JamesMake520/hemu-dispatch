const {chromium}=require('playwright-core'),fs=require('fs'),path=require('path'),{pathToFileURL}=require('url');
(async()=>{
const b=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'}),rows=[]
try {
const p=await b.newPage({viewport:{width:1440,height:950},deviceScaleFactor:1.25});p.setDefaultTimeout(3000)
const shot=async k=>{await p.mouse.move(0,0);await p.screenshot({path:k+'.png',fullPage:true})}
const check=(id,input,expected,actual)=>{const pass=JSON.stringify(expected)===JSON.stringify(actual);rows.push({id,input,expected,actual,pass});console.log(id,pass,actual)}
await p.goto(pathToFileURL(path.resolve('./禾牧智运.html')).href)
await shot('home')
await p.locator('aside button').nth(1).click()
const getRows=()=>p.locator('tbody tr').evaluateAll(rs=>rs.map(r=>Array.from(r.cells,c=>c.innerText)))
let a=await getRows()
check('M01','全部地区',[12,3600],[a.length,a.reduce((s,r)=>s+Number(r[3]),0)])
await p.locator('select[aria-label="地区"]').selectOption({label:'内蒙古'})
a=await getRows()
check('M02','内蒙古',[4,1380,true],[a.length,a.reduce((s,r)=>s+Number(r[3]),0),a.every(r=>r[2]==='内蒙古')])
await shot('market')
await p.locator('tbody tr').first().locator('button').click()
const params={n:150,kg:120,sell:12.73,loss:2,fee:3600,min:3000,cash:230000,buy:12.10}
const fill=async obj=>{for(const [k,v] of Object.entries(obj))await p.locator('[name='+k+']').fill(String(v))}
await fill(params)
const summary=()=>p.locator('#flowresult').innerText()
const calc=await summary()
check('C01',params,[true,true],['3157.20','12.10'].map(s=>calc.includes(s)))
await shot('calc')
const ok=p.locator('#flowresult button.primary')
await ok.click()
let text=await summary()
check('B01','报价12.10',[true,true],[text.includes('3157.20'),await ok.isEnabled()])
await shot('bid10')
await p.locator('.fxsteps button').last().click()
text=await summary()
check('B02','加一分至12.11',[true,true,true],[text.includes('2977.20'),text.includes('利润低于底线'),await ok.isDisabled()])
await shot('bid11')
await p.locator('.fxsteps button').first().click()
await ok.click()
for(const [cap,exp] of [[100,0],[101,1],[130,30],[250,150]]){
await p.locator('#dp-cap').fill(String(cap))
const got=await getRows()
check('D'+cap,{cap,price:[12.65,12.72,12.80],n:[100,150,150]},[100,exp,0],got.map(r=>Number(r[3])))
if(cap===130)await shot('dispatch')
}
await p.locator('.dp-actions button').click()
await fill({actual:17500,final:12.75,extra:3550})
await ok.click()
await p.reload()
await p.locator('aside button').nth(5).click()
text=await p.locator('#view').innerText()
check('R01',{actual:17500,final:12.75,extra:3550,action:'刷新后重读'},[true,true,true],['结算记录','1775.00','-1382.20'].map(s=>text.includes(s)))
await shot('review')
console.log(text)
}finally{fs.writeFileSync('六页原型复验.json',JSON.stringify(rows,null,2));await b.close()}
})()
