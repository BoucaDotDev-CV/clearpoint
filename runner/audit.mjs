import {chromium} from 'playwright';
import axe from 'axe-core';
import {webUrl,validateAudit} from './security.mjs';
import {createEgressProxy} from './proxy.mjs';

export const viewports={desktop:{width:1280,height:900},mobile:{width:390,height:844},narrow:{width:320,height:800}};
function compactAxe(result){
  const out={testEngine:result.testEngine,testEnvironment:result.testEnvironment,timestamp:result.timestamp,url:result.url};
  for(const kind of ['violations','incomplete','passes','inapplicable'])out[kind]=result[kind].map(r=>({id:r.id,tags:r.tags,impact:r.impact,help:r.help,description:r.description,totalNodes:r.nodes.length,nodes:(kind==='violations'||kind==='incomplete'?r.nodes.slice(0,40):[]).map(n=>({target:n.target,html:n.html.slice(0,1200),failureSummary:n.failureSummary?.slice(0,3000)}))}));
  return out;
}
export async function auditPage(input,{launch=options=>chromium.launch(options),proxyFactory=createEgressProxy,signal}={}){
  const config=validateAudit(input),start=Date.now(),states=[],warnings=[],keyboard=[];
  let browser,context,proxy;let blockedMethods=0,blockedSockets=0,failedRequests=0,completion='complete';
  const timeout=AbortSignal.timeout(75000);const stop=()=>{context?.close().catch(()=>{});browser?.close().catch(()=>{});};
  timeout.addEventListener('abort',stop,{once:true});signal?.addEventListener('abort',stop,{once:true});
  try{
    proxy=await proxyFactory();
    browser=await launch({headless:true,chromiumSandbox:true,timeout:20000,proxy:{server:proxy.url,bypass:'<-loopback>'},args:['--disable-quic','--force-webrtc-ip-handling-policy=disable_non_proxied_udp','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
    if(timeout.aborted||signal?.aborted)throw new Error('Audit cancelled or timed out.');
    context=await browser.newContext({viewport:viewports[config.viewport],deviceScaleFactor:1,javaScriptEnabled:true,acceptDownloads:false,serviceWorkers:'block',ignoreHTTPSErrors:false});
    context.setDefaultTimeout(6000);context.setDefaultNavigationTimeout(25000);
    await context.route('**/*',async route=>{
      const request=route.request();
      if(!['GET','HEAD'].includes(request.method())){blockedMethods++;return route.abort();}
      try{webUrl(request.url());await route.continue();}catch{return route.abort();}
    });
    await context.routeWebSocket('**/*',socket=>{blockedSockets++;socket.close();});
    const page=await context.newPage();context.on('page',popup=>{if(popup!==page)popup.close().catch(()=>{});});
    page.on('dialog',dialog=>dialog.dismiss().catch(()=>{}));page.on('requestfailed',()=>failedRequests++);
    const response=await page.goto(config.url,{waitUntil:'domcontentloaded'});
    if(!response||response.status()>=400)throw new Error(`The target returned HTTP ${response?.status()||'no response'}. It may require sign-in or reject this browser.`);
    if(!/text\/html|application\/xhtml\+xml/i.test(response.headers()['content-type']||''))throw new Error('The target did not return an HTML page.');
    await page.waitForLoadState('load',{timeout:12000}).catch(()=>warnings.push('Some page resources did not finish loading within 12 seconds.'));
    if(config.waitFor)await page.locator('css='+config.waitFor).waitFor({state:'visible',timeout:10000});
    await page.evaluate(()=>Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,2000))]));
    const title=await page.title();
    async function snapshot(label,index){
      webUrl(page.url());
      await page.evaluate(axe.source);
      const raw=await page.evaluate(async target=>{
        const values=['wcag2a','wcag21a','wcag22a',...(target==='AA'?['wcag2aa','wcag21aa','wcag22aa']:[])];
        return await Promise.race([window.axe.run(document,{runOnly:{type:'tag',values},iframes:false}),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Accessibility engine timed out.')),12000))]);
      },config.target);
      const screenshot=(await page.screenshot({type:'jpeg',quality:50,fullPage:false,timeout:5000})).toString('base64');
      states.push({id:'state-'+index,label,url:page.url(),axe:compactAxe(raw),screenshot:screenshot.length<350000?'data:image/jpeg;base64,'+screenshot:undefined});
    }
    await snapshot('Initial page',0);
    for(const [i,step] of config.steps.entries()){
      try{
        if(step.type==='click'){
          const button=page.locator('css='+step.selector);
          if(await button.count()!==1)throw new Error('The selector must match exactly one element.');
          const allowed=await button.evaluate(el=>!el.closest('a[href],form')&&(el.tagName==='BUTTON'||el.getAttribute('role')==='button'));
          if(!allowed)throw new Error('Click steps are limited to buttons outside links and forms.');
          await button.click();
        }else await page.keyboard.press(step.key);
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        await snapshot(step.label,i+1);
      }catch(e){completion='partial';warnings.push(`Step ${i+1} (${step.label}) did not complete: ${e.message.slice(0,350)}`);break;}
    }
    if(config.keyboard){
      for(let i=0;i<12;i++){
        await page.keyboard.press('Tab');
        keyboard.push(await page.evaluate(index=>{
          const el=document.activeElement;if(!el||el===document.body)return {index,tag:'body',name:'Page body',selector:'body',visible:false};
          const r=el.getBoundingClientRect(),s=getComputedStyle(el);
          const name=el.getAttribute('aria-label')||(el.getAttribute('aria-labelledby')||'').split(/\s+/).map(id=>document.getElementById(id)?.textContent||'').join(' ').trim()||el.labels?.[0]?.textContent||el.textContent||el.getAttribute('title')||'';
          return {index,tag:el.tagName.toLowerCase(),name:name.trim().slice(0,160),selector:el.id?'#'+CSS.escape(el.id):el.tagName.toLowerCase(),visible:r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth&&s.visibility!=='hidden',outline:s.outlineStyle+' '+s.outlineWidth};
        },i+1));
      }
    }
    const network=proxy.stats();
    if(blockedMethods)warnings.push(`${blockedMethods} non-GET/HEAD request(s) blocked to prevent submissions. Apps using POST for data may render incompletely.`);
    if(blockedSockets)warnings.push(`${blockedSockets} WebSocket connection(s) blocked. Real-time content may be incomplete.`);
    if(network.blocked)warnings.push(`${network.blocked} restricted or over-budget network connection(s) blocked.`);
    if(failedRequests)warnings.push(`${failedRequests} request(s) failed or were blocked. Review screenshots before relying on results.`);
    return {version:1,title,requestedUrl:config.url,finalUrl:states.at(-1).url,target:config.target,viewport:viewports[config.viewport],browser:'Chromium '+browser.version(),date:new Date().toISOString(),elapsed:Date.now()-start,completion,config,states,keyboard,warnings,network};
  }finally{
    timeout.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);
    await context?.close().catch(()=>{});await browser?.close().catch(()=>{});await proxy?.close();
  }
}
