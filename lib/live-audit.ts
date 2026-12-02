import {importAxe,reportId,type Report} from './audit';
import {publicUrl} from './fetch-page';
export type LiveStep={type:'click';label:string;selector:string}|{type:'press';label:string;key:'Tab'|'Shift+Tab'|'Escape'};
export type LiveConfig={url:string;target:'A'|'AA';viewport:'desktop'|'mobile'|'narrow';waitFor:string;keyboard:boolean;steps:LiveStep[]};
export type BrowserEvidence={requestedUrl:string;finalUrl:string;browser:string;completion:'complete'|'partial';config:LiveConfig;states:{id:string;label:string;url:string;issues:number;reviews:number;screenshot?:string}[];keyboard:{index:number;tag:string;name:string;selector:string;visible:boolean;outline?:string}[]};
export function validateLiveConfig(raw:unknown):LiveConfig{
 if(!raw||typeof raw!=='object')throw new Error('Provide audit options.');const d=raw as LiveConfig;
 if(typeof d.url!=='string'||d.url.length>4096)throw new Error('Provide a complete page URL.');const address=publicUrl(d.url);address.hash=new URL(d.url).hash;const url=address.href;
 if(!['A','AA'].includes(d.target)||!['desktop','mobile','narrow'].includes(d.viewport))throw new Error('Choose a supported target and viewport.');
 if(typeof d.keyboard!=='boolean'||typeof d.waitFor!=='string'||d.waitFor.length>300||!Array.isArray(d.steps)||d.steps.length>3)throw new Error('Invalid browser audit options.');
 const steps=d.steps.map(s=>{if(!s||typeof s.label!=='string'||!s.label.trim()||s.label.length>80)throw new Error('Each step needs a short name.');if(s.type==='click'&&typeof s.selector==='string'&&s.selector.trim()&&s.selector.length<=300)return {type:s.type,label:s.label,selector:s.selector};if(s.type==='press'&&['Tab','Shift+Tab','Escape'].includes(s.key))return {type:s.type,label:s.label,key:s.key};throw new Error('Choose a supported click or keyboard action.');});
 return {url,target:d.target,viewport:d.viewport,keyboard:d.keyboard,waitFor:d.waitFor,steps};
}
export function validateBrowserEvidence(raw:unknown):BrowserEvidence{
 const d=raw as BrowserEvidence;if(!d||typeof d!=='object'||!['complete','partial'].includes(d.completion)||!Array.isArray(d.states)||!d.states.length||d.states.length>4||!Array.isArray(d.keyboard)||d.keyboard.length>12||[d.requestedUrl,d.finalUrl,d.browser].some(v=>typeof v!=='string'||v.length>4096))throw new Error('Invalid live browser evidence.');
 const config=validateLiveConfig(d.config);
 const ids=new Set<string>();const states=d.states.map(s=>{if(!s||typeof s.id!=='string'||ids.has(s.id)||!/^state-[0-3]$/.test(s.id)||typeof s.label!=='string'||s.label.length>80||typeof s.url!=='string'||s.url.length>4096||![s.issues,s.reviews].every(n=>Number.isInteger(n)&&n>=0&&n<=2000)||(s.screenshot!==undefined&&(typeof s.screenshot!=='string'||s.screenshot.length>350030||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(s.screenshot))))throw new Error('Invalid browser state evidence.');ids.add(s.id);return {...s};});
 const keyboard=d.keyboard.map(k=>{if(!k||!Number.isInteger(k.index)||k.index<1||k.index>12||[k.tag,k.name,k.selector].some(v=>typeof v!=='string'||v.length>500)||typeof k.visible!=='boolean'||(k.outline!==undefined&&(typeof k.outline!=='string'||k.outline.length>200)))throw new Error('Invalid keyboard trace.');return {...k};});
 return {...d,config,states,keyboard};
}
export function liveReport(raw:unknown,config:LiveConfig):Report{
 const d=raw as Record<string,any>;
 if(!d||d.version!==1||d.target!==config.target||!Array.isArray(d.states)||d.states.length<1||d.states.length>4||typeof d.title!=='string'||d.title.length>1000||!Array.isArray(d.warnings)||d.warnings.length>30||d.warnings.some((x:unknown)=>typeof x!=='string')||!Number.isFinite(d.elapsed)||!Number.isFinite(Date.parse(d.date)))throw new Error('The browser runner returned an invalid report.');
 const expected={desktop:{width:1280,height:900},mobile:{width:390,height:844},narrow:{width:320,height:800}}[config.viewport];
 if(d.viewport?.width!==expected.width||d.viewport?.height!==expected.height)throw new Error('The runner used an unexpected viewport.');
 const imported=d.states.map((s:any)=>({state:s,report:importAxe(s.axe,config.target)}));
 const browserRun=validateBrowserEvidence({requestedUrl:d.requestedUrl,finalUrl:d.finalUrl,browser:d.browser,completion:d.completion,config,keyboard:d.keyboard,states:imported.map(({state,report}:any)=>({id:state.id,label:state.label,url:state.url,issues:report.findings.filter((f:any)=>f.outcome==='issue').length,reviews:report.findings.filter((f:any)=>f.outcome==='review').length,screenshot:state.screenshot}))});
 return {id:reportId(),source:'live',date:d.date,url:d.finalUrl,title:d.title||'Live browser audit',target:config.target,engine:'axe-core '+String(d.states[0].axe.testEngine.version)+' · '+d.browser,elapsed:d.elapsed,viewport:expected,reviews:{},schemaVersion:3,browserRun,
 findings:imported.flatMap(({state,report}:any)=>report.findings.map((f:any)=>({...f,id:state.id+'-'+f.id,state:state.label}))),
 warnings:[...d.warnings,`${d.states.length} rendered page state(s) audited at ${expected.width} × ${expected.height} CSS pixels. Findings are separate for each state.`,`A fresh Chromium session loaded page JavaScript, styles, fonts, and images. No personal browser cookies or sign-in session were used.`,`Non-GET/HEAD requests, WebSockets, service workers, popups, downloads, and private network destinations are blocked. Some apps may render incompletely.`,`Axe scans the top-level document and supported shadow DOM; embedded frame contents are excluded. Evidence lists are limited to 40 elements per rule.`,`Keyboard tracing records up to 12 Tab stops in the final state. It does not establish logical focus order, absence of traps, or visible-focus compliance.`,`Automated results and screenshots do not establish WCAG conformance. Review all applicable criteria and complete user journeys.`,...(d.completion==='partial'?['The requested interaction sequence is incomplete. Review the step warning; later states were not evaluated.']:[])]};
}
