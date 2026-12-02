import http from 'node:http';
import net from 'node:net';
import {webUrl,resolvePublic} from './security.mjs';

// Chromium's entire HTTP(S) transport goes through this ephemeral, job-local proxy.
// CONNECT tunnels preserve the browser's ordinary TLS certificate verification.
export async function createEgressProxy({resolve=resolvePublic,maxBytes=50_000_000}={}) {
  const sockets=new Set(); let requests=0, bytes=0, blocked=0, closed=false;
  const track=socket=>{sockets.add(socket);socket.once('close',()=>sockets.delete(socket));socket.setTimeout(15000,()=>socket.destroy());};
  const budget=chunk=>{bytes+=chunk.length;if(bytes>maxBytes){blocked++;for(const s of sockets)s.destroy();}};
  const server=http.createServer(async(req,res)=>{
    try{
      if(++requests>400)throw new Error('Request budget exceeded');
      const u=webUrl(req.url); if(u.protocol!=='http:')throw new Error('Use CONNECT for HTTPS');
      const address=await resolve(u.hostname);
      if(closed||res.destroyed)return res.destroy();
      const headers={...req.headers,host:u.host};delete headers['proxy-authorization'];delete headers['proxy-connection'];
      const upstream=http.request({host:address,port:Number(u.port||80),path:u.pathname+u.search,method:req.method,headers},answer=>{
        res.writeHead(answer.statusCode||502,answer.headers);answer.on('data',budget);answer.pipe(res);
      });
      upstream.on('socket',track);upstream.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end();});
      req.on('aborted',()=>upstream.destroy());req.pipe(upstream);
    }catch{blocked++;res.writeHead(403);res.end('Target blocked by the audit network policy.');}
  });
  server.on('connect',async(req,client,head)=>{
    try{
      if(++requests>400)throw new Error('Request budget exceeded');
      const u=webUrl('https://'+req.url);if(Number(u.port||443)!==443)throw new Error('Invalid TLS port');
      const address=await resolve(u.hostname);
      if(closed||client.destroyed)return;
      const upstream=net.connect({host:address,port:443});track(upstream);
      upstream.once('connect',()=>{client.write('HTTP/1.1 200 Connection Established\r\n\r\n');if(head.length)upstream.write(head);client.pipe(upstream);upstream.on('data',budget);upstream.pipe(client);});
      upstream.on('error',()=>client.destroy());client.on('error',()=>upstream.destroy());client.once('close',()=>upstream.destroy());
    }catch{blocked++;client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');}
  });
  server.on('connection',track);server.on('clientError',(_,socket)=>socket.destroy());
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  return {url:`http://127.0.0.1:${server.address().port}`,stats:()=>({requests,bytes,blocked}),close:async()=>{closed=true;for(const s of sockets)s.destroy();await new Promise(r=>server.close(r));}};
}
