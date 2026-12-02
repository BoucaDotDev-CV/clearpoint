import http from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {auditPage} from './audit.mjs';
import {validateAudit} from './security.mjs';
import {chromium} from 'playwright';

export function createRunner({token,run=auditPage,maxConcurrent=2,allowedHosts=[],isReady=()=>true}={}){
  if(typeof token!=='string'||token.length<32)throw new Error('RUNNER_TOKEN must contain at least 32 characters.');
  let active=0;
  return http.createServer(async(req,res)=>{
    const send=(status,data)=>{if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}};
    const bearer=Buffer.from(req.headers.authorization||''),expected=Buffer.from('Bearer '+token);
    if(bearer.length!==expected.length||!timingSafeEqual(bearer,expected))return send(401,{error:'Unauthorized.'});
    if(req.method==='GET'&&req.url==='/health')return send(isReady()?200:503,{ready:isReady(),engine:'Playwright + axe-core',active,maxConcurrent});
    if(req.method!=='POST'||req.url!=='/audit')return send(404,{error:'Not found.'});
    if(!isReady())return send(503,{error:'Chromium is not ready. Check the runner startup logs.'});
    if(active>=maxConcurrent){res.setHeader('Retry-After','15');return send(429,{error:'The runner is busy. Try again shortly.'});}
    active++;
    const controller=new AbortController();res.once('close',()=>{if(!res.writableEnded)controller.abort();});
    try{
      let body='',size=0;for await(const chunk of req){size+=chunk.length;if(size>10000){send(413,{error:'Request too large.'});return;}body+=chunk;}
      let config;try{config=validateAudit(JSON.parse(body));}catch(e){return send(400,{error:e.message});}
      if(allowedHosts.length&&!allowedHosts.includes(new URL(config.url).hostname))return send(403,{error:'This host is outside the runner’s configured audit targets.'});
      const data=await run(config,{signal:controller.signal});
      send(200,data);
    }catch(e){send(502,{error:controller.signal.aborted?'Audit cancelled.':String(e.message||'Browser audit failed.').replace(/Bearer\s+\S+/gi,'Bearer [redacted]').slice(0,1000)});}
    finally{active--;}
  });
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  let ready=false;
  const server=createRunner({token:process.env.RUNNER_TOKEN,allowedHosts:(process.env.RUNNER_ALLOWED_HOSTS||'').split(',').map(x=>x.trim()).filter(Boolean),isReady:()=>ready});
  server.requestTimeout=90000;server.headersTimeout=10000;
  server.listen(Number(process.env.PORT||4318),process.env.HOST||'127.0.0.1',()=>console.log('Clearpoint browser runner ready.'));
  chromium.launch({headless:true,chromiumSandbox:true,timeout:20000}).then(async browser=>{await browser.close();ready=true;console.log('Sandboxed Chromium startup check passed.');}).catch(()=>console.error('Chromium startup check failed. Verify the browser installation, non-root user, and sandbox support, then restart the service.'));
  process.on('SIGTERM',()=>server.close(()=>process.exit(0)));
}
