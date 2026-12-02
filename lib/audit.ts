import { criteria } from './criteria';
export type Outcome = 'issue'|'review'|'clear'|'na';
export type Finding = { id:string; title:string; criterion:string; impact:string; outcome:Outcome; detail:string; fix:string; nodes:{selector:string;html:string;message?:string}[]; count:number; state?:string };
export type Triage = {status:'Open'|'In progress'|'Resolved'|'False positive';notes:string};
export type Report = { id:string; date:string; url:string; title:string; source:'url'|'html'|'sample'|'axe'|'snapshot'|'live'; target:'A'|'AA'; findings:Finding[]; reviews:Record<string,{status:string;notes:string}>; warnings:string[]; engine:string; elapsed:number; triage?:Record<string,Triage>; viewport?:{width:number;height:number}; schemaVersion?:number; browserRun?:import('./live-audit').BrowserEvidence };
export function reportId(){ if(typeof crypto.randomUUID==='function')return crypto.randomUUID(); const bytes=crypto.getRandomValues(new Uint8Array(16)); return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join(''); }
export const sourceLimit = 1_500_000;
export const sampleHtml = `<!doctype html><html><head><title>Fieldwork — workshops for curious people</title><meta name="viewport" content="width=device-width, user-scalable=no"></head><body><header><a href="/">Fieldwork</a><nav><a href="/events">Events</a></nav></header><main><h1>Make something together.</h1><img src="workshop.jpg"><p>Hands-on workshops for everyone.</p><a href="/book"><svg></svg></a><h2></h2><form><input type="email" placeholder="Your email"><button type="submit"><svg></svg></button></form><video controls src="workshop.mp4"></video><button tabindex="3">Explore workshops</button></main></body></html>`;
function path(el:Element) { const parts:string[]=[]; for(let p:Element|null=el;p&&parts.length<5;p=p.parentElement){ const siblings=p.parentElement?Array.from(p.parentElement.children).filter(x=>x.tagName===p!.tagName):[]; parts.unshift(p.tagName.toLowerCase()+(siblings.length>1?`:nth-of-type(${siblings.indexOf(p)+1})`:'')); }return parts.join(' > '); }
function text(el:Element|null):string { if(!el)return ''; const copy=el.cloneNode(true) as Element; copy.querySelectorAll('script,style,[hidden],[aria-hidden="true"]').forEach(x=>x.remove()); return (copy.textContent||'').replace(/\s+/g,' ').trim(); }
function named(el:Element,doc:Document):string {
 const refs=(el.getAttribute('aria-labelledby')||'').split(/\s+/).filter(Boolean).map(id=>doc.getElementById(id));
 const referenced=refs.map(text).join(' ').trim(); if(referenced)return referenced;
 const aria=el.getAttribute('aria-label')?.trim();if(aria)return aria;
 const label=Array.from(doc.querySelectorAll('label')).find(l=>el.id && l.getAttribute('for')===el.id) || el.closest('label'); if(text(label))return text(label);
 if(el.tagName==='INPUT'&&['submit','reset'].includes(el.getAttribute('type')||''))return el.getAttribute('value')?.trim()||'Submit';
 if(el.tagName==='INPUT'&&el.getAttribute('type')==='button')return el.getAttribute('value')?.trim()||el.getAttribute('title')?.trim()||'';
 if(el.tagName==='INPUT'&&el.getAttribute('type')==='image')return el.getAttribute('alt')?.trim()||el.getAttribute('title')?.trim()||'';
 if(['INPUT','SELECT','TEXTAREA'].includes(el.tagName))return el.getAttribute('title')?.trim()||'';
 return text(el) || Array.from(el.querySelectorAll('img[alt]')).map(x=>x.getAttribute('alt')).join(' ').trim() || el.getAttribute('title')?.trim() || '';
}
export function inspectDocument(doc:Document, info:{url:string;source:Report['source'];target:'A'|'AA';elapsed?:number}):Report {
 const findings:Finding[]=[]; const all=(s:string)=>Array.from(doc.querySelectorAll(s)); const visible=(el:Element)=>!el.closest('[hidden],[aria-hidden="true"],template,script,style');
 function rule(id:string,title:string,criterion:string,impact:string,candidates:Element[],bad:Element[],fix:string,detail:string,review=false){
  if(info.target==='A' && criteria.find(c=>c.id===criterion)?.level==='AA')return;
  findings.push({id,title,criterion,impact,outcome:bad.length?(review?'review':'issue'):candidates.length?'clear':'na',fix,detail,nodes:bad.slice(0,40).map(el=>({selector:path(el),html:el.outerHTML.slice(0,1200)})),count:bad.length});
 }
 const root=doc.documentElement; const title=doc.querySelector('head > title');
 rule('page-title','Give the page a descriptive title','2.4.2','serious',[root],!title?.textContent?.trim()?[root]:[],'Add a nonempty <title> in <head> describing this page.','Checks for a title in source; its accuracy needs human review.');
 const lang=root.getAttribute('lang')?.trim();
 rule('page-language','Declare the page language','3.1.1','serious',[root],!lang?[root]:[],'Set the main language on <html>, for example lang="en".','Checks for a nonempty lang attribute, not language accuracy.');
 const images=all('img').filter(visible);
 rule('image-alt','Give images a text alternative','1.1.1','serious',images,images.filter(el=>!el.hasAttribute('alt')&&!el.hasAttribute('aria-label')&&!el.hasAttribute('aria-labelledby')&&!['none','presentation'].includes(el.getAttribute('role')||'')),'Add a meaningful alt for informative images, or alt="" for decorative images. Confirm the actual accessible name.','A missing text alternative was found in the returned markup.');
 const inputs=all('input:not([type="hidden"]):not([type="submit"]):not([type="reset"]):not([type="button"]):not([type="image"]),select,textarea').filter(visible);
 rule('input-name','Label form controls','4.1.2','critical',inputs,inputs.filter(el=>!named(el,doc)),'Associate a visible <label> with each input using for/id, or provide another valid accessible name. Placeholder text is not a persistent label.','No supported name source was found. Check the computed accessible name in a browser.');
 const buttons=all('button,input[type="button"],input[type="submit"],input[type="reset"],input[type="image"],[role="button"]').filter(visible);
 rule('button-name','Give buttons an accessible name','4.1.2','critical',buttons,buttons.filter(el=>!named(el,doc)),'Use descriptive button text or an aria-label for an icon-only button.','An apparently unnamed button was found in source.');
 const links=all('a[href],area[href],[role="link"]').filter(visible);
 rule('link-name','Make link purpose available','2.4.4','serious',links,links.filter(el=>!(el.tagName==='AREA'?el.getAttribute('alt')?.trim():named(el,doc))),'Add meaningful link text or a suitable image alternative/accessible name. Verify purpose in context.','No accessible link text was found by this source check.');
 const frames=all('iframe').filter(visible);
 rule('frame-title','Identify embedded frames','4.1.2','serious',frames,frames.filter(el=>!el.getAttribute('title')?.trim()&&!el.getAttribute('aria-label')?.trim()&&!el.getAttribute('aria-labelledby')),'Give each frame a meaningful title and inspect its content separately.','Frame content is not included in this scan.');
 const heading=all('h1,h2,h3,h4,h5,h6,[role="heading"]').filter(visible);
 rule('empty-heading','Review empty headings','1.3.1','moderate',heading,heading.filter(el=>!named(el,doc)),'Remove empty headings or provide text describing the section.','Empty source headings may create confusing navigation; confirm the rendered structure.',true);
 const refs=all('[aria-labelledby],[aria-describedby],[aria-controls]');
 rule('aria-references','Repair broken ARIA references','4.1.2','serious',refs,refs.filter(el=>['aria-labelledby','aria-describedby','aria-controls'].some(a=>(el.getAttribute(a)||'').trim().split(/\s+/).filter(Boolean).some(id=>!doc.getElementById(id)))),'Make sure each referenced ID exists in the correct document. Recheck after scripts initialize.','References may be added dynamically. Inspect the final DOM before deciding whether this is a failure.',true);
 const ids=all('[id]'); const counts=new Map<string,number>();ids.forEach(el=>counts.set(el.id,(counts.get(el.id)||0)+1));
 const namedIds=new Set(all('[aria-labelledby],[aria-describedby],label[for]').flatMap(el=>((el.getAttribute('aria-labelledby')||'')+' '+(el.getAttribute('aria-describedby')||'')+' '+(el.getAttribute('for')||'')).split(/\s+/)));
 rule('duplicate-reference','Review duplicate referenced IDs','4.1.2','moderate',ids.filter(el=>namedIds.has(el.id)),ids.filter(el=>namedIds.has(el.id)&&(counts.get(el.id)||0)>1),'Give referenced elements unique IDs and update the relationships.','Duplicate IDs are not automatically WCAG 2.2 failures; check whether they break name, role, or value.',true);
 const tab=all('[tabindex]').filter(visible);
 rule('tab-order','Review explicit tab order','2.4.3','moderate',tab,tab.filter(el=>Number(el.getAttribute('tabindex'))>0),'Prefer natural DOM order and tabindex="0" or "-1" where appropriate. Test the full focus sequence.','Positive tabindex is a warning to review order, not a proven WCAG failure.',true);
 const viewport=all('meta[name="viewport"]');
 rule('zoom-lock','Allow text enlargement','1.4.4','serious',viewport,viewport.filter(el=>/user-scalable\s*=\s*(no|0)/i.test(el.getAttribute('content')||'')||Number((el.getAttribute('content')||'').match(/maximum-scale\s*=\s*([\d.]+)/i)?.[1]||'10')<2),'Remove zoom restrictions and verify text can be enlarged to 200%.','Browser behavior varies; verify whether these settings actually prevent enlargement.',true);
 const videos=all('video').filter(visible);
 rule('video-captions','Review video captions','1.2.2','serious',videos,videos.filter(el=>!el.querySelector('track[kind="captions"]')),'For prerecorded synchronized video with audio, provide accurate captions. Check for embedded or player-provided captions.','Silent video, live video, and embedded captions need human classification.',true);
 const tables=all('table').filter(visible).filter(el=>!['presentation','none'].includes(el.getAttribute('role')||''));
 rule('table-headers','Review table relationships','1.3.1','moderate',tables,tables.filter(el=>!el.querySelector('th,[role="columnheader"],[role="rowheader"]')),'If this is a data table, identify headers and associate them with cells. Avoid table semantics for layout.','The table may be a layout table. Determine its purpose before recording a failure.',true);
 const refresh=all('meta[http-equiv]').filter(el=>el.getAttribute('http-equiv')?.toLowerCase()==='refresh');
 rule('timed-refresh','Review automatic refresh','2.2.1','serious',refresh,refresh.filter(el=>parseFloat(el.getAttribute('content')||'0')>0),'Remove timed refresh or provide the required timing controls unless an exception applies.','Review whether a time limit affects users.',true);
 const warnings=['Source analysis only: scripts, external CSS, computed styles, shadow DOM, embedded documents, and interactive states are not evaluated.','A clear source check means this specific pattern was not found. It does not mean the success criterion passes.','All findings are candidates for verification on the rendered page. Human review is needed before making a conformance claim.'];
 if(all('script').length)warnings.unshift('This page includes scripts. Content created or changed by JavaScript is absent from the scan; import an axe-core browser report for rendered-page evidence.');
 if(text(doc.body).length<80)warnings.unshift('Very little text was found. This may be a JavaScript app shell, blocked response, or incomplete page.');
 return {id:reportId(),date:new Date().toISOString(),url:info.url,title:title?.textContent?.trim()||'Untitled page',source:info.source,target:info.target,findings,reviews:{},warnings,engine:'Clearpoint source checks 1.0',elapsed:info.elapsed||0};
}
export function importAxe(raw:unknown,target:'A'|'AA'):Report {
 if(!raw||typeof raw!=='object')throw new Error('Choose the JSON result object returned by axe.run().');
 const d=raw as Record<string,any>;
 if(!Array.isArray(d.violations)||!Array.isArray(d.passes)||!Array.isArray(d.incomplete)||!Array.isArray(d.inapplicable)||d.testEngine?.name!=='axe-core')throw new Error('Expected a full axe-core result with violations, passes, incomplete, inapplicable, and testEngine.');
 const findings:Finding[]=[];
 for(const [key,outcome] of [['violations','issue'],['incomplete','review'],['passes','clear'],['inapplicable','na']] as const){for(const r of d[key]){
  if(!r||typeof r.id!=='string'||!Array.isArray(r.nodes)||!Array.isArray(r.tags))throw new Error('The axe report contains an invalid rule.');
  const matches=criteria.filter(c=>r.tags.includes('wcag'+c.id.replaceAll('.',''))&&(target==='AA'||c.level==='A'));
  if(!matches.length)continue;
  for(const c of matches){findings.push({id:r.id+'-'+c.id+(outcome==='issue'?'':'-'+outcome),title:String(r.help||r.description||r.id),criterion:c.id,impact:['critical','serious','moderate','minor'].includes(r.impact)?r.impact:'moderate',outcome,detail:String(r.description||''),fix:String(r.nodes[0]?.failureSummary||'Review the browser evidence and the linked WCAG guidance.'),nodes:(outcome==='issue'||outcome==='review'?r.nodes:[]).slice(0,40).map((n:any)=>({selector:Array.isArray(n.target)?n.target.flat(3).map(String).join(' → '):'Unknown selector',html:String(n.html||'').slice(0,1200),message:String(n.failureSummary||'').slice(0,3000)})),count:outcome==='issue'||outcome==='review'?Math.max(r.nodes.length,Number.isInteger(r.totalNodes)&&r.totalNodes<=1000000?r.totalNodes:0):0});}
 }}
 if(!findings.length)throw new Error('No WCAG 2.2 '+target+' mapped rules were found in this report.');
 return {id:reportId(),date:new Date().toISOString(),url:String(d.url||'Imported browser report'),title:typeof d.clearpoint?.title==='string'?d.clearpoint.title.slice(0,500):'Browser accessibility audit',source:'axe',target,findings,reviews:{},engine:'axe-core '+String(d.testEngine.version||''),viewport:d.testEnvironment&&Number.isFinite(d.testEnvironment.windowWidth)&&Number.isFinite(d.testEnvironment.windowHeight)?{width:d.testEnvironment.windowWidth,height:d.testEnvironment.windowHeight}:undefined,elapsed:0,warnings:['Imported browser evidence reflects only the page state, frames, rule configuration, and viewport captured by the original run.','Rules without a selected WCAG criterion mapping are excluded. A rule mapped to multiple criteria appears once per criterion; these are rule-criterion results.','Automated rule passes do not establish criterion conformance. Complete manual review of all applicable criteria.','Original scan timestamp: '+String(d.timestamp||'not provided') ]};
}
export function contrastRatio(a:string,b:string):number|null{
 const luminance=(h:string)=>{if(!/^#[0-9a-f]{6}$/i.test(h))return null; const [r,g,b]=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b;};
 const l1=luminance(a),l2=luminance(b);return l1===null||l2===null?null:(Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);
}
