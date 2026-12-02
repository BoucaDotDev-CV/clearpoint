import {strict as assert} from 'node:assert';
import fs from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import {DOMParser} from 'linkedom/worker';
const base=path.resolve('.sites-runtime/verify');await fs.mkdir(base,{recursive:true});
for(const name of ['criteria','audit','fetch-page','export','report-utils','browser-audit','live-audit','live-runner','workspace-navigation']){
 const source=await fs.readFile(`lib/${name}.ts`,'utf8');
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText.replace(/from '(\.\/[\w-]+)'/g,"from '$1.mjs'");
 await fs.writeFile(path.join(base,name+'.mjs'),js);
}
const {inspectDocument,sampleHtml,contrastRatio,importAxe}=await import(path.join(base,'audit.mjs'));
const {criteria}=await import(path.join(base,'criteria.mjs'));
const {publicUrl,privateAddress,fetchPage}=await import(path.join(base,'fetch-page.mjs'));
const {restoreReport,reportCsv,compareReports}=await import(path.join(base,'report-utils.mjs'));
const {buildSnapshot,captureCode}=await import(path.join(base,'browser-audit.mjs'));
const {reportHtml}=await import(path.join(base,'export.mjs'));
let tests=0;async function test(name,fn){await fn();tests++;console.log('PASS',name);}
const audit=(html,target='AA')=>inspectDocument(new DOMParser().parseFromString(html,'text/html'),{url:'https://example.com',source:'html',target});
const fixture=(body,head='<title>A test page</title>')=>`<!doctype html><html lang="en"><head>${head}</head><body><h1>A test page</h1>${body}</body></html>`;
await test('All 55 WCAG 2.2 A/AA criteria; 31 at A; unique IDs',()=>{assert.equal(criteria.length,55);assert.equal(criteria.filter(c=>c.level==='A').length,31);assert.equal(new Set(criteria.map(c=>c.id)).size,55);});
await test('Sample performs 15 actual checks and detects expected issues',()=>{const r=audit(sampleHtml);assert.equal(r.findings.length,15);for(const id of ['page-language','image-alt','input-name','button-name','link-name'])assert.equal(r.findings.find(f=>f.id===id).outcome,'issue',id);assert.equal(r.findings.find(f=>f.id==='zoom-lock').outcome,'review');assert.equal(r.findings.find(f=>f.id==='tab-order').outcome,'review');});
await test('Meaningful labels, aria names, decorative alternatives and SVG names are accepted',()=>{const r=audit(fixture('<img src="x" alt=""><label for="email">Email</label><input id="email"><label>Name<input></label><button aria-label="Close"></button><button><svg><title>Search</title></svg></button><a href="/">Home</a><a href="/"><img alt="Home" src="x"></a><span id="name">Send</span><button aria-labelledby="name"></button><input type="submit"><input type="reset">'));assert.deepEqual(r.findings.filter(f=>f.outcome==='issue').map(f=>f.id),[]);});
await test('Missing title, text input names and image input names detected',()=>{const r=audit(fixture('<input placeholder="Email"><input type="image" src="x">',''));assert.equal(r.findings.find(f=>f.id==='page-title').outcome,'issue');assert.equal(r.findings.find(f=>f.id==='input-name').count,1);assert.equal(r.findings.find(f=>f.id==='button-name').count,1);});
await test('Empty IDs do not label unrelated controls; hidden elements excluded',()=>{const r=audit(fixture('<label>Unrelated</label><input><button hidden></button><div aria-hidden="true"><img src="x"></div>'));assert.equal(r.findings.find(f=>f.id==='input-name').count,1);assert.equal(r.findings.find(f=>f.id==='button-name').outcome,'na');assert.equal(r.findings.find(f=>f.id==='image-alt').outcome,'na');});
await test('Referenced duplicate IDs are review findings, not obsolete parsing failures',()=>{const r=audit(fixture('<span id="x">A</span><span id="x">B</span><button aria-labelledby="x"></button>'));assert.equal(r.findings.find(f=>f.id==='duplicate-reference').outcome,'review');assert(r.findings.every(f=>f.criterion!=='4.1.1'));});
await test('AA checks excluded at target A; unknown criteria stay unreviewed',()=>{const r=audit(sampleHtml,'A');assert(!r.findings.some(f=>f.id==='zoom-lock'));assert.deepEqual(r.reviews,{});});
await test('WCAG contrast math including threshold without rounding',()=>{assert.equal(contrastRatio('#000000','#ffffff'),21);assert.equal(contrastRatio('#ffffff','#ffffff'),1);assert(contrastRatio('#767676','#ffffff')>=4.5);assert(contrastRatio('#777777','#ffffff')<4.5);assert.equal(contrastRatio('#fff','#ffffff'),null);});
await test('Axe import validates structure, preserves outcomes and filters criteria',()=>{const raw={testEngine:{name:'axe-core',version:'4.11.0'},url:'https://example.com',violations:[{id:'color-contrast',tags:['wcag143'],nodes:[{target:['p'],html:'<p>text</p>'}],impact:'serious'}],incomplete:[{id:'image-alt',tags:['wcag111'],nodes:[{target:['img'],html:'<img>'}]}],passes:[],inapplicable:[]};const r=importAxe(raw,'AA');assert.equal(r.findings.length,2);assert.equal(r.findings[1].outcome,'review');assert.equal(importAxe(raw,'A').findings.length,1);assert.throws(()=>importAxe({violations:[]},'AA'));});
await test('URL and address defenses reject private ranges and non-web protocols',()=>{for(const u of ['file:///etc/passwd','http://localhost/','https://127.0.0.1','https://0x7f000001','https://192.168.0.1','https://user:pass@example.com','https://example.com:8080','https://server.internal','https://[::1]'])assert.throws(()=>publicUrl(u),u);for(const ip of ['127.0.0.1','10.0.0.1','172.16.0.1','169.254.169.254','192.168.0.1','100.64.0.1','::1','::ffff:127.0.0.1','fc00::1'])assert(privateAddress(ip),ip);assert(!privateAddress('93.184.216.34'));assert(!privateAddress('2606:4700::1111'));});
const dnsResponse=()=>new Response(JSON.stringify({Status:0,Answer:[{type:1,data:'93.184.216.34'}]}));
await test('URL fetch follows public redirects and returns actual HTML',async()=>{const mock=async u=>String(u).includes('dns-query')?dnsResponse():String(u).endsWith('/first')?new Response(null,{status:302,headers:{location:'/final'}}):new Response(fixture('<p>Live response</p>'),{headers:{'content-type':'text/html'}});const r=await fetchPage('https://example.com/first',mock);assert.equal(r.url,'https://example.com/final');assert(r.html.includes('Live response'));});
await test('Redirects to private hosts are rejected before retrieval',async()=>{let calls=0;const mock=async u=>{calls++;return String(u).includes('dns-query')?dnsResponse():new Response(null,{status:302,headers:{location:'http://127.0.0.1'}});};await assert.rejects(fetchPage('https://example.com',mock),/public domain/);assert.equal(calls,3);});
await test('Private DNS results, HTTP errors, non-HTML and oversized responses rejected',async()=>{
 await assert.rejects(fetchPage('https://example.com',async()=>new Response(JSON.stringify({Status:0,Answer:[{type:1,data:'10.1.2.3'}]}))),/public network/);
 await assert.rejects(fetchPage('https://example.com',async u=>String(u).includes('dns-query')?dnsResponse():new Response('',{status:403})),/HTTP 403/);
 await assert.rejects(fetchPage('https://example.com',async u=>String(u).includes('dns-query')?dnsResponse():new Response('{}',{headers:{'content-type':'application/json'}})),/HTML page/);
 await assert.rejects(fetchPage('https://example.com',async u=>String(u).includes('dns-query')?dnsResponse():new Response('x'.repeat(1500001),{headers:{'content-type':'text/html'}})),/1.5 MB/);
});
await test('Report export escapes hostile content and includes unreviewed criteria',()=>{const r=audit(sampleHtml);r.title='<script>alert(1)</script>';r.reviews['1.1.1']={status:'Fail',notes:'<img src=x onerror=alert(1)>'};const output=reportHtml(r);assert(!output.includes('<script>'));assert(output.includes('&lt;script&gt;'));assert(output.includes('&lt;img'));assert(output.includes('Not reviewed'));assert(output.includes('Accessible Authentication'));});
await test('Mixed axe outcomes have distinct IDs and restore with issue notes',()=>{
 const item={id:'color-contrast',help:'Contrast',tags:['wcag143'],impact:'serious',nodes:[{target:['p'],html:'<p>Hi</p>'}]};
 const r=importAxe({testEngine:{name:'axe-core'},violations:[item],passes:[item],incomplete:[item],inapplicable:[]},'AA');assert.equal(new Set(r.findings.map(f=>f.id)).size,3);
 r.triage={[r.findings[0].id]:{status:'In progress',notes:'Darken the paragraph'}};r.reviews={'1.4.3':{status:'Fail',notes:'Measured below 4.5:1'}};
 const restored=restoreReport(JSON.parse(JSON.stringify(r)));assert.equal(restored.triage[r.findings[0].id].notes,'Darken the paragraph');assert.equal(restored.reviews['1.4.3'].status,'Fail');assert.notEqual(restored.id,r.id);
 const legacy=JSON.parse(JSON.stringify(r));legacy.findings[1].id=legacy.findings[0].id;assert.equal(new Set(restoreReport(legacy).findings.map(f=>f.id)).size,3);
});
await test('CSV export blocks formula interpretation and preserves tracking notes',()=>{const r=audit(sampleHtml);r.url='=HYPERLINK("bad")';r.triage={[r.findings[0].id]:{status:'Resolved',notes:'Verified, with a new scan'}};const csv=reportCsv(r);assert(csv.includes("'=HYPERLINK"));assert(csv.includes('Resolved'));assert(csv.includes('Verified, with a new scan'));});
await test('Report comparison separates added, persisting, and removed evidence',()=>{const before=audit(fixture('<button></button><img src="x">'));const after=audit(fixture('<button>Save</button><img src="x"><input>'));const delta=compareReports(after,before);assert(delta.sameScope);assert(delta.removed.some(f=>f.title.includes('buttons')));assert(delta.remaining.some(f=>f.title.includes('images')));assert(delta.added.some(f=>f.title.includes('form')));});
await test('Sandbox removes page scripts, navigation metadata, handlers, and external resource links',()=>{const built=buildSnapshot(fixture('<img src="https://example.com/x" onerror="alert(1)"><iframe src="https://example.com"></iframe><script>alert(1)</script>','<title>Safe snapshot</title><base href="https://example.com"><meta http-equiv="refresh" content="1;url=https://example.com"><link rel="stylesheet" href="https://example.com/a.css">'),'window.axe={run:async()=>({})};','unit-test','AA');const doc=new DOMParser().parseFromString(built.html,'text/html');assert.equal(doc.querySelectorAll('iframe,base,link,[onerror]').length,0);assert.equal(doc.querySelectorAll('script').length,2);assert.equal(doc.querySelector('head').firstElementChild.getAttribute('http-equiv'),'Content-Security-Policy');const policy=doc.querySelector('meta').getAttribute('content');assert(policy.includes("connect-src 'none'"));assert(policy.includes("default-src 'none'"));assert(doc.querySelectorAll('script').every(el=>!!el.getAttribute('nonce')));});
await test('Browser capture script is valid JavaScript with pinned engine and local download',()=>{const code=captureCode('4.13.0','AA');assert.doesNotThrow(()=>new Function(code));assert(code.includes('axe-core@4.13.0'));assert(code.includes('application/json'));assert(!code.includes('fetch('));});

const {validateLiveConfig,liveReport}=await import(path.join(base,'live-audit.mjs'));
const {runnerHealth,runnerSettings,runLive}=await import(path.join(base,'live-runner.mjs'));
const config={url:'https://example.com/#/route',target:'AA',viewport:'mobile',waitFor:'#ready',keyboard:true,steps:[{type:'click',label:'Menu open',selector:'#open'}]};
const rule={id:'button-name',tags:['wcag412'],impact:'critical',help:'Button name',description:'Name this button',nodes:[{target:['#bad'],html:'<button></button>',failureSummary:'Missing name'}],totalNodes:55};
const rawAxe={testEngine:{name:'axe-core',version:'4.13.0'},testEnvironment:{windowWidth:390,windowHeight:844},timestamp:new Date().toISOString(),url:config.url,violations:[rule],passes:[],incomplete:[],inapplicable:[]};
const liveRaw={version:1,title:'Live fixture',requestedUrl:config.url,finalUrl:config.url,target:'AA',viewport:{width:390,height:844},browser:'Chromium 156',date:new Date().toISOString(),elapsed:1500,completion:'complete',config,states:[{id:'state-0',label:'Initial page',url:config.url,axe:rawAxe},{id:'state-1',label:'Menu open',url:config.url,axe:rawAxe}],keyboard:[],warnings:[],network:{requests:3,bytes:200,blocked:0}};
await test('Live options preserve hash routes and reject arbitrary action types',()=>{assert.equal(validateLiveConfig(config).url,config.url);assert.throws(()=>validateLiveConfig({...config,steps:[{type:'evaluate',label:'x',code:'x'}]}));assert.throws(()=>validateLiveConfig({...config,url:'http://127.0.0.1'}));});
await test('Live evidence separates states, preserves counts, and restores/export states',()=>{const r=liveReport(liveRaw,config);assert.equal(r.source,'live');assert.equal(r.findings.length,2);assert.equal(r.findings[0].count,55);assert.notEqual(r.findings[0].id,r.findings[1].id);assert.equal(r.findings[1].state,'Menu open');assert.equal(restoreReport(JSON.parse(JSON.stringify(r))).browserRun.states.length,2);assert(reportHtml(r).includes('Live browser evidence'));assert(reportCsv(r).includes('Page state'));assert(reportCsv(r).includes('Menu open'));const changed={...r,browserRun:{...r.browserRun,config:{...config,keyboard:false}}};assert.equal(compareReports(r,changed).sameScope,false);});
await test('Live result rejects unsafe screenshot URLs and unexpected viewport',()=>{assert.throws(()=>liveReport({...liveRaw,viewport:{width:1280,height:900}},config));const r=liveReport(liveRaw,config);r.browserRun.states[0].screenshot='https://tracker.example/image';assert.throws(()=>restoreReport(r));});
await test('Server runner configuration keeps credentials server-owned and requires HTTPS',async()=>{assert.equal(runnerSettings({}),null);assert.throws(()=>runnerSettings({NODE_ENV:'production',CLEARPOINT_RUNNER_URL:'http://runner.example.com',CLEARPOINT_RUNNER_TOKEN:'x'.repeat(40)}));assert.throws(()=>runnerSettings({CLEARPOINT_RUNNER_URL:'https://x:y@runner.example.com',CLEARPOINT_RUNNER_TOKEN:'x'.repeat(40)}));assert.equal((await runnerHealth(()=>assert.fail('not configured'),{})).configured,false);});
await test('App-to-runner integration authenticates, fixes destination, and validates response',async()=>{let calls=0;const env={CLEARPOINT_RUNNER_URL:'https://runner.example.com',CLEARPOINT_RUNNER_TOKEN:'x'.repeat(40)};const fetcher=async(url,options)=>{calls++;assert.equal(url,env.CLEARPOINT_RUNNER_URL+'/audit');assert.equal(options.headers.Authorization,'Bearer '+env.CLEARPOINT_RUNNER_TOKEN);assert.equal(options.redirect,'error');assert.deepEqual(JSON.parse(options.body),config);return Response.json(liveRaw);};const report=await runLive({...config,runnerUrl:'https://evil.example.com'},undefined,fetcher,env);assert.equal(calls,1);assert.equal(report.browserRun.states.length,2);await assert.rejects(runLive(config,undefined,async()=>Response.json({error:'busy'},{status:429}),env),/busy/);});
await test('Partial live run preserves shared results and keeps absent dialog findings out of the removed count',()=>{
 const baseline=liveReport(liveRaw,config);
 const partial=liveReport({...liveRaw,completion:'partial',states:liveRaw.states.slice(0,1)},config);
 const delta=compareReports(partial,baseline);
 assert.equal(delta.sameScope,false);
 assert.equal(delta.comparedStates,1);
 assert.deepEqual(delta.notRetested.map(s=>s.label),['Menu open']);
 assert.equal(delta.notRetested[0].issues,1);
 assert.equal(delta.remaining.length,1);
 assert.equal(delta.removed.length,0);
});
await test('A different interaction or captured URL is not compared as the same state',()=>{
 const baseline=liveReport(liveRaw,config);
 const differentConfig={...config,steps:[{type:'click',label:'Menu open',selector:'#different-menu'}]};
 const differentAction=liveReport(liveRaw,differentConfig);
 const differentUrl=liveReport({...liveRaw,states:[liveRaw.states[0],{...liveRaw.states[1],url:'https://example.com/another'}]},config);
 for(const current of [differentAction,differentUrl]){
  const delta=compareReports(current,baseline);
  assert.equal(delta.comparedStates,1);
  assert.equal(delta.withoutBaseline.length,1);
  assert.equal(delta.notRetested.length,1);
  assert.equal(delta.added.length,0);
  assert.equal(delta.removed.length,0);
 }
});
await test('A finding that disappears in the same captured state still counts as no longer flagged',()=>{
 const baseline=liveReport(liveRaw,config);
 const current=liveReport({...liveRaw,states:[liveRaw.states[0],{...liveRaw.states[1],axe:{...rawAxe,violations:[],passes:[rule]}}]},config);
 const delta=compareReports(current,baseline);
 assert.equal(delta.sameScope,true);
 assert.equal(delta.comparedStates,2);
 assert.equal(delta.removed.length,1);
 assert.equal(delta.removed[0].state,'Menu open');
});
await test('Workspace view links round-trip and unknown queries fall back to Page audit',async()=>{
 const {readView,viewHref,titles}=await import(path.join(base,'workspace-navigation.mjs'));
 for(const view of Object.keys(titles))assert.equal(readView(new URL(viewHref(view),'https://example.com').search),view);
 assert.equal(readView('?view=constructor'),'audit');
});
console.log(`\n${tests} checks passed.`);

