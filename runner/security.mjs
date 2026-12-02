import dns from 'node:dns/promises';
import {isIP} from 'node:net';

export function publicIPv4(address) {
  if (isIP(address) !== 4) return false;
  const [a,b,c] = address.split('.').map(Number);
  return !(a===0||a===10||a===127||a>=224||(a===100&&b>=64&&b<=127)||
    (a===169&&b===254)||(a===172&&b>=16&&b<=31)||
    (a===192&&(b===0||b===168||(b===88&&c===99)))||
    (a===198&&(b===18||b===19||(b===51&&c===100)))||(a===203&&b===0&&c===113));
}
export function webUrl(value) {
  let u; try { u = new URL(value); } catch { throw new Error('Enter a complete public HTTP(S) URL.'); }
  const host=u.hostname.toLowerCase().replace(/\.$/,'');
  if (!['http:','https:'].includes(u.protocol)||u.username||u.password||
      (u.port&&!['80','443'].includes(u.port))||isIP(host)||host.includes(':')||
      !/^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(host)||/(^|\.)(localhost|local|internal|lan|home|test|invalid|example)$/.test(host)) {
    throw new Error('Only public domain HTTP(S) URLs on standard ports are allowed.');
  }
  return u;
}
// Resolve immediately before each socket and connect to this exact IP: no second DNS lookup.
export async function resolvePublic(host, lookup=dns.lookup) {
  const u=webUrl('https://'+host);
  const answers=await lookup(u.hostname,{all:true,verbatim:true});
  if (!answers.length||answers.some(a=>a.family===4&&!publicIPv4(a.address))||
      answers.some(a=>a.family===6&&(!/^[23][0-9a-f]{3}:/i.test(a.address)||/^2001:(db8|0):|^2002:/i.test(a.address)))) {
    throw new Error('The hostname resolves to a restricted address.');
  }
  const address=answers.find(a=>a.family===4&&publicIPv4(a.address))?.address;
  if (!address) throw new Error('This runner requires a public IPv4 address.');
  return address;
}
export function validateAudit(raw) {
  if(!raw||typeof raw!=='object'||typeof raw.url!=='string'||raw.url.length>4096) throw new Error('A page URL is required.');
  const url=webUrl(raw.url).href;
  if(!['A','AA'].includes(raw.target)) throw new Error('Choose WCAG A or AA.');
  if(!['desktop','mobile','narrow'].includes(raw.viewport)) throw new Error('Choose a supported viewport.');
  if(raw.waitFor!==undefined&&(typeof raw.waitFor!=='string'||raw.waitFor.length>300))throw new Error('The ready selector is too long.');
  if(raw.keyboard!==undefined&&typeof raw.keyboard!=='boolean')throw new Error('Invalid keyboard option.');
  const steps=raw.steps??[];
  if(!Array.isArray(steps)||steps.length>3)throw new Error('Use at most three interaction steps.');
  for(const step of steps){
    if(!step||!['click','press'].includes(step.type)||typeof step.label!=='string'||!step.label.trim()||step.label.length>80)throw new Error('Each step needs a short name and supported action.');
    if(step.type==='click'&&(typeof step.selector!=='string'||!step.selector.trim()||step.selector.length>300))throw new Error('Each click needs a CSS selector.');
    if(step.type==='press'&&!['Tab','Shift+Tab','Escape'].includes(step.key))throw new Error('Only Tab, Shift+Tab, and Escape are supported.');
  }
  return {url,target:raw.target,viewport:raw.viewport,keyboard:raw.keyboard===true,waitFor:raw.waitFor||'',steps:steps.map(s=>s.type==='click'?{type:s.type,label:s.label,selector:s.selector}:{type:s.type,label:s.label,key:s.key})};
}
