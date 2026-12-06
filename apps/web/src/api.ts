/// <reference types="vite/client" />
export const SHOWCASE = import.meta.env.MODE === 'showcase';
export async function api<T=any>(path:string,options:RequestInit={}):Promise<T>{if(SHOWCASE)return (await (await import("./showcase")).showcaseApi(path,options)) as T;const r=await fetch(path,{...options,headers:{...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}});const j:any=await r.json();if(!r.ok)throw new Error(j.error||'请求失败');return j;}
export function download(name:string,body:string|Blob,type='application/json'){const a=document.createElement('a');a.href=URL.createObjectURL(body instanceof Blob?body:new Blob([body],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);}
export function local<T>(key:string,fallback:T):T{try{return JSON.parse(localStorage.getItem(key)||'null')??fallback;}catch{return fallback;}}
