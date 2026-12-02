import {runnerHealth,runLive} from '../../../lib/live-runner';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
export const dynamic='force-dynamic';
export async function GET(){try{return Response.json(await runnerHealth(),{headers});}catch{return Response.json({configured:true,ready:false,message:'The browser service configuration needs attention.'},{headers});}}
export async function POST(request:Request){
 try{
  const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return Response.json({error:'Cross-origin requests are not supported.'},{status:403,headers});
  if(!request.headers.get('content-type')?.includes('application/json'))return Response.json({error:'Send JSON audit options.'},{status:415,headers});
  const raw=await request.text();if(raw.length>10000)return Response.json({error:'Audit options are too large.'},{status:413,headers});
  let body;try{body=JSON.parse(raw);}catch{return Response.json({error:'Invalid JSON audit options.'},{status:400,headers});}
  const report=await runLive(body,request.signal);return Response.json({report},{headers});
 }catch(e){const message=e instanceof Error?e.message:'The live browser audit could not complete.';return Response.json({error:/timed out|timeout/i.test(message)?'The browser audit timed out. Try fewer interaction steps.':/fetch failed|network|internal error/i.test(message)?'The app could not reach the browser service. Check its connection and try again.':message},{status:502,headers});}
}
