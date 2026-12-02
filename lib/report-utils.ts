import {criteria} from './criteria';
import {reportId,type Report} from './audit';
import {validateBrowserEvidence} from './live-audit';
export function readReport(raw:unknown):Report {
 if(!raw||typeof raw!=='object')throw new Error('This is not a Clearpoint report.');const r=raw as Report;
 if(typeof r.id!=='string'||!['url','html','sample','axe','snapshot','live'].includes(r.source)||!['A','AA'].includes(r.target)||!Array.isArray(r.findings)||!Array.isArray(r.warnings)||typeof r.title!=='string'||typeof r.url!=='string'||typeof r.engine!=='string'||typeof r.date!=='string'||!Number.isFinite(Date.parse(r.date))||!r.reviews||typeof r.reviews!=='object')throw new Error('The Clearpoint report is incomplete or invalid.');
 if(r.findings.length>2000||r.warnings.some(w=>typeof w!=='string'))throw new Error('The Clearpoint report has invalid findings or warnings.');
 const ids=new Set<string>();
 for(const f of r.findings){if(!f||typeof f.id!=='string'||ids.has(f.id+'|'+f.outcome)||!criteria.some(c=>c.id===f.criterion)||!['issue','review','clear','na'].includes(f.outcome)||!['critical','serious','moderate','minor'].includes(f.impact)||!Array.isArray(f.nodes)||!Number.isInteger(f.count)||f.count<0||['title','detail','fix'].some(k=>typeof (f as unknown as Record<string,unknown>)[k]!=='string')||f.nodes.some(n=>!n||typeof n.selector!=='string'||typeof n.html!=='string'||(n.message!==undefined&&typeof n.message!=='string')))throw new Error('The Clearpoint report contains an invalid rule result.');ids.add(f.id+'|'+f.outcome);}
 const reviews:Report['reviews']={};for(const c of criteria){const v=r.reviews[c.id];if(v){if(!['Not reviewed','Pass','Fail','Not applicable'].includes(v.status)||typeof v.notes!=='string')throw new Error('The report contains an invalid criterion assessment.');reviews[c.id]={status:v.status,notes:v.notes.slice(0,6000)};}}
 const triage:NonNullable<Report['triage']>={};for(const f of r.findings){const t=r.triage?.[f.id];if(t){if(!['Open','In progress','Resolved','False positive'].includes(t.status)||typeof t.notes!=='string')throw new Error('The report contains invalid issue tracking data.');triage[f.id]={status:t.status,notes:t.notes.slice(0,6000)};}}
 const findings=r.findings.map(f=>({...f,id:r.findings.some(other=>other!==f&&other.id===f.id)&&f.outcome!=='issue'?f.id+'-'+f.outcome:f.id}));
 const browserRun=r.source==='live'?validateBrowserEvidence(r.browserRun):undefined;
 if(findings.some(f=>f.state!==undefined&&(typeof f.state!=='string'||f.state.length>80)))throw new Error('Invalid finding state.');
 return {...r,findings,reviews,triage,browserRun,schemaVersion:3};
}
export function restoreReport(raw:unknown):Report {
 const r=readReport(raw);
 return {...r,id:reportId(),warnings:[...r.warnings,'Restored from a Clearpoint JSON export. Findings and manual assessments are supplied by the imported file.']};
}
function cell(v:unknown){let s=String(v??'');if(/^\s*[=+@\-]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
export function reportCsv(r:Report){const rows:unknown[][]=[['Page','Audit date','Target','Rule','Criterion','Outcome','Impact','Triage','Title','Selector','Markup','Suggested next step','Notes','Page state']];for(const f of r.findings){for(const n of f.nodes.length?f.nodes:[{selector:'',html:''}])rows.push([r.url,r.date,'WCAG 2.2 '+r.target,f.id,f.criterion,f.outcome,f.impact,r.triage?.[f.id]?.status||'Open',f.title,n.selector,n.html,f.fix,r.triage?.[f.id]?.notes||'',f.state||'']);}return '\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n');}
export function compareReports(current:Report,baseline:Report){
 const live=current.source==='live'||baseline.source==='live';
 const a=current.browserRun,b=baseline.browserRun;
 const sameMethod=current.engine===baseline.engine&&current.target===baseline.target&&current.source===baseline.source&&
  current.viewport?.width===baseline.viewport?.width&&current.viewport?.height===baseline.viewport?.height;
 const comparable=new Set<string>();
 if(live&&sameMethod&&a&&b&&a.requestedUrl===b.requestedUrl&&a.config.waitFor===b.config.waitFor){
  for(const s of a.states){
   const other=b.states.find(v=>v.id===s.id&&v.url===s.url);
   const index=Number(s.id.slice('state-'.length));
   const sequence=(steps:typeof a.config.steps)=>steps.slice(0,index).map(v=>v.type==='click'?[v.type,v.selector]:[v.type,v.key]);
   if(other&&a.config.steps.length>=index&&b.config.steps.length>=index&&
    JSON.stringify(sequence(a.config.steps))===JSON.stringify(sequence(b.config.steps)))comparable.add(s.id);
  }
 }
 const missing=(states:NonNullable<Report['browserRun']>['states']=[])=>states.filter(s=>!comparable.has(s.id)).map(({id,label,url,issues,reviews})=>({id,label,url,issues,reviews}));
 const notRetested=missing(b?.states),withoutBaseline=missing(a?.states);
 const keys=(r:Report)=>new Map(r.findings.filter(f=>(f.outcome==='issue'||f.outcome==='review')&&
  (!live||comparable.has(f.id.match(/^state-[0-3](?=-)/)?.[0]??''))).flatMap(f=>
   (f.nodes.length?f.nodes:[{selector:'(rule-level result)'}]).map(n=>[JSON.stringify([f.id,f.criterion,n.selector]),{title:f.title,criterion:f.criterion,selector:n.selector,outcome:f.outcome,state:f.state}] as const)));
 const now=keys(current),before=keys(baseline);
 return {
  added:[...now].filter(([key])=>!before.has(key)).map(([,v])=>v),
  remaining:[...now].filter(([key])=>before.has(key)).map(([,v])=>v),
  removed:[...before].filter(([key])=>!now.has(key)).map(([,v])=>v),
  live,comparedStates:comparable.size,notRetested,withoutBaseline,
  sameScope:sameMethod&&(live?!!(a&&b&&a.completion==='complete'&&b.completion==='complete'&&a.config.keyboard===b.config.keyboard&&comparable.size>0&&!notRetested.length&&!withoutBaseline.length):current.url===baseline.url&&current.title===baseline.title),
 };
}
