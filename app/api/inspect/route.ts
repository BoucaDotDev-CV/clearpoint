import { fetchPage } from '../../../lib/fetch-page';
export async function POST(request:Request){
 try{
  const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return Response.json({error:'Cross-origin requests are not supported.'},{status:403});
  const raw=await request.text();if(raw.length>8192)return Response.json({error:'The request is too large.'},{status:413});
  const body=JSON.parse(raw);if(typeof body.url!=='string'||body.url.length>4096)return Response.json({error:'Provide a valid page URL.'},{status:400});
  return Response.json(await fetchPage(body.url),{headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }catch(e){return Response.json({error:e instanceof Error&&e.name==='TimeoutError'?'The website took too long to respond. Try again or paste HTML.':e instanceof Error&&/internal error|fetch failed|network|DNS/i.test(e.message)?'The server could not reach this website. Paste its HTML or use Browser audit → Live page capture instead.':e instanceof Error?e.message:'Could not retrieve this page.'},{status:400,headers:{'Cache-Control':'no-store'}});}
}
