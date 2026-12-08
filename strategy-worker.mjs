const page="<!doctype html><html lang=\"ko\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>장기 추세 종목 찾기</title>\n<style>body{margin:0;background:#eef4f2;color:#18352d;font:16px system-ui}main{max-width:1060px;margin:auto;padding:28px 18px}section{background:white;border-radius:16px;padding:22px;margin:16px 0;overflow:auto}label{display:inline-grid;gap:6px;margin:6px 12px 10px 0}input,button{font:inherit;padding:8px;border:1px solid #acc5bc;border-radius:8px}button{background:#09694f;color:white;cursor:pointer}table{width:100%;border-collapse:collapse;white-space:nowrap}th,td{text-align:right;padding:8px;border-bottom:1px solid #dde9e4}th:first-child,td:first-child{text-align:left}p{line-height:1.6}small{color:#45645a}</style>\n<main><h1>장기 추세 종목 찾기</h1>\n<section><p>코스피·코스닥 시가총액 상위 각 50종목을 버튼을 누를 때마다 조회합니다. 조건에 맞는 종목을 200일선 상승률 순으로 최대 10개 표시합니다.</p><button id=\"scanButton\">최신 매수 조건 종목 찾기</button><p id=\"scanStatus\" role=\"status\"></p><div id=\"scanResults\"></div></section>\n</main><script>\nconst byId=id=>document.getElementById(id);\nconst date=s=>s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6);\nbyId('scanButton').onclick=async()=>{\n if(location.protocol==='file:'){location.href='http://127.0.0.1:9234/#scan';return;}\n const button=byId('scanButton'), status=byId('scanStatus'), output=byId('scanResults');\n button.disabled=true;\n status.textContent='일봉 조회 중…';\n output.replaceChildren();\n try{\n  const response=await fetch('/scan',{cache:'no-store'}), data=await response.json();\n  if(!response.ok)throw Error(data.error);\n  const intraday=data.mode==='intraday';\n  const checkedAt=new Date(data.checkedAt).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour12:false});\n  status.textContent=date(data.day)+' '+(intraday?'장중 잠정':'마감 일봉')+' · '+checkedAt+' 조회 (한국시간) · '+data.verified+'/'+data.total+'종목 확인 · '+Math.min(data.matches.length,10)+'종목 충족';\n  if(!data.matches.length)return;\n  const table=document.createElement('table');\n  table.innerHTML='<thead><tr><th>종목</th><th>시장</th><th>종가</th><th>등락률</th><th>등락액(원)</th><th>50일선</th><th>150일선</th><th>200일선</th><th>200일선 변화</th></tr></thead>';\n  const body=table.createTBody();\n  if(intraday)table.tHead.rows[0].cells[2].textContent='장중 현재가';\n  for(const stock of data.matches.slice(0,10)){\n   const row=body.insertRow(), link=document.createElement('a');\n   link.href='https://stock.naver.com/domestic/stock/'+stock.code+'/price';\n   link.textContent=stock.name+' ('+stock.code+')';\n   row.insertCell().append(link);\n   const sign=stock.change>0?'+':'';\n   const price=n=>Math.round(n).toLocaleString('ko-KR');\n   for(const value of [stock.market,price(stock.close),sign+stock.changePct.toFixed(2)+'%',sign+price(stock.change),... [stock.ma50,stock.ma150,stock.ma200].map(price),stock.slope.toFixed(2)+'%'])row.insertCell().textContent=value;\n  }\n  output.append(table);\n }catch(error){status.textContent='조회 실패 · '+error.message;}\n finally{button.disabled=false;}\n};\nif(location.hash==='#scan'&&location.protocol==='http:')byId('scanButton').click();\nrun();\n</script></html>\r\n";
async function get(url) {
  const response = await fetch(url, {signal: AbortSignal.timeout(12000)});
  if (!response.ok) throw Error('네이버 응답 ' + response.status);
  return response;
}
async function scan() {
  const lists = await Promise.all(['KOSPI','KOSDAQ'].map(async market => {
    const page = await get('https://m.stock.naver.com/api/stocks/marketValue/'+market+'?page=1&pageSize=50');
    return (await page.json()).stocks.map(s=>({
      market, code:s.itemCode, name:s.stockName,
      quote:Number(String(s.closePriceRaw ?? s.closePrice).replaceAll(',','')),
      quotedAt:s.localTradedAt
    }));
  }));
  const stocks = lists.flat(), checked = [];
  const korea = new Date(Date.now()+9*3600000).toISOString();
  const today = korea.slice(0,10).replaceAll('-','');
  const time = korea.slice(11,16);
  const weekday = new Date(korea).getUTCDay();
  const intraday = weekday>=1 && weekday<=5 && time>='09:00' && time<'15:30'
    && stocks.some(s=>s.quotedAt?.slice(0,10).replaceAll('-','')===today);
  for (let i=0;i<stocks.length;i+=8) {
    await Promise.allSettled(stocks.slice(i,i+8).map(async stock=>{
      if (!/^\d{6}$/.test(stock.code)) return;
      const response = await get('https://fchart.stock.naver.com/sise.nhn?symbol='+stock.code+'&timeframe=day&count=225&requestType=0');
      const rows = [...(await response.text()).matchAll(/data="(\d{8})\|(?:\d+\|){3}(\d+)\|\d+"/g)]
        .filter(m=>Number(m[2])>0&&(intraday?m[1]<today:m[1]<=today))
        .sort((a,b)=>b[1].localeCompare(a[1]));
      if(intraday){
        if(stock.quotedAt?.slice(0,10).replaceAll('-','')!==today || !(stock.quote>0))return;
        rows.unshift([null,today,stock.quote]);
      }
      if(rows.length<220)return;
      const avg=(n,j=0)=>rows.slice(j,j+n).reduce((sum,m)=>sum+Number(m[2]),0)/n;
      const [ma50,ma150,ma200]=[50,150,200].map(n=>avg(n));
      const day=rows[0][1], close=Number(rows[0][2]), prior=avg(200,20);
      const previousClose=Number(rows[1][2]);
      const change=close-previousClose;
      checked.push({...stock, day, close, change, changePct:100*change/previousClose, ma50, ma150, ma200, slope:100*(ma200/prior-1), match:close>ma50&&ma50>ma150&&ma150>ma200&&ma200>prior});
    }));
  }
  if(!checked.length)throw Error('일봉 조회에 실패했습니다.');
  const day=checked.map(r=>r.day).sort().at(-1);
  const current=checked.filter(row=>row.day===day);
  return {day,mode:intraday?'intraday':'close',checkedAt:new Date().toISOString(),total:stocks.length,verified:current.length,matches:current.filter(r=>r.match).sort((a,b)=>b.slope-a.slope)};
}
export default {
  async fetch(request) {
    const path=new URL(request.url).pathname;
    if(request.method!=='GET')return new Response(null,{status:405});
    if(path==='/scan'){
      try{return Response.json(await scan(),{headers:{'Cache-Control':'no-store'}});}
      catch(error){return Response.json({error:error.message},{status:502});}
    }
    if(path==='/')return new Response(page,{headers:{'Content-Type':'text/html; charset=utf-8'}});
    return new Response(null,{status:404});
  }
};