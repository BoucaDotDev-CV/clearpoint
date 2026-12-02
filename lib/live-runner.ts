import {validateLiveConfig,liveReport} from './live-audit';
export function runnerSettings(env:Record<string,string|undefined>=process.env){
 const base=env.CLEARPOINT_RUNNER_URL,token=env.CLEARPOINT_RUNNER_TOKEN;if(!base||!token)return null;
 let u:URL;try{u=new URL(base);}catch{throw new Error('The browser service address is invalid.');}
 const local=env.NODE_ENV!=='production'&&u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname);
 if((u.protocol!=='https:'&&!local)||u.username||u.password||u.search||u.hash||token.length<32)throw new Error('The browser service needs an HTTPS address and a valid server token.');
 return {base:u.href.replace(/\/$/,''),token};
}
async function boundedJson(response:Response){
 const reader=response.body?.getReader();if(!reader)throw new Error('The browser service returned no response.');let total=0,text='';const decoder=new TextDecoder();
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>4_000_000){await reader.cancel();throw new Error('The browser report exceeded the response limit.');}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}catch{throw new Error('The browser service returned an unreadable or oversized report.');}finally{reader.releaseLock();}
}
export async function runnerHealth(fetcher:typeof fetch=fetch,env:Record<string,string|undefined>=process.env){
 const settings=runnerSettings(env);if(!settings)return {configured:false,ready:false,message:'The live browser service has not been connected yet. Snapshot audits and report imports are available below.'};
 try{const r=await fetcher(settings.base+'/health',{headers:{Authorization:'Bearer '+settings.token},redirect:'error',signal:AbortSignal.timeout(5000)});if(!r.ok)throw new Error('unavailable');const body=await boundedJson(r);if(body.ready!==true)throw new Error('unavailable');return {configured:true,ready:true,message:'Live Chromium runner is ready.'};}catch{return {configured:true,ready:false,message:'The browser service is configured but unreachable. Try checking the connection again.'};}
}
export async function runLive(raw:unknown,signal?:AbortSignal,fetcher:typeof fetch=fetch,env:Record<string,string|undefined>=process.env){
 const config=validateLiveConfig(raw),settings=runnerSettings(env);if(!settings)throw new Error('The live browser service is not connected.');
 const response=await fetcher(settings.base+'/audit',{method:'POST',headers:{Authorization:'Bearer '+settings.token,'Content-Type':'application/json'},body:JSON.stringify(config),redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(85000)]):AbortSignal.timeout(85000)});
 const data=await boundedJson(response);
 if(!response.ok)throw new Error(typeof data.error==='string'?data.error.slice(0,1000):'The live browser audit failed.');
 return liveReport(data,config);
}
