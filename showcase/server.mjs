import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {dirname,extname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=join(dirname(fileURLToPath(import.meta.url)),'public');
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};
createServer(async(req,res)=>{
 if(!['GET','HEAD'].includes(req.method))return res.writeHead(405,{Allow:'GET, HEAD'}).end();
 try{
  const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(path.startsWith('/api/'))return res.writeHead(404).end();
  if(path.includes('\0')||path.includes('\\'))return res.writeHead(400).end();
  let file=resolve(root,'.'+path);
  if(file!==root&&!file.startsWith(root+sep))return res.writeHead(404).end();
  if(!extname(file))file=join(root,'index.html');
  const info=await stat(file);
  if(!info.isFile())return res.writeHead(404).end();
  const immutable=path.startsWith('/assets/');
  res.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream','Content-Length':info.size,
   'Cache-Control':immutable?'public,max-age=31536000,immutable':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
  if(req.method==='HEAD')res.end();else createReadStream(file).on('error',()=>res.destroy()).pipe(res);
 }catch{res.writeHead(404).end();}
}).listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('ViewScope showcase is ready.'));
