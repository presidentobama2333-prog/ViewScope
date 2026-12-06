const base='https://developer.zhihu.com';
const secret=process.env.ZHIHU_ACCESS_SECRET;
for(const path of ['/api/v1/quota',...(secret?['/api/v1/content/hot_list?Limit=1']:[])]){
 try{const start=Date.now(),r=await fetch(base+path,{headers:{'X-Request-Timestamp':String(Math.floor(Date.now()/1000)),...(secret?{Authorization:`Bearer ${secret}`}:{})},signal:AbortSignal.timeout(15000)});const j=await r.json();console.log(JSON.stringify({path,http:r.status,code:j.Code,latencyMs:Date.now()-start,authenticated:j.Code===0,...(path.endsWith('quota')&&j.Code===0?{quotas:j.Data}: {})}));}catch{console.log(JSON.stringify({path,error:'NETWORK_FAILED'}));}
}
