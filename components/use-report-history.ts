'use client';
import {useEffect,useRef,useState} from 'react';
import type {Report} from '../lib/audit';
import {legacyHistory,loadHistory,persistReport,recentReports,removeReport} from '../lib/report-storage';

export function useReportHistory(){
 const [history,setHistory]=useState<Report[]>([]);
 const [loading,setLoading]=useState(true);
 const [warning,setWarning]=useState('');
 const [pending,setPending]=useState(0);
 const [unsaved,setUnsaved]=useState(0);
 const changes=useRef(new Set<string>());
 const queue=useRef<Promise<void>>(Promise.resolve());
 const failed=useRef(new Map<string,()=>void>());
 const latest=useRef(new Map<string,()=>void>());

 useEffect(()=>{
  let active=true;
  const accept=(reports:Report[],message:string)=>{
   if(!active)return;
   setHistory(previous=>recentReports([...previous,...reports.filter(r=>!changes.current.has(r.id))]));
   setWarning(message);
   setLoading(false);
  };
  loadHistory().then(({reports,warning})=>accept(reports,warning)).catch(()=>{
   const {reports}=legacyHistory();
   accept(reports,'Saved history could not be opened. Older reports still available here can be exported.');
  });
  return ()=>{active=false;};
 },[]);

 function write(id:string,operation:()=>Promise<void>){
  function retry(){
   latest.current.set(id,retry);
   setPending(n=>n+1);
   queue.current=queue.current.then(operation).then(()=>{
    if(latest.current.get(id)===retry){
     failed.current.delete(id);latest.current.delete(id);
    }
   }).catch(()=>{
    if(latest.current.get(id)===retry)failed.current.set(id,retry);
   }).finally(()=>{
    setPending(n=>n-1);
    setUnsaved(failed.current.size);
   });
  }
  retry();
 }

 function save(report:Report,updateOnly=false){
  changes.current.add(report.id);
  setHistory(previous=>recentReports(updateOnly&&previous.some(r=>r.id===report.id)?previous.map(r=>r.id===report.id?report:r):[report,...previous.filter(r=>r.id!==report.id)]));
  write(report.id,()=>persistReport(report,updateOnly));
 }

 function remove(id:string,onRemoved:()=>void){
  changes.current.add(id);
  write(id,async()=>{
   await removeReport(id);
   setHistory(previous=>previous.filter(r=>r.id!==id));
   onRemoved();
  });
 }

 return {history,loading,warning,pending,unsaved,save,remove,retry:()=>[...failed.current.values()].forEach(run=>run())};
}
