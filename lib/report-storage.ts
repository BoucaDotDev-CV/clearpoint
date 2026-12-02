import type {Report} from './audit';
import {readReport} from './report-utils';

const LEGACY_KEY='clearpoint.reports.v1';
export const HISTORY_LIMIT=8;
const DATABASE='clearpoint.reports';
const RECORDS='reports';
const NOTES='annotations';
type RecordData=Omit<Report,'reviews'|'triage'>;
type StoredReport={id:string;order:number;data:RecordData};
type Annotations=Pick<Report,'id'|'reviews'|'triage'>;

export function legacyHistory(){
 const reports:Report[]=[];
 let raw:string|null=null,warning='';
 try{
  raw=localStorage.getItem(LEGACY_KEY);
  if(raw===null)return {raw,reports,warning};
  const items:unknown=JSON.parse(raw);
  if(!Array.isArray(items))throw new Error('Invalid history');
  for(const item of items.slice(0,HISTORY_LIMIT)){
   try{reports.push(readReport(item));}
   catch{warning='Some older reports could not be migrated. The original browser history data was kept.';}
  }
 }catch{warning='Older browser history could not be opened. Existing data was kept.';}
 return {raw,reports,warning};
}

function split(report:Report):[RecordData,Annotations]{
 const {reviews,triage,...data}=report;
 return [data,{id:data.id,reviews,triage}];
}

function openDatabase(){
 return new Promise<{db:IDBDatabase;warning:string}>((resolve,reject)=>{
  const request=indexedDB.open(DATABASE,1);
  let legacy:ReturnType<typeof legacyHistory>|undefined;
  let blocked=false;
  request.onupgradeneeded=()=>{
   const db=request.result;
   const records=db.createObjectStore(RECORDS,{keyPath:'id'});
   records.createIndex('order','order');
   const notes=db.createObjectStore(NOTES,{keyPath:'id'});
   legacy=legacyHistory();
   legacy.reports.forEach((r,i)=>{const [data,annotation]=split(r);records.put({id:r.id,order:Date.now()-i,data});notes.put(annotation);});
  };
  request.onerror=()=>reject(request.error);
  request.onblocked=()=>{blocked=true;reject(new Error('Browser history is locked by another tab.'));};
  request.onsuccess=()=>{
   const db=request.result;
   db.onversionchange=()=>db.close();
   if(blocked){db.close();return;}
   // The upgrade transaction has committed. Remove the old copy only if it still matches.
   if(legacy?.raw&&!legacy.warning){
    try{if(localStorage.getItem(LEGACY_KEY)===legacy.raw)localStorage.removeItem(LEGACY_KEY);}catch{/* The migrated copy is already stored. */}
   }
   resolve({db,warning:legacy?.warning||''});
  };
 });
}

function completed(transaction:IDBTransaction){
 return new Promise<void>((resolve,reject)=>{
  transaction.oncomplete=()=>resolve();
  transaction.onabort=()=>reject(transaction.error??new Error('Browser storage transaction was aborted.'));
 });
}

export function recentReports(reports:Report[]){
 return [...new Map(reports.map(r=>[r.id,r])).values()].slice(0,HISTORY_LIMIT);
}

export async function loadHistory(){
 const {db,warning}=await openDatabase();
 try{
  const tx=db.transaction([RECORDS,NOTES],'readonly');
  const done=completed(tx);
  const records=tx.objectStore(RECORDS).index('order').getAll();
  const notes=tx.objectStore(NOTES).getAll();
  await done;
  const annotations=new Map<string,Annotations>(notes.result.map((a:Annotations)=>[a.id,a]));
  return {reports:recentReports(records.result.reverse().map(({data}:StoredReport)=>({...data,reviews:{},...annotations.get(data.id)}))),warning};
 }finally{db.close();}
}

export async function persistReport(report:Report,updateOnly:boolean){
 const {db}=await openDatabase();
 try{
  const tx=db.transaction([RECORDS,NOTES],'readwrite');
  const done=completed(tx);
  const records=tx.objectStore(RECORDS),notes=tx.objectStore(NOTES);
  const [data,annotations]=split(report);
  const add=()=>{
   records.put({id:report.id,order:Date.now(),data} satisfies StoredReport);
   notes.put(annotations);
   let count=0;
   const cursor=records.index('order').openKeyCursor(null,'prev');
   cursor.onsuccess=()=>{
    const row=cursor.result;if(!row)return;
    if(++count>HISTORY_LIMIT){records.delete(row.primaryKey);notes.delete(row.primaryKey);}
    row.continue();
   };
  };
  if(updateOnly){
   // Notes are independent of audit evidence (including screenshots).
   const existing=records.getKey(report.id);
   existing.onsuccess=()=>{if(existing.result===undefined)add();else notes.put(annotations);};
  }else add();
  await done;
 }finally{db.close();}
}

export async function removeReport(id:string){
 const {db}=await openDatabase();
 try{
  const tx=db.transaction([RECORDS,NOTES],'readwrite');
  const done=completed(tx);
  tx.objectStore(RECORDS).delete(id);
  tx.objectStore(NOTES).delete(id);
  await done;
 }finally{db.close();}
}
