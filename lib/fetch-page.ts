export function publicUrl(input:string):URL {
 let u:URL;try{u=new URL(input);}catch{throw new Error('Enter a complete URL beginning with https:// or http://.');}
 if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw new Error('Use a public HTTP or HTTPS URL without embedded credentials.');
 const host=u.hostname.toLowerCase().replace(/\.$/,'');
 if(u.port&&!['80','443'].includes(u.port))throw new Error('Only standard web ports 80 and 443 are supported.');
 if(!host.includes('.')||/^[\d.]+$/.test(host)||host.includes(':')||/(^|\.)(localhost|local|internal|lan|home|test|invalid|example)$/.test(host)||!/^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(host))throw new Error('Use a public domain name. Private hosts and IP addresses are not supported.');
 u.hash='';return u;
}
export function privateAddress(ip:string){
 if(ip.includes(':'))return !/^[23][0-9a-f]{3}:/i.test(ip)||/^2001:(db8|0):/i.test(ip)||/^2002:/i.test(ip);
 const p=ip.split('.').map(Number);if(p.length!==4||p.some(v=>!Number.isInteger(v)||v<0||v>255))return true;
 const [a,b,c]=p;return a===0||a===10||a===127||a>=224||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&(b===168||b===0||b===2))||(a===100&&b>=64&&b<=127)||(a===198&&(b===18||b===19||(b===51&&c===100)))||(a===203&&b===0&&c===113);
}
export async function fetchPage(input:string,fetcher:typeof fetch=fetch){
 let url=publicUrl(input);const signal=AbortSignal.timeout(18000);
 for(let hop=0;hop<5;hop++){
  const dns=await Promise.all(['A','AAAA'].map(async type=>{const res=await fetcher('https://cloudflare-dns.com/dns-query?name='+encodeURIComponent(url.hostname)+'&type='+type,{headers:{accept:'application/dns-json'},signal});if(!res.ok)throw new Error('Could not verify this public hostname. Paste HTML instead.');return res.json() as Promise<{Status:number;Answer?:{type:number;data:string}[]}>;}));
  if(dns.some(r=>r.Status!==0))throw new Error('The hostname could not be resolved. Check the URL or paste the page HTML.');
  const ips=dns.flatMap(r=>(r.Answer||[]).filter(a=>a.type===1||a.type===28).map(a=>a.data));
  if(!ips.length||ips.some(privateAddress))throw new Error('This address does not resolve exclusively to public network addresses.');
  const res=await fetcher(url,{redirect:'manual',headers:{accept:'text/html,application/xhtml+xml','user-agent':'ClearpointAccessibility/1.0'},signal,credentials:'omit'});
  if(res.status>=300&&res.status<400){const loc=res.headers.get('location');await res.body?.cancel();if(!loc)throw new Error('The website returned a redirect without a destination.');url=publicUrl(new URL(loc,url).href);continue;}
  if(!res.ok){await res.body?.cancel();throw new Error(`The website returned HTTP ${res.status}. It may require sign-in or block automated requests. Paste HTML or import a browser report instead.`);}
  if(!/text\/html|application\/xhtml\+xml/i.test(res.headers.get('content-type')||'')){await res.body?.cancel();throw new Error('The URL did not return an HTML page.');}
  if(Number(res.headers.get('content-length'))>1500000){await res.body?.cancel();throw new Error('This page exceeds the 1.5 MB source limit. Paste a smaller complete document.');}
  const reader=res.body?.getReader();if(!reader)throw new Error('The website returned no content.');let size=0;let html='';const decoder=new TextDecoder();
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1500000){await reader.cancel();throw new Error('This page exceeds the 1.5 MB source limit.');}html+=decoder.decode(value,{stream:true});}html+=decoder.decode();}finally{reader.releaseLock();}
  return {html,url:url.href,bytes:size};
 }throw new Error('Too many redirects. Use the final page URL.');
}
